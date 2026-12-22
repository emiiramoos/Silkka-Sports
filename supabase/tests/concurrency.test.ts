/**
 * Q-03 · Pruebas de dos sesiones reales (dos conexiones a PostgreSQL al mismo tiempo).
 * La primera sesión escribe y espera antes de confirmar; la segunda intenta lo mismo mientras
 * tanto. Solo una debe confirmar: los candados por organización y por usuario serializan
 * el último cupo. Organizaciones y personas ficticias.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { activatePro, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

type Outcome = { ok: boolean; out: string };
/** Una sesión de la app (rol authenticated con el usuario dado) que tarda en confirmar. */
function session(user: string, body: string, startAfterMs: number, holdSeconds = 1.5): Promise<Outcome> {
  const claims = JSON.stringify({ sub: user, role: "authenticated" });
  const script = [
    "\\set ON_ERROR_STOP 1",
    "begin;",
    `select set_config('request.jwt.claims', '${claims}', true);`,
    "set local role authenticated;",
    body,
    `select pg_sleep(${holdSeconds});`,
    "commit;",
  ].join("\n");
  return new Promise((resolve) => setTimeout(() => {
    const child = spawn("psql", [DB, "-q", "-At"], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("close", (code) => resolve({ ok: code === 0 && !/ERROR/.test(out), out }));
    child.stdin.end(script);
  }, startAfterMs));
}
const race = (a: () => Promise<Outcome>, b: () => Promise<Outcome>) => Promise.all([a(), b()]);

async function owner(tag: string) {
  const fixture = await confirmedFixture(`concurrencia.${tag}.${randomUUID()}@demo.silkka.test`);
  const legal = must(await fixture.client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await fixture.client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  return fixture;
}

async function proOrganization(tag: string) {
  const { id, client } = await owner(tag);
  const org = must(await client.rpc("create_organization", {
    p_name: `Liga ficticia ${tag}`, p_slug: `concurrencia-${tag}-${randomUUID().slice(0, 8)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  must(await client.rpc("create_tournament", {
    p_org: org, p_name: `Torneo ficticio ${tag}`, p_league_name: `Liga ficticia ${tag}`,
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  }));
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  return { user: id, client, org, league };
}

describe("dos sesiones al mismo tiempo (Q-03)", () => {
  it("el último lugar de equipos del plan lo toma solo una sesión", async () => {
    const o = await proOrganization("equipos");
    // Plan con 20 equipos (sin licencia por categoría) y 19 ya ocupados.
    must(await svc.from("subscriptions").update({ plan_id: "organizador" }).eq("organization_id", o.org).select("organization_id"));
    const max = Number(sql(`select max_teams from public.plans where id='organizador'`));
    must(await svc.from("teams").insert(Array.from({ length: max - 1 }, (_, i) => (
      { organization_id: o.org, league_id: o.league, name: `Club ficticio ${i}` }))).select("id"));
    const insert = (name: string) => `insert into public.teams(organization_id, league_id, name) values ('${o.org}', '${o.league}', '${name}');`;
    const [first, second] = await race(
      () => session(o.user, insert("Club ficticio rápido"), 0),
      () => session(o.user, insert("Club ficticio tardío"), 400),
    );
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(first.ok ? second.out : first.out).toMatch(/Límite de equipos del plan/);
    expect(Number(sql(`select count(*) from public.teams where organization_id='${o.org}' and status='active'`))).toBe(max);
  });

  it("un torneo extra pagado se usa una sola vez aunque dos sesiones abran torneo a la vez", async () => {
    const o = await proOrganization("extra");
    // Un torneo en curso permitido por el plan, ya ocupado, y un solo torneo extra pagado.
    must(await svc.from("subscriptions").update({ plan_id: "organizador" }).eq("organization_id", o.org).select("organization_id"));
    const extra = sql(`insert into public.competition_extras(organization_id, status, price_cents) values ('${o.org}', 'paid', 30000) returning id`);
    const create = (name: string) => `select public.create_tournament(p_org => '${o.org}', p_name => '${name}', p_league => '${o.league}',
      p_starts_on => '${tournamentDates.starts_on}', p_ends_on => '${tournamentDates.ends_on}');`;
    const [first, second] = await race(
      () => session(o.user, create("Torneo ficticio rápido"), 0),
      () => session(o.user, create("Torneo ficticio tardío"), 400),
    );
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(first.ok ? second.out : first.out).toMatch(/Tu plan permite 1 torneo/);
    expect(Number(sql(`select count(*) from public.competitions where extra_id='${extra}'`))).toBe(1);
    expect(sql(`select used_at is not null from public.competition_extras where id='${extra}'`)).toBe("t");
  });

  async function submittedMatch(tag: string, status: "submitted" | "scheduled") {
    const o = await proOrganization(tag);
    must(await svc.from("subscriptions").update({ plan_id: "organizador" }).eq("organization_id", o.org).select("organization_id"));
    const teams = must(await svc.from("teams").insert([1, 2].map((n) => (
      { organization_id: o.org, league_id: o.league, name: `Club ficticio ${n}` }))).select("id")).map((t) => t.id as string);
    const competition = must(await svc.from("competitions").select("id").eq("organization_id", o.org).single()).id as string;
    const match = must(await svc.from("matches").insert({
      organization_id: o.org, competition_id: competition, round: 1, home_team_id: teams[0], away_team_id: teams[1], status,
      ...(status === "submitted" ? { home_score: 1, away_score: 0 } : {}),
    }).select("id").single()).id as string;
    return { ...o, teams, match };
  }

  it("un evento directo no entra mientras se aprueba el acta", async () => {
    const o = await submittedMatch("acta", "submitted");
    const [approved, event] = await race(
      () => session(o.user, `select public.approve_match_result('${o.match}');`, 0),
      () => session(o.user, `insert into public.match_events(organization_id, match_id, client_event_id, type, team_id)
        values ('${o.org}', '${o.match}', '${randomUUID()}', 'goal', '${o.teams[0]}');`, 500, 0),
    );
    expect(approved.ok).toBe(true);
    expect(event.out).toMatch(/resultado oficial no se modifican/);
    expect(sql(`select count(*) from public.match_events where match_id='${o.match}'`)).toBe("0");
  });

  it("el árbitro no se cambia si el partido empieza al mismo tiempo, ni por la función ni con una escritura directa", async () => {
    const o = await submittedMatch("arbitro", "scheduled");
    const referee = must(await svc.from("referees").insert({ organization_id: o.org, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
    const starting = new Promise<void>((resolve, reject) => {
      const child = spawn("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-c", `begin; set local session_replication_role = replica; update public.matches set status='in_progress' where id='${o.match}'; select pg_sleep(1.5); commit;`]);
      child.on("close", (code) => code === 0 ? resolve() : reject(new Error("No se pudo cambiar el partido")));
    });
    const [direct, rpc] = await race(
      () => session(o.user, `update public.matches set referee_id='${referee}' where id='${o.match}';`, 500, 0),
      () => session(o.user, `select public.assign_match_referee('${o.match}', '${referee}');`, 500, 0),
    );
    await starting;
    for (const r of [direct, rpc]) expect(r.out).toMatch(/no ha empezado/);
    expect(sql(`select referee_id is null from public.matches where id='${o.match}'`)).toBe("t");
    // En juego, tampoco se queda sin árbitro porque borren su ficha.
    sql(`update public.matches set referee_id='${referee}' where id='${o.match}'`);
    const removed = await session(o.user, `delete from public.referees where id='${referee}';`, 0, 0);
    expect(removed.ok).toBe(false);
    expect(sql(`select referee_id = '${referee}' from public.matches where id='${o.match}'`)).toBe("t");
  });

  it("el límite de organizaciones por usuario no se rebasa con dos altas simultáneas", async () => {
    const { id, client } = await owner("organizaciones");
    const limit = 5;
    for (let i = 0; i < limit - 1; i++) {
      must(await client.rpc("create_organization", {
        p_name: `Organización ficticia ${i}`, p_slug: `concurrencia-org-${i}-${randomUUID().slice(0, 8)}`, p_plan_id: "silkka_pro",
      }));
    }
    const create = (tag: string) => `select public.create_organization(p_name => 'Organización ficticia ${tag}',
      p_slug => 'concurrencia-${tag}-${randomUUID().slice(0, 8)}', p_plan_id => 'silkka_pro');`;
    const [first, second] = await race(() => session(id, create("rapida"), 0), () => session(id, create("tardia"), 400));
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(first.ok ? second.out : first.out).toMatch(/Límite de organizaciones por usuario/);
    expect(Number(sql(`select count(*) from public.organizations where created_by='${id}'`))).toBe(limit);
  });
});
