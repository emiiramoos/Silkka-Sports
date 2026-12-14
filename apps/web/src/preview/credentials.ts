import { plans, refereeCapture } from "./data.ts";

const token = "DEMOABCDEFGHIJKLMNOPQRST";
/** Token ficticio por jugador demo: Camila usa el de "Mi credencial"; el resto se deriva del id. */
const demoToken = (playerId: string) => playerId === "cima-1" ? token
  : `DEMO${playerId.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}`.padEnd(24, "X").slice(0, 24);
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  (byte) => byte.toString(16).padStart(2, "0")).join("");
const until = "2030-12-07T18:00:00Z";
const organization = "Liga Horizonte Ficticia";

export const myDemoCredentials = [{
  player_id: "cima-1", organization_name: organization, team_name: "Club Cima Ficticio",
  display_name: "Camila Ficticia", full_name: "Camila Ficticia", photo_path: null, jersey_number: 1, credential_token: token, valid_until: until,
}];

const plan = plans.find((row) => row.id === "organizador")!;

export const credentialDirectory = {
  manage: true,
  finance: true,
  balance: {
    included_total: plan.included_credentials, included_used: 32,
    included_per_competition: plan.included_credentials, competitions_counted: 1, purchased_total: 25, purchased_used: 7, available: 26,
    unit_price_cents: plan.credential_price_cents, bulk_price_cents: plan.credential_bulk_price_cents,
    bulk_threshold: plan.credential_bulk_threshold, purchased_last_year: 25, pack_sizes: plan.credential_pack_sizes,
  },
  players: [
    { id: "cima-1", photo: null as string | null, name: "Camila Ficticia", team: "Club Cima Ficticio", teamId: "cima", number: 1, until, renewedUntil: null },
    { id: "cima-2", photo: null as string | null, name: "Renata Ficticia", team: "Club Cima Ficticio", teamId: "cima", number: 2, until: null, renewedUntil: null },
    { id: "brisa-3", photo: null as string | null, name: "Valeria Ficticia", team: "Club Brisa Ficticio", teamId: "brisa", number: 3, until, renewedUntil: null },
  ],
};

export function printCredential(playerId: string) {
  const player = credentialDirectory.players.find((row) => row.id === playerId);
  if (!player) throw new Error("Credencial de demostración no encontrada.");
  return { ...player, token: demoToken(player.id), organization, photo: null };
}

export const pendingDemoCheckins = [{
  id: "registro-ficticio", player: "Valeria Ficticia", at: "2026-12-07T18:00:00Z",
  match: "Jornada 6 · Club Cima Ficticio vs Club Brisa Ficticio", reason: "Registro sin QR",
}];

export async function demoCapture(matchId: string) {
  const capture = refereeCapture(matchId);
  return {
    ...capture,
    requiresCheckin: true,
    downloadedAt: "2026-12-07T18:00:00Z",
    registered: matchId === "jornada-ficticia" ? [
      { player_id: "cima-1", review_status: "not_required" },
      { player_id: "brisa-3", review_status: "pending" },
    ] : [],
    roster: await Promise.all(capture.roster.map(async (row) => ({
      player_id: row.id, team_id: row.team_id, jersey_number: row.jersey_number,
      display_name: credentialDirectory.players.find((item) => item.id === row.id)?.name ?? row.display_name,
      photo_path: null, credential_valid_until: row.id === "cima-2" ? null : until,
      is_suspended: row.id === "brisa-2", token_sha256: await sha256(demoToken(row.id)), require_checkin: true,
    }))),
  };
}
