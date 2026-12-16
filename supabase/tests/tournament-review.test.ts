/** D-14c. Cuentas, evidencias, clubes y fechas ficticios, solo en Supabase local. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { activatePro, anon, confirmedFixture, service, signIn, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data;
}

async function fixture() {
  const { client } = await confirmedFixture(`vigencia.${randomUUID()}@demo.silkka.test`);
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Organización ficticia D14c", p_slug: "vigencia-" + randomUUID().slice(0, 10), p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const tournament = must(await client.rpc("create_tournament", { p_org: org, p_league_name: "Liga ficticia",
    p_name: "Torneo ficticio", p_starts_on: "2026-01-01", p_ends_on: "2035-01-01" })) as string;
  const season = must(await client.from("seasons").select("id,league_id").eq("organization_id", org).single());
  const base = { p_org: org, p_competition: tournament };
  // D-16b: primero se pagan las licencias; después se crean e inscriben los equipos.
  async function license(name: string) {
    const id = must(await client.rpc("draft_category", { ...base, p_name: name })) as string;
    must(await client.rpc("license_category", { ...base, p_category: id, p_expected_cents: 250000 }));
    return id;
  }
  const category = await license("Infantil ficticia");
  const libre = await license("Libre ficticia");
  const teams = must(await client.from("teams").insert([1, 2, 3, 4].map((n) => ({
    organization_id: org, league_id: season.league_id, name: "Ficticio " + n,
  }))).select("id")).map((t) => t.id);
  must(await client.rpc("enroll_category_teams", { ...base, p_category: category, p_teams: teams.slice(0, 2) }));
  must(await client.rpc("enroll_category_teams", { ...base, p_category: libre, p_teams: teams.slice(2) }));
  const match = { organization_id: org, competition_id: tournament, round: 1, home_team_id: teams[0], away_team_id: teams[1] };
  return { client, org, base, tournament, season, teams, category, match };
}

let a: Awaited<ReturnType<typeof fixture>>;
let b: typeof a;
let author: ReturnType<typeof service>;
let approver: typeof author;
const evidence = "Prueba interna ficticia D14c";
const reasons = { p_reasons: ["Duración del torneo"], p_explanation: "Duración fuera de regla.", p_evidence: evidence };
const alert = async (id: string) => must(await author.rpc("admin_tournaments").eq("competition_id", id).single()) as { alert_on: string | null; reminder: number | null };

beforeAll(async () => {
  [a, b, author, approver] = await Promise.all([fixture(), fixture(),
    signIn("superadmin@demo.silkka.test"), signIn("aprobacion@demo.silkka.test")]);
});

describe("vigencia, avisos y decisiones de Silkka", () => {
  it("exige fechas válidas por API y por inserción directa, sin prórroga indirecta", async () => {
    const args = { p_org: a.org, p_league: a.season.league_id, p_name: "Otra copa ficticia" };
    expect((await a.client.rpc("create_tournament", args)).error).not.toBeNull();
    for (const end of [null, "2026-01-01", "infinity"]) {
      expect((await a.client.rpc("create_tournament", { ...args, p_starts_on: "2026-02-01", p_ends_on: end })).error?.code).toBe("22023");
    }
    expect((await a.client.from("competitions").insert({ organization_id: a.org, season_id: a.season.id, name: "Sin fechas" })).error?.code).toBe("23502");
    expect((await a.client.from("competitions").update({ ends_on: "2036-01-01" }).eq("id", a.tournament)).error?.code).toBe("23514");
    expect(must(await a.client.rpc("tournament_months"))).toBe(8);
    const exact = must(await a.client.rpc("create_tournament", { ...args, p_starts_on: "2031-06-30", p_ends_on: "2032-02-29" })) as string;
    expect((await alert(exact)).alert_on).toBeNull();
  });

  it("avisa aunque el plazo previsto fuera corto, bloquea nuevas altas y conserva la consulta al vencer", async () => {
    const old = must(await a.client.rpc("create_tournament", { p_org: a.org, p_league: a.season.league_id,
      p_name: "Vencido ficticio", p_starts_on: "2020-01-01", p_ends_on: "2020-03-01" })) as string;
    expect((await alert(old)).alert_on).toBeTruthy();
    expect((await a.client.rpc("draft_category", { p_org: a.org, p_competition: old, p_name: "Otra ficticia" })).error?.hint).toBe("tournament_readonly");
    expect((await a.client.from("matches").insert({ ...a.match, competition_id: old })).error?.hint).toBe("tournament_readonly");
    expect(must(await a.client.from("competitions").select("ends_on").eq("id", old).single()).ends_on).toBe("2020-03-01");
    must(await a.client.rpc("finish_competition", { p_competition: old }));
    expect(must(await author.rpc("admin_tournaments").eq("competition_id", old))).toEqual([]);
  });

  it("una licencia pagada conserva sus partidos al terminar el último día local", async () => {
    // Dos zonas separadas por 26 horas simulan el cambio de día sin alterar el reloj del servidor.
    const lastDay = new Date().toLocaleDateString("sv-SE", { timeZone: "Etc/GMT+12" });
    const zone = async (timezone: string) => must(await svc.from("organizations").update({ timezone }).eq("id", a.org).select("id"));
    await zone("Etc/GMT+12");
    try {
      const id = must(await a.client.rpc("create_tournament", { p_org: a.org, p_league: a.season.league_id,
        p_name: "Final ficticia", p_starts_on: tournamentDates.starts_on, p_ends_on: lastDay }));
      const key = { p_org: a.org, p_competition: id };
      const category = must(await a.client.rpc("draft_category", { ...key, p_name: "Libre ficticia" }));
      must(await a.client.rpc("license_category", { ...key, p_category: category, p_expected_cents: 250000 }));
      must(await a.client.rpc("enroll_category_teams", { ...key, p_category: category, p_teams: a.teams.slice(0, 2) }));
      const match = { ...a.match, competition_id: id };
      const existing = must(await a.client.from("matches").insert(match).select("id").single());
      await zone("Pacific/Kiritimati");
      expect((await a.client.from("matches").insert({ ...match, round: 2 })).error?.hint).toBe("tournament_readonly");
      expect((await a.client.rpc("enroll_category_teams", { ...key, p_category: category, p_teams: [a.teams[2]] })).error?.hint).toBe("tournament_readonly");
      expect(must(await a.client.rpc("finish_competition", { p_competition: id }))).toBe(0);
      expect(must(await a.client.from("matches").select("status").eq("id", existing.id).single()).status).toBe("scheduled");
      expect(must(await a.client.from("tournament_categories").select("paid_at").eq("id", category).single()).paid_at).toBeTruthy();
    } finally { await zone("America/Mexico_City"); }
  });

  it("repite cada semana hasta que un superadmin deja nota y aísla la revisión", async () => {
    const past = new Date(Date.now() - 16 * 86400000).toISOString();
    must(await svc.from("competitions").update({ created_at: past }).eq("id", b.tournament).select("id").single());
    expect((await alert(b.tournament)).reminder).toBe(3);
    const args = { ...b.base, p_note: "Revisión ficticia" };
    expect((await b.client.rpc("admin_tournaments")).error?.code).toBe("42501");
    expect((await b.client.rpc("review_tournament", args)).error?.code).toBe("42501");
    expect((await author.rpc("review_tournament", { ...args, p_note: " " })).error?.code).toBe("23514");
    must(await author.rpc("review_tournament", args));
    expect((await alert(b.tournament)).alert_on).toBeNull();
    for (const actor of [a.client, b.client]) {
      expect(must(await actor.from("tournament_reviews").select("*").eq("organization_id", b.org))).toEqual([]);
    }
  });

  it("separa autor y aprobación, inmoviliza el acta y solo comunica la carta a la organización", async () => {
    const args = { ...a.base, ...reasons, p_category: a.category };
    const existing = must(await a.client.from("matches").insert(a.match).select("id").single());
    expect((await a.client.rpc("file_tournament_act", args)).error?.code).toBe("42501");
    expect((await author.rpc("file_tournament_act", { ...args, p_category: b.category })).error?.code).toBe("23503");
    expect((await author.rpc("file_tournament_act", { ...args, p_evidence: "" })).error?.code).toBe("23514");
    const id = must(await author.rpc("file_tournament_act", args));
    expect((await alert(a.tournament)).alert_on).toBeNull();
    const decision = { p_org: a.org, p_act: id };
    for (const actor of [author, a.client, b.client]) {
      expect((await actor.rpc("approve_tournament_act", decision)).error?.code).toBe("42501");
    }
    expect(must(await a.client.from("tournament_letters").select("*").eq("id", id))).toEqual([]);
    must(await approver.rpc("approve_tournament_act", decision));
    expect((await approver.rpc("approve_tournament_act", decision)).error?.code).toBe("42501");
    const body = must(await a.client.from("tournament_letters").select("*").eq("id", id).single()).body;
    expect(body).toContain("admin+soporte@silkkasports.com.mx");
    expect(body).toContain(reasons.p_explanation);
    expect(body).not.toContain(evidence);
    expect(must(await b.client.from("tournament_letters").select("*").eq("id", id))).toEqual([]);
    const act = must(await author.from("tournament_acts").select("*").eq("id", id).single());
    expect(act.created_by).not.toBe(act.approved_by);
    expect(act.approved_at).toBeTruthy();
    for (const actor of [a.client, b.client]) {
      expect(must(await actor.from("tournament_acts").select("*").eq("id", id))).toEqual([]);
      expect(must(await actor.from("audit_log").select("*").eq("entity_id", id))).toEqual([]);
    }
    expect(must(await author.from("audit_log").select("*").eq("entity", "tournament_acts").eq("entity_id", id))).toHaveLength(2);
    for (const table of ["tournament_acts", "tournament_letters", "tournament_reviews"]) {
      expect((await anon().from(table).select("*")).error).not.toBeNull();
      expect((await author.from(table).delete().eq("organization_id", a.org)).error?.code).toBe("42501");
    }
    expect((await svc.from("tournament_acts").delete().eq("id", id)).error?.code).toBe("42501");
    expect((await a.client.from("matches").insert({ ...a.match, round: 2 })).error?.hint).toBe("tournament_readonly");
    expect((await a.client.from("matches").update({ round: 3 }).eq("id", existing.id)).error?.hint).toBe("tournament_readonly");
    expect(must(await a.client.rpc("readonly_matches", { p_org: a.org }))).toContainEqual({ match_id: existing.id });
    expect(must(await a.client.from("matches").select("id").eq("id", existing.id).single()).id).toBe(existing.id);
    expect((await a.client.rpc("enroll_category_teams", { ...a.base, p_category: a.category, p_teams: [a.teams[2]] })).error?.hint).toBe("tournament_readonly");
    expect((await a.client.from("matches").insert({ ...a.match, home_team_id: a.teams[2], away_team_id: a.teams[3] })).error).toBeNull();
  });

  it("deshabilita todo el torneo y mantiene la decisión aunque cambie la temporada", async () => {
    const id = must(await author.rpc("file_tournament_act", { ...b.base, ...reasons }));
    must(await approver.rpc("approve_tournament_act", { p_org: b.org, p_act: id }));
    expect((await b.client.from("matches").insert(b.match)).error?.hint).toBe("tournament_readonly");
    expect((await b.client.rpc("draft_category", { ...b.base, p_name: "Nueva ficticia" })).error?.hint).toBe("tournament_readonly");
    expect((await b.client.from("competitions").update({ name: "Otro nombre" }).eq("id", b.tournament)).error?.hint).toBe("tournament_readonly");
    expect((await b.client.from("tournament_letters").insert({ organization_id: b.org })).error?.code).toBe("42501");
    expect(must(await b.client.from("tournament_letters").select("category_id").eq("id", id).single()).category_id).toBeNull();
    expect((await b.client.from("matches").insert({ ...b.match, scheduled_at: tournamentDates.ends_on })).error?.hint).toBe("tournament_readonly");
  });
});
