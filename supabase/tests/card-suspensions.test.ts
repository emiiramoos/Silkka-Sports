/**
 * Suspensiones automáticas por tarjetas (migración 1700). Solo datos ficticios.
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

interface Sandbox {
  org: string; owner: SupabaseClient; competition: string; home: string; away: string;
  red: string; double: string; yellow: string; rival: string; matches: string[];
}

const hour = 60 * 60 * 1000;

async function sandbox(): Promise<Sandbox> {
  const host = await confirmedFixture(`tarjetas.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  const org = must(await legacyOrganization(host.client, {
    p_name: "Liga ficticia de tarjetas", p_slug: `tarjetas-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-tarjetas", is_public: false }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  const competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  const [home, away] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Cima Ficticio" },
    { organization_id: org, league_id: league, name: "Club Brisa Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string];
  const [red, double, yellow, rival] = (must(await svc.from("players").insert([
    { organization_id: org, team_id: home, first_name: "Rojo", last_name: "Ficticio", jersey_number: 4 },
    { organization_id: org, team_id: home, first_name: "Doble", last_name: "Ficticio", jersey_number: 5 },
    { organization_id: org, team_id: home, first_name: "Amarillo", last_name: "Ficticio", jersey_number: 6 },
    { organization_id: org, team_id: away, first_name: "Rival", last_name: "Ficticio", jersey_number: 9 },
  ]).select("id")) as Row[]).map((p) => p.id as string) as [string, string, string, string];
  const base = Date.now() - 30 * 24 * hour;
  const matches = (must(await svc.from("matches").insert([1, 2, 3].map((round) => ({
    organization_id: org, competition_id: competition, round, home_team_id: round === 2 ? away : home,
    away_team_id: round === 2 ? home : away, scheduled_at: new Date(base + round * 7 * 24 * hour).toISOString(),
  }))).select("id, round")) as Row[]).sort((a, b) => (a.round as number) - (b.round as number)).map((m) => m.id as string);
  return { org, owner: host.client, competition, home, away, red, double, yellow, rival, matches };
}

async function cards(s: Sandbox, match: string, items: [string, "yellow_card" | "red_card"][]) {
  must(await svc.from("match_events").insert(items.map(([player, type]) => ({
    organization_id: s.org, match_id: match, client_event_id: randomUUID(), type, player_id: player,
    team_id: player === s.rival ? s.away : s.home, minute: 30,
  }))).select("id"));
}

async function approve(s: Sandbox, match: string) {
  expect(must(await s.owner.rpc("submit_match_result", { p_match: match, p_home: 1, p_away: 0 }))).toBe("submitted");
  expect((await s.owner.rpc("approve_match_result", { p_match: match })).error).toBeNull();
}

type Sanction = { player_id: string; reason: string; source: string; remaining: number; served: number; id: string };
const active = async (s: Sandbox) => must(await s.owner.rpc("org_sanctions", { p_org: s.org })) as Sanction[];
const all = async (s: Sandbox) => must(await s.owner.rpc("org_sanctions", { p_org: s.org, p_include_finished: true })) as Sanction[];

let s: Sandbox;
beforeAll(async () => {
  s = await sandbox();
  expect((await s.owner.rpc("set_discipline_rules", { p_competition: s.competition, p_red: 2, p_double: 1, p_every: 2, p_yellow: 1 })).error).toBeNull();
});

describe("suspensiones automáticas", () => {
  it("roja directa y doble amarilla generan suspensión al aprobar el acta; una amarilla sola no", async () => {
    await cards(s, s.matches[0]!, [[s.red, "red_card"], [s.double, "yellow_card"], [s.double, "yellow_card"], [s.yellow, "yellow_card"]]);
    expect(await active(s)).toHaveLength(0);
    await approve(s, s.matches[0]!);
    const list = await active(s);
    expect(list).toEqual(expect.arrayContaining([
      expect.objectContaining({ player_id: s.red, source: "red_card", reason: "Tarjeta roja", remaining: 2 }),
      expect.objectContaining({ player_id: s.double, source: "double_yellow", remaining: 1 }),
    ]));
    expect(list.some((row) => row.player_id === s.yellow)).toBe(false);
  });

  it("cumple la suspensión con los partidos aprobados del equipo y acumula amarillas", async () => {
    await cards(s, s.matches[1]!, [[s.yellow, "yellow_card"]]);
    await approve(s, s.matches[1]!);
    const list = await active(s);
    expect(list.find((row) => row.player_id === s.red)).toMatchObject({ served: 1, remaining: 1 });
    expect(list.some((row) => row.player_id === s.double)).toBe(false);
    expect(list.find((row) => row.player_id === s.yellow)).toMatchObject({ source: "yellow_accumulation", reason: "Acumulación de 2 amarillas", remaining: 1 });
    // La doble amarilla no cuenta para la acumulación.
    expect((await all(s)).filter((row) => row.player_id === s.double && row.source === "yellow_accumulation")).toHaveLength(0);
  });

  it("anular un resultado retira sus sanciones automáticas; anular una sanción no la recrea", async () => {
    expect((await s.owner.rpc("void_match_result", { p_match: s.matches[1]!, p_reason: "Acta ficticia mal capturada" })).error).toBeNull();
    let list = await active(s);
    expect(list.some((row) => row.player_id === s.yellow)).toBe(false);
    expect(list.find((row) => row.player_id === s.red)).toMatchObject({ remaining: 2 });

    const redSanction = list.find((row) => row.player_id === s.red)!;
    expect((await s.owner.rpc("cancel_sanction", { p_sanction: redSanction.id })).error).toBeNull();
    list = await active(s);
    expect(list.some((row) => row.player_id === s.red)).toBe(false);
    expect((await all(s)).find((row) => row.id === redSanction.id)).toBeTruthy();
  });

  it("permite sanciones manuales y protege el acceso", async () => {
    const id = must(await s.owner.rpc("add_sanction", { p_org: s.org, p_player: s.rival, p_matches: 3, p_reason: "Conducta antideportiva ficticia" }));
    expect(id).toBeTruthy();
    expect((await active(s)).find((row) => row.player_id === s.rival)).toMatchObject({ source: "manual", remaining: 3 });
    expect((await s.owner.rpc("add_sanction", { p_org: s.org, p_player: s.rival, p_matches: 0, p_reason: "Cero" })).error?.message).toMatch(/1 a 50/);

    const ref = await confirmedFixture(`tarjetas.arbitro.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: ref.id, role: "referee" }).select("id"));
    expect((await ref.client.rpc("org_sanctions", { p_org: s.org })).error?.code).toBe("42501");
    expect((await ref.client.rpc("add_sanction", { p_org: s.org, p_player: s.rival, p_matches: 1, p_reason: "Intento ficticio" })).error?.code).toBe("42501");
    expect((await ref.client.rpc("cancel_sanction", { p_sanction: id as string })).error?.code).toBe("42501");
    expect((await ref.client.rpc("set_discipline_rules", { p_competition: s.competition, p_red: 0, p_double: 0, p_every: 0, p_yellow: 0 })).error?.code).toBe("42501");

    const rules = must(await s.owner.rpc("discipline_rules", { p_org: s.org })) as Row[];
    expect(rules[0]).toMatchObject({ red_card_matches: 2, double_yellow_matches: 1, yellow_cards_for_suspension: 2, yellow_suspension_matches: 1 });
  });

  it("el jugador suspendido queda marcado en la plantilla del árbitro", async () => {
    const ref = await confirmedFixture(`tarjetas.arbitro3.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: ref.id, role: "referee" }).select("id"));
    const referee = must(await svc.from("referees").insert({ organization_id: s.org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
    must(await svc.from("matches").update({ referee_id: referee, scheduled_at: new Date(Date.now() + hour).toISOString() }).eq("id", s.matches[2]!).select("id"));
    const roster = must(await ref.client.rpc("referee_match_roster", { p_match: s.matches[2]! })) as { player_id: string; is_suspended: boolean }[];
    expect(roster.find((row) => row.player_id === s.rival)?.is_suspended).toBe(true);
    expect(roster.find((row) => row.player_id === s.red)?.is_suspended).toBe(false);
    // El partido 2 se anuló: la doble amarilla vuelve a estar pendiente.
    expect(roster.find((row) => row.player_id === s.double)?.is_suspended).toBe(true);
  });
});
