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

export interface AvailabilityWindow {
  weekday: number;
  starts_at: string;
  ends_at: string;
}

export interface VenueSlots {
  id: string;
  fields_count: number;
  availability: AvailabilityWindow[];
}

export interface ScheduleBooking {
  scheduledAt: string;
  durationMinutes: number;
  venue: string | null;
  fieldNumber: number | null;
  home: string;
  away: string;
}

export interface CalendarOptions {
  firstDate: string;
  lastDate: string;
  daysBetweenRounds?: number;
  kickoffTimes?: string[];
  durationMinutes: number;
  venues: VenueSlots[];
  blackoutDates?: string[];
  timezone: string;
  bookings?: readonly ScheduleBooking[];
}

export interface ScheduledFixture extends Fixture {
  scheduledAt: string; // ISO 8601
  venue: string;
  fieldNumber?: number;
}

export interface FieldFixture extends ScheduledFixture {
  fieldNumber: number;
}

/**
 * Asigna fecha, hora y cancha a cada partido. Falla si la jornada no cabe en
 * los slots disponibles (horarios × canchas), para no generar traslapes.
 */
export function assignSlots(fixtures: readonly Fixture[], opts: CalendarOptions): FieldFixture[];
export function assignSlots(fixtures: readonly Fixture[], opts: SlotOptions): ScheduledFixture[];
export function assignSlots(fixtures: readonly Fixture[], opts: SlotOptions | CalendarOptions): ScheduledFixture[] {
  if ("timezone" in opts) return assignCalendar(fixtures, opts);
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

const DAY = 86_400_000;
const MINUTE = 60_000;

function wallClock(format: Intl.DateTimeFormat, instant: number): number {
  const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  return Date.parse(`${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
}

function assignCalendar(fixtures: readonly Fixture[], opts: CalendarOptions): FieldFixture[] {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: opts.timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const first = Date.parse(opts.firstDate + "T00:00:00Z");
  const last = Date.parse(opts.lastDate + "T00:00:00Z");
  const spacing = opts.daysBetweenRounds ?? 7;
  const span = opts.durationMinutes * MINUTE;
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first
    || !Number.isInteger(spacing) || spacing < 1
    || !Number.isInteger(opts.durationMinutes) || opts.durationMinutes < 1 || opts.durationMinutes > 720) {
    throw new Error("Revisa las fechas de temporada, la duración y los días entre jornadas.");
  }
  const blackout = new Set(opts.blackoutDates ?? []);
  const bookings = (opts.bookings ?? []).map((booking) => {
    const start = Date.parse(booking.scheduledAt);
    return { ...booking, start, end: start + booking.durationMinutes * MINUTE };
  });
  const rounds = [...new Set(fixtures.map((fixture) => fixture.round))].sort((a, b) => a - b);
  const scheduled: FieldFixture[] = [];
  let day = first;
  let priorRound = 1;
  for (const round of rounds) {
    day += (round - priorRound) * spacing * DAY;
    priorRound = round;
    const pending = fixtures.filter((fixture) => fixture.round === round);
    for (; pending.length && day <= last; day += DAY) {
      const date = new Date(day).toISOString().slice(0, 10);
      if (blackout.has(date)) continue;
      const weekday = new Date(day).getUTCDay();
      const offsets = [...new Set([-DAY, 0, DAY].map((delta) => wallClock(format, day + delta) - (day + delta)))];
      const relevant = bookings.filter(({ start, end }) => start < day + 2 * DAY && end > day - DAY);
      const candidates = opts.venues.flatMap((venue) => {
        const windows = venue.availability.filter((window) => window.weekday === weekday);
        return windows.flatMap((window) => {
          const clock = (time: string) => Date.parse(`${date}T${time.length === 5 ? `${time}:00` : time}Z`);
          const start = Math.ceil(clock(window.starts_at) / MINUTE) * MINUTE;
          const end = clock(window.ends_at);
          const starts: number[] = [];
          if (opts.kickoffTimes?.length) {
            starts.push(...opts.kickoffTimes.map((time) => Date.parse(`${date}T${time}:00Z`)));
          } else {
            const openings = new Set([start]);
            for (const booking of relevant) {
              const at = wallClock(format, Math.ceil(booking.end / MINUTE) * MINUTE);
              if (at > start && at + span <= end) openings.add(at);
            }
            for (const opening of openings) {
              for (let at = opening; at + span <= end; at += span) starts.push(at);
            }
          }
          return starts.flatMap((local) => offsets.flatMap((offset) => {
            if (local < start || local + span > end) return [];
            const at = local - offset;
            // Saltar horas inexistentes y partidos cuyo reloj cambia durante el juego.
            return wallClock(format, at) === local && wallClock(format, at + span - 1000) === local + span - 1000
              ? Array.from({ length: venue.fields_count }, (_, index) => ({ at, venue: venue.id, field: index + 1 }))
              : [];
          }));
        });
      }).sort((a, b) => a.at - b.at);
      const today: { fixture: FieldFixture; at: number }[] = [];
      for (const slot of candidates) {
        if (!pending.length) break;
        const conflicts = today.filter(({ at }) => at + span > slot.at);
        if (conflicts.some(({ fixture }) => fixture.venue === slot.venue && fixture.fieldNumber === slot.field)) continue;
        const reserved = relevant.filter(({ start, end }) => start < slot.at + span && end > slot.at);
        if (reserved.some((booking) => booking.venue === slot.venue
          && (booking.fieldNumber === null || booking.fieldNumber === slot.field))) continue;
        const busy = new Set([
          ...conflicts.flatMap(({ fixture }) => [fixture.home, fixture.away]),
          ...reserved.flatMap((booking) => [booking.home, booking.away]),
        ]);
        const index = pending.findIndex((fixture) => !busy.has(fixture.home) && !busy.has(fixture.away));
        if (index === -1) continue;
        const [fixture] = pending.splice(index, 1);
        const entry = { ...fixture!, scheduledAt: new Date(slot.at).toISOString(), venue: slot.venue, fieldNumber: slot.field };
        today.push({ fixture: entry, at: slot.at });
        scheduled.push(entry);
      }
      if (!pending.length) break;
    }
    if (pending.length) {
      const remaining = fixtures.length - scheduled.length;
      throw new Error(`${remaining === 1 ? "Falta 1 partido" : `Faltan ${remaining} partidos`} por acomodar. Agrega horarios o canchas, o amplía la temporada.`);
    }
  }
  return scheduled;
}

export function groupRoundRobin(teamIds: readonly string[], groupCount: number, seed: number) {
  if (!Number.isInteger(groupCount) || groupCount < 2 || groupCount * 2 > teamIds.length) {
    throw new Error("Cada grupo necesita al menos dos equipos.");
  }
  if (new Set(teamIds).size !== teamIds.length) throw new Error("IDs de equipo duplicados");
  const groups = Array.from({ length: groupCount }, () => [] as string[]);
  shuffle(teamIds, seed).forEach((id, index) => {
    const row = Math.floor(index / groupCount);
    const column = index % groupCount;
    groups[row % 2 === 0 ? column : groupCount - 1 - column]!.push(id);
  });
  return groups.map((teams, index) => ({ number: index + 1, teams, fixtures: roundRobin(teams) }));
}
