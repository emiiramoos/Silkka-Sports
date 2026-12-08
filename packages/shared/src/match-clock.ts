/**
 * Reloj del partido que lleva el árbitro. Todo se calcula con marcas de tiempo
 * (no con contadores), así sobrevive recargas, bloqueo de pantalla y falta de señal.
 */
export type ClockPhase = "first_half" | "halftime" | "second_half" | "finished";

export interface MatchClock {
  phase: ClockPhase;
  half_minutes: number;
  first_start: string;
  first_added: number | null;
  first_end: string | null;
  second_start: string | null;
  second_added: number | null;
  second_end: string | null;
}

/** Tiempos de juego más comunes en ligas amateur de Fut 7 y Fut 11 (dos tiempos iguales). */
export const PLAY_FORMATS = [
  { minutes: 40, label: "40 minutos (2 tiempos de 20)" },
  { minutes: 50, label: "50 minutos (2 tiempos de 25)" },
  { minutes: 60, label: "1 hora (2 tiempos de 30)" },
  { minutes: 70, label: "70 minutos (2 tiempos de 35)" },
  { minutes: 80, label: "80 minutos (2 tiempos de 40)" },
  { minutes: 90, label: "90 minutos (2 tiempos de 45)" },
] as const;
export const DEFAULT_PLAY_MINUTES = 60;
export const ADDED_TIME_OPTIONS = [3, 5, 7] as const;
/** Minutos antes del final de cada tiempo en que se pregunta por el tiempo agregado. */
export const ADDED_TIME_WARNING_MINUTES = 2;

export const playFormatLabel = (minutes: number) =>
  PLAY_FORMATS.find((f) => f.minutes === minutes)?.label ?? `${minutes} minutos (2 tiempos de ${minutes / 2})`;

const PHASE_RANK: Record<ClockPhase, number> = { first_half: 1, halftime: 2, second_half: 3, finished: 4 };
export const phaseRank = (clock: MatchClock | null | undefined) => (clock ? PHASE_RANK[clock.phase] ?? 0 : 0);

export function startMatch(playMinutes: number, now: Date): MatchClock {
  return {
    phase: "first_half", half_minutes: Math.round(playMinutes / 2), first_start: now.toISOString(), first_added: null,
    first_end: null, second_start: null, second_added: null, second_end: null,
  };
}

/** Avanza a la siguiente fase. Lanza si la transición no corresponde. */
export function advance(clock: MatchClock, now: Date): MatchClock {
  const at = now.toISOString();
  switch (clock.phase) {
    case "first_half": return { ...clock, phase: "halftime", first_end: at };
    case "halftime": return { ...clock, phase: "second_half", second_start: at };
    case "second_half": return { ...clock, phase: "finished", second_end: at };
    default: throw new Error("El partido ya terminó.");
  }
}

export function setAddedTime(clock: MatchClock, minutes: number): MatchClock {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 15) throw new Error("Tiempo agregado inválido.");
  if (clock.phase === "first_half") return { ...clock, first_added: minutes };
  if (clock.phase === "second_half") return { ...clock, second_added: minutes };
  throw new Error("Solo se agrega tiempo con el balón en juego.");
}

export interface ClockReading {
  phase: ClockPhase | "not_started";
  half: 1 | 2 | null;
  /** Milisegundos del tiempo en curso (o del medio tiempo). */
  elapsedMs: number;
  /** Minutos reglamentarios del tiempo en curso. */
  regulationMs: number;
  /** Tiempo jugado más allá de lo reglamentario. */
  stoppageMs: number;
  /** Tiempo agregado elegido para el tiempo en curso (null = aún no se decide). */
  added: number | null;
  /** Pedir al árbitro el tiempo agregado. */
  askAdded: boolean;
  /** Ya se cumplió el reglamentario más el agregado. */
  timeUp: boolean;
  /** Minuto del partido para un evento (1-150). */
  minute: number | null;
}

export function readClock(clock: MatchClock | null | undefined, now: Date): ClockReading {
  const empty: ClockReading = { phase: "not_started", half: null, elapsedMs: 0, regulationMs: 0, stoppageMs: 0, added: null, askAdded: false, timeUp: false, minute: null };
  if (!clock) return empty;
  const t = now.getTime();
  const since = (iso: string | null) => (iso ? Math.max(0, t - Date.parse(iso)) : 0);
  const regulationMs = clock.half_minutes * 60_000;
  if (clock.phase === "halftime") return { ...empty, phase: "halftime", elapsedMs: since(clock.first_end), minute: clock.half_minutes };
  if (clock.phase === "finished") return { ...empty, phase: "finished", minute: clock.half_minutes * 2 };
  const half = clock.phase === "first_half" ? 1 : 2;
  const elapsedMs = since(half === 1 ? clock.first_start : clock.second_start);
  const added = half === 1 ? clock.first_added : clock.second_added;
  const offset = half === 1 ? 0 : clock.half_minutes;
  return {
    phase: clock.phase, half, elapsedMs, regulationMs, added,
    stoppageMs: Math.max(0, elapsedMs - regulationMs),
    askAdded: added === null && elapsedMs >= regulationMs - ADDED_TIME_WARNING_MINUTES * 60_000,
    timeUp: elapsedMs >= regulationMs + (added ?? 0) * 60_000,
    minute: Math.min(150, Math.max(1, offset + Math.floor(elapsedMs / 60_000) + 1)),
  };
}

/** "MM:SS" (minutos pueden pasar de 99 sin romper el formato). */
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Combina el reloj local y el del servidor: gana la fase más avanzada; a igual fase, el local. */
export function mergeClock(local: MatchClock | null | undefined, server: MatchClock | null | undefined): MatchClock | null {
  if (!local) return server ?? null;
  if (!server) return local;
  return phaseRank(server) > phaseRank(local) ? server : local;
}

/** Valida un reloj recibido (servidor o almacenamiento local). */
export function parseClock(value: unknown): MatchClock | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Partial<MatchClock>;
  if (!c.phase || !(c.phase in PHASE_RANK) || typeof c.half_minutes !== "number" || typeof c.first_start !== "string") return null;
  return {
    phase: c.phase, half_minutes: c.half_minutes, first_start: c.first_start,
    first_added: c.first_added ?? null, first_end: c.first_end ?? null, second_start: c.second_start ?? null,
    second_added: c.second_added ?? null, second_end: c.second_end ?? null,
  };
}
