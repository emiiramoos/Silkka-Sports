import { isIfabRule, resolveRulebook, RULEBOOK_DEFAULTS, ruleText, type Rulebook, type RuleModality } from "@silkka/shared";
import { guide } from "./guides.ts";

export interface League {
  id: string;
  name: string;
  modality: RuleModality;
  settings: unknown;
  tournaments: { id: string; name: string; rules: unknown }[];
}

type Key = Parameters<typeof ruleText>[1];
type Topic = {
  id: string;
  question: string;
  phrases: string;
  key: Key;
  describe: (rules: Rulebook) => string;
  general?: string;
};

const topics: Topic[] = [
  { id: "cambios", question: "¿Cuántos cambios puedo hacer?", key: "substitutions",
    phrases: "cambios|sustitucion|reemplazos|cuantos cambios|cambios permitidos|cambios ilimitados",
    describe: r => `${ruleText(r, "substitutions")}. ${ruleText(r, "return_substitutions")}.`,
    general: "Hasta 5 cambios por equipo en competencias oficiales." },
  { id: "reingreso", question: "¿Puede volver a entrar quien salió?", key: "return_substitutions",
    phrases: "volver entrar|vuelve entrar|reingresar|reingreso|regresar cancha|regresar jugador|entrar nuevo|cambio regreso|volver jugar",
    describe: r => ruleText(r, "return_substitutions") + ".",
    general: "En fútbol aficionado puede permitirse el reingreso si lo autoriza la autoridad correspondiente." },
  { id: "fuera", question: "¿Hay fuera de juego?", key: "offside",
    phrases: "fuera juego|fuera lugar|fuera juego saque|fuera lugar saque|offside|off side|adelantado|fuera posicion",
    describe: r => ruleText(r, "offside") + " el fuera de juego.",
    general: "Sí. No se marca al recibir directamente un saque de banda, de meta o de esquina." },
  { id: "duracion", question: "¿Cuánto dura el partido?", key: "play_minutes",
    phrases: "dura partido|duracion partido|tiempo juego|minutos partido|tiempos partido|dura tiempo|minutos tiempo|dura juego|cuantos tiempos|duracion juego|tiempo partido",
    describe: r => ruleText(r, "play_minutes") + "." },
  { id: "descanso", question: "¿Cuánto dura el descanso?", key: "half_time_minutes",
    phrases: "descanso|medio tiempo|dura medio tiempo|entretiempo|receso|dura descanso",
    describe: r => "Descanso de medio tiempo · " + ruleText(r, "half_time_minutes") + ".",
    general: "El descanso de medio tiempo dura hasta 15 minutos." },
  { id: "cancha", question: "¿Con cuántos jugadores puedo jugar?", key: "players",
    phrases: "falta jugador|faltan jugador|incompletos|equipo incompleto|cuantos jugar|cuantos jugador jugar|jugador cancha|minimo jugador|jugador minimo|iniciar minimo jugador|cuantos cancha|cuantos jugador equipo|cuantos jugador campo|minimo jugar|cuantos iniciar|jugar menos|cuantos jugadores",
    describe: r => `Hasta ${ruleText(r, "players")} y ${ruleText(r, "min_players")}.` },
  { id: "roja", question: "¿Cuántos partidos de suspensión por roja?", key: "red_card_matches",
    phrases: "roja|expulsion|expulsado|partido roja|roja directa|tarjeta roja|castigo roja|suspension roja",
    describe: r => "Roja directa · " + ruleText(r, "red_card_matches") + "." },
  { id: "doble", question: "¿Qué pasa con doble amarilla?", key: "double_yellow_matches",
    phrases: "doble amarilla|dos amarilla|2 amarilla|segunda amarilla",
    describe: r => "La doble amarilla es roja. Sanción · " + ruleText(r, "double_yellow_matches") + "." },
  { id: "amarillas", question: "¿Cuántas amarillas se acumulan para suspensión?", key: "yellow_cards_for_suspension",
    phrases: "amarilla|amarilla acumulacion|acumulan|acumuladas|cuantas amarilla|tarjeta amarilla|acumulacion tarjetas",
    describe: r => "Acumulación · " + ruleText(r, "yellow_cards_for_suspension") + "." },
  { id: "temporal", question: "¿Hay expulsión temporal por amarilla?", key: "sin_bin_minutes",
    phrases: "temporal|expulsion temporal|temporal amarilla|minutos amarilla|sin bin",
    describe: r => "Expulsión temporal · " + ruleText(r, "sin_bin_minutes") + "." },
  { id: "default", question: "¿Cuánto espero antes del default?", key: "wait_minutes",
    phrases: "default|defaul|incomparecencia|tolerancia|espera|espero|esperar default|tiempo esperar default|minutos default|minutos esperar default|incomparecencia equipo|retardo|walkover",
    describe: r => "Espera antes del default · " + ruleText(r, "wait_minutes") + "." },
  { id: "portero", question: "¿Cuánto puede retener el balón el portero?", key: "goalkeeper_seconds",
    phrases: "portero|arquero|guardameta|segundos portero|retener balon|manos balon|tiempo portero",
    describe: r => `Dentro de su área penal, el portero puede usar las manos. Control con manos o brazos · ${ruleText(r, "goalkeeper_seconds")}.`,
    general: "Dentro de su área penal, el portero puede usar las manos. Si controla el balón con manos o brazos más de 8 segundos, se concede tiro de esquina al rival." },
  { id: "saques", question: "¿Cuánto tiempo hay para sacar de banda o de meta?", key: "restart_seconds",
    phrases: "saque|saque banda|saque meta|sacar banda|sacar meta|cuenta regresiva|lateral",
    describe: r => "Demora en saques de banda o de meta · " + ruleText(r, "restart_seconds") + ".",
    general: "Si hay demora, el árbitro cuenta 5 segundos. Al agotarse, el saque de banda pasa al rival o el saque de meta se convierte en tiro de esquina." },
  { id: "balon", question: "¿Qué número de balón se usa?", key: "ball_size",
    phrases: "balon|pelota|numero balon|tamano balon",
    describe: r => "Balón · " + ruleText(r, "ball_size") + "." },
];

