/** D-16a. Cada partido pertenece a una categoría del torneo. Datos ficticios y desechables. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { activatePro, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

/** Sábado futuro dentro del torneo, a las 09:00 de CDMX (15:00 UTC). */
function saturday(weeks: number, hour = 15) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + ((6 - date.getUTCDay() + 7) % 7 || 7) + weeks * 7);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

async function fixture() {
  const { client } = await confirmedFixture(`categorias.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Organización ficticia D16", p_slug: `d16-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const competition = must(await client.rpc("create_tournament", {
    p_org: org, p_name: "Apertura ficticia", p_league_name: "Liga ficticia",
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  })) as string;
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  const base = { p_org: org, p_competition: competition };
  const categories: string[] = [];
  for (const name of ["Libre ficticia", "Veteranos ficticia"]) {
    const id = must(await client.rpc("draft_category", { ...base, p_name: name })) as string;
    must(await client.rpc("license_category", { ...base, p_category: id, p_expected_cents: 250000 }));
    categories.push(id);
  }
  const teams = must(await client.from("teams").insert(Array.from({ length: 4 }, (_, i) => ({
    organization_id: org, league_id: league, name: `Club ficticio D16 ${i + 1}`,
  }))).select("id,name")).sort((x, y) => x.name.localeCompare(y.name)).map((t) => t.id as string);
  must(await client.rpc("enroll_category_teams", { ...base, p_category: categories[0], p_teams: teams.slice(0, 2) }));
  must(await client.rpc("enroll_category_teams", { ...base, p_category: categories[1], p_teams: teams.slice(2) }));
  const venue = must(await client.rpc("save_league_venue", {
    p_org: org, p_venue: { name: "Sede ficticia D16", fields_count: 2 },
    p_availability: [{ weekday: 6, starts_at: "08:00", ends_at: "14:00" }],
  })) as string;
  return { client, org, competition, categories, teams, venue };
}

let a: Awaited<ReturnType<typeof fixture>>;
let b: typeof a;
beforeAll(async () => { [a, b] = await Promise.all([fixture(), fixture()]); }, 60_000);

const match = (t: typeof a, home: number, away: number, extra: Record<string, unknown> = {}) => ({
  organization_id: t.org, competition_id: t.competition, round: 1, home_team_id: t.teams[home], away_team_id: t.teams[away], ...extra,
});
const fixtureRow = (t: typeof a, home: number, away: number, field: number, at = saturday(1)) => ({
  round: 1, home_team_id: t.teams[home], away_team_id: t.teams[away], venue_id: t.venue, field_number: field, scheduled_at: at,
});

describe("partidos por categoría", () => {
  it("infiere la categoría común y rechaza cruces entre categorías", async () => {
    const inferred = must(await svc.from("matches").insert(match(a, 0, 1)).select("category_id").single());
    expect(inferred.category_id).toBe(a.categories[0]);
    const mixed = await svc.from("matches").insert(match(a, 0, 2)).select("id");
    expect(mixed.error?.code).toBe("23514");
    const wrong = await svc.from("matches").insert(match(a, 2, 3, { category_id: a.categories[0] })).select("id");
    expect(wrong.error?.message).toContain("inscritos en la categoría");
    const foreign = await svc.from("matches").insert(match(a, 0, 1, { category_id: b.categories[0] })).select("id");
    expect(foreign.error).toBeTruthy();
  });

  it("con varias categorías exige elegir una para el calendario", async () => {
    const result = await a.client.rpc("save_schedule", { p_competition: a.competition, p_fixtures: [fixtureRow(a, 0, 1, 1, saturday(2))] });
    expect(result.error?.message).toContain("Elige una categoría");
    expect(must(await a.client.rpc("league_can_regenerate", { p_competition: a.competition }))).toBe(false);
    expect(must(await a.client.rpc("league_can_regenerate", { p_competition: a.competition, p_category: a.categories[1] }))).toBe(true);
    expect(must(await b.client.rpc("league_can_regenerate", { p_competition: a.competition, p_category: a.categories[1] }))).toBe(false);
  });

  it("regenerar una categoría no toca los partidos de la otra", async () => {
    const [libre, veteranos] = a.categories;
    const at = saturday(3);
    expect(must(await a.client.rpc("regenerate_league_schedule", { p_competition: a.competition, p_category: veteranos,
      p_fixtures: [fixtureRow(a, 2, 3, 2, at)], p_bracket: null }))).toBe(1);
    expect(must(await a.client.rpc("regenerate_league_schedule", { p_competition: a.competition, p_category: libre,
      p_fixtures: [fixtureRow(a, 0, 1, 1, at)], p_bracket: null }))).toBe(1);
    // La misma cancha a la misma hora sigue ocupada por la otra categoría.
    expect((await a.client.rpc("regenerate_league_schedule", { p_competition: a.competition, p_category: libre,
      p_fixtures: [fixtureRow(a, 0, 1, 2, at)], p_bracket: null })).error?.message).toContain("cancha ya está ocupada");
    expect(must(await a.client.rpc("regenerate_league_schedule", { p_competition: a.competition, p_category: libre,
      p_fixtures: [fixtureRow(a, 1, 0, 1, saturday(4))], p_bracket: null }))).toBe(1);
    const rows = must(await a.client.from("matches").select("category_id,home_team_id")
      .eq("organization_id", a.org).eq("status", "scheduled").not("scheduled_at", "is", null));
    expect(rows.filter((m) => m.category_id === veteranos)).toEqual([{ category_id: veteranos, home_team_id: a.teams[2] }]);
    expect(rows.filter((m) => m.category_id === libre)).toEqual([{ category_id: libre, home_team_id: a.teams[1] }]);
    expect((await b.client.rpc("regenerate_league_schedule", { p_competition: a.competition, p_category: libre,
      p_fixtures: [fixtureRow(a, 0, 1, 1, saturday(5))], p_bracket: null })).error?.code).toBe("42501");
  });

  it("el directorio de torneos es solo de la organización", async () => {
    const rows = must(await a.client.rpc("competition_directory", { p_org: a.org })) as { category_id: string; team_ids: string[] }[];
    expect(rows.map((r) => r.category_id).sort()).toEqual([...a.categories].sort());
    expect(rows.find((r) => r.category_id === a.categories[0])?.team_ids.sort()).toEqual(a.teams.slice(0, 2).sort());
    expect(must(await b.client.rpc("competition_directory", { p_org: a.org }))).toEqual([]);
  });

  it("el árbitro solo recibe torneo y categoría de sus propios partidos", async () => {
    const ref = await confirmedFixture(`arbitro.d16.${randomUUID()}@demo.silkka.test`);
    const referee = must(await svc.from("referees").insert({ organization_id: a.org, user_id: ref.id, display_name: "Árbitro ficticio" })
      .select("id").single()).id as string;
    const [mine, other] = must(await a.client.from("matches").select("id,category_id").eq("organization_id", a.org)
      .not("scheduled_at", "is", null).order("scheduled_at"));
    must(await svc.from("matches").update({ referee_id: referee }).eq("id", mine!.id).select("id"));
    const context = must(await ref.client.rpc("referee_match_context", { p_matches: [mine!.id, other!.id] })) as
      { match_id: string; competition_name: string; category_id: string; category_name: string }[];
    expect(context).toHaveLength(1);
    expect(context[0]).toMatchObject({ match_id: mine!.id, competition_name: "Apertura ficticia", category_id: mine!.category_id });
    expect(must(await a.client.rpc("referee_match_context", { p_matches: [mine!.id] }))).toEqual([]);
    expect(must(await b.client.rpc("referee_match_context", { p_matches: [mine!.id] }))).toEqual([]);
  });
});
