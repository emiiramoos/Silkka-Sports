/**
 * T-04 · Reprogramar y suspender partidos (migración 1800). Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
type Row = Record<string, unknown>;
const hour = 60 * 60 * 1000;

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
let venue: string;
let matches: string[];
const base = Date.now() + 10 * 24 * hour;

beforeAll(async () => {
  const host = await confirmedFixture(`reprograma.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  owner = host.client;
  org = must(await legacyOrganization(owner, {
    p_name: "Liga ficticia de calendario", p_slug: `reprograma-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-cal", is_public: false }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  const competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  venue = must(await svc.from("venues").insert({ organization_id: org, name: "Cancha Ficticia", fields_count: 2 }).select("id").single()).id as string;
  const teams = (must(await svc.from("teams").insert(["A", "B", "C", "D"].map((n) => ({ organization_id: org, league_id: league, name: `Club ${n} Ficticio` }))).select("id, name")) as Row[])
    .sort((a, b) => String(a.name).localeCompare(String(b.name))).map((t) => t.id as string);
  matches = (must(await svc.from("matches").insert([
    { organization_id: org, competition_id: competition, round: 1, home_team_id: teams[0], away_team_id: teams[1], venue_id: venue, field_number: 1, duration_minutes: 90, scheduled_at: new Date(base).toISOString() },
    { organization_id: org, competition_id: competition, round: 1, home_team_id: teams[2], away_team_id: teams[3], venue_id: venue, field_number: 2, duration_minutes: 90, scheduled_at: new Date(base).toISOString() },
    { organization_id: org, competition_id: competition, round: 2, home_team_id: teams[0], away_team_id: teams[2], scheduled_at: new Date(base + 7 * 24 * hour).toISOString() },
  ]).select("id, round, field_number")) as Row[])
    .sort((a, b) => (a.round as number) - (b.round as number) || Number(a.field_number ?? 9) - Number(b.field_number ?? 9)).map((m) => m.id as string);
});

const reschedule = (client: SupabaseClient, match: string, at: number, field: number | null = null, reason = "Lluvia ficticia", place: string | null = venue) =>
  client.rpc("reschedule_match", { p_match: match, p_scheduled_at: new Date(at).toISOString(), p_venue: place as string, p_field: field as number, p_reason: reason });

describe("reprogramar partidos", () => {
  it("cambia fecha, sede y cancha, y guarda el historial con motivo", async () => {
    const at = base + 3 * 24 * hour;
    expect((await reschedule(owner, matches[0]!, at, 2)).error).toBeNull();
    const match = must(await svc.from("matches").select("scheduled_at, field_number, status, result_note").eq("id", matches[0]!).single()) as Row;
    expect(new Date(match.scheduled_at as string).getTime()).toBe(at);
    expect(match).toMatchObject({ field_number: 2, status: "scheduled", result_note: "Lluvia ficticia" });
    const history = must(await owner.from("match_schedule_changes").select("previous_field, new_field, reason, previous_status").eq("match_id", matches[0]!)) as Row[];
    expect(history).toEqual([expect.objectContaining({ previous_field: 1, new_field: 2, reason: "Lluvia ficticia", previous_status: "scheduled" })]);
  });

  it("detecta choques de equipo y de cancha", async () => {
    const team = await reschedule(owner, matches[2]!, base + 3 * 24 * hour + 30 * 60 * 1000, null, "Choque ficticio", null);
    expect(team.error?.message).toMatch(/Un equipo ya juega a esa hora: Club A Ficticio vs Club B Ficticio/);
    const field = await reschedule(owner, matches[1]!, base + 3 * 24 * hour, 2);
    expect(field.error?.message).toMatch(/La cancha está ocupada/);
    expect((await reschedule(owner, matches[1]!, base + 3 * 24 * hour, 1)).error).toBeNull();
    expect((await reschedule(owner, matches[1]!, base, 3)).error?.message).toMatch(/2 cancha/);
  });

  it("un partido suspendido se reprograma y vuelve a quedar programado", async () => {
    expect((await owner.rpc("set_match_status", { p_match: matches[2]!, p_status: "suspended", p_reason: "Cancha inundada ficticia" })).error).toBeNull();
    expect((must(await svc.from("matches").select("status").eq("id", matches[2]!).single()) as Row).status).toBe("suspended");
    expect((await reschedule(owner, matches[2]!, base + 14 * 24 * hour, null, "Nueva fecha ficticia", null)).error).toBeNull();
    const row = must(await svc.from("matches").select("status, venue_id").eq("id", matches[2]!).single()) as Row;
    expect(row).toMatchObject({ status: "scheduled", venue_id: null });
    const history = must(await owner.from("match_schedule_changes").select("previous_status").eq("match_id", matches[2]!)) as Row[];
    expect(history[0]).toMatchObject({ previous_status: "suspended" });
  });

  it("rechaza partidos con resultado, motivos vacíos y usuarios sin permiso", async () => {
    expect((await reschedule(owner, matches[1]!, base, 1, "  ")).error?.message).toMatch(/motivo/);
    expect(must(await owner.rpc("submit_match_result", { p_match: matches[1]!, p_home: 2, p_away: 1 }))).toBe("submitted");
    expect((await reschedule(owner, matches[1]!, base, 1)).error?.message).toMatch(/Solo se reprograma/);

    const ref = await confirmedFixture(`reprograma.arbitro.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
    expect((await reschedule(ref.client, matches[0]!, base)).error?.code).toBe("42501");
    expect(must(await ref.client.from("match_schedule_changes").select("id").eq("organization_id", org))).toHaveLength(0);

    const outsider = await confirmedFixture(`reprograma.otro.${randomUUID()}@demo.silkka.test`);
    expect((await reschedule(outsider.client, matches[0]!, base)).error?.code).toBe("42501");
  });
});
