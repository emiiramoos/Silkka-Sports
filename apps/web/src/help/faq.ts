import { normalizeText, type RuleModality } from "@silkka/shared";
import { guides, type Guide } from "./guides.ts";
import { tokenizer } from "./language.ts";
import { ruleGuides } from "./rules.ts";

export const faq = [...guides, ...ruleGuides];
export const byId = new Map(faq.map(g => [g.id, g]));
export const start = ["liga", "torneo", "jugador", "precio", "reglas", "privacidad"];

export type Reply = {
  question: string;
  id?: string;
  message?: string;
  choices?: string[];
  path?: string;
  link?: string;
  modality?: RuleModality;
};

const support = { path: "/contacto", link: "Hablar con Silkka" };
const credentialTopics = ["credencial", "paquete", "imprimir", "vigencia", "foto", "reemitir", "miCredencial"];
const exact = new Map(faq.map(g => [normalizeText(g.question), g.id]));

function followUp(terms: Set<string>, previous: string) {
  if (!previous || terms.size > 3) return;
  const has = (word: string) => terms.has(word);
  if (has("menor") && [...terms].every(t => t === "menor" || t === "edad") && ["foto", "imagenes", "portal", "imagenMenor"].includes(previous)) return "imagenMenor";
  if (terms.size === 1 && has("foto") && previous === "menores") return "imagenMenor";
  if ([...terms].every(t => ["cuanto", "precio", "pago"].includes(t)) && (has("precio") || has("pago"))) {
    if (credentialTopics.includes(previous)) return "paquete";
    if (previous === "plus" || previous === "tienda") return previous;
  }
  if ([...terms].some(t => t !== "cuanto") && [...terms].every(t => ["cuanto", "dura", "vence", "vigencia", "renovar"].includes(t))) {
    if (credentialTopics.includes(previous)) return "vigencia";
    if (["categoria", "licencia", "precio", "alta"].includes(previous)) return "licencia";
    if (previous === "torneo") return has("vence") ? "vencido" : "torneo";
    if (["inicio", "captura", "partidos", "descanso"].includes(previous)) return "duracion";
  }
  if (terms.size === 1 && has("imprimir") && credentialTopics.includes(previous)) return "imprimir";
  if (has("tiempo") && [...terms].every(t => t === "tiempo" || t === "cuanto")
    && ["arco", "contacto"].includes(previous)) return previous;
}

const tokens = tokenizer(faq.flatMap(g => [g.question, g.phrases]));
const frequency = new Map<string, number>();
const index = faq.map(guide => {
  const phrases = guide.phrases.split("|").map(p => [...new Set(tokens(p))]).filter(p => p.length);
  const hints = new Set(phrases.flat());
  const title = new Set(tokens(guide.question));
  const body = new Set(tokens(guide.answer.join(" ").replace(/\{\w+\}/g, "")));
  for (const word of new Set([...hints, ...title, ...body])) {
    frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }
  return { guide, phrases, hints, title, body };
});

// Los verbos auxiliares sirven para distinguir intenciones, pero por sí solos
// no bastan para asignar un tema. IDF cuenta cada palabra una sola vez por guía.
const weak = new Set("antes crear agregar inscribir cambiar ver iniciar encontrar jugar revisar generar llevar nuevo usar mismo dia pro cantidad cuanto cuantos".split(" "));
const actions = new Set("cambiar borrar corregir cancelar revocar cerrar".split(" "));
const broad = new Set("inscripcion liga torneo categoria equipo jugador arbitro partido cuenta acta plan tiempo precio pago".split(" "));
function weight(word: string) {
  const idf = 1 + Math.log((index.length + 1) / (1 + (frequency.get(word) ?? 0)));
  return weak.has(word) ? 0.8 : idf;
}

