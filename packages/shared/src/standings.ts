/**
 * Tabla de posiciones configurable.
 * Considera: puntos configurables, criterios de desempate ordenados,
 * equipos retirados, resultados administrativos y partidos no aprobados.
 */

export type MatchStatus =
  | "scheduled"
  | "in_progress"
  | "submitted"
  | "approved"
  | "suspended"
  | "cancelled"
  | "forfeit";

export interface MatchResult {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  status: MatchStatus;
}

export type Tiebreaker =
  | "points"
  | "goal_difference"
  | "goals_for"
  | "goals_against"
  | "wins"
  | "head_to_head"
  | "fair_play";

export interface StandingsConfig {
  points: { win: number; draw: number; loss: number };
  tiebreakers: Tiebreaker[];
  /**
   * Qué hacer con partidos de un equipo retirado:
   * - "annul": se anulan todos sus partidos (no cuentan para nadie).
   * - "keep": se conservan los resultados ya disputados.
   */
  withdrawnPolicy?: "annul" | "keep";
  /**
   * Enfrentamientos oficiales esperados entre cada par para que el criterio
   * `head_to_head` decida (1 = una vuelta, 2 = ida y vuelta). Si se indica y
   * algún par de empatados tiene otro número de partidos oficiales (p. ej. la
   * vuelta aún no se genera o se canceló), el criterio no decide.
   */
  headToHeadMeetings?: number;
}

export const DEFAULT_STANDINGS_CONFIG: StandingsConfig = {
  points: { win: 3, draw: 1, loss: 0 },
  tiebreakers: ["points", "goal_difference", "goals_for", "head_to_head"],
  withdrawnPolicy: "annul",
};

export interface TeamRef {
  id: string;
  name: string;
  withdrawn?: boolean;
  /** Puntos de juego limpio (menor es mejor), p. ej. amarillas=1, rojas=3. */
  fairPlayPoints?: number;
  /** Deducción administrativa de puntos (sanciones). */
  pointsDeduction?: number;
}

export interface StandingRow {
  teamId: string;
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  withdrawn: boolean;
  position: number;
  /**
   * Agotados los criterios configurados, el orden dentro del grupo es solo
   * alfabético (presentación). Los equipos con el mismo `tieGroup` siguen
   * empatados: una plaza decidida entre ellos queda pendiente de resolución.
   */
  unresolvedTie: boolean;
  tieGroup: number | null;
}

/** Solo partidos con resultado oficial cuentan para la tabla. */
export function countsForStandings(m: MatchResult): boolean {
  return (
    (m.status === "approved" || m.status === "forfeit") &&
    m.homeScore !== null &&
    m.awayScore !== null
  );
}

function emptyRow(t: TeamRef): StandingRow {
  return {
    teamId: t.id,
    teamName: t.name,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDifference: 0,
    points: 0 - (t.pointsDeduction ?? 0),
    withdrawn: Boolean(t.withdrawn),
    position: 0,
    unresolvedTie: false,
    tieGroup: null,
  };
}

function accumulate(
  rows: Map<string, StandingRow>,
  matches: readonly MatchResult[],
  cfg: StandingsConfig,
): void {
  for (const m of matches) {
    const home = rows.get(m.homeTeamId);
    const away = rows.get(m.awayTeamId);
    if (!home || !away) continue;
    const hs = m.homeScore as number;
    const as = m.awayScore as number;
    home.played++;
    away.played++;
    home.goalsFor += hs;
    home.goalsAgainst += as;
    away.goalsFor += as;
    away.goalsAgainst += hs;
    if (hs > as) {
      home.won++;
      away.lost++;
      home.points += cfg.points.win;
      away.points += cfg.points.loss;
    } else if (hs < as) {
      away.won++;
      home.lost++;
      away.points += cfg.points.win;
      home.points += cfg.points.loss;
    } else {
      home.drawn++;
      away.drawn++;
      home.points += cfg.points.draw;
      away.points += cfg.points.draw;
    }
  }
  for (const r of rows.values()) r.goalDifference = r.goalsFor - r.goalsAgainst;
}

