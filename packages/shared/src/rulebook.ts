/**
 * T-37 · Reglamento de una liga o torneo. Fútbol 11 parte de las Reglas de Juego de IFAB (las que usa la FIFA);
 * Fútbol 7 y rápido no los regula la FIFA, así que parten de una sugerencia de Silkka.
 * Los valores iniciales también están en `app.rulebook_defaults` (migración 6800): una prueba compara los dos.
 */
export type RuleModality = "f11" | "f7" | "rapido";

export interface Rulebook {
  players: number;
  min_players: number;
  substitutions: number;
  unlimited_substitutions: boolean;
  return_substitutions: boolean;
  half_time_minutes: number;
  offside: boolean;
  goalkeeper_seconds: number;
  /** Cuenta regresiva para saques de banda y de meta. Cero = no se usa. */
  restart_seconds: number;
  /** Expulsión temporal por amarilla. Cero = no se usa. */
  sin_bin_minutes: number;
  /** Espera antes de declarar default. */
  wait_minutes: number;
  ball_size: number;
  /** Reglas propias, escritas por la liga. */
  notes: string[];
  // Estas cinco ya existían: las usan el reloj y las sanciones automáticas.
  play_minutes: number;
  red_card_matches: number;
  double_yellow_matches: number;
  yellow_cards_for_suspension: number;
  yellow_suspension_matches: number;
}
export type RuleKey = keyof Rulebook;
export type RuleOrigin = "default" | "league" | "competition";

const cards = { red_card_matches: 1, double_yellow_matches: 1, yellow_cards_for_suspension: 5, yellow_suspension_matches: 1 };
export const RULEBOOK_DEFAULTS: Record<RuleModality, Rulebook> = {
  f11: { players: 11, min_players: 7, substitutions: 5, unlimited_substitutions: false, return_substitutions: false, half_time_minutes: 15,
    offside: true, goalkeeper_seconds: 8, restart_seconds: 5, sin_bin_minutes: 0, wait_minutes: 15, ball_size: 5, notes: [], play_minutes: 90, ...cards },
  f7: { players: 7, min_players: 5, substitutions: 5, unlimited_substitutions: true, return_substitutions: true, half_time_minutes: 10,
    offside: false, goalkeeper_seconds: 8, restart_seconds: 5, sin_bin_minutes: 0, wait_minutes: 15, ball_size: 5, notes: [], play_minutes: 60, ...cards },
  rapido: { players: 6, min_players: 4, substitutions: 5, unlimited_substitutions: true, return_substitutions: true, half_time_minutes: 5,
    offside: false, goalkeeper_seconds: 5, restart_seconds: 5, sin_bin_minutes: 2, wait_minutes: 10, ball_size: 5, notes: [], play_minutes: 60, ...cards },
};

/** Reglas de Fútbol 11 que sí fijan las Reglas de Juego. Lo demás lo decide cada competencia: es sugerencia de Silkka. */
const IFAB = new Set<RuleKey>(["players", "min_players", "substitutions", "unlimited_substitutions", "return_substitutions",
  "half_time_minutes", "offside", "goalkeeper_seconds", "restart_seconds", "play_minutes"]);
export const isIfabRule = (modality: RuleModality, key: RuleKey) => modality === "f11" && IFAB.has(key);

export const RULE_LIMITS = {
  players: [3, 11], min_players: [2, 11], substitutions: [0, 20], half_time_minutes: [0, 30], goalkeeper_seconds: [3, 30],
  restart_seconds: [0, 30], sin_bin_minutes: [0, 20], wait_minutes: [0, 60], ball_size: [3, 5], play_minutes: [20, 120],
  red_card_matches: [0, 20], double_yellow_matches: [0, 20], yellow_cards_for_suspension: [0, 20], yellow_suspension_matches: [0, 20],
} as const satisfies Partial<Record<RuleKey, readonly [number, number]>>;
export const MAX_NOTES = 12;
export const MAX_NOTE_LENGTH = 200;

