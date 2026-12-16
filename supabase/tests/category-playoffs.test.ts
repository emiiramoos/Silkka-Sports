/** T-45. Organizaciones, clubes y pagos simulados de prueba, todos ficticios. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { activatePro, anon, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

async function fixture(count: number) {
  const { client } = await confirmedFixture(`liguilla.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Organización ficticia T45", p_slug: `t45-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const competition = must(await client.rpc("create_tournament", {
    p_org: org, p_name: "Copa ficticia T45", p_league_name: "Liga ficticia T45",
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  })) as string;
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  const base = { p_org: org, p_competition: competition };
  const groups = [];
  for (let i = 0; i < count; i++) {
    const id = must(await client.rpc("draft_category", { ...base, p_name: `Categoría ficticia ${i}` })) as string;
    must(await client.rpc("license_category", { ...base, p_category: id, p_expected_cents: 250000 }));
    const teams = must(await client.from("teams").insert([1, 2, 3].map((n) => ({
      organization_id: org, league_id: league, name: `Club ficticio T45 ${i}-${n}`,
    }))).select("id,name").order("name")).map((t) => t.id as string);
    must(await client.rpc("enroll_category_teams", { ...base, p_category: id, p_teams: teams }));
    const regular = must(await svc.from("matches").insert([1, 2].map((n) => ({
      organization_id: org, competition_id: competition, category_id: id, round: n,
      home_team_id: teams[0], away_team_id: teams[n],
    }))).select("id")).map((m) => m.id as string);
    groups.push({ id, teams, regular, args: { p_competition: competition, p_category: id } });
  }
  return { client, org, league, competition, groups };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Group = Fixture["groups"][number];
let multi: Fixture;
let single: Fixture;
beforeAll(async () => { [multi, single] = await Promise.all([fixture(2), fixture(1)]); });

async function approve(f: Fixture, id: string) {
  const status = must(await f.client.rpc("submit_match_result", { p_match: id, p_home: 2, p_away: 0 }));
  if (status === "submitted") expect((await f.client.rpc("approve_match_result", { p_match: id })).error).toBeNull();
  else expect(status).toBe("approved");
}
async function regular(f: Fixture, group: Group) {
  for (const id of group.regular) await approve(f, id);
}
const state = (g: Group) => svc.from("tournament_categories").select("playoff_seeds,champion_team_id,finished_at")
  .eq("id", g.id).single().then(must);
const tournament = (f: Fixture) => svc.from("competitions").select("playoff_seeds,champion_team_id,finished_at")
  .eq("id", f.competition).single().then(must);
const bracket = (g: Group) => svc.from("matches").select("id,category_id,home_team_id,away_team_id,playoff_round,playoff_slot,status")
  .eq("category_id", g.id).not("playoff_round", "is", null).order("playoff_round").then(must);
const empty = { playoff_seeds: null, champion_team_id: null, finished_at: null };

describe("Liguilla por categoría", () => {
  it("exige categoría para iniciar y deshacer si hay dos, incluso antes de revisar la fase regular", async () => {
    const args = { p_competition: multi.competition };
    const required = { code: "P0001", hint: "category_required" };
    expect((await multi.client.rpc("start_playoffs", { ...args, p_seeds: multi.groups[0]!.teams })).error).toMatchObject(required);
    expect((await multi.client.rpc("cancel_playoffs", args)).error).toMatchObject(required);
  });

  it("aísla organizaciones, incluso con una categoría ajena y un torneo propio", async () => {
    const g = multi.groups[0]!;
    expect((await single.client.rpc("start_playoffs", { ...g.args, p_seeds: g.teams })).error?.code).toBe("42501");
    expect((await single.client.rpc("cancel_playoffs", g.args)).error?.code).toBe("42501");
    expect((await single.client.rpc("start_playoffs", {
      ...g.args, p_competition: single.competition, p_seeds: single.groups[0]!.teams,
    })).error?.code).toBe("42501");
    expect(must(await single.client.from("tournament_categories").select("playoff_seeds").eq("id", g.id))).toEqual([]);
    expect((await multi.client.from("tournament_categories").update({ playoff_seeds: g.teams }).eq("id", g.id)).error?.code).toBe("42501");
  });

  it("rechaza semillas de otra categoría y una licencia pendiente sin guardar cruces", async () => {
    const f = await fixture(2);
    const [a, b] = [f.groups[0]!, f.groups[1]!];
    await regular(f, a);
    await regular(f, b);
    expect((await f.client.rpc("start_playoffs", { ...a.args, p_seeds: [a.teams[0], b.teams[1]] })).error?.code).toBe("22023");
    expect(await state(a)).toEqual(empty);
    expect(await bracket(a)).toEqual([]);
    const unpaid = must(await f.client.rpc("draft_category", { p_org: f.org, p_competition: f.competition, p_name: "Borrador ficticio" }));
    expect((await f.client.rpc("start_playoffs", { ...a.args, p_category: unpaid, p_seeds: a.teams })).error?.hint).toBe("category_unpaid");
  });

  it("la fase regular pendiente de B no impide armar A y deshacer B conserva el cuadro de A", async () => {
    const f = await fixture(2);
    const [a, b] = [f.groups[0]!, f.groups[1]!];
    await regular(f, a);
    expect(must(await f.client.rpc("start_playoffs", { ...a.args, p_seeds: a.teams }))).toBe(1);
    const first = await bracket(a);
    expect(first).toMatchObject([{ category_id: a.id, playoff_slot: 2, home_team_id: a.teams[1], away_team_id: a.teams[2] }]);
    expect(await state(b)).toEqual(empty);
    expect(await bracket(b)).toEqual([]);
    expect((await f.client.from("matches").delete().eq("id", first[0]!.id)).error?.hint).toBe("playoff_started");
    expect((await f.client.from("matches").insert({
      organization_id: f.org, competition_id: f.competition, category_id: a.id, round: 3,
      home_team_id: a.teams[1], away_team_id: a.teams[2],
    })).error?.hint).toBe("playoff_started");
    expect((await f.client.rpc("start_playoffs", { ...b.args, p_seeds: b.teams })).error?.hint).toBe("regular_pending");
    await regular(f, b);
    expect(must(await f.client.rpc("start_playoffs", { ...b.args, p_seeds: b.teams }))).toBe(1);
    expect((await f.client.rpc("cancel_playoffs", b.args)).error).toBeNull();
    expect(await bracket(a)).toEqual(first);
    expect((await state(a)).playoff_seeds).toEqual(a.teams);
    expect(await bracket(b)).toEqual([]);
    expect(await state(b)).toEqual(empty);
    expect(await tournament(f)).toEqual(empty);
  });

  it("avanza, corrige, corona y anula sin mezclar posiciones idénticas de dos cuadros", async () => {
    const [a, b] = [multi.groups[0]!, multi.groups[1]!];
    for (const g of [a, b]) {
      await regular(multi, g);
      expect(must(await multi.client.rpc("start_playoffs", { ...g.args, p_seeds: g.teams }))).toBe(1);
      await approve(multi, (await bracket(g))[0]!.id);
      expect((await bracket(g))[1]).toMatchObject({ category_id: g.id, playoff_round: 2, playoff_slot: 1,
        home_team_id: g.teams[0], away_team_id: g.teams[1] });
    }
    const before = await bracket(b);
    expect((await multi.client.rpc("correct_match_result", { p_match: (await bracket(a))[0]!.id,
      p_home: 0, p_away: 1, p_administrative: false, p_reason: "Corrección ficticia" })).error).toBeNull();
    const final = (await bracket(a))[1]!;
    expect(final.away_team_id).toBe(a.teams[2]);
    expect(await bracket(b)).toEqual(before);
    await approve(multi, final.id);
    expect(await state(a)).toMatchObject({ champion_team_id: a.teams[0], finished_at: expect.any(String) });
    expect((await state(b)).champion_team_id).toBeNull();
    expect(await tournament(multi)).toEqual(empty);
    await approve(multi, before[1]!.id);
    const done = await state(b);
    expect(done).toMatchObject({ champion_team_id: b.teams[0], finished_at: expect.any(String) });
    expect(must(await anon().from("public_category_results").select("*").eq("competition_id", multi.competition))).toEqual([]);
    must(await svc.from("leagues").update({ is_public: true }).eq("id", multi.league).select("id").single());
    const rows = must(await anon().from("public_category_results").select("*").eq("competition_id", multi.competition));
    expect(rows).toHaveLength(2);
    for (const g of [a, b]) {
      const row = rows.find((r) => r.category_id === g.id);
      expect(row).toMatchObject({ playoff_seeds: g.teams, champion_team_id: g.teams[0] });
      expect(row?.match_ids.sort()).toEqual([...g.regular, ...(await bracket(g)).map((m) => m.id)].sort());
    }
    expect((await multi.client.rpc("void_match_result", { p_match: final.id, p_reason: "Anulación ficticia" })).error).toBeNull();
    expect(await state(a)).toEqual({ ...empty, playoff_seeds: a.teams });
    expect(await state(b)).toEqual(done);
    expect(await tournament(multi)).toEqual(empty);
  });

  it("al agregar una segunda categoría conserva la primera liguilla y deja abierto el torneo", async () => {
    const f = await fixture(1);
    const a = f.groups[0]!;
    await regular(f, a);
    const seeds = a.teams.slice(0, 2);
    expect(must(await f.client.rpc("start_playoffs", { ...a.args, p_seeds: seeds }))).toBe(1);
    expect((await tournament(f)).playoff_seeds).toEqual(seeds);
    const base = { p_org: f.org, p_competition: f.competition };
    const id = must(await f.client.rpc("draft_category", { ...base, p_name: "Segunda ficticia" }));
    must(await f.client.rpc("license_category", { ...base, p_category: id, p_expected_cents: 250000 }));
    expect(await tournament(f)).toEqual(empty);
    expect(must(await f.client.rpc("league_can_regenerate", { p_competition: f.competition, p_category: id }))).toBe(true);
    await approve(f, (await bracket(a))[0]!.id);
    expect((await state(a)).champion_team_id).toBe(seeds[0]);
    expect(await tournament(f)).toEqual(empty);
  });

  it("con categoría única mantiene las llamadas y el campeón del torneo anteriores", async () => {
    const g = single.groups[0]!;
    await regular(single, g);
    const args = { p_competition: single.competition, p_seeds: g.teams.slice(0, 2) };
    expect(must(await single.client.rpc("start_playoffs", args))).toBe(1);
    expect((await single.client.rpc("cancel_playoffs", { p_competition: single.competition })).error).toBeNull();
    expect(await state(g)).toEqual(empty);
    expect(await tournament(single)).toEqual(empty);
    expect(must(await single.client.rpc("start_playoffs", args))).toBe(1);
    const [final] = await bracket(g);
    expect(final?.category_id).toBe(g.id);
    await approve(single, final!.id);
    expect(await state(g)).toMatchObject({ playoff_seeds: args.p_seeds, champion_team_id: g.teams[0], finished_at: expect.any(String) });
    expect(await tournament(single)).toEqual(await state(g));
  });
});
