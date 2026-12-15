import { aggregatePlayerStats, topScorers, type MatchEvent } from "@silkka/shared";

export type RankingPlayer = { name: string; team: string };
export type Scorer = RankingPlayer & { playerId: string; goals: number; assists: number };

/** Asistencias de todo el torneo, incluso de quien nunca ha marcado. */
export function rankingStats(events: MatchEvent[], regular: Set<string>) {
  const scorers = topScorers(events, 15);
  const assists = [...aggregatePlayerStats(events).values()].filter((p) => p.assists > 0)
    .sort((a, b) => b.assists - a.assists || a.playerId.localeCompare(b.playerId))[0];
  const teamAssists = new Map<string, number>();
  const seen = new Set<string>();
  for (const event of events) {
    if (event.voided || !regular.has(event.matchId) || !event.playerId || !event.relatedPlayerId
        || (event.type !== "goal" && event.type !== "penalty_goal")) continue;
    const key = `${event.matchId}:${event.clientEventId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    teamAssists.set(event.teamId, (teamAssists.get(event.teamId) ?? 0) + 1);
  }
  return { scorers, assists, teamAssists };
}

export function nameRankings(stats: ReturnType<typeof rankingStats>, player: (id: string) => RankingPlayer) {
  const named = (p: { playerId: string; goals: number; assists: number }): Scorer => ({ ...p, ...player(p.playerId) });
  return { scorers: stats.scorers.map(named), assists: stats.assists && named(stats.assists), teamAssists: stats.teamAssists };
}
