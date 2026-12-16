/**
 * T-27 · Un jugador en varios torneos e historial del jugador (migración 2300).
 * Regla: una inscripción activa por liga; en otra liga sí puede jugar en otro equipo.
 * Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { anon, confirmedFixture, service, tournamentDates, licenseTeams } from "./env.ts";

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
  org: string; owner: SupabaseClient;
  /** Liga pública "Libre" (A) y liga privada "Veteranos" (B), dos equipos cada una. */
  leagueA: string; leagueB: string; a1: string; a2: string; b1: string; b2: string;
}

async function sandbox(label: string): Promise<Sandbox> {
  const host = await confirmedFixture(`multiliga.${label}.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  const org = must(await host.client.rpc("create_organization", {
    p_name: "Liga ficticia multiliga", p_slug: `multiliga-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro",
  })) as string;
  // El historial abre varios torneos a la vez: plan Elite (10 en curso).
  must(await svc.from("subscriptions").update({ plan_id: "empresarial", status: "active" }).eq("organization_id", org).select("organization_id"));
  const [leagueA, leagueB] = (must(await svc.from("leagues").insert([
    { organization_id: org, name: "Libre ficticia", slug: "libre-ficticia", is_public: true },
    { organization_id: org, name: "Veteranos ficticia", slug: "veteranos-ficticia", is_public: false },
  ]).select("id, slug")) as Row[]).sort((x, y) => String(x.slug).localeCompare(String(y.slug))).map((l) => l.id as string) as [string, string];
  const team = async (league: string, name: string) => {
    const id = must(await svc.from("teams").insert({ organization_id: org, league_id: league, name }).select("id").single()).id as string;
    await licenseTeams(org, [id]); // D-16b: jugadores solo en equipos con licencia pagada.
    return id;
  };
  return {
    org, owner: host.client, leagueA, leagueB,
    a1: await team(leagueA, "Club Pino Ficticio"), a2: await team(leagueA, "Club Cedro Ficticio"),
    b1: await team(leagueB, "Club Olmo Ficticio"), b2: await team(leagueB, "Club Fresno Ficticio"),
  };
}

async function addPlayer(box: Sandbox, team: string, data: Row = {}): Promise<string> {
  return must(await svc.from("players").insert({
    organization_id: box.org, team_id: team, first_name: "Iker", last_name: `Ficticio ${randomUUID().slice(0, 6)}`, birthdate: "1990-03-04", ...data,
  }).select("id").single()).id as string;
}
const player = async (id: string) => must(await svc.from("players").select("*").eq("id", id).single()) as Row;
const register = (box: Sandbox, id: string, team: string, jersey?: number) =>
  box.owner.rpc("register_player_in_team", { p_player: id, p_team: team, ...(jersey === undefined ? {} : { p_jersey: jersey }) });

let s: Sandbox;
beforeAll(async () => { s = await sandbox("base"); });

