type ScheduledMatch = {
  competition_id: string;
  round: number | null;
  playoff_round?: number | null;
  status: string;
  scheduled_at: string | null;
  referee_id?: string | null;
};

export function hasScheduledRound(match: ScheduledMatch): boolean {
  return match.status === "scheduled" && match.round != null && match.playoff_round == null;
}

export function bulkRefereeTargets<T extends ScheduledMatch>(
  matches: readonly T[], competitionId: string, round: number, onlyUnassigned: boolean,
): T[] {
  const targets = matches.filter((match) => hasScheduledRound(match)
    && match.competition_id === competitionId && match.round === round
    && (!onlyUnassigned || match.referee_id == null));
  return targets.sort((a, b) => {
    if (!a.scheduled_at) return b.scheduled_at ? 1 : 0;
    if (!b.scheduled_at) return -1;
    return Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
  });
}

/**
 * Un árbitro no puede pitar dos partidos que empiezan a la misma hora: se queda con el
 * primero de cada horario y aparta los demás para avisarle al organizador.
 */
export function splitSameKickoff<T extends ScheduledMatch>(targets: readonly T[]): { assign: T[]; clash: T[] } {
  const seen = new Set<number>();
  const assign: T[] = [];
  const clash: T[] = [];
  for (const match of targets) {
    const at = match.scheduled_at ? Date.parse(match.scheduled_at) : null;
    if (at != null && seen.has(at)) clash.push(match);
    else { if (at != null) seen.add(at); assign.push(match); }
  }
  return { assign, clash };
}
