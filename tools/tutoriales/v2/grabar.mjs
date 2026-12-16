/**
 * Tutoriales v2 (estilo «Screen Studio»): graba la app LOCAL como video continuo con el
 * capturas continuas de Chromium (2880×1800, en cámara lenta) y un mouse que se mueve como persona. Guarda los cuadros y una
 * bitácora de eventos (movimientos, clics, tecleo, subtítulos y tramos de espera a recortar).
 * El montaje (montaje.js) pone la cámara que sigue al cursor, el desenfoque y el cierre.
 *
 *   npx supabase db reset
 *   (vite preview del build en BASE_URL, por omisión http://127.0.0.1:4174)
 *   NODE_PATH=$(npm root -g) node tools/tutoriales/v2/grabar.mjs 01
 *
 * Salida: tools/tutoriales/salida/v2/<id>/{frames/*.jpg, grabacion.json}. Solo datos ficticios.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4174";
const PASSWORD = "SilkkaDemo2026";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "salida", "v2");
const only = process.argv.slice(2);
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const VIEW = { width: 1440, height: 900, scale: 2 };
// Cámara lenta: a 2880×1800 Chromium captura ~7 cuadros/s. La app, el mouse, el tecleo y las
// animaciones CSS corren SLOW veces más lento y los tiempos se guardan ya divididos entre SLOW.
const SLOW = 3;

async function record(meta, fn) {
  if (only.length && !only.includes(meta.id.slice(0, 2))) return;
  const dir = join(OUT, meta.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "frames"), { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: VIEW.scale,
    locale: "es-MX", timezoneId: "America/Mexico_City",
  });
  const page = await context.newPage();
  let loop = Promise.resolve();
  const cdp = await context.newCDPSession(page);
  const frames = [];
  const events = [];
  let t0 = 0;
  const now = () => (performance.now() - t0) / 1000 / SLOW;

  let capturing = false;
  let last = "";
  async function captureLoop() {
    while (capturing) {
      const t = now();
      // El recorte va en coordenadas del documento: hay que sumar el desplazamiento actual.
      const metrics = await cdp.send("Page.getLayoutMetrics").catch(() => null);
      const vv = metrics?.cssVisualViewport ?? { pageX: 0, pageY: 0 };
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg", quality: 90, optimizeForSpeed: true,
        clip: { x: vv.pageX, y: vv.pageY, width: VIEW.width, height: VIEW.height, scale: VIEW.scale },
      }).catch(() => ({ data: null }));
      if (!data) continue;
      const hash = createHash("md5").update(data).digest("hex");
      if (hash === last) continue; // Pantalla sin cambios: el montaje sostiene el cuadro anterior.
      last = hash;
      writeFileSync(join(dir, "frames", `${String(frames.length).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
      frames.push(+t.toFixed(4));
    }
  }

  let cursor = { x: VIEW.width * 0.62, y: VIEW.height * 0.42 };
  const log = (kind, extra = {}) => events.push({ t: +now().toFixed(4), kind, ...extra });
  const pause = (ms) => page.waitForTimeout(ms * SLOW);

  /** Mueve el mouse real (activa los hover) con una curva suave y lo registra. */
  async function moveTo(x, y, ms) {
    const from = { ...cursor };
    const dist = Math.hypot(x - from.x, y - from.y);
    const duration = ms ?? Math.min(1100, Math.max(380, 260 + dist * 0.75));
    const steps = Math.max(8, Math.round(duration / 16));
    // Ligera curva: el punto de control se desplaza perpendicular al trayecto.
    const bend = Math.min(80, dist * 0.12);
    const nx = -(y - from.y) / (dist || 1), ny = (x - from.x) / (dist || 1);
    const cx = (from.x + x) / 2 + nx * bend, cy = (from.y + y) / 2 + ny * bend;
    for (let i = 1; i <= steps; i++) {
      const p = i / steps;
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const px = (1 - e) ** 2 * from.x + 2 * (1 - e) * e * cx + e * e * x;
      const py = (1 - e) ** 2 * from.y + 2 * (1 - e) * e * cy + e * e * y;
      await page.mouse.move(px, py);
      log("move", { x: +px.toFixed(1), y: +py.toFixed(1) });
      await pause(duration / steps);
    }
    cursor = { x, y };
  }

  async function box(locator) {
    await locator.waitFor({ state: "visible" });
    await locator.scrollIntoViewIfNeeded();
    const b = await locator.boundingBox();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  /** La cámara se acerca al elemento antes de que llegue el cursor. */
  async function focusOn(locator, zoom) {
    const b = await box(locator);
    log("focus", { box: b, zoom: zoom ?? null });
    return b;
  }

  async function click(locator, { zoom, hold = 450, kind = "click" } = {}) {
    const b = await focusOn(locator, zoom);
    await moveTo(b.x + b.w / 2, b.y + b.h / 2);
    await pause(140);
    log("click", { x: cursor.x, y: cursor.y });
    if (kind === "check") await locator.check();
    else await page.mouse.click(cursor.x, cursor.y);
    await pause(hold);
  }

  async function type(locator, text, { zoom, delay = 55, clear = true, fill = false } = {}) {
    const b = await focusOn(locator, zoom);
    await moveTo(b.x + Math.min(60, b.w / 3), b.y + b.h / 2);
    await pause(120);
    log("click", { x: cursor.x, y: cursor.y });
    await page.mouse.click(cursor.x, cursor.y);
    if (clear) await locator.fill("");
    log("type", { box: b });
    if (fill) await locator.fill(text); // Campos de fecha: el teclado depende del formato local.
    else await page.keyboard.type(text, { delay: delay * SLOW });
    await pause(350);
  }

  /** Espera (red, carga) que se recorta en el montaje. */
  async function wait(fn) {
    log("skip-start");
    await fn();
    await pause(250);
    log("skip-end");
  }

  const caption = (text) => log("caption", { text });
  const wide = () => log("wide");
  const hook = () => log("hook");

  try {
    await page.goto(`${BASE}/entrar`);
    await page.waitForLoadState("networkidle");
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / SLOW });
    t0 = performance.now();
    capturing = true;
    loop = captureLoop();
    await page.mouse.move(cursor.x, cursor.y);
    log("move", { ...cursor });
    await pause(600);
    await fn({ page, click, type, moveTo, pause, wait, caption, wide, hook, log, focusOn });
    await pause(1200);
    log("end");
  } catch (error) {
    await page.screenshot({ path: join(dir, "error.png") }).catch(() => {});
    throw error;
  } finally {
    capturing = false;
    await loop;
    await browser.close();
  }
  const recording = { ...meta, total: 5, viewport: VIEW, frames, events };
  writeFileSync(join(dir, "grabacion.json"), JSON.stringify(recording));
  console.log(`✔ ${meta.id}: ${frames.length} cuadros, ${events.filter((e) => e.kind === "click").length} clics, ${now().toFixed(1)} s`);
}