describe("una persona en varias ligas", () => {
  it("se inscribe en un equipo de otra liga con la misma identidad deportiva", async () => {
    const id = await addPlayer(s, s.a1, { jersey_number: 7, sport_name: "El Rayo", position: "DEL", phone: "5550000001" });
    const source = await player(id);
    const newId = must(await register(s, id, s.b1, 11)) as string;
    expect(newId).not.toBe(id);
    const copy = await player(newId);
    expect(copy).toMatchObject({
      athlete_id: source.athlete_id, team_id: s.b1, jersey_number: 11, first_name: source.first_name, last_name: source.last_name,
      sport_name: "El Rayo", position: "DEL", birthdate: "1990-03-04", phone: "5550000001", status: "active", photo_path: null,
    });
    // Número, credencial y foto son por inscripción.
    expect(copy.credential_token).not.toBe(source.credential_token);
    expect(await player(id)).toMatchObject({ team_id: s.a1, status: "active" });
    const audit = must(await svc.from("audit_log").select("action, data").eq("entity_id", newId)) as Row[];
    expect(audit).toContainEqual({ action: "player.register", data: { from_player: id, team: s.b1 } });
  });

  it("no permite dos equipos de la misma liga a la vez, ni por inscripción, ni por transferencia ni al reactivar", async () => {
    const id = await addPlayer(s, s.a1);
    // Inscribir en la otra escuadra de la misma liga: se debe transferir.
    const same = await register(s, id, s.a2);
    expect(same.error?.hint).toBe("player_same_league");
    expect(same.error?.message).toContain("ya juega en Club Pino Ficticio (Libre ficticia)");
    // Inscrito en las dos ligas, transferir la inscripción de B a la liga A tampoco.
    const inB = must(await register(s, id, s.b1)) as string;
    expect((await s.owner.rpc("update_player", { p_player: inB, p_data: { team_id: s.a2 } })).error?.hint).toBe("player_same_league");
    // Dentro de su liga, transferir sí.
    expect((await s.owner.rpc("update_player", { p_player: inB, p_data: { team_id: s.b2 } })).error).toBeNull();
    // Baja en A, alta nueva en A2 y luego reactivar la de A1: choca.
    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: false })).error).toBeNull();
    const again = must(await register(s, inB, s.a2)) as string;
    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: true })).error?.hint).toBe("player_same_league");
    expect(await player(again)).toMatchObject({ team_id: s.a2, status: "active" });
    // Directo en la tabla (personal con permisos) aplica la misma regla.
    const athlete = (await player(id)).athlete_id as string;
    expect((await s.owner.from("players").insert({ organization_id: s.org, athlete_id: athlete, team_id: s.a1, first_name: "Iker", last_name: "Ficticio" })).error?.message)
      .toContain("En una misma liga solo puede estar en un equipo");
  });

  it("valida número, equipo, organización y estado al inscribir", async () => {
    const id = await addPlayer(s, s.a1);
    await addPlayer(s, s.b1, { jersey_number: 9 });
    expect((await register(s, id, s.b1, 9)).error?.hint).toBe("player_jersey");
    expect((await register(s, id, s.b1, 120)).error?.hint).toBe("player_invalid");
    const other = await sandbox("ajena");
    expect((await register(s, id, other.b1)).error?.hint).toBe("player_invalid");
    // Otra organización no puede inscribir a este jugador.
    expect((await register(other, id, other.b1)).error?.code).toBe("42501");
    // Ni ligar su identidad deportiva a mano.
    const athlete = (await player(id)).athlete_id as string;
    expect((await other.owner.from("players").insert({ organization_id: other.org, athlete_id: athlete, team_id: other.a1, first_name: "Iker", last_name: "Ficticio" })).error?.code)
      .toBe("42501");
    must(await svc.from("teams").update({ status: "withdrawn" }).eq("id", s.b2).select("id"));
    expect((await register(s, id, s.b2)).error?.hint).toBe("player_invalid");
    must(await svc.from("teams").update({ status: "active" }).eq("id", s.b2).select("id"));
    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: false })).error).toBeNull();
    expect((await register(s, id, s.b2)).error?.hint).toBe("player_archived");
  });

  it("si la persona ya vinculó su cuenta, también ve su equipo nuevo", async () => {
    const id = await addPlayer(s, s.a1);
    const fan = await confirmedFixture(`multiliga.cuenta.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("athletes").update({ user_id: fan.id }).eq("id", (await player(id)).athlete_id as string).select("id"));
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: fan.id, role: "player", team_id: s.a1 }).select("id"));
    const inB = must(await register(s, id, s.b2)) as string;
    const teams = (must(await svc.from("memberships").select("team_id").eq("user_id", fan.id).eq("role", "player")) as Row[]).map((m) => m.team_id).sort();
    expect(teams).toEqual([s.a1, s.b2].sort());
    // Ve sus dos inscripciones.
    expect((must(await fan.client.from("players").select("id")) as Row[]).map((p) => p.id).sort()).toEqual([id, inB].sort());
  });
});

describe("historial por torneo", () => {
  let box: Sandbox;
  let inA: string;
  let inB: string;
  let fan: { id: string; client: SupabaseClient };
  let compA: string;
  let compB: string;

  async function competition(league: string, name: string) {
    const season = must(await svc.from("seasons").insert({ organization_id: box.org, league_id: league, name: "Temporada ficticia", starts_on: "2026-01-10" }).select("id").single()).id as string;
    return must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: box.org, season_id: season, name }).select("id").single()).id as string;
  }
  async function played(competitionId: string, home: string, away: string, player: string, events: string[], approve = true) {
    const match = must(await svc.from("matches").insert({
      organization_id: box.org, competition_id: competitionId, round: 1, home_team_id: home, away_team_id: away,
      scheduled_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    }).select("id").single()).id as string;
    if (events.length) {
      must(await svc.from("match_events").insert(events.map((type) => ({
        organization_id: box.org, match_id: match, client_event_id: randomUUID(), type, player_id: player, team_id: home, minute: 10,
      }))).select("id"));
    }
    if (approve) {
      expect(must(await box.owner.rpc("submit_match_result", { p_match: match, p_home: 2, p_away: 0 }))).toBe("submitted");
      expect((await box.owner.rpc("approve_match_result", { p_match: match })).error).toBeNull();
    }
    return match;
  }

  beforeAll(async () => {
    box = await sandbox("historial");
    inA = await addPlayer(box, box.a1, { first_name: "Leo", last_name: "Ficticio Historial", sport_name: "Leo F." });
    inB = must(await register(box, inA, box.b1)) as string;
    fan = await confirmedFixture(`multiliga.historial.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("athletes").update({ user_id: fan.id }).eq("id", (await player(inA)).athlete_id as string).select("id"));
    compA = await competition(box.leagueA, "Apertura ficticio");
    compB = await competition(box.leagueB, "Copa Veteranos ficticia");
    await played(compA, box.a1, box.a2, inA, ["goal", "goal", "yellow_card"]);
    await played(compA, box.a1, box.a2, inA, ["penalty_goal"]);
    // Un gol anulado y uno de un partido sin aprobar no cuentan.
    const voided = await played(compA, box.a1, box.a2, inA, ["goal"], false);
    must(await svc.from("match_events").update({ voided: true }).eq("match_id", voided).select("id"));
    await played(compA, box.a1, box.a2, inA, ["goal"], false);
    await played(compB, box.b1, box.b2, inB, ["goal", "red_card"]);
  });

  it("el personal ve los torneos de todas sus ligas con goles, partidos y tarjetas", async () => {
    const rows = must(await box.owner.rpc("player_history", { p_player: inB })) as Row[];
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.competition_id === compA)).toMatchObject({
      league_name: "Libre ficticia", competition_name: "Apertura ficticio", team_name: "Club Pino Ficticio",
      is_current: true, played: 2, goals: 3, yellow_cards: 1, red_cards: 0,
    });
    expect(rows.find((r) => r.competition_id === compB)).toMatchObject({
      league_name: "Veteranos ficticia", team_name: "Club Olmo Ficticio", played: 1, goals: 1, red_cards: 1,
    });
    // Otra organización no.
    const other = await sandbox("historial-ajena");
    expect((await other.owner.rpc("player_history", { p_player: inA })).error?.code).toBe("42501");
  });

  it("los goles por torneo son públicos, solo de torneos de ligas públicas", async () => {
    const rows = must(await anon().rpc("public_player_history", { p_player: inA })) as Row[];
    expect(rows).toEqual([expect.objectContaining({ competition_name: "Apertura ficticio", team_name: "Club Pino Ficticio", goals: 3, played: 2 })]);
    expect(Object.keys(rows[0]!)).not.toContain("yellow_cards");
    // La inscripción en la liga privada no es pública.
    expect((await anon().rpc("public_player_history", { p_player: inB })).error?.code).toBe("P0002");
  });

  it("el jugador ve sus goles por torneo; partidos y tarjetas solo con Player Plus", async () => {
    const mine = must(await fan.client.rpc("my_player_history")) as Row[];
    expect(mine.map((r) => [r.competition_name, r.goals]).sort()).toEqual([["Apertura ficticio", 3], ["Copa Veteranos ficticia", 1]]);
    expect(Object.keys(mine[0]!)).not.toContain("played");
    expect((await fan.client.rpc("my_player_metrics")).error?.hint).toBe("player_plus_required");
    // Activa Player Plus (cobro simulado) como lo haría el jugador.
    const terms = must(await fan.client.from("wellness_documents").select("id").single());
    expect((await fan.client.from("wellness_consents").insert({ document_id: terms.id })).error).toBeNull();
    expect((await fan.client.from("wellness_readiness").insert({ medical_clearance_declared_at: new Date().toISOString() })).error).toBeNull();
    must(await fan.client.rpc("activate_player_plus"));
    const metrics = must(await fan.client.rpc("my_player_metrics")) as Row[];
    expect(metrics.find((r) => r.competition_id === compA)).toMatchObject({ played: 2, goals: 3, yellow_cards: 1, red_cards: 0 });
    // Sin cuenta vinculada no hay historial propio.
    const stranger = await confirmedFixture(`multiliga.otro.${randomUUID()}@demo.silkka.test`);
    expect(must(await stranger.client.rpc("my_player_history"))).toEqual([]);
  });
});
