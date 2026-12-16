import { normalizeText } from "@silkka/shared";
import { EMAILS } from "../lib/contact.ts";

type Guide = { id: string; question: string; keywords: string; answer: string[]; link: string; path: string };

// Solo contenido editorial. Las únicas variables son valores públicos del catálogo.
export const faq: Guide[] = [
  { id: "torneo", question: "¿Cómo armo un torneo?", keywords: "torneos campeonato copa calendario fechas duración meses organizar competición",
    answer: ["En el panel elige Armar torneo y escribe el nombre.",
      "Indica inicio y fin. {term} Si te pasas, se guarda con tus fechas y Silkka revisa la duración.",
      "Agrega una imagen si quieres. Elige liga y temporada, revisa las fechas y pulsa Crear torneo.",
      "Crea cada categoría, activa su licencia e inscribe equipos. En Calendario programa las jornadas."],
    link: "Armar torneo", path: "@org/torneos/nuevo" },
  { id: "liga", question: "¿Cómo creo mi primera liga?", keywords: "ligas organización organizar configurar empezar alta abrir",
    answer: ["Completa los datos de tu organización y tu liga. Compra al menos una licencia para entrar al panel.",
      "Abre Armar torneo y elige Configurar primera liga con equipos y calendario.",
      "Define el nombre, la modalidad, la rama, las reglas y la visibilidad.",
      "Indica las fechas de temporada y crea la competición. Agrega sedes, horarios y equipos.",
      "Revisa el calendario y confirma el uso de la licencia de la primera categoría al publicar."],
    link: "Configurar mi primera liga", path: "@org/armar-liga" },
  { id: "precio", question: "¿Cuánto cuesta cada categoría?", keywords: "precios cuesta costo vale tarifa pagar pago mensual cotización cobran cobro gratis dinero pesos mxn",
    answer: ["Para entrar al panel compra al menos una licencia durante el alta. Silkka Pro cuesta {price} por categoría y torneo. Es un pago único, sin mensualidad. El cobro es simulado.",
      "En Precios puedes calcular el total por número de categorías. Las credenciales se pagan por separado."],
    link: "Calcular el precio", path: "/precios" },
  { id: "licencia", question: "¿Cómo activo mi licencia y cuándo vence?", keywords: "vigencia licencias activar vencimiento vencida renovar categoría categorías caduca",
    answer: ["Al crear la categoría se usa una licencia que ya compraste. Si se acabaron, abre la categoría pendiente y selecciona Simular pago de licencia. Se requieren permisos de Deporte y Finanzas.",
      "La licencia dura hasta el final del último día del torneo. Después puedes consultar resultados e historial. Ya no se registran partidos."],
    link: "Ver torneos y licencias", path: "@org/torneos" },
  { id: "plan", question: "¿Qué límites tiene el plan?", keywords: "tope máximos jugadores equipos administradores cupo cuantos silkka pro capacidad incluye",
    answer: ["{limits} Revisa tu consumo en el panel de la organización. Si tienes un contrato anterior, consulta los límites que aparecen ahí."],
    link: "Consultar mi panel", path: "@org" },
  { id: "curp", question: "¿Cómo registro a alguien con CURP?", keywords: "curp inscribir inscripción registro registrar identidad jugador alta solicitud link",
    answer: ["En Equipos o Jugadores, abre Inscripción en línea. Elige el equipo, crea el link y compártelo. Si creas otro, se desactiva el anterior.",
      "Para inscribirse por su cuenta debe ser mayor de edad, confirmar su cuenta, aceptar el tratamiento de datos y completar el formulario con CURP y foto. Revisa la solicitud en Jugadores.",
      "Si ya hay un expediente, solicita la invitación a la organización que lo registró. Nunca escribas una CURP en esta ayuda."],
    link: "Abrir Jugadores", path: "@org/jugadores" },
  { id: "menores", question: "¿Puedo inscribir a menores de edad?", keywords: "menor niños niñas adolescentes padres tutor tutora infantil autorización consentimiento",
    answer: ["El registro por cuenta propia es para mayores de edad. Para menores, la liga debe obtener la autorización del tutor y capturar sus datos en Jugadores. Consulta el aviso antes de recopilar información o fotos."],
    link: "Leer aviso de privacidad", path: "/legal/privacidad" },
  { id: "privacidad", question: "¿Cómo se tratan mis datos?", keywords: "privacidad tratamiento información personales foto fotos aviso derechos arco borrar eliminar acceso rectificación",
    answer: ["El aviso describe qué datos se recaban, para qué se usan y cómo ejercer tus derechos. Evita compartir documentos, fotos o identificadores en esta ayuda.",
      "Para dudas sobre tus datos escribe a " + EMAILS.privacy + "."],
    link: "Leer aviso de privacidad", path: "/legal/privacidad" },
  { id: "terminos", question: "¿Cuáles son las condiciones de uso?", keywords: "legales legal términos contrato responsabilidades obligaciones políticas reglas servicio",
    answer: ["Consulta las condiciones vigentes para organizadores antes de publicar tu liga. Ahí puedes revisar tus responsabilidades al administrar cuentas, contenido e información de participantes."],
    link: "Leer términos del organizador", path: "/legal/terminos" },
  { id: "contacto", question: "¿Cómo contacto a Silkka?", keywords: "soporte contacto contactar correo hablar ayuda soporte atención humano problema",
    answer: ["Escribe a " + EMAILS.support + " o usa el formulario de contacto. Describe la pantalla y lo que pasó sin incluir contraseñas ni datos de jugadores."],
    link: "Hablar con Silkka", path: "/contacto" },
  { id: "credencial", question: "¿Cómo activo credenciales?", keywords: "credencial credenciales qr pase saldo",
    answer: ["Abre Credenciales, busca el equipo y verifica que esté inscrito en una categoría con licencia. Selecciona a los jugadores y confirma la activación con el saldo disponible."],
    link: "Ver credenciales", path: "@org/credenciales" },
  { id: "partidos", question: "¿Dónde reviso los resultados?", keywords: "partidos resultado marcador árbitro asignar reprogramar jornadas aprobar",
    answer: ["Abre Partidos y busca el equipo. En Por aprobar puedes revisar el resumen y confirmar el resultado si tienes permiso. Los partidos ya aprobados aparecen en Terminados."],
    link: "Abrir Partidos", path: "@org/partidos" },
];

const ignore = new Set("como que para puedo donde cuando cual cuales quien quiero necesito hacer armo armar crear creo una con del por los las mis este esta tengo".split(" "));
const words = (s: string) => normalizeText(s).split(" ").filter((w) => w.length >= 3 && !ignore.has(w));
const index = faq.map((guide) => ({ guide, tokens: new Set(words(guide.question + " " + guide.keywords)) }));

// Una inserción, omisión, sustitución o transposición de letras vecinas.
function near(a: string, b: string) {
  if (Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) return near(b, a);
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function searchFaq(query: string) {
  const terms = new Set(words(query.slice(0, 180)));
  if ([...terms].some((word) => /^(clave|contrasena|secreto|deshabilitacion|token)s?$/.test(word))) return undefined;
  let best: Guide | undefined;
  let high = 0;
  for (const { guide, tokens } of index) {
    let score = 0;
    for (const term of terms) {
      if (tokens.has(term)) score += /^(liga|torneo|categoria)s?$/.test(term) ? 2 : 3;
      else if ([...tokens].some((token) => near(term, token))) score++;
    }
    if (score > high) { best = guide; high = score; }
  }
  return best;
}