export const ifab = "https://www.theifab.com/laws/";
const modalities = { f11: "Fútbol 11", f7: "Fútbol 7", rapido: "Fútbol rápido" };

function reference(topic: Topic, modality: RuleModality) {
  const official = isIfabRule(modality, topic.key);
  const source = official ? "Reglas que usa la FIFA" : "Sugerencia de Silkka";
  const value = official && topic.general ? topic.general : topic.describe(RULEBOOK_DEFAULTS[modality]);
  return [`${modalities[modality]} · ${source}. ${value}`, "Cada liga puede cambiarlo."];
}

export const ruleGuides = topics.map(topic => guide(topic.id, topic.question, topic.phrases,
  reference(topic, "f11"), "Ver reglas", "@org/reglas",
  topic.id === "cambios" ? "reingreso cancha reglas" : topic.id === "duracion" ? "descanso default reglas"
    : ["roja", "doble", "amarillas", "temporal"].includes(topic.id) ? "sanciones reglas default" : "reglas cambios duracion"));

export function ruleAnswer(id: string, league?: League, modality: RuleModality = "f11") {
  const topic = topics.find(t => t.id === id);
  if (!topic) return;
  if (!league) return reference(topic, modality);

  const base = resolveRulebook(league.modality, league.settings);
  const value = topic.describe(base.rules);
  const suggested = !isIfabRule(league.modality, topic.key) && base.origin[topic.key] === "default"
    && value === topic.describe(RULEBOOK_DEFAULTS[league.modality]);
  const label = `${league.name} · ${modalities[league.modality]}${suggested ? " · Sugerencia de Silkka" : ""}`;
  const exceptions = league.tournaments.flatMap(t => {
    const text = topic.describe(resolveRulebook(league.modality, league.settings, t.rules).rules);
    return text === value ? [] : [`Excepción en ${t.name} · ${text}`];
  });
  const lines = [`${label}. ${value}`, ...exceptions];
  if (lines.length > 5) return [...lines.slice(0, 4), "Hay más excepciones. Revisa el torneo en Reglas."];
  return lines;
}
