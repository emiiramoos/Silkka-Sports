/** Textos de capacidad de un plan. Los números viven en la tabla `plans`. */
export function competitionsText(max: number | null) {
  if (max == null) return "Torneos sin límite";
  return max === 1 ? "1 torneo a la vez" : `${max} torneos a la vez`;
}

export function leaguesText(max: number | null) {
  if (max == null) return "Ligas ilimitadas";
  return max === 1 ? "1 liga activa" : `${max} ligas activas`;
}
