/**
 * Resumen de un partido terminado. El personal, el árbitro asignado y los
 * entrenadores usan la RPC `match_report` (nombres completos, registrados y
 * notas); el portal arma la versión pública con las vistas públicas.
 */
import type { Rulebook, RuleModality } from "@silkka/shared";
import type { LeagueBundle, PublicMatch } from "./league-data.ts";
import { supabase } from "./supabase.ts";

export type ReportEventType = "goal" | "own_goal" | "penalty_goal" | "yellow_card" | "red_card";

export interface ReportEvent {
  id: string;
  type: ReportEventType;
  minute: number | null;
  team_id: string;
  player: string | null;
  number?: number | null;
}

export interface MatchReport {
  id: string;
  status: PublicMatch["status"];
  round: number | null;
  playoff_round: number | null;
  scheduled_at: string | null;
  submitted_at?: string | null;
  approved_at?: string | null;
  home_score: number | null;
  away_score: number | null;
  shootout_home: number | null;
  shootout_away: number | null;
  is_administrative_result: boolean | null;
  result_note?: string | null;
  field_number: number | null;
  competition: string;
  league?: string;
  timezone?: string;
  venue: string | null;
  referee?: string | null;
  home: { id: string; name: string; logo_path?: string | null };
  away: { id: string; name: string; logo_path?: string | null };
  events: ReportEvent[];
  /** Solo en la versión privada. */
  rulebook?: MatchRulebook | null;
  lineups?: { team_id: string; player: string; number: number | null; method: "qr" | "manual"; review: string }[];
}

export type MatchRulebook = Rulebook & { modality: RuleModality };

/** El reglamento es opcional. Una falla no debe impedir la captura ni la consulta del acta. */
export async function loadMatchRulebook(matchId: string): Promise<MatchRulebook | null> {
  try {
    const { data, error } = await supabase.rpc("match_rulebook", { p_match: matchId });
    return error || !data ? null : data as unknown as MatchRulebook;
  } catch {
    return null;
  }
}

export async function loadMatchReport(matchId: string): Promise<MatchReport> {
  const [{ data, error }, rulebook] = await Promise.all([
    supabase.rpc("match_report", { p_match: matchId }),
    loadMatchRulebook(matchId),
  ]);
  if (error || !data) throw new Error(error?.hint === "match_not_found" || !data ? "No encontramos este partido o no tienes acceso a su resumen." : "No pudimos cargar el resumen. Intenta de nuevo.");
  return { ...data as unknown as MatchReport, rulebook };
}

/** Versión pública: solo jugadas aprobadas y nombres como los muestra el portal (menores protegidos). */
export async function loadPublicMatchReport(d: LeagueBundle, m: PublicMatch): Promise<MatchReport> {
  const { data: rows, error } = await supabase.from("public_match_events")
    .select("id, type, team_id, player_id, minute").eq("match_id", m.id);
  if (error) throw new Error("No pudimos cargar el resumen. Intenta de nuevo.");
  const ids = [...new Set((rows ?? []).map((r) => r.player_id).filter(Boolean))] as string[];
  const names = new Map([...d.players].map(([id, p]) => [id, p.display_name]));
  const missing = ids.filter((id) => !names.has(id));
  if (missing.length) {
    const { data } = await supabase.from("public_players").select("id, display_name").in("id", missing);
    for (const p of data ?? []) names.set(p.id as string, p.display_name as string);
  }
  const team = (id: string) => d.teams.find((t) => t.id === id) ?? { id, name: "Equipo" };
  const competition = d.competitions.find((c) => c.id === m.competition_id);
  return {
    id: m.id, status: m.status, round: m.round, playoff_round: m.playoff_round, scheduled_at: m.scheduled_at,
    home_score: m.home_score, away_score: m.away_score, shootout_home: m.shootout_home, shootout_away: m.shootout_away,
    is_administrative_result: m.is_administrative_result, field_number: m.field_number,
    competition: competition?.name ?? "", league: d.league.name, venue: d.venues.get(m.venue_id ?? "") ?? null,
    home: team(m.home_team_id), away: team(m.away_team_id),
    events: (rows ?? [])
      .map((r) => ({ id: r.id as string, type: r.type as ReportEventType, minute: r.minute, team_id: r.team_id as string, player: r.player_id ? names.get(r.player_id) ?? "Jugador" : null }))
      .sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999)),
  };
}

/** Totales por equipo para el cuadro del resumen. */
export function reportTotals(r: MatchReport) {
  const count = (team: string, types: ReportEventType[]) => r.events.filter((e) => e.team_id === team && types.includes(e.type)).length;
  return [r.home, r.away].map((t) => ({
    team: t,
    yellow: count(t.id, ["yellow_card"]),
    red: count(t.id, ["red_card"]),
    registered: r.lineups?.filter((l) => l.team_id === t.id).length,
  }));
}
