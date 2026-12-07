/**
 * Interpretación de listas de jugadores (Excel/CSV): detecta columnas por su
 * encabezado (o por su contenido si no hay encabezados), separa nombre completo
 * en nombre y apellidos, y reconoce apodos ("El Chapo", (Chapo), alias Chapo).
 */

export type PlayerPosition = "POR" | "DEF" | "MED" | "DEL";
export type ImportField = "full_name" | "first_name" | "last_name" | "last_name_2" | "sport_name"
  | "jersey_number" | "birthdate" | "position" | "team" | "email" | "phone";

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  full_name: "Nombre completo", first_name: "Nombre", last_name: "Apellido", last_name_2: "Segundo apellido",
  sport_name: "Apodo", jersey_number: "Número", birthdate: "Fecha de nacimiento", position: "Posición",
  team: "Equipo", email: "Correo", phone: "Teléfono",
};

export interface ImportedPlayer {
  /** Fila del archivo (1 = primera fila de la hoja). */
  row: number;
  first_name: string;
  last_name: string;
  sport_name: string;
  jersey_number: number | null;
  birthdate: string | null;
  position: PlayerPosition | null;
  team: string;
  email: string;
  phone: string;
  /** El nombre venía en una sola celda y se separó automáticamente. */
  split: boolean;
  errors: string[];
  warnings: string[];
}

export interface ImportResult {
  headerRow: number | null;
  columns: Partial<Record<ImportField, number>>;
  headers: string[];
  players: ImportedPlayer[];
}

export const IMPORT_MAX_ROWS = 500;

export function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9#]+/g, " ").trim();
}

const EXACT: Record<string, ImportField> = {};
const synonyms: [ImportField, string[]][] = [
  ["full_name", ["nombre completo", "nombre y apellido", "nombre y apellidos", "nombres y apellidos", "nombre s y apellido s",
    "jugador", "jugadora", "jugadores", "nombre del jugador", "nombre de jugador", "nombre del jugador a", "full name", "player",
    "player name", "integrante", "participante", "deportista", "alumno", "atleta"]],
  ["first_name", ["nombre", "nombres", "nombre s", "primer nombre", "name", "first name", "given name"]],
  ["last_name", ["apellido", "apellidos", "apellido s", "apellido paterno", "primer apellido", "paterno", "ap paterno",
    "a paterno", "last name", "surname", "family name"]],
  ["last_name_2", ["apellido materno", "segundo apellido", "materno", "ap materno", "a materno"]],
  ["sport_name", ["apodo", "apodos", "alias", "sobrenombre", "mote", "nickname", "nick", "nombre deportivo",
    "nombre en playera", "nombre en la playera", "nombre en camiseta", "nombre en la camiseta", "como le dicen", "le dicen"]],
  ["jersey_number", ["#", "no", "num", "n", "numero", "nro", "dorsal", "playera", "camiseta", "jersey", "numero de playera",
    "num playera", "no playera", "no de playera", "numero de camiseta", "no camiseta", "numero jugador", "no jugador", "number", "n o"]],
  ["birthdate", ["fecha de nacimiento", "fecha nacimiento", "nacimiento", "f nacimiento", "f nac", "fecha nac", "fec nac",
    "fecha de nac", "cumpleanos", "birthdate", "birthday", "date of birth", "dob", "nacio"]],
  ["position", ["posicion", "pos", "position", "puesto", "demarcacion"]],
  ["team", ["equipo", "club", "team", "nombre del equipo", "nombre equipo"]],
  ["email", ["correo", "correo electronico", "email", "e mail", "mail", "correo e"]],
  ["phone", ["telefono", "tel", "celular", "cel", "whatsapp", "movil", "phone", "telefono celular", "numero de telefono",
    "numero de celular", "contacto"]],
];
for (const [field, words] of synonyms) for (const word of words) EXACT[word] = field;

