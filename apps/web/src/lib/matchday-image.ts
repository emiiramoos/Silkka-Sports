/**
 * Dibuja las imágenes de jornada en un canvas (1080 × 1350, formato vertical
 * para redes). Todo ocurre en el navegador con datos ya públicos: no se suben
 * archivos ni se usa ningún servicio externo.
 */
import type { MatchdaySummary } from "./matchday.ts";

export type MatchdayCard = "resultados" | "tabla" | "goleo";

export interface CardContext {
  league: string;
  organization: string;
  competition: string;
  primary: string;
  accent: string;
  /** Nombres públicos de los goleadores. */
  names: Map<string, string>;
}

const W = 1080;
const H = 1350;
const PAD = 64;
const FONT = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif';
const INK = "#10151c";
const MUTED = "#5b6573";

const TITLE: Record<MatchdayCard, string> = { resultados: "Resultados", tabla: "Tabla general", goleo: "Goleo individual" };
export const CARD_LABEL = TITLE;

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1]!, 16) : 0x0f5132;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
/** Mezcla con negro para que el texto blanco siempre tenga contraste. */
const shade = (hex: string, k: number) => `rgb(${hexToRgb(hex).map((c) => Math.round(c * k)).join(",")})`;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function frame(ctx: CanvasRenderingContext2D, kind: MatchdayCard, s: MatchdaySummary, c: CardContext): { top: number; bottom: number } {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, shade(c.primary, 0.62));
  bg.addColorStop(1, shade(c.primary, 0.28));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c.accent;
  ctx.fillRect(0, 0, W, 14);

  ctx.fillStyle = "#fff";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `800 54px ${FONT}`;
  ctx.fillText(fit(ctx, c.league, W - PAD * 2), PAD, 104);
  ctx.font = `500 30px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.fillText(fit(ctx, c.competition, W - PAD * 2), PAD, 150);

  ctx.fillStyle = "#fff";
  ctx.font = `800 96px ${FONT}`;
  ctx.fillText(`JORNADA ${s.round}`, PAD, 262);
  ctx.fillStyle = c.accent;
  ctx.fillRect(PAD, 286, 10, 36);
  ctx.font = `700 34px ${FONT}`;
  ctx.fillStyle = "#fff";
  const label = `${TITLE[kind].toUpperCase()}${kind === "resultados" && !s.complete ? " · PARCIAL" : ""}`;
  ctx.fillText(label, PAD + 26, 316);

  ctx.font = `500 26px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText(fit(ctx, `${c.organization} · Hecho con Silkka Sports`, W - PAD * 2), PAD, H - 48);

  const top = 352;
  const bottom = H - 96;
  ctx.fillStyle = "#fff";
  roundRect(ctx, PAD - 16, top, W - (PAD - 16) * 2, bottom - top, 28);
  ctx.fill();
  return { top: top + 24, bottom: bottom - 24 };
}

function drawResults(ctx: CanvasRenderingContext2D, s: MatchdaySummary, area: { top: number; bottom: number }) {
  const rows = s.results.slice(0, 10);
  const rowH = Math.min(118, (area.bottom - area.top) / Math.max(rows.length, 1));
  const mid = W / 2;
  const nameMax = mid - PAD - 120;
  rows.forEach((r, i) => {
    const y = area.top + rowH * i + rowH / 2;
    if (i > 0) { ctx.fillStyle = "#e6e9ee"; ctx.fillRect(PAD + 8, area.top + rowH * i, W - PAD * 2 - 16, 2); }
    ctx.textBaseline = "middle";
    ctx.font = `700 34px ${FONT}`;
    ctx.fillStyle = INK;
    ctx.textAlign = "right";
    ctx.fillText(fit(ctx, r.home, nameMax), mid - 96, y);
    ctx.textAlign = "left";
    ctx.fillText(fit(ctx, r.away, nameMax), mid + 96, y);
    ctx.textAlign = "center";
    const played = r.state === "final" || r.state === "forfeit";
    ctx.fillStyle = played ? INK : "#eef1f5";
    roundRect(ctx, mid - 78, y - 34, 156, 68, 16);
    ctx.fill();
    ctx.fillStyle = played ? "#fff" : MUTED;
    ctx.font = played ? `800 40px ${FONT}` : `700 24px ${FONT}`;
    ctx.fillText(played ? `${r.homeScore} - ${r.awayScore}` : r.state === "cancelled" ? "Cancelado" : r.state === "suspended" ? "Suspendido" : "Pendiente", mid, y + 2);
    if (r.state === "forfeit") {
      ctx.font = `600 20px ${FONT}`;
      ctx.fillStyle = MUTED;
      ctx.fillText("por default", mid, y + 50);
    }
  });
  if (s.results.length > rows.length) note(ctx, `y ${s.results.length - rows.length} partidos más en el portal`, area.bottom);
}