function rank(words: string[], terms: Set<string>) {
  const ranked = [];
  for (const { guide, phrases, hints, title, body } of index) {
    let score = 0, anchors = 0, bonus = 0;
    for (const word of terms) {
      if (hints.has(word) || title.has(word)) {
        score += weight(word) * (hints.has(word) ? 1 : 0.65);
        if (!weak.has(word)) anchors++;
      } else if (body.has(word)) score += weight(word) * 0.23;
    }
    if (!score) continue;
    for (const phrase of phrases) {
      if (!phrase.every(w => terms.has(w))) continue;
      const start = words.indexOf(phrase[0]!);
      const adjacent = phrase.every((w, i) => words[start + i] === w);
      const value = phrase.length === 1 ? 1.7 : 2.5 * phrase.length + (adjacent ? 1.5 : 0);
      // Una acción explícita sobre el objeto pesa más que el tema solo.
      const action = phrase.some(w => actions.has(w));
      bonus = Math.max(bonus, value + (action && phrase.length > 1 ? 1.2 : 0));
    }
    ranked.push({ id: guide.id, score: score + bonus, anchors, bonus });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

function candidates(query: string, previous: string) {
  const direct = exact.get(query);
  if (direct) return [direct];
  if (/^(como )?(me registro|registrarme)( en silkka)?$/.test(query)) return ["cuenta"];
  if (/\b(correo|telefono|email|mail) (?:de )?silkka\b/.test(query)) return ["contacto"];
  if (/\b(tienen|cual es (el|su)|dame (el|su)|dan) (numero|telefono|whatsapp|celular)\b/.test(query)) return ["contacto"];
  if (/^soy (arbitr[oa]|entrenadora?|coordinadora?)\b.*\b(entro|entrar|acceso)\b/.test(query)) return ["aceptarInvitacion"];
  if (/\b(asesoria|demandar?|abogad[oa]s?|denunciar|ilegal|consejo legal|litigio|juicio|mundial)\b/.test(query)) return [];
  // El nombre de la plataforma suele ser contexto, salvo cuando es el tema.
  if (/\bsilkka\b/.test(query) && !tokens(query).some(t => !["sirve", "sports"].includes(t))) return ["silkka"];
  const words = tokens(query, true);
  const terms = new Set(words);
  if (!terms.size) return [];
  const follow = followUp(terms, previous);
  if (follow) return [follow];
  // Si el usuario compara dos temas, incluir ambos entre las opciones.
  const alternatives = query.split(" o ");
  if (alternatives.length > 1) {
    const topics = alternatives.flatMap(part => {
      const words = tokens(part, true);
      const first = rank(words, new Set(words))[0];
      return first?.bonus ? [first.id] : [];
    });
    if (new Set(topics).size > 1) return [...new Set(topics)].slice(0, 3);
  }
  const ranked = rank(words, terms);
  const best = ranked[0];
  if (!best) return [];
  const meaningful = [...terms].filter(t => !weak.has(t) && !/^\d+$/.test(t));
  if (!meaningful.length && !best.bonus) return [];
  if (!best.bonus && !meaningful.some(t => frequency.has(t))) return [];
  const next = ranked[1]?.score ?? 0;
  const unrelated = best.anchors === 1 && meaningful.length > 1 && best.bonus <= 1.7
    && (meaningful.some(w => broad.has(w)) || meaningful.length >= 4);
  const partial = !best.bonus && best.anchors < 2;
  const ambiguous = partial || unrelated || best.score - next < best.score * 0.11;
  if (!ambiguous) return [best.id];
  const choices = ranked.filter((r, i) => i < 2 || r.score >= best.score * 0.6).slice(0, 3).map(r => r.id);
  if (choices.length === 1) choices.push(byId.get(best.id)!.related[0]!);
  return choices;
}

function personal(text: string) {
  const compact = text.normalize("NFKC").replace(/[^\p{L}\p{N}@]/gu, "");
  return /@|\p{Nd}{7,}|[a-zñ]{4}\d{6}[a-zñ]{5,6}[a-z\d]{1,2}/iu.test(compact);
}

// El chat conserva únicamente la pregunta ya filtrada. Ni el historial ni la consulta salen del componente.
export function ask(text: string, previous = ""): Reply {
  const question = text.trim().slice(0, 240);
  const query = normalizeText(question.normalize("NFKC").replace(/[\u200b-\u200d]/g, ""));
  if (/\b(claves?|clabes?|contrasen[a4]s?|contrasenias?|contraseas?|pass|codigo secreto|tokens?|passwords?|passwds?|secretos?|nip|pin|cvv|api key|codigo de (acceso|seguridad|verificacion))\b/.test(query)
    || /(?:bearer\s|eyJ[\w-]+\.|(?:sk|pk)_(?:test|live)_|[\da-f]{32,})/i.test(question)) {
    return { question: "Dato oculto", message: "Silkka nunca te pide claves, contraseñas ni tokens por chat. No hace falta escribirlos aquí.",
      path: "/recuperar", link: "Recuperar contraseña", choices: ["seguridad", "contacto"] };
  }
  if (personal(text)) return { question: "Dato oculto", message: "No hace falta escribir datos personales. Pregunta de nuevo sin incluirlos.",
    choices: ["curp", "privacidad", "contacto"] };
  if (/^(?:hola+ )?(hola+|que onda|buen(as|os)?( dias?| tardes| noches)?|hey|saludos|hola buenas|que tal)$/.test(query))
    return { question, message: "¡Hola! ¿En qué te ayudo?", choices: start.slice(0, 3) };
  if (/^(muchas |mil )?gracias( por (la|tu) ayuda)?$|^(gracias silkka|te agradezco|muy amable)$/.test(query))
    return { question, message: "¡Con gusto!" };
  if (/^(adios|hasta luego|hasta pronto|bye|nos vemos|chao|gracias adios)$/.test(query))
    return { question, message: "¡Hasta luego!" };
  const modeOnly = /^(?:y )?(?:en |para )?(?:f7|f11|fut(?:bol)? ?(?:7|11|rapido)|rapido)$/.test(query);
  const ids = modeOnly && ruleGuides.some(g => g.id === previous) ? [previous] : candidates(query, previous);
  if (!ids.length) return { question, message: "Eso no lo sé todavía. Prueba con otro tema o escribe a Silkka.",
    choices: ["torneo", "reglas", "privacidad"], ...support };
  if (ids.length > 1) return { question, message: "Quizá te sirva:", choices: ids };
  const modality = /\b(f7|fut(?:bol)? ?(?:7|siete))\b/.test(query) ? "f7" : /\brapido\b/.test(query) ? "rapido"
    : /\b(f11|fut(?:bol)? ?(?:11|once))\b/.test(query) ? "f11" : undefined;
  return { question, id: ids[0], modality };
}

export function searchFaq(query: string, previous?: string): Guide | undefined {
  return byId.get(ask(query, previous).id ?? "");
}
