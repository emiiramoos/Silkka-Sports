/**
 * Eliminatorias directas / liguillas a partir de una lista sembrada.
 * Siembra estándar: 1 vs N, 2 vs N-1, ... con byes para los mejores
 * sembrados cuando el número de equipos no es potencia de 2.
 */

export interface BracketMatch {
  round: number;        // 1 = primera ronda
  slot: number;         // posición dentro de la ronda
  home: string | null;  // null = por definir
  away: string | null;  // null = bye o por definir
  isBye: boolean;
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** Orden de siembra estándar para un cuadro de tamaño `size` (potencia de 2). */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const len = order.length * 2;
    order = order.flatMap((s) => [s, len + 1 - s]);
  }
  return order;
}

export function roundName(teamsInRound: number): string {
  switch (teamsInRound) {
    case 2:
      return "Final";
    case 4:
      return "Semifinal";
    case 8:
      return "Cuartos de final";
    case 16:
      return "Octavos de final";
    default:
      return `Ronda de ${teamsInRound}`;
  }
}

export function buildBracket(seededTeamIds: readonly string[]): BracketMatch[] {
  if (seededTeamIds.length < 2) throw new Error("Se requieren al menos 2 equipos");
  if (new Set(seededTeamIds).size !== seededTeamIds.length) throw new Error("IDs de equipo duplicados en el cuadro");
  const size = nextPowerOfTwo(seededTeamIds.length);
  const order = seedOrder(size);
  const matches: BracketMatch[] = [];
  const totalRounds = Math.log2(size);

  for (let i = 0; i < size / 2; i++) {
    const a = seededTeamIds[(order[2 * i] as number) - 1] ?? null;
    const b = seededTeamIds[(order[2 * i + 1] as number) - 1] ?? null;
    matches.push({ round: 1, slot: i + 1, home: a, away: b, isBye: a === null || b === null });
  }
  for (let r = 2; r <= totalRounds; r++) {
    const count = size / 2 ** r;
    for (let s = 1; s <= count; s++) matches.push({ round: r, slot: s, home: null, away: null, isBye: false });
  }
  return matches;
}

export interface QualifiersResult {
  /** Clasificados sin ambigüedad. */
  qualified: string[];
  /** Empatados sin resolver que compiten por las plazas restantes. */
  pending: string[];
  /** Plazas sin asignar: en disputa entre `pending` o vacantes si faltan equipos. */
  openSpots: number;
}

/**
 * Califica los primeros `n` de una tabla para la liguilla. Nunca decide una
 * plaza por orden alfabético: si el corte cae dentro de un empate no resuelto,
 * esos equipos quedan en `pending`.
 */
export function qualifiers<T extends { teamId: string; withdrawn: boolean; tieGroup: number | null }>(
  table: readonly T[],
  n: number,
): QualifiersResult {
  if (!Number.isInteger(n) || n < 0) throw new Error("El número de plazas debe ser un entero no negativo");
  const active = table.filter((r) => !r.withdrawn);
  const atCut = active[n - 1];
  const afterCut = active[n];
  const splitGroup =
    atCut?.tieGroup != null && afterCut?.tieGroup != null && atCut.tieGroup === afterCut.tieGroup ? atCut.tieGroup : null;
  if (splitGroup === null) {
    const qualified = active.slice(0, n).map((r) => r.teamId);
    // Si hay menos equipos activos que plazas, las restantes quedan vacantes.
    return { qualified, pending: [], openSpots: n - qualified.length };
  }
  const qualified = active.slice(0, n).filter((r) => r.tieGroup !== splitGroup).map((r) => r.teamId);
  const pending = active.filter((r) => r.tieGroup === splitGroup).map((r) => r.teamId);
  return { qualified, pending, openSpots: n - qualified.length };
}

/** Nombre de una ronda de liguilla: la 1.ª ronda de 8 clasificados son los cuartos. */
export function playoffRoundName(round: number, seedCount: number): string {
  const size = nextPowerOfTwo(Math.max(seedCount, 2));
  return roundName(size / 2 ** (round - 1));
}

/** Ganador de un cruce de liguilla (marcador y, si hubo empate, penales). */
export function playoffWinner(m: {
  homeTeamId: string; awayTeamId: string; homeScore: number | null; awayScore: number | null;
  shootoutHome?: number | null; shootoutAway?: number | null;
}): string | null {
  if (m.homeScore == null || m.awayScore == null) return null;
  if (m.homeScore !== m.awayScore) return m.homeScore > m.awayScore ? m.homeTeamId : m.awayTeamId;
  if (m.shootoutHome == null || m.shootoutAway == null || m.shootoutHome === m.shootoutAway) return null;
  return m.shootoutHome > m.shootoutAway ? m.homeTeamId : m.awayTeamId;
}