export function computeStandings(
  teams: readonly TeamRef[],
  matches: readonly MatchResult[],
  cfg: StandingsConfig = DEFAULT_STANDINGS_CONFIG,
): StandingRow[] {
  const withdrawn = new Set(teams.filter((t) => t.withdrawn).map((t) => t.id));
  const policy = cfg.withdrawnPolicy ?? "annul";
  const valid = matches.filter(
    (m) =>
      countsForStandings(m) &&
      (policy === "keep" || (!withdrawn.has(m.homeTeamId) && !withdrawn.has(m.awayTeamId))),
  );

  const rows = new Map(teams.map((t) => [t.id, emptyRow(t)]));
  accumulate(rows, valid, cfg);
  const fairPlay = new Map(teams.map((t) => [t.id, t.fairPlayPoints ?? 0]));

  const compareBy = (a: StandingRow, b: StandingRow, tb: Tiebreaker, tied: StandingRow[]): number => {
    switch (tb) {
      case "points":
        return b.points - a.points;
      case "goal_difference":
        return b.goalDifference - a.goalDifference;
      case "goals_for":
        return b.goalsFor - a.goalsFor;
      case "goals_against":
        return a.goalsAgainst - b.goalsAgainst;
      case "wins":
        return b.won - a.won;
      case "fair_play":
        return (fairPlay.get(a.teamId) ?? 0) - (fairPlay.get(b.teamId) ?? 0);
      case "head_to_head": {
        // Mini-tabla solo entre los equipos empatados.
        const ids = new Set(tied.map((r) => r.teamId));
        // Si falta algún enfrentamiento entre los empatados, la mini-tabla no es
        // comparable: el criterio no decide y se pasa al siguiente.
        const pendingAmong = matches.some(
          (m) => ids.has(m.homeTeamId) && ids.has(m.awayTeamId) && !countsForStandings(m) && m.status !== "cancelled",
        );
        if (pendingAmong) return 0;
        if (cfg.headToHeadMeetings !== undefined) {
          const tiedIds = [...ids];
          for (let x = 0; x < tiedIds.length; x++) {
            for (let y = x + 1; y < tiedIds.length; y++) {
              const pair = new Set([tiedIds[x], tiedIds[y]]);
              const met = valid.filter((m) => pair.has(m.homeTeamId) && pair.has(m.awayTeamId)).length;
              if (met !== cfg.headToHeadMeetings) return 0;
            }
          }
        }
        const mini = new Map(
          tied.map((r) => [r.teamId, emptyRow({ id: r.teamId, name: r.teamName })]),
        );
        accumulate(
          mini,
          valid.filter((m) => ids.has(m.homeTeamId) && ids.has(m.awayTeamId)),
          cfg,
        );
        const ma = mini.get(a.teamId) as StandingRow;
        const mb = mini.get(b.teamId) as StandingRow;
        return mb.points - ma.points || mb.goalDifference - ma.goalDifference || mb.goalsFor - ma.goalsFor;
      }
    }
  };

  // Ordena por criterios en cascada; head_to_head se evalúa dentro del grupo empatado.
  let nextTieGroup = 1;
  const sortGroup = (group: StandingRow[], criteria: Tiebreaker[]): StandingRow[] => {
    if (group.length <= 1 || criteria.length === 0) {
      if (group.length > 1) {
        const id = nextTieGroup++;
        for (const r of group) {
          r.unresolvedTie = true;
          r.tieGroup = id;
        }
      }
      return [...group].sort((a, b) => a.teamName.localeCompare(b.teamName, "es"));
    }
    const [first, ...rest] = criteria as [Tiebreaker, ...Tiebreaker[]];
    const sorted = [...group].sort((a, b) => compareBy(a, b, first, group));
    const result: StandingRow[] = [];
    let i = 0;
    while (i < sorted.length) {
      let j = i + 1;
      while (j < sorted.length && compareBy(sorted[i] as StandingRow, sorted[j] as StandingRow, first, group) === 0) j++;
      result.push(...sortGroup(sorted.slice(i, j), rest));
      i = j;
    }
    return result;
  };

  const active = [...rows.values()].filter((r) => !r.withdrawn);
  const retired = [...rows.values()].filter((r) => r.withdrawn);
  const criteria: Tiebreaker[] = cfg.tiebreakers.includes("points")
    ? cfg.tiebreakers
    : ["points", ...cfg.tiebreakers];
  const ordered = [...sortGroup(active, criteria), ...retired.sort((a, b) => a.teamName.localeCompare(b.teamName, "es"))];
  ordered.forEach((r, idx) => (r.position = idx + 1));
  return ordered;
}
