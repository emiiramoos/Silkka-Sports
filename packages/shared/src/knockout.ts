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

/** Califica los primeros `n` de una tabla para la liguilla. */
export function qualifiers<T extends { teamId: string; withdrawn: boolean }>(table: readonly T[], n: number): string[] {
  return table.filter((r) => !r.withdrawn).slice(0, n).map((r) => r.teamId);
}
