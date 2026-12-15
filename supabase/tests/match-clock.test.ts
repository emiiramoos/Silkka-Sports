/**
 * Reloj del partido, tiempo de juego y quitar eventos (migración 1900). Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, ORG, confirmedFixture, email, playClock, service, signIn, tournamentDates } from "./env.ts";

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
let competition: string;
let home: string;
let away: string;
let scorer: string;
let refereeId: string;

async function newMatch(round: number) {
  return must(await svc.from("matches").insert({
    organization_id: org, competition_id: competition, round, home_team_id: home, away_team_id: away,
    referee_id: refereeId, scheduled_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  }).select("id").single()).id as string;
}
const goal = (match: string, id = randomUUID()) => ({
  organization_id: org, match_id: match, team_id: home, player_id: scorer, type: "goal" as const, minute: 12, client_event_id: id,
});
const clockOf = async (match: string) => must(await svc.from("matches").select("status, clock").eq("id", match).single()) as Row;

beforeAll(async () => {
  const host = await confirmedFixture(`reloj.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  owner = host.client;
  org = must(await legacyOrganization(owner, {
    p_name: "Liga ficticia del reloj", p_slug: `reloj-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  league = must(await svc.from("leagues").insert({
    organization_id: org, name: "Liga ficticia", slug: "liga-reloj", is_public: true, settings: { require_checkin: false },
  }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  [home, away] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Cima Ficticio" },
    { organization_id: org, league_id: league, name: "Club Brisa Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string];
  const athlete = must(await svc.from("athletes").insert({}).select("id").single()).id as string;
  scorer = must(await svc.from("players").insert({ organization_id: org, athlete_id: athlete, team_id: home, first_name: "Jugador", last_name: "Ficticio", jersey_number: 9 }).select("id").single()).id as string;
  const ref = await confirmedFixture(`arbitro.reloj.${randomUUID()}@demo.silkka.test`);
  referee = ref.client;
  must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
  refereeId = must(await svc.from("referees").insert({ organization_id: org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
  outsider = await signIn(email("arbitro", ORG.valle));
});

describe("Reloj del partido", () => {
  it("sin iniciar no se registran goles; al iniciar el partido queda en juego", async () => {
    const match = await newMatch(1);
    const early = await referee.from("match_events").insert(goal(match));
    expect(early.error).not.toBeNull();
    await playClock(referee, match, "first_half");
    expect(await clockOf(match)).toMatchObject({ status: "in_progress", clock: { phase: "first_half", half_minutes: 30 } });
    expect((await referee.from("match_events").insert(goal(match))).error).toBeNull();
    // Un árbitro ajeno no toca el reloj.
    expect((await outsider.rpc("referee_set_clock", { p_match: match, p_clock: { phase: "finished" } })).error?.code).toBe("42501");
  });

  it("nadie inicia un partido antes de su hora programada; ya en su hora lo inicia el árbitro", async () => {
    const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
    const startClock = (start: string) => ({ phase: "first_half", half_minutes: 30, first_start: start });
    const match = await newMatch(20);
    // Partido del viernes: hoy no se puede iniciar, ni por el árbitro ni por el organizador.
    must(await svc.from("matches").update({ scheduled_at: minutes(3 * 24 * 60) }).eq("id", match).select("id"));
    const early = await referee.rpc("referee_set_clock", { p_match: match, p_clock: startClock(minutes(0)) });
    expect(early.error?.hint).toBe("match_too_early");
    expect(early.error?.message).toContain("Todavía no es la hora del partido");
    expect((await owner.rpc("set_match_status", { p_match: match, p_status: "in_progress", p_reason: "Inicio ficticio" })).error?.hint)
      .toBe("match_too_early");
    expect(await clockOf(match)).toMatchObject({ status: "scheduled", clock: null });
    // Sin fecha y hora tampoco.
    must(await svc.from("matches").update({ scheduled_at: null }).eq("id", match).select("id"));
    expect((await referee.rpc("referee_set_clock", { p_match: match, p_clock: startClock(minutes(0)) })).error?.hint).toBe("match_not_scheduled");
    // Ya es la hora, pero el reloj (iniciado sin señal) marca un inicio previo a la hora programada.
    must(await svc.from("matches").update({ scheduled_at: minutes(-10) }).eq("id", match).select("id"));
    expect((await referee.rpc("referee_set_clock", { p_match: match, p_clock: startClock(minutes(-20)) })).error?.hint).toBe("match_too_early");
    // En su hora: el árbitro lo inicia (nunca es automático).
    expect(await clockOf(match)).toMatchObject({ status: "scheduled" });
    expect((await referee.rpc("referee_set_clock", { p_match: match, p_clock: startClock(minutes(-9)) })).error).toBeNull();
    expect(await clockOf(match)).toMatchObject({ status: "in_progress", clock: { phase: "first_half" } });
  });

  it("el reloj no retrocede de fase y rechaza datos imposibles", async () => {
    const match = await newMatch(2);
    await playClock(referee, match, "second_half");
    const stale = must(await referee.rpc("referee_set_clock", { p_match: match, p_clock: {
      phase: "first_half", half_minutes: 30, first_start: new Date().toISOString(),
    } })) as Row;
    expect(stale.phase).toBe("second_half");
    const bad = [
      { phase: "penales", half_minutes: 30, first_start: new Date().toISOString() },
      { phase: "first_half", half_minutes: 30, first_start: new Date(Date.now() + 3600_000).toISOString() },
      { phase: "halftime", half_minutes: 30, first_start: new Date().toISOString() },
      { phase: "first_half", half_minutes: 30, first_start: new Date().toISOString(), first_added: 40 },
      { phase: "first_half", half_minutes: 200, first_start: new Date().toISOString() },
    ];
    for (const clock of bad) expect((await referee.rpc("referee_set_clock", { p_match: match, p_clock: clock })).error?.code).toBe("22023");
  });

  it("el acta del árbitro exige el partido finalizado", async () => {
    const match = await newMatch(3);
    expect((await referee.rpc("submit_match_result", { p_match: match, p_home: 0, p_away: 0 })).error?.message).toMatch(/Finaliza el partido/);
    await playClock(referee, match, "second_half");
    expect((await referee.rpc("submit_match_result", { p_match: match, p_home: 1, p_away: 0 })).error?.message).toMatch(/Finaliza el partido/);
    await playClock(referee, match, "finished");
    expect(must(await referee.rpc("submit_match_result", { p_match: match, p_home: 1, p_away: 0 }))).toBe("submitted");
    // Ya enviada, el reloj no se mueve.
    expect((await referee.rpc("referee_set_clock", { p_match: match, p_clock: (await clockOf(match)).clock })).error?.code).toBe("P0001");
  });

  it("devolver a programado o suspender borra el reloj", async () => {
    const match = await newMatch(4);
    await playClock(referee, match, "halftime");
    expect((await owner.rpc("set_match_status", { p_match: match, p_status: "suspended", p_reason: "Lluvia ficticia" })).error).toBeNull();
    expect(await clockOf(match)).toMatchObject({ status: "suspended", clock: null });
  });
});

describe("Quitar goles o tarjetas", () => {
  it("el árbitro anula un gol sin borrarlo; un ajeno no puede y tras el acta ya no se toca", async () => {
    const match = await newMatch(5);
    await playClock(referee, match, "first_half");
    const [kept, removed] = [randomUUID(), randomUUID()];
    expect((await referee.from("match_events").insert([goal(match, kept), goal(match, removed)])).error).toBeNull();
    expect((await outsider.rpc("void_match_events", { p_match: match, p_events: [removed] })).error?.code).toBe("42501");
    expect(must(await referee.rpc("void_match_events", { p_match: match, p_events: [removed] }))).toBe(1);
    // Reenviar la misma anulación (sin señal) no cambia nada.
    expect(must(await referee.rpc("void_match_events", { p_match: match, p_events: [removed] }))).toBe(0);
    const rows = must(await svc.from("match_events").select("client_event_id, voided").eq("match_id", match)) as Row[];
    expect(rows.find((r) => r.client_event_id === removed)?.voided).toBe(true);
    expect(rows.find((r) => r.client_event_id === kept)?.voided).toBe(false);

    expect((await referee.rpc("void_match_events", { p_match: match, p_events: [] })).error?.code).toBe("22023");
    await playClock(referee, match, "finished");
    must(await referee.rpc("submit_match_result", { p_match: match, p_home: 1, p_away: 0 }));
    expect((await referee.rpc("void_match_events", { p_match: match, p_events: [kept] })).error?.code).toBe("P0001");
  });
});

describe("Tiempo de juego por liga y torneo", () => {
  it("60 minutos por omisión; la liga y el torneo lo cambian; ajenos no lo leen", async () => {
    const match = await newMatch(6);
    expect(must(await referee.rpc("match_play_minutes", { p_match: match }))).toBe(60);
    must(await svc.from("leagues").update({ settings: { require_checkin: false, play_minutes: 90 } }).eq("id", league).select("id"));
    expect(must(await owner.rpc("match_play_minutes", { p_match: match }))).toBe(90);
    must(await svc.from("competitions").update({ rules: { play_minutes: 50 } }).eq("id", competition).select("id"));
    expect(must(await referee.rpc("match_play_minutes", { p_match: match }))).toBe(50);
    expect((await outsider.rpc("match_play_minutes", { p_match: match })).error?.code).toBe("42501");
  });
});