/** Campo que representa un encabezado, o undefined si no se reconoce. */
export function headerField(header: string): ImportField | undefined {
  const text = normalizeText(header).replace(/\s*#\s*/g, " # ").trim().replace(/\s+/g, " ");
  if (!text) return undefined;
  if (EXACT[text]) return EXACT[text];
  const has = (...words: string[]) => words.some((word) => new RegExp(`(^| )${word}( |$)`).test(text));
  if (has("apodo", "apodos", "alias", "sobrenombre", "mote", "nickname")) return "sport_name";
  if (has("nombre") && has("playera", "camiseta", "deportivo")) return "sport_name";
  if (has("materno")) return "last_name_2";
  if (has("nombre") && has("apellido", "apellidos", "completo")) return "full_name";
  if (has("apellido", "apellidos", "paterno")) return "last_name";
  if (has("nacimiento", "nac", "cumpleanos")) return "birthdate";
  if (has("correo", "email", "mail")) return "email";
  if (has("telefono", "celular", "whatsapp", "tel")) return "phone";
  if (has("numero", "dorsal", "playera", "camiseta", "#", "no", "num")) return "jersey_number";
  if (has("posicion", "puesto")) return "position";
  if (has("equipo", "club")) return "team";
  if (has("jugador", "jugadora")) return "full_name";
  if (has("nombre", "nombres")) return "first_name";
  return undefined;
}

function mapHeaders(row: string[]): Partial<Record<ImportField, number>> {
  const columns: Partial<Record<ImportField, number>> = {};
  row.forEach((cell, index) => {
    const field = headerField(cell);
    if (field && columns[field] === undefined) columns[field] = index;
  });
  return columns;
}

const nameFields: ImportField[] = ["full_name", "first_name", "last_name"];

function findHeader(rows: string[][]): { index: number; columns: Partial<Record<ImportField, number>> } | null {
  let best: { index: number; columns: Partial<Record<ImportField, number>>; score: number } | null = null;
  rows.slice(0, 15).forEach((row, index) => {
    const columns = mapHeaders(row);
    const fields = Object.keys(columns) as ImportField[];
    const hasName = fields.some((field) => nameFields.includes(field));
    const score = fields.length + (hasName ? 2 : 0);
    if (hasName && (fields.length >= 2 || row.filter(Boolean).length === 1) && (!best || score > best.score)) best = { index, columns, score };
  });
  return best;
}

// ---------- Valores ----------

const POSITIONS: [PlayerPosition, string[]][] = [
  ["POR", ["por", "po", "pt", "gk", "portero", "portera", "arquero", "arquera", "guardameta", "golero", "cancerbero", "goalkeeper"]],
  ["DEF", ["def", "df", "dfc", "li", "ld", "defensa", "defensor", "defensora", "defensivo", "central", "lateral", "zaguero", "libero", "defender"]],
  ["MED", ["med", "mc", "mcd", "mco", "mi", "md", "medio", "media", "mediocampista", "medio campista", "volante", "contencion", "centrocampista", "interior", "midfielder"]],
  ["DEL", ["del", "dc", "fw", "st", "ei", "ed", "delantero", "delantera", "atacante", "extremo", "ariete", "punta", "centro delantero", "centrodelantero", "forward", "striker"]],
];

export function parsePosition(value: string): PlayerPosition | null | undefined {
  const text = normalizeText(value);
  if (!text) return null;
  for (const [position, words] of POSITIONS) if (words.includes(text)) return position;
  for (const [position, words] of POSITIONS) if (words.some((word) => word.length > 3 && text.includes(word))) return position;
  return undefined;
}

/** Número de playera: "10", "#10", "No. 10", "10.0". undefined si no es válido. */
export function parseJersey(value: string): number | null | undefined {
  const text = value.trim().replace(/^(?:#|no\.?|n[°º.]?|num\.?|número|numero)\s*/i, "");
  if (!text) return null;
  if (!/^\d{1,3}(?:\.0+)?$/.test(text)) return undefined;
  const number = Number(text);
  return number >= 0 && number <= 99 ? number : undefined;
}

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, jan: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, apr: 4, may: 5, mayo: 5,
  jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, aug: 8, sep: 9, sept: 9, septiembre: 9, setiembre: 9,
  oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12, dec: 12,
};

function isoDate(year: number, month: number, day: number, today: Date): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  if (year < 1900 || date.getTime() > today.getTime()) return undefined;
  return date.toISOString().slice(0, 10);
}

/** Fecha en formato mexicano (día/mes/año), ISO, texto ("3 de marzo de 1998") o número de serie de Excel. */
export function parseBirthdate(value: string, today = new Date()): string | null | undefined {
  const text = value.trim();
  if (!text) return null;
  const fullYear = (year: string) => {
    if (year.length === 4) return Number(year);
    const short = Number(year);
    return short > today.getUTCFullYear() % 100 ? 1900 + short : 2000 + short;
  };
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(text);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]), today);
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/.exec(text);
  if (match) return isoDate(fullYear(match[3]!), Number(match[2]), Number(match[1]), today);
  match = /^(\d{1,2})(?:\s+de)?[\s\-/.]+([a-záéíóú]+)\.?(?:\s+de(?:l)?)?[\s\-/.]+(\d{2}|\d{4})$/i.exec(text);
  if (match) {
    const month = MONTHS[normalizeText(match[2]!)];
    return month ? isoDate(fullYear(match[3]!), month, Number(match[1]), today) : undefined;
  }
  if (/^\d{4,5}(?:\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text));
    if (serial > 0) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), today);
    }
  }
  return undefined;
}

