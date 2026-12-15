/**
 * Cierre de temporada (migración 2000): asignar árbitro, liguilla, penales y
 * campeón. Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG, confirmedFixture, email, playClock, service, signIn, tournamentDates } from "./env.ts";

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

let org: string;
let owner: SupabaseClient;
let referee: SupabaseClient;
let outsider: SupabaseClient;
let league: string;
let season: string;
let refereeId: string;
let teams: string[];

async function newCompetition(name: string) {
  return must(await svc.from("competitions").insert({ ...tournamentDates,
    organization_id: org, season_id: season, name, rules: { match_duration_minutes: 70, result_approval: "required" },
  }).select("id").single()).id as string;
}

/** Fase regular jugada y aprobada: todos contra todos con marcadores fijos. */
async function playRegular(competition: string, ids: string[]) {
  const rows: Row[] = [];
  let round = 1;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    rows.push({ organization_id: org, competition_id: competition, round: round++, home_team_id: ids[i], away_team_id: ids[j],
      scheduled_at: new Date(Date.now() - round * 3_600_000).toISOString() });
  }
  const matches = must(await svc.from("matches").insert(rows).select("id, home_team_id, away_team_id")) as Row[];
  for (const m of matches) {
    // El mejor sembrado (índice menor) gana siempre 2-0.
    expect((await approve(m.id, 2, 0)).error).toBeNull();
  }
}

const playoffMatches = async (competition: string) =>
  must(await svc.from("matches").select("id, playoff_round, playoff_slot, home_team_id, away_team_id, status")
    .eq("competition_id", competition).not("playoff_round", "is", null).order("playoff_round").order("playoff_slot")) as Row[];
const competitionRow = async (competition: string) =>
  must(await svc.from("competitions").select("playoff_seeds, champion_team_id, finished_at").eq("id", competition).single()) as Row;
/** Resultado oficial por el flujo normal (acta + aprobación) o por corrección si ya tenía resultado. */
async function approve(id: unknown, home: number, away: number) {
  const { status } = must(await svc.from("matches").select("status").eq("id", id as string).single()) as Row;
  if (status === "scheduled" || status === "in_progress") {
    const submitted = await owner.rpc("submit_match_result", { p_match: id, p_home: home, p_away: away });
    if (submitted.error) return submitted;
    return owner.rpc("approve_match_result", { p_match: id });
  }
  return owner.rpc("correct_match_result", { p_match: id, p_home: home, p_away: away, p_administrative: false, p_reason: "Resultado ficticio" });
}