const ORGANIZER = "owner.academia-cumbres@demo.silkka.test";
const tournament = "Torneo Apertura";
const category = "Libre femenil";

await record({ id: "01-crear-torneo", number: 1, title: "Crea tu torneo y activa la licencia" }, async ({ page, click, type, pause, wait, caption, wide, hook, focusOn, moveTo }) => {
  wide();
  caption("Entra con tu correo y contraseña");
  await type(page.getByLabel("Correo electrónico"), ORGANIZER, { delay: 35 });
  await type(page.getByLabel("Contraseña"), PASSWORD, { delay: 45 });
  await click(page.getByRole("button", { name: "Entrar" }));
  await wait(async () => {
    await page.waitForURL(/\/panel\//);
    await page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true }).waitFor();
    await page.waitForLoadState("networkidle");
  });
  wide();
  caption("Desde tu panel, toca «Armar torneo»");
  await pause(900);
  await click(page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true }));
  await wait(() => page.getByLabel("Nombre del torneo").waitFor());
  caption("Ponle nombre y fechas a tu torneo");
  await type(page.getByLabel("Nombre del torneo"), tournament);
  await page.getByLabel("Fecha de inicio del torneo").fill(day(-3));
  await type(page.getByLabel("Fecha de fin del torneo"), day(120), { fill: true });
  await click(page.getByRole("button", { name: "Continuar" }));
  caption("El logo es opcional");
  await click(page.getByRole("button", { name: "Omitir" }));
  await wait(() => page.locator("#tournament-league").waitFor());
  caption("Revisa la liga y la temporada");
  await pause(700);
  await click(page.getByRole("button", { name: "Crear torneo" }));
  await wait(async () => {
    await page.waitForURL(/\/torneos\/[a-f0-9-]{36}$/);
    await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
    await page.waitForLoadState("networkidle");
  });
  wide();
  caption("Agrega una categoría");
  await pause(800);
  await click(page.getByRole("button", { name: "Nueva categoría" }));
  await type(page.getByLabel("Nombre de la categoría"), category);
  await click(page.getByRole("button", { name: "Crear categoría", exact: true }));
  await wait(() => page.getByText("Licencia pendiente").waitFor());
  caption("Primero se paga la licencia de la categoría");
  await pause(900);
  hook();
  await click(page.getByRole("button", { name: /Simular pago de licencia/ }), { hold: 300 });
  await wait(() => page.getByText("Licencia pagada").waitFor());
  caption("¡Lista! Ahora inscribe tus equipos");
  await pause(600);
  const boxes = page.locator(".category-list input");
  await click(boxes.nth(0), { kind: "check", hold: 250 });
  await click(boxes.nth(1), { kind: "check", hold: 250 });
  await click(boxes.nth(2), { kind: "check", hold: 250 });
  await click(page.getByRole("button", { name: /Inscribir equipos/ }));
  await wait(async () => {
    await page.getByText(/3 equipos/).first().waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForLoadState("networkidle");
  });
  caption("Tu torneo ya está activo");
  const done = page.getByText(/3 equipos/).first();
  const b = await focusOn(done, 1.7);
  await moveTo(b.x + b.w + 40, b.y + b.h / 2 + 30);
  await pause(1800);
});
