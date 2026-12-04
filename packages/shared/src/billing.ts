/**
 * Reglas de suscripción y finanzas del negocio (Silkka Sports).
 * Todos los importes en CENTAVOS para evitar errores de punto flotante.
 */

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "grace" | "suspended" | "canceled" | "incomplete";

export interface PlanLimits {
  maxActiveLeagues: number;
  maxTeams: number;
  maxPlayers: number;
}

export interface Usage {
  activeLeagues: number;
  teams: number;
  players: number;
}

export type LimitResource = "leagues" | "teams" | "players";

/** Espejo en TS de app.enforce_plan_limits() para mensajes en la UI. La BD es la autoridad. */
export function canAdd(resource: LimitResource, usage: Usage, limits: PlanLimits, amount = 1): boolean {
  switch (resource) {
    case "leagues":
      return usage.activeLeagues + amount <= limits.maxActiveLeagues;
    case "teams":
      return usage.teams + amount <= limits.maxTeams;
    case "players":
      return usage.players + amount <= limits.maxPlayers;
  }
}

/** Espejo de app.org_is_writable(). Nunca se borran datos por falta de pago. */
export function isWritable(status: SubscriptionStatus): boolean {
  return status === "trialing" || status === "active" || status === "past_due" || status === "grace";
}

export interface SubscriptionClock {
  status: SubscriptionStatus;
  trialEndsAt?: Date | null;
  currentPeriodEnd?: Date | null;
  graceEndsAt?: Date | null;
  paid: boolean; // ¿el último cobro del periodo fue exitoso?
}

/**
 * Transición temporal de estado (job diario). Secuencia:
 * trialing → (sin pago) past_due → grace → suspended. Con pago → active.
 */
export function nextStatus(s: SubscriptionClock, now: Date, graceDays = 7): { status: SubscriptionStatus; graceEndsAt?: Date } {
  if (s.status === "canceled") return { status: "canceled" };
  // Planes sin prueba: pendiente del primer pago hasta que se cobre (sin vencimiento automático).
  if (s.status === "incomplete") return s.paid ? { status: "active" } : { status: "incomplete" };
  if (s.paid && s.status !== "suspended") {
    if (s.currentPeriodEnd && now > s.currentPeriodEnd) return { status: "past_due" };
    return { status: "active" };
  }
  switch (s.status) {
    case "trialing":
      return s.trialEndsAt && now > s.trialEndsAt ? { status: "past_due" } : { status: "trialing" };
    case "active":
      return s.currentPeriodEnd && now > s.currentPeriodEnd ? { status: "past_due" } : { status: "active" };
    case "past_due":
      return { status: "grace", graceEndsAt: new Date(now.getTime() + graceDays * 86_400_000) };
    case "grace":
      return s.graceEndsAt && now > s.graceEndsAt ? { status: "suspended" } : { status: "grace" };
    case "suspended":
      return s.paid ? { status: "active" } : { status: "suspended" };
  }
}

// ---------------------------------------------------------------------------
// Finanzas: margen sobre precio de venta (política obligatoria del proyecto)
// ---------------------------------------------------------------------------

/**
 * Precio mínimo para un margen objetivo SOBRE EL PRECIO DE VENTA, incorporando
 * comisiones porcentuales sobre la venta (p. ej. 5% de procesamiento).
 *   precio = costo / (1 - margen - comisión)
 * Con comisión 0 y margen 30% => costo / 0.70.
 */
export function minPriceForMargin(costCents: number, margin = 0.3, feePct = 0): number {
  const denom = 1 - margin - feePct;
  if (denom <= 0) throw new Error("Margen + comisiones deben ser menores a 100%");
  return Math.ceil(costCents / denom);
}

/** Margen real sobre el precio de venta, descontando comisiones porcentuales. */
export function marginOnPrice(priceCents: number, costCents: number, feePct = 0): number {
  if (priceCents <= 0) return 0;
  return (priceCents - costCents - priceCents * feePct) / priceCents;
}

/**
 * Número mínimo de clientes para cubrir costos fijos mensuales con margen objetivo.
 * Cada cliente aporta precio × (1 - comisión).
 */
export function customersForTargetMargin(
  monthlyFixedCostCents: number,
  avgPriceCents: number,
  margin = 0.3,
  feePct = 0.05,
): number {
  const contribution = avgPriceCents * (1 - feePct - margin);
  if (contribution <= 0) throw new Error("El precio no cubre comisión y margen");
  return Math.ceil(monthlyFixedCostCents / contribution);
}

/**
 * Clientes necesarios para recuperar una inversión en `months` meses,
 * después de cubrir el costo operativo mensual.
 */
export function customersForPayback(
  investmentCents: number,
  months: number,
  monthlyFixedCostCents: number,
  avgPriceCents: number,
  feePct = 0.05,
): number {
  const netPerCustomer = avgPriceCents * (1 - feePct);
  return Math.ceil((monthlyFixedCostCents + investmentCents / months) / netPerCustomer);
}

export function formatMXN(cents: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);
}