function note(ctx: CanvasRenderingContext2D, text: string, y: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(text, W / 2, y);
}

function drawTable(ctx: CanvasRenderingContext2D, s: MatchdaySummary, area: { top: number; bottom: number }, accent: string) {
  const rows = s.standings.slice(0, 14);
  const headH = 54;
  const rowH = Math.min(64, (area.bottom - area.top - headH - (s.standings.length > rows.length ? 40 : 0)) / Math.max(rows.length, 1));
  const cols: [string, number][] = [["PJ", 650], ["G", 724], ["E", 784], ["P", 844], ["DG", 912], ["PTS", 990]];
  ctx.textBaseline = "middle";
  ctx.font = `700 24px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = "left";
  ctx.fillText("#", PAD + 12, area.top + headH / 2);
  ctx.fillText("Equipo", PAD + 70, area.top + headH / 2);
  ctx.textAlign = "center";
  for (const [label, x] of cols) ctx.fillText(label, x, area.top + headH / 2);
  rows.forEach((r, i) => {
    const y0 = area.top + headH + rowH * i;
    const y = y0 + rowH / 2;
    if (i % 2 === 0) { ctx.fillStyle = "#f4f6f9"; ctx.fillRect(PAD, y0, W - PAD * 2, rowH); }
    if (i < 3) { ctx.fillStyle = accent; ctx.fillRect(PAD, y0, 8, rowH); }
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText(String(r.position), PAD + 16, y);
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(fit(ctx, r.teamName, 600 - PAD - 90), PAD + 70, y);
    ctx.textAlign = "center";
    ctx.font = `600 28px ${FONT}`;
    const vals = [r.played, r.won, r.drawn, r.lost, r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference, r.points];
    vals.forEach((v, k) => {
      if (k === vals.length - 1) ctx.font = `800 30px ${FONT}`;
      ctx.fillText(String(v), cols[k]![1], y);
    });
  });
  if (s.standings.length > rows.length) note(ctx, `Tabla completa en el portal (${s.standings.length} equipos)`, area.bottom);
}

function drawScorers(ctx: CanvasRenderingContext2D, s: MatchdaySummary, area: { top: number; bottom: number }, names: Map<string, string>) {
  if (!s.scorers.length) { note(ctx, "Sin goles registrados todavía", (area.top + area.bottom) / 2); return; }
  const rowH = Math.min(84, (area.bottom - area.top) / s.scorers.length);
  s.scorers.forEach((p, i) => {
    const y = area.top + rowH * i + rowH / 2;
    if (i > 0) { ctx.fillStyle = "#e6e9ee"; ctx.fillRect(PAD + 8, area.top + rowH * i, W - PAD * 2 - 16, 2); }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(String(i + 1), PAD + 16, y);
    ctx.fillStyle = INK;
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText(fit(ctx, names.get(p.playerId) ?? "Jugador", 560), PAD + 72, y - 14);
    ctx.font = `500 24px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(fit(ctx, p.team, 560), PAD + 72, y + 22);
    ctx.textAlign = "right";
    ctx.fillStyle = INK;
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(String(p.goals), W - PAD - 110, y + 2);
    ctx.font = `600 24px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(p.goals === 1 ? "gol" : "goles", W - PAD - 16, y + 4);
  });
}

/** Devuelve la imagen como PNG. */
export async function renderMatchdayCard(kind: MatchdayCard, s: MatchdaySummary, c: CardContext): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no puede generar la imagen.");
  const area = frame(ctx, kind, s, c);
  if (kind === "resultados") drawResults(ctx, s, area);
  else if (kind === "tabla") drawTable(ctx, s, area, c.accent);
  else drawScorers(ctx, s, area, c.names);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo generar la imagen."))), "image/png"));
}

export function cardFileName(kind: MatchdayCard, league: string, round: number): string {
  const slug = league.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "liga"}-jornada-${round}-${kind}.png`;
}
