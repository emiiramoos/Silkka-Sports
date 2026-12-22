import { readAll } from "../lib/league-data.ts";
import { money } from "../lib/license-price.ts";
import { supabase, type Tables } from "../lib/supabase.ts";
import { expiredOn } from "../lib/tournament-term.ts";
import { must } from "../lib/useAsync.ts";
import type { League } from "./rules.ts";

// Solo se usa el cliente de la sesión. No se mandan preguntas ni selecciones del chat.
export async function loadLeagues(org?: string): Promise<League[]> {
  if (!org || import.meta.env.VITE_PREVIEW === "1") return [];
  const [leagues, tournaments, organization, letters] = await Promise.all([
    readAll((a, b) => supabase.from("leagues").select("id,name,modality,settings")
      .eq("organization_id", org).eq("status", "active").order("name").order("id").range(a, b)),
    readAll((a, b) => supabase.from("competitions")
      .select("id,name,rules,ends_on,season:seasons!competitions_organization_id_season_id_fkey(league_id)")
      .eq("organization_id", org).eq("status", "active").is("finished_at", null).is("champion_team_id", null)
      .order("id").range(a, b)),
    supabase.from("organizations").select("timezone").eq("id", org).single().then(must),
    readAll((a, b) => supabase.from("tournament_letters").select("competition_id")
      .eq("organization_id", org).is("category_id", null).order("id").range(a, b)),
  ]);
  const blocked = new Set(letters.map(t => t.competition_id));
  const active = tournaments.filter(t => !blocked.has(t.id) && !expiredOn(t.ends_on, organization.timezone));
  return leagues.map(league => ({
    ...league, tournaments: active.filter(t => t.season?.league_id === league.id),
  }));
}

type Plan = Pick<Tables<"plans">, "category_price_cents" | "max_active_leagues" | "max_active_competitions" |
  "max_teams" | "max_category_teams" | "max_players" | "max_admins">;

const count = (n: number | null, one: string, many: string) =>
  n === null ? "sin límite de " + many : n + " " + (n === 1 ? one : many);

export function catalog(plan: Plan | undefined, months: number | null | undefined, billing: { mode?: string; ready: boolean; loading: boolean }) {
  const limits = plan ? [
    count(plan.max_active_leagues, "liga activa", "ligas activas"),
    count(plan.max_active_competitions, "torneo activo", "torneos activos"),
    count(plan.max_teams, "equipo", "equipos"),
    count(plan.max_players, "jugador", "jugadores"),
    count(plan.max_admins, "administrador", "administradores"),
  ] : [];
  const notice = billing.loading ? "Consultando el modo de pago…" : !billing.ready ? "No se pudo confirmar la disponibilidad del pago."
    : billing.mode === "stripe_test" ? "Stripe está en modo de prueba, sin cargos reales."
    : billing.mode === "invite" ? "Las compras en línea todavía no están abiertas: escríbenos y lo agregamos a tu liga."
    : billing.mode === "simulated" ? "Modo de prueba sin cargos reales." : "";
  return (text: string) => text
    .replace("{price}", plan ? money(plan.category_price_cents) + " MXN" : "la tarifa indicada en Precios")
    .replace("{limits}", plan ? `Silkka Pro por organización · ${limits.join(", ")}. Por categoría, hasta ${plan.max_category_teams} equipos.`
      : "Consulta los límites vigentes en tu panel.")
    .replace("{term}", months ? `El máximo es de ${months} meses.` : "El formulario indica el máximo de meses.")
    .replace("{billing}", notice).trim();
}
