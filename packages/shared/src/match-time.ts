/**
 * Conversión entre la hora local de la organización (lo que escribe el
 * organizador en un campo datetime-local) y el instante UTC que guarda la BD.
 */

function offsetAt(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(({ type, value }) => [type, value]));
  const wall = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  return wall - Math.floor(instant / 1000) * 1000;
}

/** "2027-02-06T10:30" en la zona indicada → ISO UTC. undefined si no es válido. */
export function zonedInputToIso(local: string, timeZone: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return undefined;
  const guess = Date.parse(`${local}:00Z`);
  if (!Number.isFinite(guess)) return undefined;
  // Dos pasadas para cubrir cambios de horario.
  let instant = guess - offsetAt(guess, timeZone);
  instant = guess - offsetAt(instant, timeZone);
  return new Date(instant).toISOString();
}

/** Instante ISO → valor para un input datetime-local en la zona indicada. */
export function isoToZonedInput(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  const instant = Date.parse(iso);
  return new Date(instant + offsetAt(instant, timeZone)).toISOString().slice(0, 16);
}
