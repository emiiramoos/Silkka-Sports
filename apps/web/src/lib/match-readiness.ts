/**
 * D-15b · «A punto de empezar»: el registro de jugadores por QR se abre poco antes del partido.
 * El partido solo se inicia desde su hora programada (eso lo exige la base de datos).
 */
export const CHECKIN_OPENS_MINUTES = 20;

export type Readiness =
  | { state: "open" }
  | { state: "early"; opensAt: Date }
  | { state: "unscheduled" };

/** undefined = copia vieja sin la hora: no se bloquea (decide el servidor). */
export function checkinReadiness(scheduledAt: string | null | undefined, now: number, minutes = CHECKIN_OPENS_MINUTES): Readiness {
  if (scheduledAt === undefined) return { state: "open" };
  if (scheduledAt === null) return { state: "unscheduled" };
  const opensAt = new Date(new Date(scheduledAt).getTime() - minutes * 60_000);
  if (Number.isNaN(opensAt.getTime())) return { state: "open" };
  return now >= opensAt.getTime() ? { state: "open" } : { state: "early", opensAt };
}
