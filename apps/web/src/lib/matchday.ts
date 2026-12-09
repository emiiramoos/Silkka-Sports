/**
 * Resumen de una jornada para las imágenes del portal (T-33): resultados de la
 * jornada, tabla y goleo acumulados hasta esa jornada. Solo usa la proyección
 * pública (marcadores aprobados o por default), igual que el resto del portal.
 */
import { computeStandings, topScorers, type MatchResult, type StandingRow } from "@silkka/shared";
import type { LeagueBundle, PublicMatch } from "./league-data.ts";

export type MatchdayResultState = "final" | "forfeit" | "pending" | "suspended" | "cancelled";

export interface MatchdayResult {
  id: string;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
  state: MatchdayResultState;
}

export interface MatchdayScorer { playerId: string; team: string; goals: number }

export interface MatchdaySummary {
  round: number;
  /** Todos los partidos de la jornada ya tienen resultado final, default o se cancelaron. */
  complete: boolean;
  results: MatchdayResult[];
  standings: StandingRow[];
  scorers: MatchdayScorer[];
}

const closed = (m: PublicMatch) => m.status === "approved" || m.status === "forfeit";

function resultState(m: PublicMatch): MatchdayResultState {
  if (m.status === "approved" && m.home_score != null) return "final";
  if (m.status === "forfeit" && m.home_score != null) return "forfeit";
  if (m.status === "suspended") return "suspended";
  if (m.status === "cancelled") return "cancelled";
  return "pending";
}

/** Jornadas de la fase regular con al menos un resultado, de la más reciente a la más antigua. */
export function matchdayRounds(matches: readonly PublicMatch[]): number[] {
  const rounds = new Set(matches.filter((m) => m.playoff_round == null && m.round != null && closed(m)).map((m) => m.round as number));
  return [...rounds].sort((a, b) => b - a);
}

export function matchdaySummary(d: LeagueBundle, competitionId: string, round: number, scorerLimit = 10): MatchdaySummary {
  const regular = d.matches.filter((m) => m.competition_id === competitionId && m.playoff_round == null && m.round != null);
  const teamName = new Map(d.teams.map((t) => [t.id, t.name]));
  const inRound = regular.filter((m) => m.round === round);
  const upTo = regular.filter((m) => (m.round as number) <= round);
  const playing = new Set(regular.flatMap((m) => [m.home_team_id, m.away_team_id]));

  const standings = computeStandings(
    d.teams.filter((t) => playing.has(t.id)).map((t) => ({ id: t.id, name: t.name, withdrawn: t.status === "withdrawn" })),
    upTo.map<MatchResult>((m) => ({ id: m.id, homeTeamId: m.home_team_id, awayTeamId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score, status: m.status })),
    d.config,
  );

  const ids = new Set(upTo.filter(closed).map((m) => m.id));
  const scorers = topScorers(d.events.filter((e) => ids.has(e.matchId)), scorerLimit).map((s) => {
    const team = d.events.find((e) => ids.has(e.matchId) && e.playerId === s.playerId && e.type !== "own_goal")?.teamId;
    return { playerId: s.playerId, team: teamName.get(team ?? "") ?? "", goals: s.goals };
  });

  const results = inRound.map((m) => ({
    id: m.id,
    home: teamName.get(m.home_team_id) ?? "Local",
    away: teamName.get(m.away_team_id) ?? "Visitante",
    homeScore: m.home_score,
    awayScore: m.away_score,
    state: resultState(m),
  }));
  return {
    round,
    complete: results.length > 0 && results.every((r) => r.state !== "pending" && r.state !== "suspended"),
    results,
    standings,
    scorers,
  };
}
