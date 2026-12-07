/**
 * Lectura de hojas de cálculo sin dependencias externas: CSV (cualquier separador
 * común y codificación UTF-8 o Windows-1252, la de Excel en México) y XLSX (zip +
 * XML). Devuelve celdas como texto; la interpretación queda en player-import.ts.
 */

export const SPREADSHEET_MAX_BYTES = 5 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;
const MAX_ROWS = 2000;

export class SpreadsheetError extends Error {}

/** UTF-8 si es válido; si no, Windows-1252 (CSV guardado por Excel en español). */
export function decodeText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/^﻿/, "");
}

function detectDelimiter(text: string): string {
  // Puede haber títulos sin separadores antes de la tabla: gana el separador
  // presente en más líneas y, en empate, el más frecuente.
  const sample = text.split(/\r?\n/).filter((line) => line.trim()).slice(0, 15);
  let best = ",";
  let bestScore = 0;
  for (const delimiter of [",", ";", "\t", "|"]) {
    let lines = 0;
    let total = 0;
    for (const line of sample) {
      let count = 0;
      let quoted = false;
      for (const char of line) {
        if (char === '"') quoted = !quoted;
        else if (char === delimiter && !quoted) count++;
      }
      if (count) lines++;
      total += count;
    }
    const score = lines * 10000 + total;
    if (score > bestScore) { best = delimiter; bestScore = score; }
  }
  return best;
}

/** CSV según RFC 4180 (comillas dobles, "" escapado, saltos de línea dentro de comillas). */
export function parseCsv(text: string): string[][] {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === delimiter) {
      row.push(cell); cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
      if (rows.length > MAX_ROWS) break;
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim()));
}

// ---------- XLSX ----------

interface ZipEntry { method: number; size: number; offset: number }

function readZip(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new SpreadsheetError("El archivo no es un Excel válido (.xlsx).");
  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const entries = new Map<string, ZipEntry>();
  const names = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (pointer + 46 > bytes.length || view.getUint32(pointer, true) !== 0x02014b50) throw new SpreadsheetError("El archivo de Excel está dañado.");
    const method = view.getUint16(pointer + 10, true);
    const size = view.getUint32(pointer + 20, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extra = view.getUint16(pointer + 30, true);
    const comment = view.getUint16(pointer + 32, true);
    const local = view.getUint32(pointer + 42, true);
    const name = names.decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
    if (local + 30 > bytes.length) throw new SpreadsheetError("El archivo de Excel está dañado.");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.set(name, { method, size, offset: start });
    pointer += 46 + nameLength + extra + comment;
  }
  return entries;
}

async function unzip(bytes: Uint8Array, entry: ZipEntry, budget: { left: number }): Promise<string> {
  const data = bytes.subarray(entry.offset, entry.offset + entry.size);
  if (entry.method === 0) {
    budget.left -= data.length;
    return new TextDecoder().decode(data);
  }
  if (entry.method !== 8) throw new SpreadsheetError("El Excel usa una compresión no compatible.");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    budget.left -= value.length;
    if (budget.left < 0) { await reader.cancel(); throw new SpreadsheetError("El archivo de Excel es demasiado grande."); }
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return new TextDecoder().decode(out);
}

function xmlText(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function attr(attrs: string, name: string): string | undefined {
  return new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1];
}

/** Concatena los textos de un <si> o <is>, sin las guías fonéticas (<rPh>). */
function runs(xml: string): string {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let text = "";
  for (const match of clean.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) text += xmlText(match[1] ?? "");
  return text;
}

function columnIndex(ref: string | undefined, fallback: number): number {
  const letters = ref?.match(/^[A-Z]+/)?.[0];
  if (!letters) return fallback;
  let index = 0;
  for (const letter of letters) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

/** Primera hoja del libro como filas de texto. */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  if (bytes.length > SPREADSHEET_MAX_BYTES) throw new SpreadsheetError("El archivo pesa más de 5 MB.");
  const entries = readZip(bytes);
  const budget = { left: MAX_UNZIPPED_BYTES };
  const read = async (name: string) => {
    const entry = entries.get(name);
    return entry ? unzip(bytes, entry, budget) : undefined;
  };
  const workbook = await read("xl/workbook.xml");
  if (!workbook) throw new SpreadsheetError("El archivo no es un Excel válido (.xlsx).");
  const firstSheet = /<sheet\b([^>]*)\/?>/.exec(workbook)?.[1] ?? "";
  const relId = attr(firstSheet, "r:id");
  let target = "worksheets/sheet1.xml";
  const rels = await read("xl/_rels/workbook.xml.rels");
  if (rels && relId) {
    for (const match of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      if (attr(match[1]!, "Id") === relId) target = attr(match[1]!, "Target") ?? target;
    }
  }
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  const sheet = await read(path);
  if (!sheet) throw new SpreadsheetError("No encontramos la primera hoja del Excel.");
  const shared: string[] = [];
  const strings = await read("xl/sharedStrings.xml");
  if (strings) for (const match of strings.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) shared.push(runs(match[1] ?? ""));

  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    let next = 0;
    for (const cellMatch of (rowMatch[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const index = columnIndex(attr(attrs, "r"), next);
      next = index + 1;
      const type = attr(attrs, "t");
      const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = "";
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = runs(body);
      else if (type === "b") value = raw === "1" ? "VERDADERO" : "FALSO";
      else if (raw !== undefined) value = xmlText(raw);
      while (row.length < index) row.push("");
      row[index] = value.trim();
    }
    rows.push(row);
    if (rows.length > MAX_ROWS) break;
  }
  return rows;
}

/** Lee un archivo .xlsx o .csv/.txt a filas de texto. */
export async function readSpreadsheet(name: string, bytes: Uint8Array): Promise<string[][]> {
  if (bytes.length > SPREADSHEET_MAX_BYTES) throw new SpreadsheetError("El archivo pesa más de 5 MB.");
  const lower = name.toLowerCase();
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (lower.endsWith(".xls") && !zip) throw new SpreadsheetError("Ese es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx o .csv.");
  if (lower.endsWith(".xlsx") || zip) return readXlsx(bytes);
  if (lower.endsWith(".numbers") || lower.endsWith(".ods")) throw new SpreadsheetError("Exporta el archivo como .xlsx o .csv.");
  return parseCsv(decodeText(bytes));
}
