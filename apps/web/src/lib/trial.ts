const DAY = 86_400_000;

export const trialDate = (until: string) => new Date(until).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });

/** Días que quedan de prueba, contando el de hoy. 0: ya terminó. `null`: la liga no está en prueba. */
export function trialDaysLeft(until: string | null | undefined, now = Date.now()) {
  if (!until) return null;
  return Math.max(0, Math.ceil((Date.parse(until) - now) / DAY));
}