beforeAll(async () => {
  const host = await confirmedFixture(`temporada.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  owner = host.client;
  org = must(await owner.rpc("create_organization", {
    p_name: "Liga ficticia de temporada", p_slug: `temporada-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro",
  })) as string;
  // Varios torneos a la vez: plan Elite (10 en curso).
  must(await svc.from("subscriptions").update({ plan_id: "empresarial", status: "active" }).eq("organization_id", org).select("organization_id"));
  league = must(await svc.from("leagues").insert({
    organization_id: org, name: "Liga ficticia", slug: "liga-temporada", is_public: true, settings: { require_checkin: false },
  }).select("id").single()).id as string;
  season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  teams = (must(await svc.from("teams").insert(["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"].map((n) => ({
    organization_id: org, league_id: league, name: `Club ${n} Ficticio`,
  }))).select("id, name").order("name")) as Row[]).map((t) => t.id as string);
  const ref = await confirmedFixture(`arbitro.temporada.${randomUUID()}@demo.silkka.test`);
  referee = ref.client;
  must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
  refereeId = must(await svc.from("referees").insert({ organization_id: org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
  outsider = await signIn(email("owner", ORG.valle));
});

describe("Asignación de árbitro", () => {
  it("el organizador asigna y quita; otra organización no puede; el árbitro ve su partido", async () => {
    const competition = await newCompetition("Torneo árbitro");
    const match = must(await svc.from("matches").insert({
      organization_id: org, competition_id: competition, round: 1, home_team_id: teams[0], away_team_id: teams[1],
      scheduled_at: new Date(Date.now() - 7_200_000).toISOString(),
    }).select("id").single()).id as string;
    const list = must(await owner.rpc("org_referees", { p_org: org })) as Row[];
    expect(list.map((r) => r.id)).toContain(refereeId);
    expect((await outsider.rpc("org_referees", { p_org: org })).error?.code).toBe("42501");
    expect((await outsider.rpc("assign_match_referee", { p_match: match, p_referee: refereeId })).error?.code).toBe("42501");
    expect((await owner.rpc("assign_match_referee", { p_match: match, p_referee: refereeId })).error).toBeNull();
    expect((await referee.from("matches").select("id").eq("id", match)).data).toHaveLength(1);
    // Un árbitro de otra organización no se asigna aquí.
    const foreign = must(await svc.from("referees").select("id").neq("organization_id", org).limit(1).single()).id;
    expect((await owner.rpc("assign_match_referee", { p_match: match, p_referee: foreign })).error?.code).toBe("22023");
    // Ya iniciado, el árbitro no cambia.
    await playClock(referee, match, "first_half");
    expect((await owner.rpc("assign_match_referee", { p_match: match, p_referee: null })).error?.message).toMatch(/no ha empezado/);
  });
});

describe("Liguilla", () => {
  it("no se arma con partidos regulares pendientes ni con equipos ajenos", async () => {
    const competition = await newCompetition("Torneo pendiente");
    must(await svc.from("matches").insert({ organization_id: org, competition_id: competition, round: 1,
      home_team_id: teams[0], away_team_id: teams[1] }).select("id"));
    const pending = await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: teams.slice(0, 2) });
    expect(pending.error?.message).toMatch(/Faltan 1 partido/);
    expect((await outsider.rpc("start_playoffs", { p_competition: competition, p_seeds: teams.slice(0, 2) })).error?.code).toBe("42501");
  });

  it("4 clasificados: semifinales 1v4 y 2v3, final automática y campeón", async () => {
    const competition = await newCompetition("Torneo Apertura ficticio");
    await playRegular(competition, teams.slice(0, 5));
    // Equipo que no jugó el torneo: rechazado.
    expect((await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: [teams[0], teams[5]] })).error?.code).toBe("22023");
    // Escritura directa de la liguilla: rechazada.
    expect((await owner.from("competitions").update({ playoff_seeds: teams.slice(0, 2) }).eq("id", competition)).error?.code).toBe("42501");

    const seeds = teams.slice(0, 4);
    expect(must(await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: seeds }))).toBe(2);
    let bracket = await playoffMatches(competition);
    expect(bracket.map((m) => [m.playoff_round, m.playoff_slot, m.home_team_id, m.away_team_id])).toEqual([
      [1, 1, seeds[0], seeds[3]],
      [1, 2, seeds[1], seeds[2]],
    ]);
    expect((await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: seeds })).error?.message).toMatch(/ya está armada/);

    // Semifinal 1: gana el 4.º. Semifinal 2: empate, se define por penales.
    expect((await approve(bracket[0]!.id, 0, 1)).error).toBeNull();
    const tie = await approve(bracket[1]!.id, 1, 1);
    expect(tie.error?.message).toMatch(/penales/);
    expect((await owner.rpc("set_match_shootout", { p_match: bracket[1]!.id, p_home: 4, p_away: 4 })).error?.code).toBe("22023");
    expect((await owner.rpc("set_match_shootout", { p_match: bracket[1]!.id, p_home: 3, p_away: 5 })).error).toBeNull();
    expect((await owner.rpc("approve_match_result", { p_match: bracket[1]!.id })).error).toBeNull();

    bracket = await playoffMatches(competition);
    const final = bracket.find((m) => m.playoff_round === 2)!;
    expect([final.home_team_id, final.away_team_id]).toEqual([seeds[3], seeds[2]]);
    expect((await competitionRow(competition)).champion_team_id).toBeNull();

    // Corregir una semifinal con la final sin jugar rehace la final.
    expect((await approve(bracket[0]!.id, 3, 0)).error).toBeNull();
    bracket = await playoffMatches(competition);
    const redone = bracket.find((m) => m.playoff_round === 2)!;
    expect(redone.id).not.toBe(final.id);
    expect([redone.home_team_id, redone.away_team_id]).toEqual([seeds[0], seeds[2]]);

    expect((await approve(redone.id, 2, 1)).error).toBeNull();
    const done = await competitionRow(competition);
    expect(done.champion_team_id).toBe(seeds[0]);
    expect(done.finished_at).not.toBeNull();

    // Con la final jugada, la semifinal ya no cambia de ganador.
    expect((await approve(bracket[0]!.id, 0, 2)).error?.message).toMatch(/siguiente ronda/);
    // Ni se deshace la liguilla.
    expect((await owner.rpc("cancel_playoffs", { p_competition: competition })).error?.message).toMatch(/ya empezó/);
    // Anular la final quita el campeón.
    expect((await owner.rpc("void_match_result", { p_match: redone.id, p_reason: "Error de captura ficticio" })).error).toBeNull();
    expect((await competitionRow(competition)).champion_team_id).toBeNull();

    // El portal ve la liguilla y los penales oficiales.
    const pub = must(await svc.from("public_matches").select("playoff_round, shootout_home, shootout_away")
      .eq("competition_id", competition).eq("playoff_round", 1).eq("playoff_slot", 2).single()) as Row;
    expect(pub).toMatchObject({ playoff_round: 1, shootout_home: 3, shootout_away: 5 });
  });

  it("3 clasificados: el primero descansa y espera en la final; se puede deshacer antes de jugar", async () => {
    const competition = await newCompetition("Torneo Clausura ficticio");
    await playRegular(competition, teams.slice(0, 4));
    const seeds = teams.slice(0, 3);
    expect(must(await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: seeds }))).toBe(1);
    let bracket = await playoffMatches(competition);
    expect(bracket.map((m) => [m.playoff_round, m.playoff_slot, m.home_team_id, m.away_team_id])).toEqual([[1, 2, seeds[1], seeds[2]]]);
    expect((await owner.rpc("cancel_playoffs", { p_competition: competition })).error).toBeNull();
    expect(await playoffMatches(competition)).toHaveLength(0);
    expect((await competitionRow(competition)).playoff_seeds).toBeNull();

    expect(must(await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: seeds }))).toBe(1);
    bracket = await playoffMatches(competition);
    expect((await approve(bracket[0]!.id, 0, 1)).error).toBeNull();
    bracket = await playoffMatches(competition);
    expect(bracket.find((m) => m.playoff_round === 2)).toMatchObject({ home_team_id: seeds[0], away_team_id: seeds[2] });
  });

  it("el árbitro asignado captura penales de un empate antes de enviar el acta", async () => {
    const competition = await newCompetition("Torneo penales ficticio");
    await playRegular(competition, teams.slice(0, 2));
    expect(must(await owner.rpc("start_playoffs", { p_competition: competition, p_seeds: teams.slice(0, 2) }))).toBe(1);
    const [final] = await playoffMatches(competition);
    expect((await owner.rpc("assign_match_referee", { p_match: final!.id, p_referee: refereeId })).error).toBeNull();
    await playClock(referee, final!.id as string, "finished");
    expect((await referee.rpc("set_match_shootout", { p_match: final!.id, p_home: 5, p_away: 4 })).error).toBeNull();
    expect((await referee.rpc("submit_match_result", { p_match: final!.id, p_home: 0, p_away: 0 })).error).toBeNull();
    expect((await owner.rpc("approve_match_result", { p_match: final!.id })).error).toBeNull();
    expect((await competitionRow(competition)).champion_team_id).toBe(teams[0]);
    // En fase regular no hay penales.
    const regular = must(await svc.from("matches").select("id").eq("competition_id", competition).is("playoff_round", null).limit(1).single()).id;
    expect((await owner.rpc("set_match_shootout", { p_match: regular, p_home: 5, p_away: 4 })).error?.message).toMatch(/Solo los partidos de liguilla/);
  });
});
