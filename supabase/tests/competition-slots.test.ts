/**
 * T-28 / T-29 · Torneos en curso por plan, torneo extra y credenciales por torneo
 * (migración 2400). Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
type Row = Record<string, unknown>;

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos ficticios");
  return result.data;
}

async function acceptLegal(client: SupabaseClient, organizer = false) {
  const pending = must(await client.rpc("my_pending_legal", { p_organizer: organizer })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: pending.map((d) => d.id) })).error).toBeNull();
}

let owner: SupabaseClient;
let outsider: SupabaseClient;
let org: string;
let season: string;
let teams: string[];

const slots = async () => (must(await owner.rpc("competition_slots", { p_org: org })) as Row[])[0];
const balance = async () => (must(await owner.rpc("credential_balance", { p_org: org })) as Row[])[0];
const addCompetition = (name: string) =>
  owner.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name }).select("id, extra_id").single();
const competition = async (id: string) => must(await svc.from("competitions").select("*").eq("id", id).single()) as Row;

async function match(competitionId: string, status = "scheduled") {
  return must(await svc.from("matches").insert({
    organization_id: org, competition_id: competitionId, round: 1, home_team_id: teams[0], away_team_id: teams[1],
    scheduled_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(), status,
  }).select("id").single()).id as string;
}

let first: string;

beforeAll(async () => {
  const [host, other] = await Promise.all([
    confirmedFixture(`torneos.${randomUUID()}@demo.silkka.test`), confirmedFixture(`torneos.ajeno.${randomUUID()}@demo.silkka.test`),
  ]);
  await acceptLegal(host.client, true);
  owner = host.client;
  outsider = other.client;
  org = must(await legacyOrganization(owner, {
    p_name: "Liga ficticia de torneos", p_slug: `torneos-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await owner.from("leagues").insert({ organization_id: org, name: "Libre ficticia", slug: "libre-torneos" })
    .select("id").single()).id as string;
  season = must(await owner.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" })
    .select("id").single()).id as string;
  teams = (must(await svc.from("teams").insert(["Pino", "Cedro"].map((n) => ({ organization_id: org, league_id: league, name: `Club ${n} Ficticio` })))
    .select("id")) as Row[]).map((t) => t.id as string);
  first = must(await addCompetition("Apertura ficticia")).id as string;
});

describe("torneos en curso por plan", () => {
  it("Starter: ligas ilimitadas y un solo torneo en curso", async () => {
    const leagues = await owner.from("leagues").insert([1, 2].map((n) => ({ organization_id: org, name: `Liga ficticia ${n}`, slug: `liga-${n}` })));
    expect(leagues.error).toBeNull();
    expect(await slots()).toMatchObject({ max_active: 1, regular_active: 1, extra_active: 0, extras_available: 0, extra_price_cents: 30000 });
    const second = await addCompetition("Clausura ficticia");
    expect(second.error).toMatchObject({ code: "P0001", hint: "plan_limit_competitions" });
    expect(second.error?.message).toMatch(/1 torneo en curso/);
  });

  it("un torneo extra ($300) permite uno más; queda ligado a ese torneo y no se reutiliza", async () => {
    expect((await outsider.rpc("purchase_extra_competition", { p_org: org })).error?.code).toBe("42501");
    const extra = must(await owner.rpc("purchase_extra_competition", { p_org: org })) as string;
    // Doble clic: no se cobra otro mientras haya uno sin usar.
    expect((await owner.rpc("purchase_extra_competition", { p_org: org })).error).toMatchObject({ hint: "extra_competition_available" });
    const second = must(await addCompetition("Clausura ficticia"));
    expect(second.extra_id).toBe(extra);
    expect(await slots()).toMatchObject({ regular_active: 1, extra_active: 1, extras_available: 0 });
    const purchase = must(await owner.from("competition_extras").select("price_cents, provider, competition_id, used_at").eq("id", extra).single());
    expect(purchase).toMatchObject({ price_cents: 30000, provider: "simulated", competition_id: second.id });
    expect(purchase.used_at).not.toBeNull();

    // Nadie mueve ni quita el torneo extra a mano.
    expect((await owner.from("competitions").update({ extra_id: null }).eq("id", second.id)).error).toBeNull();
    expect((await competition(second.id as string)).extra_id).toBe(extra);
    expect((await owner.from("competitions").update({ extra_id: extra }).eq("id", first)).error).toBeNull();
    expect((await competition(first)).extra_id).toBeNull();

    // Ya usado: el siguiente torneo vuelve a chocar con el límite. Borrar el torneo no libera la compra.
    expect((await addCompetition("Copa ficticia")).error).toMatchObject({ hint: "plan_limit_competitions" });
    expect((await svc.from("competitions").delete().eq("id", second.id)).error).toBeNull();
    expect((await svc.from("competition_extras").select("used_at").eq("id", extra).single()).data?.used_at).not.toBeNull();
    expect(await slots()).toMatchObject({ regular_active: 1, extra_active: 0, extras_available: 0 });
  });

  it("archivar libera el lugar; reactivar vuelve a revisar el límite", async () => {
    expect((await owner.from("competitions").update({ status: "archived" }).eq("id", first)).error).toBeNull();
    const next = must(await addCompetition("Copa ficticia")).id as string;
    const reactivate = await owner.from("competitions").update({ status: "active" }).eq("id", first);
    expect(reactivate.error).toMatchObject({ hint: "plan_limit_competitions" });
    const kickoff = await svc.from("matches").update({ status: "in_progress" }).eq("id", await match(first));
    expect(kickoff.error).toMatchObject({ hint: "competition_closed" });
    expect((await svc.from("competitions").delete().eq("id", next)).error).toBeNull();
    expect((await owner.from("competitions").update({ status: "active" }).eq("id", first)).error).toBeNull();
  });

  it("Terminar torneo: espera actas pendientes, cancela lo no jugado, libera el lugar y queda como registro", async () => {
    const played = await match(first);
    must(await svc.from("matches").update({ status: "in_progress" }).eq("id", played).select("id"));
    const pending = await match(first);
    expect((await outsider.rpc("finish_competition", { p_competition: first })).error?.code).toBe("42501");
    expect((await owner.rpc("finish_competition", { p_competition: first })).error).toMatchObject({ hint: "competition_pending_matches" });
    must(await svc.from("matches").update({ status: "approved", home_score: 1, away_score: 0 }).eq("id", played).select("id"));
    expect((await owner.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", first)).error?.code).toBe("42501");

    expect(must(await owner.rpc("finish_competition", { p_competition: first }))).toBeGreaterThanOrEqual(1);
    expect((await competition(first)).finished_at).not.toBeNull();
    expect((await svc.from("matches").select("status").eq("id", pending).single()).data?.status).toBe("cancelled");
    expect((await owner.rpc("finish_competition", { p_competition: first })).data).toBe(0);
    const audit = must(await svc.from("audit_log").select("action").eq("entity_id", first).eq("action", "competition.finish"));
    expect(audit).toHaveLength(1);

    expect(await slots()).toMatchObject({ regular_active: 0 });
    const reopenMatch = await match(first);
    expect((await svc.from("matches").update({ status: "in_progress" }).eq("id", reopenMatch)).error).toMatchObject({ hint: "competition_closed" });
    expect((await addCompetition("Clausura ficticia 2")).error).toBeNull();
  });
});

describe("credenciales incluidas por torneo (T-29)", () => {
  it("cada torneo en curso o jugado suma las credenciales del plan; uno archivado sin jugar no suma", async () => {
    // En curso: Clausura ficticia 2. Jugados: Apertura (terminado, con un partido oficial).
    expect(await balance()).toMatchObject({ included_per_competition: 40, competitions_counted: 2, included_total: 80 });
    const extra = must(await owner.rpc("purchase_extra_competition", { p_org: org })) as string;
    const empty = must(await addCompetition("Torneo vacío ficticio"));
    expect(empty.extra_id).toBe(extra);
    expect(await balance()).toMatchObject({ competitions_counted: 3, included_total: 120 });
    expect((await owner.from("competitions").update({ status: "archived" }).eq("id", empty.id)).error).toBeNull();
    expect(await balance()).toMatchObject({ competitions_counted: 2, included_total: 80 });
  });

  it("otra organización no ve las compras ni el cupo", async () => {
    expect((await outsider.rpc("competition_slots", { p_org: org })).error?.code).toBe("42501");
    expect((await outsider.from("competition_extras").select("id").eq("organization_id", org)).data).toHaveLength(0);
    expect((await outsider.from("competition_extras").insert({ organization_id: org, price_cents: 1 })).error).not.toBeNull();
  });
});