// ---------- Nombres ----------

const PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "da", "das", "do", "dos", "van", "von", "der", "di", "mc", "san"]);
const GIVEN_NAMES = new Set(`
  alejandro alberto alfredo alonso andres angel antonio armando arturo axel benjamin brandon bryan carlos cesar christian
  cristian cristobal daniel david diego eduardo efrain emiliano emilio enrique ernesto esteban fabian federico felipe fernando
  francisco gabriel gael gerardo gilberto gonzalo guadalupe guillermo gustavo hector hugo ignacio isaac ismael israel ivan
  jaime javier jesus joaquin jonathan jorge jose josue juan julian julio kevin leonardo leonel lorenzo luis manuel marco marcos
  mario martin mateo matias mauricio maximiliano miguel moises nicolas noe octavio omar oscar pablo patricio pedro rafael ramiro
  raul ricardo roberto rodolfo rodrigo rogelio ruben salvador samuel santiago saul sebastian sergio tadeo tomas ulises uriel
  valentin victor vicente
  abril adriana alejandra alicia ana andrea angela araceli beatriz brenda camila carla carmen carolina cecilia claudia cristina
  daniela diana dolores elena elizabeth erika esperanza estefania fatima fernanda gabriela guadalupe isabel itzel ivonne jimena
  josefina juana julia karen karla laura leticia lizbeth lucia luisa lupita magdalena marcela margarita maria mariana marisol
  martha melissa mercedes monica montserrat natalia nayeli norma paola patricia paula raquel regina renata rocio rosa rosario
  sandra sara silvia sofia susana teresa valentina valeria vanessa veronica victoria ximena yolanda yesenia
`.trim().split(/\s+/));

const LOWER_WORDS = new Set(["de", "del", "la", "las", "los", "y", "da", "das", "do", "dos", "van", "von", "der", "di"]);

