/** D-13. Dos organizaciones ficticias desechables, sin cobros ni fotos reales. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { activatePro, anon, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
const term = { p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on };
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

async function fixture() {
  const { client } = await confirmedFixture(`torneo.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Organización ficticia D13", p_slug: `d13-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const tournament = must(await client.rpc("create_tournament", { ...term,
    p_org: org, p_name: "Apertura ficticia", p_league_name: "Liga ficticia",
  })) as string;
  const league = must(await client.from("leagues").select("id,is_public").eq("organization_id", org).single());
  const player = await register(org, league.id);
  return { org, client, tournament, league, player };
}

async function register(org: string, league: string) {
  const team = must(await svc.from("teams").insert({ organization_id: org, league_id: league, name: "Club ficticio" }).select("id").single());
  const athlete = must(await svc.from("athletes").insert({}).select("id").single());
  return must(await svc.from("players").insert({ organization_id: org, team_id: team.id, athlete_id: athlete.id,
    first_name: "Jugador", last_name: "Ficticio" }).select("id").single()).id as string;
}

let a: Awaited<ReturnType<typeof fixture>>;
let b: typeof a;
const category = (players: string[], name = "Libre ficticia") => ({
  p_org: a.org, p_competition: a.tournament, p_name: name, p_expected_cents: 250000, p_players: players,
});

beforeAll(async () => { [a, b] = await Promise.all([fixture(), fixture()]); });

describe("creador de torneos y categorías", () => {
  it("inicia en privado sin categorías y no deja ligas ni temporadas huérfanas al intentar duplicar liga", async () => {
    expect(a.league.is_public).toBe(false);
    expect(must(await a.client.rpc("tournament_terms", { p_org: a.org }))).toMatchObject([
      { category_price_cents: 250000, included_categories: 0, credential_price_cents: 5000, can_buy: true },
    ]);
    expect((await a.client.rpc("create_tournament", { ...term, p_org: a.org, p_name: "Otro ficticio", p_league_name: "Otra ficticia" })).error?.hint)
      .toBe("plan_limit_leagues");
    for (const table of ["leagues", "seasons", "competitions"]) {
      expect(must(await a.client.from(table).select("id").eq("organization_id", a.org))).toHaveLength(1);
    }
    expect(must(await a.client.from("tournament_categories").select("id").eq("organization_id", a.org))).toHaveLength(0);
  });

  it("rechaza liga, torneo y expedientes ajenos, duplicados, vacíos o con precio manipulado", async () => {
    expect((await a.client.rpc("create_tournament", { ...term, p_org: a.org, p_name: "Ajeno ficticio", p_league: b.league.id })).error?.code).toBe("42501");
    expect((await b.client.rpc("create_tournament", { ...term, p_org: a.org, p_name: "Ajeno ficticio", p_league: a.league.id })).error?.code).toBe("42501");
    expect(must(await b.client.rpc("tournament_terms", { p_org: a.org }))).toEqual([]);
    // Reproduce una organización con ligas anteriores al cambio de plan.
    must(await svc.from("subscriptions").update({ plan_id: "profesional" }).eq("organization_id", a.org).select("id"));
    const other = must(await a.client.from("leagues").insert({ organization_id: a.org, name: "Otra ficticia", slug: "otra-ficticia" }).select("id").single());
    must(await svc.from("subscriptions").update({ plan_id: "silkka_pro" }).eq("organization_id", a.org).select("id"));
    const wrongLeague = await register(a.org, other.id);
    for (const args of [category([]), category([a.player, a.player]), category([b.player]), category([wrongLeague]),
      { ...category([a.player]), p_expected_cents: 0 }]) {
      expect((await a.client.rpc("create_tournament_category", args)).error?.code).toBe("22023");
    }
    expect((await a.client.rpc("create_tournament_category", { ...category([a.player]), p_competition: b.tournament })).error?.code).toBe("42501");
    expect((await b.client.rpc("create_tournament_category", category([a.player]))).error?.code).toBe("42501");
  });

  it("Deporte puede cotizar, pero requiere Finanzas para simular la compra", async () => {
    const staff = await confirmedFixture(`deporte.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: a.org, user_id: staff.id,
      role: "league_admin", permissions: ["sports.manage"] }).select("id"));
    expect(must(await staff.client.rpc("tournament_terms", { p_org: a.org }))).toMatchObject([{ can_buy: false }]);
    expect((await staff.client.rpc("create_tournament_category", category([a.player]))).error?.code).toBe("42501");
  });

  it("guarda la tarifa una vez, protege las dos tablas y revierte otra asignación del mismo jugador", async () => {
    const id = must(await a.client.rpc("create_tournament_category", category([a.player])));
    expect(must(await a.client.from("tournament_categories").select("*").eq("id", id).single()))
      .toMatchObject({ price_cents: 250000, provider: "simulated", competition_id: a.tournament });
    expect((await a.client.rpc("create_tournament_category", category([a.player], "Segunda ficticia"))).error?.code).toBe("23505");
    const season = must(await svc.from("seasons").insert({ organization_id: a.org, league_id: a.league.id,
      name: "Temporada alternativa ficticia" }).select("id").single());
    expect((await a.client.from("competitions").update({ season_id: season.id }).eq("id", a.tournament)).error?.code).toBe("23514");
    for (const table of ["tournament_categories", "tournament_category_players"]) {
      expect(must(await a.client.from(table).select("*").eq("organization_id", a.org))).toHaveLength(1);
      expect(must(await b.client.from(table).select("*").eq("organization_id", a.org))).toHaveLength(0);
      expect((await anon().from(table).select("*")).error).not.toBeNull();
      expect((await a.client.from(table).delete().eq("organization_id", a.org)).error?.code).toBe("42501");
    }
  });

  it("la portada es privada y solo admite la ruta de su torneo", async () => {
    const path = `${a.org}/${a.tournament}/cover`;
    const bucket = "tournament-covers";
    const png = new Blob([new Uint8Array([137,80,78,71,13,10,26,10])], { type: "image/png" });
    expect(must(await svc.storage.getBucket(bucket)).public).toBe(false);
    expect((await a.client.storage.from(bucket).upload(path, png, { contentType: png.type, upsert: true })).error).toBeNull();
    expect((await a.client.storage.from(bucket).createSignedUrl(path, 60)).error).toBeNull();
    expect((await b.client.storage.from(bucket).createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await b.client.storage.from(bucket).upload(path, png, { upsert: true })).error).not.toBeNull();
    expect((await a.client.storage.from(bucket).upload(`${a.org}/${b.tournament}/cover`, png)).error).not.toBeNull();
  });

  it("impide crear categorías en un torneo terminado y respeta la suspensión", async () => {
    must(await b.client.rpc("finish_competition", { p_competition: b.tournament }));
    const args = { ...category([b.player]), p_org: b.org, p_competition: b.tournament };
    expect((await b.client.rpc("create_tournament_category", args)).error?.code).toBe("42501");
    expect((await svc.from("subscriptions").update({ status: "canceled" }).eq("organization_id", b.org)).error).toBeNull();
    expect((await b.client.rpc("create_tournament", { ...term, p_org: b.org, p_name: "Copa ficticia", p_league: b.league.id })).error?.hint)
      .toBe("subscription_not_writable");
  });
});

describe("Silkka Pro · licencias simuladas", () => {
  it("solo vende Silkka Pro, sin prueba, mensualidad ni límite de torneos", async () => {
    const { client, org, league } = await fixture();
    expect(must(await anon().from("plans").select("id,price_cents,trial_days,max_active_leagues,max_active_competitions")))
      .toEqual([{ id: "silkka_pro", price_cents: 0, trial_days: 0, max_active_leagues: 1, max_active_competitions: null }]);
    for (const plan of ["organizador", "profesional", "empresarial"]) {
      expect((await client.rpc("create_organization", { p_plan_id: plan, p_name: "Otro ficticio", p_slug: randomUUID() })).error?.code).toBe("P0002");
    }
    for (let i = 0; i < 12; i++) {
      must(await client.rpc("create_tournament", { ...term, p_org: org, p_name: "Copa ficticia " + i, p_league: league.id }));
    }
    expect((await client.rpc("purchase_extra_competition", { p_org: org })).error?.code).toBe("22023");
  });

  it("crea el equipo y lo inscribe de forma atómica, sin acceso entre organizaciones", async () => {
    const { client, org, league, tournament } = await fixture();
    const base = { p_org: org, p_competition: tournament };
    const category = must(await client.rpc("draft_category", { ...base, p_name: "Categoría ficticia" }));
    const key = { ...base, p_category: category };
    const args = { ...key, p_league: league.id, p_name: "Club nuevo ficticio", p_short_name: "CNF", p_color: "#1559A7" };
    expect((await client.rpc("create_category_team", args)).error?.hint).toBe("category_unpaid");
    expect(must(await client.from("teams").select("id").eq("organization_id", org).eq("name", args.p_name))).toEqual([]);
    must(await client.rpc("license_category", { ...key, p_expected_cents: 250000 }));
    expect((await a.client.rpc("create_category_team", args)).error).toBeTruthy();
    expect((await client.rpc("create_category_team", { ...args, p_league: a.league.id })).error).toBeTruthy();
    const id = must(await client.rpc("create_category_team", args));
    expect(must(await client.from("teams").select("name,short_name,primary_color").eq("id", id).single()))
      .toEqual({ name: args.p_name, short_name: "CNF", primary_color: "#1559A7" });
    expect(must(await client.from("tournament_category_teams").select("team_id").eq("category_id", category)))
      .toEqual([{ team_id: id }]);
  });

  it("aísla las licencias, serializa el pago y bloquea inscripciones y partidos sin licencia", async () => {
    const { client, org, tournament, league } = await fixture();
    const base = { p_org: org, p_competition: tournament };
    const category = must(await client.rpc("draft_category", { ...base, p_name: "Juvenil ficticia" }));
    const key = { ...base, p_category: category };
    const second = must(await svc.from("teams").insert({ organization_id: org, league_id: league.id, name: "Otro club ficticio" }).select("id").single());
    const teams = must(await client.from("teams").select("id").eq("league_id", league.id)).map((t) => t.id);
    const args = { ...key, p_teams: teams };
    const match = { organization_id: org, competition_id: tournament, round: 1, home_team_id: teams[0], away_team_id: teams[1] };
    const pay = { ...key, p_expected_cents: 250000 };
    expect((await a.client.rpc("license_category", pay)).error?.code).toBe("42501");
    expect((await client.rpc("license_category", { ...pay, p_expected_cents: 1 })).error?.code).toBe("22023");
    expect((await client.rpc("enroll_category_teams", args)).error?.hint).toBe("category_unpaid");
    expect((await client.from("matches").insert(match)).error?.hint).toBe("category_unpaid");
    const link = { organization_id: org, competition_id: tournament, team_id: second.id, category_id: category };
    expect((await client.from("tournament_category_teams").insert(link)).error?.code).toBe("42501");
    expect((await svc.from("tournament_category_teams").insert(link)).error?.hint).toBe("category_unpaid");
    expect((await client.from("tournament_categories").update({ paid_at: new Date().toISOString() }).eq("id", category)).error?.code).toBe("42501");
    const results = await Promise.all([client.rpc("license_category", pay), client.rpc("license_category", pay)]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const foreign = must(await svc.from("players").select("team_id").eq("id", a.player).single());
    expect((await client.rpc("enroll_category_teams", { ...args, p_teams: [foreign.team_id] })).error?.code).toBe("22023");
    expect((await a.client.rpc("enroll_category_teams", args)).error?.code).toBe("42501");
    const other = must(await client.rpc("create_tournament", { ...term, p_org: org, p_name: "Otra copa", p_league: league.id }));
    expect((await client.rpc("enroll_category_teams", { ...args, p_competition: other })).error?.hint).toBe("category_unpaid");
    expect(must(await client.rpc("enroll_category_teams", args))).toBe(2);
    expect((await client.from("matches").insert(match)).error).toBeNull();
    expect((await client.from("matches").insert({ ...match, competition_id: other })).error?.hint).toBe("category_unpaid");
    for (const [actor, count] of [[client, 2], [a.client, 0]] as const) {
      expect(must(await actor.from("tournament_category_teams").select("*").eq("organization_id", org))).toHaveLength(count);
    }
    expect((await anon().from("tournament_category_teams").select("*")).error).not.toBeNull();
  });
});
