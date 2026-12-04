/**
 * Generación de calendarios (round-robin por método del círculo).
 * - Número impar de equipos: se agrega un "descanso" (bye).
 * - Doble vuelta: segunda vuelta con localías invertidas.
 * - Número par: alterna la localía del equipo fijo por jornada y la del resto
 *   por posición (diferencia máxima de 1 localía entre equipos).
 * - Número impar: orientación cíclica (i recibe a j si (j - i) mod n ∈ [1, (n-1)/2]),
 *   que da exactamente (n-1)/2 localías a cada equipo tras quitar los descansos.
 */

export interface Fixture {
  round: number;
  home: string;
  away: string;
}

export interface RoundRobinOptions {
  doubleRound?: boolean;
  /** Si se proporciona, baraja los equipos de forma determinista. */
  seed?: number;
}

export const BYE = "__BYE__";

/** PRNG determinista (mulberry32) para resultados reproducibles. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const rnd = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function roundRobin(teamIds: readonly string[], opts: RoundRobinOptions = {}): Fixture[] {
  const unique = new Set(teamIds);
  if (unique.size !== teamIds.length) throw new Error("IDs de equipo duplicados");
  if (unique.has(BYE)) throw new Error(`"${BYE}" es un identificador reservado`);
  if (teamIds.length < 2) return [];

  const teams = opts.seed === undefined ? [...teamIds] : shuffle(teamIds, opts.seed);
  const odd = teams.length % 2 === 1;
  const realCount = teams.length;
  const index = new Map(teams.map((t, i) => [t, i]));
  if (odd) teams.push(BYE);

  const n = teams.length;
  const rounds = n - 1;
  const half = n / 2;
  const fixtures: Fixture[] = [];
  let rotation = teams.slice(1);
  const fixed = teams[0] as string;

  for (let r = 0; r < rounds; r++) {
    const current = [fixed, ...rotation];
    for (let i = 0; i < half; i++) {
      const a = current[i] as string;
      const b = current[n - 1 - i] as string;
      if (a === BYE || b === BYE) continue;
      // Alterna localía: el equipo fijo alterna por jornada; el resto según la
      // paridad de su posición (que cambia cada jornada al rotar).
      let swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
      if (odd) {
        const d = ((index.get(b) as number) - (index.get(a) as number) + realCount) % realCount;
        swap = d > (realCount - 1) / 2;
      }
      fixtures.push({ round: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    rotation = [rotation[rotation.length - 1] as string, ...rotation.slice(0, -1)];
  }

  if (opts.doubleRound) {
    const second = fixtures.map((f) => ({ round: f.round + rounds, home: f.away, away: f.home }));
    fixtures.push(...second);
  }
  return fixtures;
}

export interface SlotOptions {
  /** Fecha (ISO) de la primera jornada. */
  firstDate: string;
  /** Días entre jornadas. */
  daysBetweenRounds?: number;
  /** Horarios de inicio dentro del día, "HH:MM". */
  kickoffTimes: string[];
  /** Canchas disponibles en paralelo. */
  venues: string[];
  /** Zona horaria representada como offset fijo, p. ej. "-06:00" (CDMX). */
  utcOffset?: string;
}

export interface ScheduledFixture extends Fixture {
  scheduledAt: string; // ISO 8601
  venue: string;
}

/**
 * Asigna fecha, hora y cancha a cada partido. Falla si la jornada no cabe en
 * los slots disponibles (horarios × canchas), para no generar traslapes.
 */
export function assignSlots(fixtures: readonly Fixture[], opts: SlotOptions): ScheduledFixture[] {
  const days = opts.daysBetweenRounds ?? 7;
  const offset = opts.utcOffset ?? "-06:00";
  if (new Set(opts.kickoffTimes).size !== opts.kickoffTimes.length) throw new Error("Horarios duplicados");
  if (new Set(opts.venues).size !== opts.venues.length) throw new Error("Canchas duplicadas");
  const capacity = opts.kickoffTimes.length * opts.venues.length;
  if (capacity === 0) throw new Error("Se requiere al menos un horario y una cancha");

  const byRound = new Map<number, Fixture[]>();
  for (const f of fixtures) byRound.set(f.round, [...(byRound.get(f.round) ?? []), f]);

  const out: ScheduledFixture[] = [];
  const base = new Date(`${opts.firstDate}T00:00:00Z`);
  for (const [round, list] of [...byRound.entries()].sort((a, b) => a[0] - b[0])) {
    if (list.length > capacity) {
      throw new Error(`La jornada ${round} tiene ${list.length} partidos y solo hay ${capacity} espacios`);
    }
    const day = new Date(base.getTime() + (round - 1) * days * 86_400_000).toISOString().slice(0, 10);
    list.forEach((f, idx) => {
      const time = opts.kickoffTimes[Math.floor(idx / opts.venues.length)] as string;
      const venue = opts.venues[idx % opts.venues.length] as string;
      out.push({ ...f, scheduledAt: `${day}T${time}:00${offset}`, venue });
    });
  }
  return out;
}
