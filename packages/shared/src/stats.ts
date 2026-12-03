/** Estadísticas individuales a partir de eventos de partido. */

export type MatchEventType =
  | "goal"
  | "own_goal"
  | "penalty_goal"
  | "assist"
  | "yellow_card"
  | "red_card"
  | "substitution"
  | "incident";

export interface MatchEvent {
  clientEventId: string;
  matchId: string;
  type: MatchEventType;
  teamId: string;
  playerId: string | null;
  relatedPlayerId?: string | null;
  minute?: number | null;
  voided?: boolean;
}

export interface PlayerStatLine {
  playerId: string;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
}

/**
 * Agrega estadísticas. Los autogoles NO suman al jugador; los eventos
 * anulados (voided) se ignoran; los duplicados por client_event_id se cuentan una vez.
 */
export function aggregatePlayerStats(events: readonly MatchEvent[]): Map<string, PlayerStatLine> {
  const seen = new Set<string>();
  const out = new Map<string, PlayerStatLine>();
  const line = (id: string): PlayerStatLine => {
    let l = out.get(id);
    if (!l) {
      l = { playerId: id, goals: 0, assists: 0, yellowCards: 0, redCards: 0 };
      out.set(id, l);
    }
    return l;
  };
  for (const e of events) {
    const key = `${e.matchId}:${e.clientEventId}`;
    if (e.voided || seen.has(key)) continue;
    seen.add(key);
    if (!e.playerId) continue;
    switch (e.type) {
      case "goal":
      case "penalty_goal":
        line(e.playerId).goals++;
        if (e.relatedPlayerId) line(e.relatedPlayerId).assists++;
        break;
      case "assist":
        line(e.playerId).assists++;
        break;
      case "yellow_card":
        line(e.playerId).yellowCards++;
        break;
      case "red_card":
        line(e.playerId).redCards++;
        break;
      default:
        break;
    }
  }
  return out;
}

export function topScorers(events: readonly MatchEvent[], limit = 10): PlayerStatLine[] {
  return [...aggregatePlayerStats(events).values()]
    .filter((l) => l.goals > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.playerId.localeCompare(b.playerId))
    .slice(0, limit);
}

/** Marcador derivado de los eventos (para validar el acta capturada). */
export function scoreFromEvents(
  events: readonly MatchEvent[],
  homeTeamId: string,
  awayTeamId: string,
): { home: number; away: number } {
  const seen = new Set<string>();
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (e.voided || seen.has(e.clientEventId)) continue;
    seen.add(e.clientEventId);
    if (e.type === "goal" || e.type === "penalty_goal") {
      if (e.teamId === homeTeamId) home++;
      else if (e.teamId === awayTeamId) away++;
    } else if (e.type === "own_goal") {
      // teamId = equipo del jugador que anotó en contra
      if (e.teamId === homeTeamId) away++;
      else if (e.teamId === awayTeamId) home++;
    }
  }
  return { home, away };
}
