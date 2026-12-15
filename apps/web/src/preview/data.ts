import demoRates from "./plan-rates.json";
import type { Session } from "@supabase/supabase-js";
import type { MembershipInfo } from "../lib/session.tsx";
import type { Tables } from "../lib/supabase.ts";
import type { MatchEvent } from "@silkka/shared";

const date = "2027-02-06T23:00:00Z";
export const organizationName = "Organización Ficticia Horizonte";
export const demoSession: Session = {
  access_token: "", refresh_token: "", token_type: "bearer", expires_in: 0,
  user: { id: "cuenta-ficticia", aud: "", created_at: date, email: "demo@example.invalid", app_metadata: {}, user_metadata: {} },
};
export const memberships: MembershipInfo[] = [{
  organizationId: "horizonte", organizationName, organizationSlug: "horizonte",
  roles: ["owner", "referee", "player"], organizationRoles: ["owner", "referee", "player"],
}];

const planFeatures = [
  "public_portal", "digital_credentials", "finance_basic", "advanced_referee_tools", "custom_branding",
  "finance_reports", "sponsors", "multi_venue", "advanced_stats", "ad_slots", "priority_support",
];
const planRows = [
  ["silkka_pro", "Silkka Pro", 0, null, 200, 4000, 11, 0, 0],
] as const;
export const plans: Tables<"plans">[] = planRows.map(([id, name, price, competitions, teams, players, features, trial, credentials], index) => ({
  included_credentials: credentials, max_active_competitions: competitions, extra_competition_price_cents: 30000, ...demoRates,
  credential_bulk_threshold: 1000, credential_pack_sizes: [25, 50, 100, 250], max_category_teams: 20, max_categories_per_order: 100, volume_discounts: [{ min_categories: 3, percent: 10 }, { min_categories: 11, percent: 20 }],
  id, name, price_cents: price, max_active_leagues: 1, max_teams: teams, max_players: players,
  max_admins: 3, sort_order: index + 1, trial_days: trial, grace_days: 7,
  features: Object.fromEntries(planFeatures.map((feature, i) => [feature, i < features])),
  currency: "MXN", billing_interval: "month", description: null, created_at: date,
  updated_at: date, is_active: true, is_public: true,
}));

const programDefaults = { is_active: true, updated_at: date, valid_from: null, valid_until: null };
export const playerPlus = {
  ...programDefaults, id: "player_plus", plan_id: null, audience: "player", name: "Player Plus",
  discount_pct: 5, membership_price_cents: 29900, sort_order: 3, summary: "Beneficios para uso personal.",
};
const programs: Tables<"benefit_programs">[] = [
  { ...programDefaults, id: "profesional", plan_id: "profesional", audience: "organization", name: "Pro",
    discount_pct: 10, membership_price_cents: null, sort_order: 1, summary: "Producción deportiva y productos de línea Silkka." },
  { ...programDefaults, id: "empresarial", plan_id: "empresarial", audience: "organization", name: "Elite",
    discount_pct: 15, membership_price_cents: null, sort_order: 2, summary: "Producción, productos de línea y proyectos especiales." },
];