/** Convierte "JUAN PÉREZ" o "juan pérez" a "Juan Pérez"; respeta mayúsculas mixtas. */
export function tidyName(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || (text !== text.toUpperCase() && text !== text.toLowerCase())) return text;
  return text.toLowerCase().split(" ").map((word, index) =>
    index > 0 && LOWER_WORDS.has(word) ? word
      : word.split(/([-'’])/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("")).join(" ");
}

const QUOTES = /["“”«»„]([^"“”«»„]{1,40})["“”«»„]|(?:^|\s)['‘’]([^'‘’]{1,40})['‘’](?=\s|$)|\(([^()]{1,40})\)/;
const ALIAS = /\s+(?:alias|a\.?\s?k\.?\s?a\.?|apodo:?|le dicen)\s+(.+)$/i;

/** Separa el apodo de un nombre: Juan "El Chapo" Pérez, Juan (Chapo) Pérez, Juan Pérez alias Chapo. */
export function extractNickname(value: string): { name: string; nickname: string } {
  let name = value.replace(/\s+/g, " ").trim();
  let nickname = "";
  const quoted = QUOTES.exec(name);
  if (quoted) {
    nickname = (quoted[1] ?? quoted[2] ?? quoted[3] ?? "").trim();
    name = (name.slice(0, quoted.index) + " " + name.slice(quoted.index + quoted[0].length)).replace(/\s+/g, " ").trim();
  } else {
    const alias = ALIAS.exec(name);
    if (alias) {
      nickname = alias[1]!.replace(/^["'“”‘’]|["'“”‘’]$/g, "").trim();
      name = name.slice(0, alias.index).trim();
    }
  }
  return { name, nickname };
}

/**
 * Divide un nombre completo. Formato "Apellidos, Nombre" con coma; si no, la
 * convención mexicana: nombre(s) + apellido paterno + apellido materno.
 */
export function splitFullName(value: string): { first_name: string; last_name: string; nickname: string } {
  const { name, nickname } = extractNickname(value);
  const comma = name.indexOf(",");
  if (comma > 0) {
    return { first_name: tidyName(name.slice(comma + 1)), last_name: tidyName(name.slice(0, comma)), nickname };
  }
  const words = name.split(" ").filter(Boolean);
  const units: string[] = [];
  let prefix: string[] = [];
  for (const word of words) {
    if (PARTICLES.has(word.toLowerCase()) && units.length > 0) { prefix.push(word); continue; }
    units.push([...prefix, word].join(" "));
    prefix = [];
  }
  if (prefix.length) units.push(prefix.join(" "));
  let given = 1;
  if (units.length === 3) given = GIVEN_NAMES.has(normalizeText(units[1]!)) ? 2 : 1;
  else if (units.length >= 4) given = units.length - 2;
  return {
    first_name: tidyName(units.slice(0, given).join(" ")),
    last_name: tidyName(units.slice(given).join(" ")),
    nickname,
  };
}

// ---------- Archivo completo ----------

function inferColumns(rows: string[][]): Partial<Record<ImportField, number>> {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const columns: Partial<Record<ImportField, number>> = {};
  const sample = rows.slice(0, 50);
  for (let index = 0; index < width; index++) {
    const values = sample.map((row) => row[index] ?? "").filter(Boolean);
    if (!values.length) continue;
    const ratio = (test: (value: string) => boolean) => values.filter(test).length / values.length;
    if (columns.jersey_number === undefined && ratio((v) => parseJersey(v) != null && !/^\d{4,}/.test(v)) >= 0.8) columns.jersey_number = index;
    else if (columns.email === undefined && ratio((v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) >= 0.8) columns.email = index;
    else if (columns.birthdate === undefined && ratio((v) => /[-/.]/.test(v) && parseBirthdate(v) != null) >= 0.8) columns.birthdate = index;
    else if (columns.phone === undefined && ratio((v) => /^\+?[\d\s()-]{8,}$/.test(v)) >= 0.8) columns.phone = index;
    else if (columns.position === undefined && ratio((v) => parsePosition(v) != null) >= 0.8) columns.position = index;
    else if (columns.full_name === undefined && ratio((v) => /[a-záéíóúñ]/i.test(v)) >= 0.8) columns.full_name = index;
  }
  return columns;
}

/** Interpreta las filas de una hoja: detecta columnas y valida cada jugador. */
export function parsePlayerRows(rows: string[][], today = new Date()): ImportResult {
  const header = findHeader(rows);
  let columns = header ? { ...header.columns } : inferColumns(rows);
  const start = header ? header.index + 1 : 0;
  if (columns.first_name !== undefined && columns.last_name === undefined && columns.full_name === undefined) {
    columns.full_name = columns.first_name;
    delete columns.first_name;
  }
  if (columns.full_name !== undefined && columns.first_name !== undefined && columns.last_name !== undefined) {
    delete columns.full_name;
  }
  columns = Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== undefined));
  const cell = (row: string[], field: ImportField) => {
    const index = columns[field];
    return index === undefined ? "" : (row[index] ?? "").replace(/\s+/g, " ").trim();
  };

  const players: ImportedPlayer[] = [];
  rows.slice(start).forEach((row, offset) => {
    if (!row.some((value) => value.trim())) return;
    const errors: string[] = [];
    const warnings: string[] = [];
    let first = "";
    let last = "";
    let nickname = cell(row, "sport_name").replace(/^["'“”‘’(]+|["'“”‘’)]+$/g, "").trim();
    let split = false;
    if (columns.first_name !== undefined) {
      const a = extractNickname(cell(row, "first_name"));
      const b = extractNickname([cell(row, "last_name"), cell(row, "last_name_2")].filter(Boolean).join(" "));
      first = tidyName(a.name);
      last = tidyName(b.name);
      nickname ||= a.nickname || b.nickname;
    } else {
      const raw = [cell(row, "full_name"), cell(row, "last_name"), cell(row, "last_name_2")].filter(Boolean).join(" ");
      const parts = splitFullName(raw);
      first = parts.first_name;
      last = parts.last_name;
      nickname ||= parts.nickname;
      split = columns.last_name === undefined;
    }
    // Filas de totales o notas al pie ("Total: 18 jugadores").
    if (!first && !last && !nickname) {
      if (Object.keys(columns).some((field) => cell(row, field as ImportField))) errors.push("Falta el nombre");
      else return;
    }
    if (!first) errors.push("Falta el nombre");
    if (first && !last) errors.push("Falta el apellido");
    if (first.length > 80) errors.push("El nombre es demasiado largo");
    if (last.length > 80) errors.push("El apellido es demasiado largo");
    if (nickname.length > 40) { warnings.push("El apodo se recortó a 40 caracteres"); nickname = nickname.slice(0, 40).trim(); }

    const jerseyText = cell(row, "jersey_number");
    const jersey = parseJersey(jerseyText);
    if (jersey === undefined) errors.push(`Número inválido: "${jerseyText}" (usa 0 a 99)`);
    const birthText = cell(row, "birthdate");
    let birthdate = parseBirthdate(birthText, today);
    if (birthdate === undefined) { warnings.push(`No entendimos la fecha "${birthText}"; se dejará vacía`); birthdate = null; }
    const positionText = cell(row, "position");
    let position = parsePosition(positionText);
    if (position === undefined) { warnings.push(`Posición "${positionText}" no reconocida; se dejará vacía`); position = null; }
    let email = cell(row, "email").toLowerCase();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { warnings.push(`Correo "${email}" inválido; se dejará vacío`); email = ""; }
    let phone = cell(row, "phone");
    if (phone.length > 30) { warnings.push("Teléfono demasiado largo; se dejará vacío"); phone = ""; }

    players.push({
      row: start + offset + 1, first_name: first, last_name: last, sport_name: tidyNickname(nickname),
      jersey_number: jersey ?? null, birthdate, position, team: cell(row, "team"), email, phone, split, errors, warnings,
    });
  });
  return { headerRow: header ? header.index + 1 : null, columns, headers: header ? rows[header.index]! : [], players };
}

function tidyNickname(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text === text.toUpperCase() && text.length > 3 ? tidyName(text) : text;
}

export interface ExistingPlayer { team_id: string | null; first_name: string; last_name: string; jersey_number: number | null }

const sameName = (a: { first_name: string; last_name: string }, b: { first_name: string; last_name: string }) =>
  normalizeText(a.first_name) === normalizeText(b.first_name) && normalizeText(a.last_name) === normalizeText(b.last_name);

/**
 * Revisa los jugadores ya asignados a equipo contra la plantilla actual y contra
 * el propio archivo. Devuelve, por posición, errores nuevos y si ya existe (se omitirá).
 */
export function reviewConflicts<T extends { team_id: string | null; first_name: string; last_name: string; jersey_number: number | null }>(
  players: T[], existing: ExistingPlayer[],
): { errors: string[]; exists: boolean }[] {
  return players.map((player, index) => {
    const errors: string[] = [];
    if (!player.team_id) return { errors, exists: false };
    const roster = existing.filter((item) => item.team_id === player.team_id);
    if (roster.some((item) => sameName(item, player))) return { errors, exists: true };
    const earlier = players.slice(0, index).filter((item) => item.team_id === player.team_id
      && !existing.some((old) => old.team_id === item.team_id && sameName(old, item)));
    if (earlier.some((item) => sameName(item, player))) errors.push("Jugador repetido en el archivo");
    if (player.jersey_number != null) {
      if (roster.some((item) => item.jersey_number === player.jersey_number)) errors.push(`El número ${player.jersey_number} ya lo usa otro jugador del equipo`);
      else if (earlier.some((item) => item.jersey_number === player.jersey_number)) errors.push(`El número ${player.jersey_number} está repetido en el archivo`);
    }
    return { errors, exists: false };
  });
}
