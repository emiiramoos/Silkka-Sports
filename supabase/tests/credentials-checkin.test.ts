/**
 * Credenciales con cobro y registro al partido por QR (migración 1400, ADR-0015).
 * Todo con organizaciones y personas ficticias desechables.
 */
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, ORG, confirmedFixture, email, playClock, service, signIn, tournamentDates } from "./env.ts";

const svc = service();
type Row = Record<string, unknown>;

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos ficticios");
  return result.data;
}

async function fixture() {
  const { client, id } = await confirmedFixture(`credencial.${randomUUID()}@demo.silkka.test`);
  return { client, id };
}

async function acceptLegal(client: SupabaseClient, organizer = false) {
  const pending = must(await client.rpc("my_pending_legal", { p_organizer: organizer })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: pending.map((d) => d.id) })).error).toBeNull();
}

interface Sandbox {
  org: string; owner: SupabaseClient; referee: SupabaseClient; coordinator: SupabaseClient;
  match: string; home: string; away: string; players: string[]; awayPlayers: string[]; league: string;
}

/** Organización Starter con una liga (registro obligatorio por omisión), dos equipos, árbitro y partido. */
async function sandbox(playersPerTeam = 3): Promise<Sandbox> {
  const host = await fixture();
  await acceptLegal(host.client, true);
  const org = must(await legacyOrganization(host.client, {
    p_name: "Liga ficticia de credenciales", p_slug: `cred-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-ficticia", is_public: false }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  const competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  const teams = must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Cima Ficticio" },
    { organization_id: org, league_id: league, name: "Club Brisa Ficticio" },
  ]).select("id")) as Row[];
  const [home, away] = teams.map((t) => t.id as string) as [string, string];
  const playerRows = async (team: string) => {
    const rows = [];
    for (let i = 0; i < playersPerTeam; i++) {
      const athlete = must(await svc.from("athletes").insert({}).select("id").single()).id as string;
      rows.push({ organization_id: org, athlete_id: athlete, team_id: team, first_name: "Jugador", last_name: `Demo ${i + 1}`, jersey_number: i + 1 });
    }
    return (must(await svc.from("players").insert(rows).select("id")) as Row[]).map((p) => p.id as string);
  };
  const players = await playerRows(home);
  const awayPlayers = await playerRows(away);

  const ref = await fixture();
  must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
  const refereeId = must(await svc.from("referees").insert({ organization_id: org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
  const coord = await fixture();
  must(await svc.from("memberships").insert({ organization_id: org, user_id: coord.id, role: "coordinator" }).select("id"));
  const match = must(await svc.from("matches").insert({
    organization_id: org, competition_id: competition, round: 1, home_team_id: home, away_team_id: away,
    referee_id: refereeId, scheduled_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  }).select("id").single()).id as string;
  return { org, owner: host.client, referee: ref.client, coordinator: coord.client, match, home, away, players, awayPlayers, league };
}

const item = (player: string, method: "qr" | "manual" = "qr") => ({
  client_checkin_id: randomUUID(), player_id: player, method, checked_in_at: new Date().toISOString(),
});

let foreignOwner: SupabaseClient;
beforeAll(async () => {
  foreignOwner = await signIn(email("owner", ORG.cumbres));
});

describe("Credenciales: saldo, compra y activación", () => {
  it("Starter incluye 40; la compra respeta paquetes y permisos; la activación es todo o nada", async () => {
    const s = await sandbox(2);
    const balance = (must(await s.owner.rpc("credential_balance", { p_org: s.org })) as Row[])[0]!;
    expect(balance).toMatchObject({ included_total: 40, included_used: 0, available: 40, unit_price_cents: 5000 });
    expect(balance.pack_sizes).toEqual([25, 50, 100, 250]);

    // Paquete inválido, rol sin finanzas y organización ajena.
    expect((await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 7 })).error?.code).toBe("22023");
    expect((await s.coordinator.rpc("purchase_credentials", { p_org: s.org, p_quantity: 25 })).error?.code).toBe("42501");
    expect((await foreignOwner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 25 })).error?.code).toBe("42501");
    expect((await foreignOwner.rpc("credential_balance", { p_org: s.org })).error?.code).toBe("42501");

    const purchase = must(await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 25 })) as string;
    const row = must(await svc.from("credential_purchases").select("*").eq("id", purchase).single()) as Row;
    expect(row).toMatchObject({ quantity: 25, unit_price_cents: 5000, total_cents: 125000, provider: "simulated", status: "paid" });

    // El coordinador (sports.manage) activa; las incluidas se usan primero.
    const all = [...s.players, ...s.awayPlayers];
    expect(must(await s.coordinator.rpc("activate_player_credentials", { p_org: s.org, p_players: all }))).toEqual({ activated: 4, skipped: 0 });
    const creds = must(await svc.from("player_credentials").select("source, starts_at, expires_at").eq("organization_id", s.org)) as Row[];
    expect(creds).toHaveLength(4);
    expect(creds.every((c) => c.source === "included")).toBe(true);
    const days = (Date.parse(creds[0]!.expires_at as string) - Date.parse(creds[0]!.starts_at as string)) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(365);
    expect(days).toBeLessThanOrEqual(366);

    // Vigentes: no se cobran otra vez.
    expect(must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: all }))).toEqual({ activated: 0, skipped: 4 });
    // Un jugador de otra organización no se puede activar con este saldo.
    const foreignPlayer = must(await svc.from("players").select("id").neq("organization_id", s.org).limit(1).single()).id as string;
    expect((await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: [foreignPlayer] })).error?.code).toBe("22023");
    // El árbitro no administra credenciales ni ve compras.
    expect((await s.referee.rpc("activate_player_credentials", { p_org: s.org, p_players: all })).error?.code).toBe("42501");
    expect(must(await s.referee.from("credential_purchases").select("id").eq("organization_id", s.org))).toHaveLength(0);
    // Escritura directa bloqueada aun para el propietario.
    expect((await s.owner.from("player_credentials").insert({
      organization_id: s.org, player_id: s.players[0], source: "purchased", expires_at: new Date(Date.now() + 1e10).toISOString(),
    })).error).not.toBeNull();
    expect((await s.owner.from("credential_purchases").insert({
      organization_id: s.org, quantity: 1000, unit_price_cents: 1, total_cents: 1000,
    })).error).not.toBeNull();
  });

  it("sin saldo suficiente no activa a nadie y avisa cuántas faltan", async () => {
    const s = await sandbox(2);
    expect((await svc.from("subscriptions").update({ plan_id: "organizador" }).eq("organization_id", s.org)).error).toBeNull();
    expect((await svc.from("plans").select("included_credentials").eq("id", "organizador").single()).data?.included_credentials).toBe(40);
    // Consume las 40 incluidas con jugadores ficticios adicionales.
    const extra = [];
    for (let i = 0; i < 40; i++) {
      const athlete = must(await svc.from("athletes").insert({}).select("id").single()).id as string;
      extra.push({ organization_id: s.org, athlete_id: athlete, team_id: s.home, first_name: "Extra", last_name: `Demo ${i}` });
    }
    const extraIds = (must(await svc.from("players").insert(extra).select("id")) as Row[]).map((p) => p.id as string);
    expect(must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: extraIds }))).toEqual({ activated: 40, skipped: 0 });
    const r = await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: s.players });
    expect(r.error?.message).toMatch(/Te faltan 2 credenciales/);
    expect(must(await svc.from("player_credentials").select("id").in("player_id", s.players))).toHaveLength(0);
    // Con un paquete comprado, ya alcanza y se registran como compradas.
    must(await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 25 }));
    expect(must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: s.players }))).toEqual({ activated: 2, skipped: 0 });
    const bal = (must(await s.owner.rpc("credential_balance", { p_org: s.org })) as Row[])[0]!;
    expect(bal).toMatchObject({ included_used: 40, purchased_total: 25, purchased_used: 2, available: 23 });
  });

  it("aplica el precio por volumen al llegar al umbral anual si el plan lo distingue", async () => {
    const s = await sandbox(1);
    // La tarifa normal y la de volumen coinciden en los planes comerciales D-13.
    const base = must(await svc.from("plans").select("*").eq("id", "organizador").single());
    expect(base.credential_bulk_price_cents).toBe(5000);
    const id = "pruebas_volumen_d13";
    must(await svc.from("plans").upsert({ ...base, id, name: "Volumen ficticio", is_public: false,
      credential_bulk_price_cents: 2900 }).select("id"));
    must(await svc.from("subscriptions").update({ plan_id: id }).eq("organization_id", s.org).select("organization_id"));
    for (let i = 0; i < 3; i++) must(await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 250 }));
    const big = must(await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 250 })) as string;
    expect(must(await svc.from("credential_purchases").select("unit_price_cents").eq("id", big).single()).unit_price_cents).toBe(2900);
  });

  it("una suscripción en solo lectura no compra ni activa", async () => {
    const s = await sandbox(1);
    expect((await svc.from("subscriptions").update({ status: "canceled" }).eq("organization_id", s.org)).error).toBeNull();
    expect((await s.owner.rpc("purchase_credentials", { p_org: s.org, p_quantity: 25 })).error?.code).toBe("P0001");
    expect((await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: s.players })).error?.code).toBe("P0001");
  });
});

describe("Registro al partido por QR", () => {
  it("el árbitro descarga la plantilla, valida el QR sin señal y sincroniza de forma idempotente", async () => {
    const s = await sandbox(2);
    must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: [s.players[0]!, s.awayPlayers[0]!] }));
    const roster = must(await s.referee.rpc("referee_match_roster", { p_match: s.match })) as Row[];
    expect(roster).toHaveLength(4);
    const token = must(await svc.from("players").select("credential_token").eq("id", s.players[0]!).single()).credential_token as string;
    const scanned = roster.find((r) => r.token_sha256 === createHash("sha256").update(token).digest("hex"));
    expect(scanned?.player_id).toBe(s.players[0]);
    expect(scanned?.credential_valid_until).not.toBeNull();
    expect(scanned?.require_checkin).toBe(true);
    expect(roster.find((r) => r.player_id === s.players[1])?.credential_valid_until).toBeNull();
    // Ningún dato privado adicional (correo, teléfono, nacimiento) ni el código en claro.
    expect(Object.keys(roster[0]!).sort()).toEqual(
      ["credential_valid_until", "display_name", "is_suspended", "jersey_number", "photo_path", "player_id", "require_checkin", "team_id", "token_sha256"]);
    // Otros no descargan la plantilla.
    expect((await foreignOwner.rpc("referee_match_roster", { p_match: s.match })).error?.code).toBe("42501");

    const first = item(s.players[0]!);
    const res = must(await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [
      first, item(s.players[1]!), item(s.awayPlayers[0]!, "manual"),
    ] })) as Row[];
    expect(res.map((r) => r.outcome)).toEqual(["accepted", "rejected", "pending_review"]);
    expect(res[1]!.message).toMatch(/credencial vigente/);
    // Reintento sin señal: no duplica.
    const again = must(await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [first] })) as Row[];
    expect(again[0]).toMatchObject({ outcome: "duplicate" });
    expect(must(await svc.from("match_checkins").select("id").eq("match_id", s.match))).toHaveLength(2);
    // El entrenador ve los registros de su partido; un ajeno no.
    expect(must(await foreignOwner.from("match_checkins").select("id").eq("match_id", s.match))).toHaveLength(0);
  });

  it("solo los jugadores registrados pueden tener eventos; un registro rechazado deja de contar", async () => {
    const s = await sandbox(2);
    must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: [...s.players, ...s.awayPlayers] }));
    must(await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [item(s.players[0]!), item(s.awayPlayers[0]!, "manual")] }));
    await playClock(s.referee, s.match);
    const event = (player: string, team: string) => ({
      organization_id: s.org, match_id: s.match, team_id: team, player_id: player, type: "goal", client_event_id: randomUUID(),
    });
    expect((await s.referee.from("match_events").insert(event(s.players[0]!, s.home))).error).toBeNull();
    const blocked = await s.referee.from("match_events").insert(event(s.players[1]!, s.home));
    expect(blocked.error?.message).toMatch(/no está registrado/);
    // El manual pendiente cuenta mientras se revisa.
    expect((await s.referee.from("match_events").insert(event(s.awayPlayers[0]!, s.away))).error).toBeNull();

    const pending = must(await s.owner.from("match_checkins").select("id").eq("match_id", s.match).eq("review_status", "pending")) as Row[];
    expect(pending).toHaveLength(1);
    expect((await s.referee.rpc("review_match_checkin", { p_checkin: pending[0]!.id, p_approve: true })).error?.code).toBe("42501");
    expect((await s.coordinator.rpc("review_match_checkin", { p_checkin: pending[0]!.id, p_approve: false, p_note: "No se presentó (ficticio)" })).error).toBeNull();
    expect((await s.coordinator.rpc("review_match_checkin", { p_checkin: pending[0]!.id, p_approve: true })).error?.message).toMatch(/ya fue revisado/);
    expect((await s.referee.from("match_events").insert(event(s.awayPlayers[0]!, s.away))).error?.message).toMatch(/no está registrado/);
  });

  it("rechaza jugadores ajenos al partido, horas imposibles y partidos cerrados", async () => {
    const s = await sandbox(1);
    must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: [...s.players, ...s.awayPlayers] }));
    const other = await sandbox(1);
    const future = { ...item(s.players[0]!), checked_in_at: new Date(Date.now() + 3 * 3600_000).toISOString() };
    const res = must(await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [item(other.players[0]!), future] })) as Row[];
    expect(res.map((r) => r.outcome)).toEqual(["rejected", "rejected"]);
    expect((await other.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [item(s.players[0]!)] })).error?.code).toBe("42501");
    expect((await svc.from("matches").update({ status: "cancelled" }).eq("id", s.match)).error).toBeNull();
    expect((await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [item(s.players[0]!)] })).error?.message).toMatch(/ya no admite/);
  });

  it("un jugador suspendido queda para revisión y no se pierde el registro", async () => {
    const s = await sandbox(1);
    must(await s.owner.rpc("activate_player_credentials", { p_org: s.org, p_players: s.players }));
    expect((await svc.from("sanctions").insert({
      organization_id: s.org, player_id: s.players[0], reason: "Expulsión ficticia", matches_suspended: 1,
      starts_on: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    })).error).toBeNull();
    const res = must(await s.referee.rpc("sync_match_checkins", { p_match: s.match, p_items: [item(s.players[0]!)] })) as Row[];
    expect(res[0]).toMatchObject({ outcome: "pending_review" });
    expect(must(await svc.from("match_checkins").select("suspension_conflict").eq("match_id", s.match).single()).suspension_conflict).toBe(true);
  });

  it("reemitir el QR invalida el código anterior en la plantilla", async () => {
    const s = await sandbox(1);
    const before = (must(await s.owner.rpc("referee_match_roster", { p_match: s.match })) as Row[]).find((r) => r.player_id === s.players[0]);
    expect((await s.referee.rpc("rotate_player_credential", { p_player: s.players[0] })).error?.code).toBe("42501");
    expect((await s.owner.rpc("rotate_player_credential", { p_player: s.players[0] })).error).toBeNull();
    const after = (must(await s.owner.rpc("referee_match_roster", { p_match: s.match })) as Row[]).find((r) => r.player_id === s.players[0]);
    expect(after?.token_sha256).not.toBe(before?.token_sha256);
  });
});

describe("La regla de registro la controla Silkka", () => {
  it("el organizador no puede desactivar require_checkin en liga ni competición", async () => {
    const s = await sandbox(1);
    expect((await s.owner.from("leagues").update({ settings: { require_checkin: false, points: { win: 3 } } }).eq("id", s.league)).error).toBeNull();
    const league = must(await svc.from("leagues").select("settings").eq("id", s.league).single()).settings as Row;
    expect(league.require_checkin).toBeUndefined();
    expect(league.points).toEqual({ win: 3 });
    const comp = must(await svc.from("competitions").select("id").eq("organization_id", s.org).single()).id as string;
    expect((await s.owner.from("competitions").update({ rules: { require_checkin: false } }).eq("id", comp)).error).toBeNull();
    expect((must(await svc.from("competitions").select("rules").eq("id", comp).single()).rules as Row).require_checkin).toBeUndefined();
    expect(must(await s.referee.rpc("referee_match_roster", { p_match: s.match })).every((r: Row) => r.require_checkin === true)).toBe(true);
  });
});

describe("Ligas de demostración", () => {
  it("valle y alameda son anteriores al QR; cumbres exige registro (REQUEST-012)", async () => {
    const leagues = must(await svc.from("leagues").select("slug, settings")
      .in("slug", ["libre-varonil", "femenil-f11", "mixta-sabatina"])) as Row[];
    const rule = Object.fromEntries(leagues.map((l) => [l.slug, (l.settings as Row).require_checkin]));
    expect(rule).toEqual({ "libre-varonil": false, "femenil-f11": true, "mixta-sabatina": false });
  });
});
