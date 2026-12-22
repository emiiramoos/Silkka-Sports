import { normalizeText, type RuleModality } from "@silkka/shared";
import { guides, type Guide } from "./guides.ts";
import { ruleGuides } from "./rules.ts";

export const faq = [...guides, ...ruleGuides];
export const byId = new Map(faq.map(g => [g.id, g]));
export const start = ["liga", "torneo", "jugador", "precio", "reglas", "privacidad"];

const groups = [
  "crear creo crea crearme armo armar arman hacer hago hacemos montar organizo configuro configurar poner pongo abrir",
  "agregar agrego agregan anadir anado meter meto dar subir subo alta cargar cargo",
  "inscribir inscribo inscriben registrar registro registrarles doy anotar anoto apunto",
  "torneo torneos campeonato campeonatos copa competicion competencia certamen",
  "liga ligas", "categoria categorias divisiones", "jugador jugadores jugadora jugadoras futbolista futbolistas",
  "equipo equipos club clubes cuadro", "arbitro arbitros arbitra silbante silbantes referi ref",
  "precio precios vale salen sale cuesta cuestan costaria costo costos cobran cobras cobro cobrar lana varo feria",
  "licencia licencias", "credencial credenciales carnet carnets gafete", "pago pagos pagar",
  "descuento descuentos", "plan planes", "limite limites topes", "administrador administradores admins admin",
  "partido partidos encuentros encuentro juegos", "calendario calendarios", "jornada jornadas fechas",
  "link links enlace enlaces", "foto fotos fotografia fotografias", "imagen imagenes", "video videos tutoriales tutorial",
  "menor menores", "nino ninos chavito chavitos", "nina ninas", "tutor tutores papa padres mama",
  "cambiar cambio cambiarle cambia modificar modifico edito editar actualizo actualizar", "cambios sustituciones sustitucion relevos",
  "borrar borro borren eliminar elimino eliminen quitar quito", "transferir transfiero transferencias transferencia traspasar traspaso pasar paso mover muevo",
  "invitar invito invitan invitacion invitaciones", "asignar asigno asignan designar designo ponerle",
  "escanear escaneo escanean", "programar programo agendar agendo", "horario horarios", "recuperar recupero", "sede sedes", "cancha canchas", "reprogramar reprogramo reprograma reagendar reagendo posponer pospongo aplazo",
  "suspender suspendo suspende pausar detengo", "cancelar cancelo", "iniciar inicio inicia arrancar arrancan empezar empiezo comenzar",
  "capturar captura capturo capturan", "aprobar apruebo aprueba aprobarla validar valido aceptar acepto",
  "generar genero genera", "empate empatan empatado empatados", "gol goles", "goleador goleadores artilleros", "ranking rankings", "resultado resultados marcadores",
  "sancion sanciones castigo castigos multas", "acta actas cedula cedulas", "reglas regla reglamento reglamentos",
  "metodo metodos", "forma formas", "tarjeta tarjetas", "amarilla amarillas amonestaciones", "roja rojas", "tiempo tiempos", "balon balones",
  "saque saques sacar saco", "minutos minuto mins min", "cuantos cuantas", "cuanto cuanta", "privada privado",
  "vence vencen vencimiento caduca caducan expira", "vencido vencida vencio expirado expiro caducado caduco",
  "dura duran duracion durar", "imprimir imprimo imprimirla", "importar importo importarles",
  "activar activarles activo activa activan activacion habilitar habilito", "publicar publico publica",
  "contacto contactar comunicar comunicarme comunico contacten", "tienda store", "uniforme uniformes",
  "derechos derecho", "condiciones condicion", "permiso permisos",
  "correo email mail", "perfil perfiles", "recibo recibos", "factura facturas facturar", "reembolso reembolsos reembolsar",
  "desempate desempates desempata desempatan desempatar", "solicitud solicitudes", "aviso avisos", "notificacion notificaciones",
  "enviar envio envia mandan", "descargar descargo bajar bajo", "compartir comparto mando mandar", "renovar renuevo renovacion",
  "cerrar cierro", "ocultar oculto esconder escondo", "contrasena contrasenas password passwords", "legal legales",
];
const aliases = new Map<string, string>();
for (const group of groups) {
  const words = group.toLowerCase().split(" ");
  for (const w of words) aliases.set(w, words[0]!);
}

const filler = new Set(("como que para puedo donde cuando cual cuales quien quiero necesito me mi mis tu tus de del al desde con por a e y o el la " +
  "los las un una unos unas le se lo les su sus este esta estos estas tengo hay son es si no mas ya en eso seria puede pueden debe debo " +
  "deja hacerle hace aqui ahi favor quisiera saber dime hola buenas buen dia dias tardes noches oye gracias ayuda ayuden ayudame " +
  "podrian podria podrias puedes paro onda ocupo pa q k xfa porfa primera primero solo tambien silkka futbol fut " +
  "rapido f7 f11 futbol7 futbol11 fut7 fut11 vez cada otro otra algun alguien muy mucho tanto siquiera quedaron tiene tienen falta quieren pide piden dan llega llego va").split(" "));