const KEYS = Object.keys(RULEBOOK_DEFAULTS.f11) as RuleKey[];
const SHARED = new Set<RuleKey>(["play_minutes", "red_card_matches", "double_yellow_matches", "yellow_cards_for_suspension", "yellow_suspension_matches"]);
type Saved = { [key: string]: unknown } | null | undefined;

/** Lo que una liga o un torneo cambió: junta `rulebook` con las cinco claves que viven fuera de él. */
function overrides(saved: unknown): Partial<Rulebook> {
  const root = saved as Saved;
  const book = root?.rulebook as Saved;
  const out: Partial<Record<RuleKey, unknown>> = {};
  for (const key of KEYS) {
    const value = SHARED.has(key) ? root?.[key] : book?.[key];
    if (typeof value === typeof RULEBOOK_DEFAULTS.f11[key] && Array.isArray(value) === (key === "notes")) out[key] = value;
  }
  return out as Partial<Rulebook>;
}

/** Reglas que aplican y de dónde sale cada una. */
export function resolveRulebook(modality: RuleModality, leagueSettings?: unknown, competitionRules?: unknown) {
  const league = overrides(leagueSettings);
  const competition = overrides(competitionRules);
  // Una liga anterior sin tiempo guardado juega 60 minutos, igual que en la base.
  const rules = { ...RULEBOOK_DEFAULTS[modality], play_minutes: 60, ...league, ...competition };
  const origin = Object.fromEntries(KEYS.map((key) => [key, key in competition ? "competition"
    : sameRule(rules[key], RULEBOOK_DEFAULTS[modality][key]) ? "default" : "league"])) as Record<RuleKey, RuleOrigin>;
  return { rules, origin };
}

export const sameRule = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Lo que se manda a `save_rulebook`. En una liga van siempre el tiempo y las tarjetas; en un torneo, solo las
 * excepciones a su liga: lo demás se sigue heredando.
 */
export function rulebookChanges(rules: Rulebook, base: Rulebook, scope: "league" | "competition"): Partial<Rulebook> {
  return Object.fromEntries(KEYS.filter((key) => (scope === "league" && SHARED.has(key)) || !sameRule(rules[key], base[key]))
    .map((key) => [key, rules[key]]));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Valor en palabras, el mismo en el editor, el árbitro, el acta, el portal y la ayuda. */
export function ruleText(rules: Rulebook, key: Exclude<RuleKey, "notes" | "unlimited_substitutions">): string {
  const value = rules[key];
  switch (key) {
    case "players": return `${plural(rules.players, "jugador", "jugadores")} por equipo`;
    case "min_players": return `${plural(rules.min_players, "jugador", "jugadores")} como mínimo`;
    case "substitutions": return rules.unlimited_substitutions ? "Sin límite" : rules.substitutions ? `${plural(rules.substitutions, "cambio", "cambios")} por equipo` : "Sin cambios";
    case "return_substitutions": return value ? "Quien sale puede volver a entrar" : "Quien sale ya no vuelve a entrar";
    case "offside": return value ? "Se marca" : "No se marca";
    case "play_minutes": return `2 tiempos de ${rules.play_minutes / 2} minutos`;
    case "half_time_minutes": return rules.half_time_minutes ? plural(rules.half_time_minutes, "minuto", "minutos") : "Sin descanso";
    case "goalkeeper_seconds": return plural(rules.goalkeeper_seconds, "segundo", "segundos");
    case "restart_seconds": return value ? plural(rules.restart_seconds, "segundo", "segundos") : "Sin cuenta regresiva";
    case "sin_bin_minutes": return value ? `${plural(rules.sin_bin_minutes, "minuto", "minutos")} fuera` : "No se usa";
    case "wait_minutes": return value ? plural(rules.wait_minutes, "minuto", "minutos") : "Sin espera";
    case "ball_size": return `Número ${rules.ball_size}`;
    case "yellow_cards_for_suspension": return value ? `Cada ${plural(rules.yellow_cards_for_suspension, "amarilla", "amarillas")}, ${plural(rules.yellow_suspension_matches, "partido", "partidos")}` : "No se acumulan";
    default: return value ? plural(value as number, "partido", "partidos") : "Sin suspensión";
  }
}