// Categorías públicas del seed de demostración.
const categoryRows = [
  ["uniformes-deportivos", "Uniformes deportivos", "Uniformes deportivos bajo pedido.", "production", false, 5, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 1],
  ["uniformes-staff", "Uniformes de entrenadores y staff", "Uniformes de entrenadores y staff bajo pedido.", "production", false, 5, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 2],
  ["confeccion", "Confección y personalización", "Confección y personalización bajo pedido.", "production", false, 5, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 3],
  ["bordados", "Bordados", "Bordados bajo pedido.", "production", false, 5, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 4],
  ["sublimados", "Sublimados", "Sublimados bajo pedido.", "production", false, 5, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 5],
  ["productos-linea", "Productos de línea Silkka", "Botes, termos, tazas, plumas, libretas, gorras, mochilas, bolsas, maletas, accesorios y promocionales.", "product_line", false, 1, null, "Sujeto al mínimo de pedido y a disponibilidad.", "El envío se cotiza por separado.", 6],
  ["proyectos-especiales", "Proyectos especiales", "Proyectos especiales bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 7],
  ["gran-volumen", "Gran volumen", "Gran volumen bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 8],
  ["fabricacion", "Fabricación personalizada", "Fabricación personalizada bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 9],
  ["uniformes-empresariales", "Uniformes empresariales y de eventos", "Uniformes empresariales y de eventos bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 10],
  ["corporativos", "Proyectos corporativos", "Proyectos corporativos bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 11],
  ["colectivos", "Pedidos colectivos", "Pedidos colectivos bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 12],
  ["aliados", "Productos de aliados", "Productos de aliados bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 13],
  ["soluciones", "Soluciones especiales", "Soluciones especiales bajo pedido.", "special", true, 20, "El mayoreo se confirma en la cotización.", "La disponibilidad y los tiempos se confirman antes de producir.", "El envío se cotiza por separado.", 14],
] as const;
const categories: Tables<"benefit_categories">[] = categoryRows.map(([slug, name, description, tier_group, requires_quote, min_quantity, wholesale_terms, conditions, exclusions, sort_order]) => ({
  id: slug, slug, name, description, tier_group, requires_quote, min_quantity, wholesale_terms, conditions, exclusions, sort_order, is_active: true, created_at: date, updated_at: date,
}));
const assignments = [
  { program_id: "profesional", category_id: "uniformes-deportivos" },
  { program_id: "empresarial", category_id: "uniformes-deportivos" },
  { program_id: "profesional", category_id: "uniformes-staff" },
  { program_id: "empresarial", category_id: "uniformes-staff" },
  { program_id: "profesional", category_id: "confeccion" },
  { program_id: "empresarial", category_id: "confeccion" },
  { program_id: "player_plus", category_id: "confeccion" },
  { program_id: "profesional", category_id: "bordados" },
  { program_id: "empresarial", category_id: "bordados" },
  { program_id: "player_plus", category_id: "bordados" },
  { program_id: "profesional", category_id: "sublimados" },
  { program_id: "empresarial", category_id: "sublimados" },
  { program_id: "player_plus", category_id: "sublimados" },
  { program_id: "profesional", category_id: "productos-linea" },
  { program_id: "empresarial", category_id: "productos-linea" },
  { program_id: "player_plus", category_id: "productos-linea" },
  { program_id: "empresarial", category_id: "proyectos-especiales" },
  { program_id: "empresarial", category_id: "gran-volumen" },
  { program_id: "empresarial", category_id: "fabricacion" },
  { program_id: "empresarial", category_id: "uniformes-empresariales" },
  { program_id: "empresarial", category_id: "corporativos" },
  { program_id: "empresarial", category_id: "colectivos" },
  { program_id: "empresarial", category_id: "aliados" },
  { program_id: "empresarial", category_id: "soluciones" },
];
export const benefits = { programs, categories, assignments, agreements: [] };

const league = { id: "apertura", slug: "apertura", name: "Liga Apertura Ficticia", status: "active", is_public: false } as const;
export const competitionSlots = {
  max_active: null, regular_active: 1, extra_active: 0, extras_available: 0, extra_price_cents: 30000, credentials_per_competition: 0,
};

export function dashboard(orgId: string) {
  return {
    orgId, org: { name: organizationName, slug: "horizonte", timezone: "America/Mexico_City" },
    sub: { status: "active" as const, plans: plans[0] },
    leagues: [league], teams: 16, players: 272, pending: 3,
    competitions: [
      { id: "torneo-ficticio", name: "Torneo Apertura", season: "Apertura 2027", league: league.id, phase: "Fase regular", extra: false },
      { id: "torneo-pasado", name: "Torneo Clausura", season: "Clausura 2026", league: league.id, phase: "Terminado", extra: false },
    ],
    slots: competitionSlots,
    finance: { incomePaid: 3840000, incomePending: 560000, expensePaid: 1320000, expensePending: 220000 },
  };
}

export const workTeam = {
  members: [
    { id: "admin-ficticio", display_name: "Ari Ficticia", role: "league_admin" as const, league_id: "", team_id: "", removable: true },
    { id: "staff-ficticio", display_name: "Sol Ficticio", role: "coordinator" as const, league_id: league.id, team_id: "", removable: true },
  ],
  pending: [{ id: "invitacion-ficticia", email: "invitacion@example.invalid", role: "referee" as const, league_id: league.id, team_id: "", player_id: "", expires_at: date }],
  leagues: [[league.id, league.name]] as [string, string][],
  teams: [], catalog: [],
  adminPermissions: [{ id: "admin-ficticio", user_id: "perfil-ficticio", permissions: ["sports.manage", "results.manage"] }],
};

const teams = [{ id: "cima", name: "Club Cima Ficticio" }, { id: "brisa", name: "Club Brisa Ficticio" }];
const roster = teams.flatMap((team) => Array.from({ length: 14 }, (_, index) => ({
  id: `${team.id}-${index + 1}`, display_name: `Jugador demo ${index + 1}`,
  jersey_number: index + 1, team_id: team.id,
})));
const match = {
  id: "jornada-ficticia", organization_id: "horizonte", status: "in_progress" as const,
  home_team_id: "cima", away_team_id: "brisa",
};
export const refereeMatches = [
  { id: match.id, round: 6, scheduled_at: date, status: match.status, home: teams[0], away: teams[1], home_score: null, away_score: null },
  { id: "proxima-jornada", round: 7, scheduled_at: "2027-02-13T23:00:00Z", status: "scheduled" as const,
    home: { name: "Club Alba Ficticio" }, away: { name: "Club Sur Ficticio" }, home_score: null, away_score: null },
  { id: "jornada-anterior", round: 5, scheduled_at: "2027-01-30T23:00:00Z", status: "approved" as const,
    home: { name: "Club Sur Ficticio" }, away: { name: "Club Alba Ficticio" }, home_score: 2, away_score: 1 },
];
export function refereeCapture(matchId: string) {
  if (matchId === "proxima-jornada") {
    return { match: { ...match, id: matchId, status: "scheduled" as const },
      teams: [{ id: "cima", name: "Club Alba Ficticio" }, { id: "brisa", name: "Club Sur Ficticio" }], roster, synced: [] };
  }
  const synced: MatchEvent[] = [
    { clientEventId: "gol-ficticio", matchId: match.id, type: "goal", teamId: "cima", playerId: "cima-1" },
    { clientEventId: "tarjeta-ficticia", matchId: match.id, type: "yellow_card", teamId: "brisa", playerId: "brisa-3", minute: 64 },
  ];
  return { match, teams, roster, synced };
}

export const wellnessContent = [{
  id: "entrenamiento-ficticio", title: "Preparación para el partido", category: "training",
  instructions: "Ejemplo de cómo se muestra una actividad del plan semanal.",
  rationale: "La semana se organiza según la fecha del próximo encuentro.",
  precautions: "Consulta al personal deportivo o de salud de tu equipo.",
  day_from: -2, day_to: 0, audience: "adult", positions: null, is_active: true,
  review_status: "draft", references: [1],
}];

export const store = {
  categories: categories.filter(({ slug }) => slug === "uniformes-deportivos"),
  products: [{
    id: "uniforme-de-ejemplo", category_id: "uniformes-deportivos", sku: "DEMO-UNIFORME",
    name: "Uniforme deportivo", description: "Producto ficticio de demostración.", unit: "juego",
    public_price_cents: 40000, min_quantity: 5, benefit_eligible: true, is_active: true, requires_quote: false, sort_order: 1,
  }],
};
