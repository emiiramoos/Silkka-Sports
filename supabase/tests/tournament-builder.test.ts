/** D-13. Dos organizaciones ficticias desechables, sin cobros ni fotos reales. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { anon, confirmedFixture, service } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

async function fixture() {
  const { client } = await confirmedFixture(`torneo.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Organización ficticia D13", p_slug: `d13-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const tournament = must(await client.rpc("create_tournament", {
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
  it("inicia en privado sin categorías y no deja ligas ni temporadas huérfanas al agotar el cupo", async () => {
    expect(a.league.is_public).toBe(false);
    expect(must(await a.client.rpc("tournament_terms", { p_org: a.org }))).toMatchObject([
      { category_price_cents: 250000, included_categories: 0, credential_price_cents: 5000, can_buy: true },
    ]);
    expect((await a.client.rpc("create_tournament", { p_org: a.org, p_name: "Otro ficticio", p_league_name: "Otra ficticia" })).error?.hint)
      .toBe("plan_limit_competitions");
    for (const table of ["leagues", "seasons", "competitions"]) {
      expect(must(await a.client.from(table).select("id").eq("organization_id", a.org))).toHaveLength(1);
    }
    expect(must(await a.client.from("tournament_categories").select("id").eq("organization_id", a.org))).toHaveLength(0);
  });

  it("rechaza liga, torneo y expedientes ajenos, duplicados, vacíos o con precio manipulado", async () => {
    expect((await a.client.rpc("create_tournament", { p_org: a.org, p_name: "Ajeno ficticio", p_league: b.league.id })).error?.code).toBe("42501");
    expect((await b.client.rpc("create_tournament", { p_org: a.org, p_name: "Ajeno ficticio", p_league: a.league.id })).error?.code).toBe("42501");
    expect(must(await b.client.rpc("tournament_terms", { p_org: a.org }))).toEqual([]);
    const other = must(await a.client.from("leagues").insert({ organization_id: a.org, name: "Otra ficticia", slug: "otra-ficticia" }).select("id").single());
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
    expect((await b.client.rpc("create_tournament", { p_org: b.org, p_name: "Copa ficticia", p_league: b.league.id })).error?.hint)
      .toBe("subscription_not_writable");
  });
});
