// Sumar meses de calendario como PostgreSQL, ajustando al último día del mes.
export function overTerm(start: string, end: string, months: number) {
  if (!start || !end) return false;
  const limit = new Date(start + "T00:00:00Z");
  const day = limit.getUTCDate();
  limit.setUTCMonth(limit.getUTCMonth() + months + 1, 0);
  limit.setUTCDate(Math.min(day, limit.getUTCDate()));
  if (!Number.isFinite(limit.getTime()) || limit.getUTCFullYear() > 9999) return false;
  return end > limit.toISOString().split("T")[0]!;
}

export function expiredOn(end: string, timezone: string, now = new Date()) {
  return end < now.toLocaleDateString("sv-SE", { timeZone: timezone });
}

export function shortDate(iso: string) {
  return iso.split("-").reverse().join("/");
}