function tokens(text: string) {
  return normalizeText(text)
    .replace(/\bno (?:sea |es |este )?publica\b/g, "privada")
    .replace(/\bno (?:se )?(?:presenta|llega) (?:el |un )?equipo\b/g, "incomparecencia equipo")
    .replace(/\bque pasa\b/g, " ")
    .replace(/\bno (?:tengo |hay )?(internet|conexion|senal|datos)\b/g, "sin $1")
    .split(" ").filter(w => w && !filler.has(w)).map(w => aliases.get(w) ?? w);
}

const index = faq.map(guide => ({
  guide,
  phrases: guide.phrases.split("|").map(p => [...new Set(tokens(p))]).filter(p => p.length),
}));
const vocabulary = new Set([...aliases.keys(), ...index.flatMap(i => i.phrases.flat())]);
// No convertir «mejor» en «menor» ni adivinar una acción con un verbo ajeno a la guía.
const keep = new Set(["mejor", "pasa", "culpa", "cierra", "ganar", "gano", "gana", "juega"]);

// Un error de teclado. Una palabra desconocida solo se corrige si hay una interpretación única.
function near(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 4 || Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) return near(b, a);
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function correct(word: string) {
  if (keep.has(word) || vocabulary.has(word) || word.length < 5 || word.length > 24) return word;
  const options = new Set<string>();
  for (const candidate of vocabulary) {
    if (word.length === 5 && !candidate.startsWith(word.slice(0, 2))) continue;
    if (near(word, candidate)) options.add(aliases.get(candidate) ?? candidate);
  }
  return options.size === 1 ? [...options][0]! : word;
}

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
const credentialTopics = ["credencial", "paquete", "imprimir", "vigencia", "foto"];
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

const generic = new Set("liga torneo categoria jugador equipo cuenta acta partido plan tiempo calendario jornada sede cancha precio pago foto imagen crear cambiar agregar inscribir".split(" "));
const context = new Set("antes ustedes sobre dice fifa cuanto cuantos crear agregar inscribir ver veo buscar revisar consultar llevar tener conseguir activar usar funciona mismo disponibles generar jugar nuevo todos varios pro anos ejemplo ficticio obligatoria obligatorio quienes pedir pido mostrar muestra ocupar funcion sirve solicitar solicito".split(" "));

function candidates(query: string, previous: string) {
  const direct = exact.get(query);
  if (direct) return [direct];
  if (/^(como )?(me registro|registrarme)( en silkka)?$/.test(query)) return ["cuenta"];
  if (/\b(correo|telefono|email|mail) (?:de )?silkka\b/.test(query)) return ["contacto"];
  if (/\b(asesoria|demanda|abogado|denunciar|ilegal)\b/.test(query)) return [];
  if (/\b(cuanto|precio|costo)\b.*\binscripcion\b/.test(query)) return [];
  const words = tokens(query).map(correct);
  const terms = new Set(words);
  if (!terms.size) return [];
  const follow = followUp(terms, previous);
  if (follow) return [follow];

  // Se necesitan todas las palabras de una pista. Gana la más específica.
  // Una referencia suelta a «liga» o «torneo» no basta para explicar otra acción.
  const ranked: { id: string; score: number }[] = [];
  for (const { guide, phrases } of index) {
    let score = 0;
    for (const phrase of phrases) {
      if (!phrase.every(w => terms.has(w))) continue;
      const rest = [...terms].filter(w => !phrase.includes(w) && !context.has(w) && !/^\d+$/.test(w));
      if (phrase.length === 1 && generic.has(phrase[0]!) && rest.some(w => !generic.has(w))) continue;
      const unknown = rest.filter(w => !vocabulary.has(w));
      if (rest.length > phrase.length + 1 || unknown.length >= phrase.length) continue;
      const weight = phrase.reduce((s, w) => s + (generic.has(w) ? 8 : 10), 0);
      // El objeto inmediato de «crear» distingue «crear un torneo en mi liga».
      const consecutive = phrase.length > 1 && phrase.every((w, i) => words[words.indexOf(phrase[0]!) + i] === w);
      score = Math.max(score, weight + (consecutive ? 2 : 0));
    }
    if (score) ranked.push({ id: guide.id, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.filter(r => ranked[0]!.score - r.score <= 1).slice(0, 3).map(r => r.id);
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
  if (ids.length > 1) return { question, message: "¿Te refieres a…?", choices: ids };
  const modality = /\b(f7|fut(?:bol)? ?7)\b/.test(query) ? "f7" : /\brapido\b/.test(query) ? "rapido"
    : /\b(f11|fut(?:bol)? ?11)\b/.test(query) ? "f11" : undefined;
  return { question, id: ids[0], modality };
}

export function searchFaq(query: string, previous?: string): Guide | undefined {
  return byId.get(ask(query, previous).id ?? "");
}
