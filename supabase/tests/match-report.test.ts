/**
 * Resumen de partidos terminados (migración 2500). Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, ORG, confirmedFixture, email, service, signIn, tournamentDates } from "./env.ts";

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
let otherReferee: SupabaseClient;
let coach: SupabaseClient;
let player: SupabaseClient;
let outsider: SupabaseClient;
let match: string;
let home: string;
let away: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  const host = await confirmedFixture(`resumen.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  owner = host.client;
  org = must(await legacyOrganization(owner, {
    p_name: "Liga ficticia del resumen", p_slug: `resumen-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({
    organization_id: org, name: "Liga ficticia", slug: "liga-resumen", is_public: true, settings: { require_checkin: false },
  }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  const competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  [home, away] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Roble Ficticio" },
    { organization_id: org, league_id: league, name: "Club Lago Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string];
  for (const [key, team, first, number] of [["nueve", home, "Delantero", 9], ["cinco", away, "Medio", 5]] as const) {
    const athlete = must(await svc.from("athletes").insert({}).select("id").single()).id as string;
    ids[key] = must(await svc.from("players").insert({
      organization_id: org, athlete_id: athlete, team_id: team, first_name: first, last_name: "Ficticio", jersey_number: number, birthdate: "1995-01-01",
    }).select("id").single()).id as string;
  }

  const [ref, ref2, coachUser, playerUser] = await Promise.all([
    confirmedFixture(`arbitro.resumen.${randomUUID()}@demo.silkka.test`),
    confirmedFixture(`arbitro2.resumen.${randomUUID()}@demo.silkka.test`),
    confirmedFixture(`entrenador.resumen.${randomUUID()}@demo.silkka.test`),
    confirmedFixture(`jugador.resumen.${randomUUID()}@demo.silkka.test`),
  ]);
  referee = ref.client;
  otherReferee = ref2.client;
  coach = coachUser.client;
  player = playerUser.client;
  must(await svc.from("memberships").insert([
    { organization_id: org, user_id: ref.id, role: "referee" },
    { organization_id: org, user_id: ref2.id, role: "referee" },
    { organization_id: org, user_id: coachUser.id, role: "coach", team_id: away },
    { organization_id: org, user_id: playerUser.id, role: "player" },
  ]).select("id"));
  const [refereeId] = (must(await svc.from("referees").insert([
    { organization_id: org, user_id: ref.id, display_name: "Árbitro Ficticio Uno" },
    { organization_id: org, user_id: ref2.id, display_name: "Árbitro Ficticio Dos" },
  ]).select("id")) as Row[]).map((r) => r.id as string);

  match = must(await svc.from("matches").insert({
    organization_id: org, competition_id: competition, round: 3, home_team_id: home, away_team_id: away,
    referee_id: refereeId, scheduled_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), status: "in_progress",
  }).select("id").single()).id as string;
  const event = (type: string, team: string, player: string, minute: number, voided = false) => ({
    organization_id: org, match_id: match, team_id: team, player_id: player, type, minute, voided, client_event_id: randomUUID(),
  });
  must(await svc.from("match_events").insert([
    event("goal", home, ids.nueve!, 34),
    event("yellow_card", away, ids.cinco!, 12),
    event("goal", home, ids.nueve!, 8),
    event("goal", away, ids.cinco!, 50, true),
  ]).select("id"));
  must(await svc.from("match_checkins").insert([
    { organization_id: org, match_id: match, team_id: home, player_id: ids.nueve, client_checkin_id: randomUUID(), method: "qr", checked_in_at: new Date().toISOString(), review_status: "not_required" },
  ]).select("id"));
  must(await svc.from("matches").update({ status: "approved", home_score: 2, away_score: 0, approved_at: new Date().toISOString() }).eq("id", match).select("id"));
  outsider = await signIn(email("owner", ORG.valle));
});

describe("Resumen del partido", () => {
  it("el organizador ve marcador, goles en orden de minuto, tarjetas y registrados", async () => {
    const report = must(await owner.rpc("match_report", { p_match: match })) as Row;
    expect(report).toMatchObject({
      status: "approved", round: 3, home_score: 2, away_score: 0, competition: "Torneo ficticio", league: "Liga ficticia",
      referee: "Árbitro Ficticio Uno", home: { id: home, name: "Club Roble Ficticio" }, away: { id: away, name: "Club Lago Ficticio" },
    });
    const events = report.events as Row[];
    // El gol anulado no aparece; el orden es por minuto.
    expect(events.map((e) => [e.type, e.minute, e.player, e.number])).toEqual([
      ["goal", 8, "Delantero Ficticio", 9], ["yellow_card", 12, "Medio Ficticio", 5], ["goal", 34, "Delantero Ficticio", 9],
    ]);
    expect(report.lineups).toEqual([{ team_id: home, player: "Delantero Ficticio", number: 9, method: "qr", review: "not_required" }]);
  });

  it("lo ven el árbitro asignado y el entrenador de uno de los equipos", async () => {
    expect((await referee.rpc("match_report", { p_match: match })).data).toMatchObject({ id: match, home_score: 2 });
    expect((await coach.rpc("match_report", { p_match: match })).data).toMatchObject({ id: match });
  });

  it("no lo ven otro árbitro, un jugador ni otra organización", async () => {
    for (const client of [otherReferee, player, outsider]) {
      const { data, error } = await client.rpc("match_report", { p_match: match });
      expect(data).toBeNull();
      expect(error?.hint).toBe("match_not_found");
    }
  });
});
