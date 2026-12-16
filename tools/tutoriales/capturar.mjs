/**
 * Capturas de los tutoriales (Claude). Recorre la app LOCAL con datos ficticios del seed y,
 * en cada paso, guarda la pantalla ANTES de la acción, la caja del elemento (target) y el subtítulo.
 * Escribe tools/tutoriales/salida/<id>/storyboard.json para render.mjs (estudio de GPT).
 *
 *   npx supabase db reset
 *   (vite preview del build en BASE_URL, por omisión http://127.0.0.1:4174)
 *   NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs [01 02 ...]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4174";
const PASSWORD = "SilkkaDemo2026";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "salida");
const only = process.argv.slice(2);
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const DEVICES = {
  desktop: { width: 1440, height: 900, scale: 2 },
  phone: { width: 390, height: 844, scale: 3 },
};

/** Un tutorial: abre su propio contexto y acumula pasos. */
async function tutorial(browser, meta, device, fn, extra = {}) {
  if (only.length && !only.includes(meta.id.slice(0, 2))) return;
  const vp = DEVICES[device];
  const dir = join(OUT, meta.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "shots"), { recursive: true });
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale,
    reducedMotion: "reduce", locale: "es-MX", timezoneId: "America/Mexico_City",
    hasTouch: device === "phone", isMobile: device === "phone", ...extra,
  });
  const page = await context.newPage();
  const steps = [];
  let n = 0;

  /** Captura la pantalla tal como está y luego hace la acción sobre `on` (si hay). */
  async function beat(caption, on = null, { action = on ? "click" : "none", typed = null, duration, pose = null, zoom = null, settle = 500 } = {}) {
    let target = null;
    if (on) {
      await on.waitFor({ state: "visible" });
      await on.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const box = await on.boundingBox();
      target = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) };
    }
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(settle);
    const shot = `shots/${String(++n).padStart(2, "0")}.png`;
    await page.screenshot({ path: join(dir, shot) });
    const words = caption.split(/\s+/).length + (typed ? typed.length / 6 : 0);
    steps.push({ shot, caption, target, action, typed, duration: duration ?? Math.max(3, Math.min(6.5, 1.6 + words * 0.32)), zoom, pose });
    if (action === "click") await on.click();
    else if (action === "type") await on.fill(typed);
    else if (action === "check") await on.check();
    else if (action === "select") await on.selectOption({ index: 1 });
    if (action === "select") steps.at(-1).action = "click";
    if (action === "check") steps.at(-1).action = "click";
  }

  try {
    await fn(page, beat);
  } catch (error) {
    await page.screenshot({ path: join(dir, "error.png") }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
  if (steps.length) steps.at(-1).pose ??= "thumbs";
  const storyboard = { ...meta, total: 5, device, viewport: vp, steps };
  writeFileSync(join(dir, "storyboard.json"), JSON.stringify(storyboard, null, 2));
  console.log(`✔ ${meta.id}: ${steps.length} pasos`);
}

async function login(page, beat, email, where) {
  await page.goto(`${BASE}/entrar`);
  await beat("Entra a Silkka con tu correo y tu contraseña.", page.getByLabel("Correo electrónico"), { action: "type", typed: email });
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await beat("Toca «Entrar».", page.getByRole("button", { name: "Entrar" }));
  await page.waitForURL(where);
}

const browser = await chromium.launch();
const ORGANIZER = "owner.academia-cumbres@demo.silkka.test";
const tournament = "Torneo Apertura";
const category = "Libre femenil";
let tournamentUrl = "";

await tutorial(browser, { id: "01-crear-torneo", number: 1, title: "Crea tu torneo y activa la licencia", subtitle: "Panel del organizador" }, "desktop", async (page, beat) => {
  await login(page, beat, ORGANIZER, /\/panel\//);
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Armar torneo", exact: true }).waitFor();
  await beat("Este es tu panel. Para empezar, toca «Armar torneo».", main.getByRole("link", { name: "Armar torneo", exact: true }), { settle: 1200 });
  await beat("Escribe el nombre de tu torneo.", page.getByLabel("Nombre del torneo"), { action: "type", typed: tournament });
  await page.getByLabel("Fecha de inicio del torneo").fill(day(-3));
  await beat("Elige cuándo empieza y cuándo termina.", page.getByLabel("Fecha de fin del torneo"), { action: "type", typed: day(120) });
  await beat("Toca «Continuar».", page.getByRole("button", { name: "Continuar" }));
  await beat("El logo es opcional: toca «Omitir». Las reglas FIFA ya vienen listas.", page.getByRole("button", { name: "Omitir" }));
  const leagues = page.locator("#tournament-league");
  await leagues.waitFor();
  await beat("Revisa la liga y la temporada, y toca «Crear torneo».", page.getByRole("button", { name: "Crear torneo" }));
  await page.waitForURL(/\/torneos\/[a-f0-9-]{36}$/);
  tournamentUrl = page.url();
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  await beat("Tu torneo ya existe. Ahora agrega una categoría.", page.getByRole("button", { name: "Nueva categoría" }));
  await beat("Ponle nombre: por ejemplo, «Libre femenil».", page.getByLabel("Nombre de la categoría"), { action: "type", typed: category });
  await beat("Toca «Crear categoría».", page.getByRole("button", { name: "Crear categoría", exact: true }));
  await page.getByText("Licencia pendiente").waitFor();
  await beat("Cada categoría necesita su licencia. Primero se paga; después agregas equipos y jugadores.",
    page.getByRole("button", { name: /Simular pago de licencia/ }), { duration: 6 });
  await page.getByText("Licencia pagada").waitFor();
  const first = page.locator(".category-list input").first();
  await beat("¡Licencia activa! Ya puedes inscribir equipos que ya tienes…", first, { action: "check" });
  await page.locator(".category-list input").nth(1).check();
  await page.locator(".category-list input").nth(2).check();
  await beat("…y tocar «Inscribir equipos».", page.getByRole("button", { name: /Inscribir equipos/ }));
  await page.getByText(/3 equipos/).first().waitFor();
  await beat("Listo: tu torneo y tu categoría están activos.", null, { pose: "thumbs", duration: 4 });
});

await tutorial(browser, { id: "02-equipos-jugadores", number: 2, title: "Agrega equipos y jugadores", subtitle: "Equipos, jugadores y link de inscripción" }, "desktop", async (page, beat) => {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("Correo electrónico").fill(ORGANIZER);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/panel\//);
  await page.goto(tournamentUrl);
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  const summary = page.locator(".category-summary").filter({ hasText: category });
  if (await page.getByRole("link", { name: "Agregar equipos", exact: true }).count() === 0) await summary.click();
  await beat("En tu categoría, toca «Agregar equipos».", page.getByRole("link", { name: "Agregar equipos", exact: true }));
  await page.waitForURL(/\/equipos\?categoria=/);
  await beat("Toca «Nuevo equipo».", page.getByRole("button", { name: "Nuevo equipo" }));
  await beat("Escribe el nombre del equipo. La abreviatura se sugiere sola.", page.getByLabel("Nombre del equipo", { exact: true }), { action: "type", typed: "Halcones del Norte" });
  await beat("Elige su color…", page.getByRole("button", { name: "Azul", exact: true }));
  await beat("…y confírmalo.", page.getByRole("button", { name: "Confirmar color" }));
  await beat("Toca «Crear equipo».", page.getByRole("button", { name: "Crear equipo", exact: true }));
  const row = page.locator(".org-teams > li").filter({ hasText: "Halcones del Norte" });
  await beat("El equipo queda inscrito en la categoría. Ahora agrega a sus jugadores.", row.getByRole("link", { name: "Agregar jugador" }));
  await page.locator("#add-team").waitFor();
  await beat("Escribe el nombre…", page.locator("#add-first"), { action: "type", typed: "Mateo" });
  await beat("…y los apellidos.", page.locator("#add-last"), { action: "type", typed: "Ruiz Campos" });
  await beat("Toca «Agregar jugador».", page.locator("form.add-player").getByRole("button", { name: "Agregar jugador" }));
  await page.getByText("Mateo Ruiz Campos quedó registrado.").waitFor();
  await beat("¡Registrado! También puedes importar una lista desde Excel.", null, { duration: 4 });
  await page.getByRole("link", { name: "← Atrás" }).click();
  await page.waitForURL(/\/equipos\?categoria=/);
  await beat("¿Prefieres que cada jugador se inscriba solo? Saca un «Link de inscripción».", row.getByRole("link", { name: "Link de inscripción" }));
  await page.locator("#reg-places").waitFor();
  await beat("Elige cuántos lugares y cuántos días dura, y toca «Crear link».", page.getByRole("button", { name: "Crear link" }), { duration: 5 });
  await page.getByRole("button", { name: "Copiar", exact: true }).waitFor();
  await beat("Compártelo por WhatsApp. Tú apruebas cada solicitud antes de que entre al equipo.",
    page.getByRole("link", { name: "Compartir por WhatsApp" }), { action: "none", duration: 6 });
});

const sql = (q) => execFileSync("docker", ["exec", "-i", "supabase_db_silkka-sports", "psql", "-U", "postgres", "-XAt", "-c", q]).toString().trim();
async function silentLogin(page, email, where) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(where);
}

// Datos ficticios para el calendario: las canchas del seed no traen horarios.
sql(`insert into public.venue_availability (organization_id, venue_id, weekday, starts_at, ends_at)
  select v.organization_id, v.id, d, '08:00', '14:00' from public.venues v join public.organizations o on o.id = v.organization_id
  cross join (values (6), (0)) as w(d) where o.slug = 'academia-cumbres' on conflict do nothing`);

await tutorial(browser, { id: "03-calendario-arbitros", number: 3, title: "Arma el calendario y asigna árbitros", subtitle: "Jornadas, canchas y árbitros" }, "desktop", async (page, beat) => {
  await silentLogin(page, ORGANIZER, /\/panel\//);
  if (!tournamentUrl) {
    const [org, comp] = sql(`select c.organization_id||'|'||c.id from competitions c where c.name='${tournament}' order by created_at desc limit 1`).split("|");
    tournamentUrl = `${BASE}/panel/${org}/torneos/${comp}`;
  }
  await page.goto(tournamentUrl);
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  await beat("Con tus equipos inscritos, entra a «Configuración del torneo».", page.getByRole("link", { name: "Configuración del torneo" }));
  await page.getByRole("heading", { name: "Configurar torneo" }).waitFor();
  const regenerate = page.getByRole("button", { name: "Regenerar calendario" });
  await beat("Abre la sección «Calendario».", page.locator("summary").filter({ hasText: /^Calendario/ }));
  await beat("Toca «Regenerar calendario»: Silkka arma las jornadas sin choques de cancha.", regenerate, { duration: 6 });
  await beat("Revisa las fechas y toca «Guardar calendario».", page.getByRole("button", { name: "Guardar calendario" }));
  await page.getByText(/partidos guardados/).waitFor();
  await beat("¡Calendario guardado! Cada categoría tiene el suyo.", null, { duration: 3.5 });
  await page.goto(tournamentUrl);
  await beat("Ahora entra a «Partidos, fechas y árbitros».", page.getByRole("link", { name: "Partidos, fechas y árbitros" }));
  await page.getByRole("heading", { name: "Partidos", exact: true }).waitFor();
  const actions = page.locator("button[aria-label^='Acciones de ']").first();
  await beat("Abre un partido para cambiar su fecha, su cancha o su árbitro.", actions);
  await beat("Elige al árbitro. Él verá el partido en su celular.", page.locator("select[aria-label^='Árbitro de ']").first(), { action: "select", duration: 5 });
  await page.waitForTimeout(1200);
  await beat("Listo. Si llueve, desde aquí también suspendes o reprogramas un partido.", null, { duration: 5 });
});

// Árbitro: cámara simulada con una credencial QR ficticia del seed (igual que el E2E).
const camDir = mkdtempSync(join(tmpdir(), "silkka-tutorial-cam-"));
const { encode } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("uqr");
{
  const qr = encode("SLK1.DEMOABCDEFGHIJKLMNOPQRST", { border: 4, ecc: "M" });
  const width = 320, scale = 8, offset = Math.floor((width - qr.size * scale) / 2);
  const frame = Buffer.alloc(width * width * 3 / 2, 128);
  frame.fill(235, 0, width * width);
  for (let y = 0; y < qr.size * scale; y++) for (let x = 0; x < qr.size * scale; x++)
    if (qr.data[Math.floor(y / scale)][Math.floor(x / scale)]) frame[(y + offset) * width + x + offset] = 16;
  const videoFrame = Buffer.concat([Buffer.from("FRAME\n"), frame]);
  writeFileSync(join(camDir, "credencial.y4m"), Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${width} F10:1 Ip A1:1 C420jpeg\n`),
    ...Array.from({ length: 10 }, () => videoFrame)]));
}
const camBrowser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-video-capture=${join(camDir, "credencial.y4m")}`] });

await tutorial(camBrowser, { id: "04-arbitro", number: 4, title: "El árbitro el día del partido", subtitle: "Registro con QR, marcador y acta desde el celular" }, "phone", async (page, beat) => {
  // El servidor no acepta horas futuras: el partido demo empieza hace 110 min y el reloj del
  // navegador arranca hace 100 min, así el partido completo cabe antes de la hora real.
  sql(`update public.matches set scheduled_at = now() - interval '110 minutes' where id = (select m.id from public.matches m
    join public.teams h on h.id = m.home_team_id join public.teams a on a.id = m.away_team_id
    where h.name = 'Atlético Centro' and a.name = 'Unión Fuentes' and m.status = 'scheduled' order by m.scheduled_at desc limit 1)`);
  await page.clock.install({ time: new Date(Date.now() - 100 * 60_000) });
  await page.context().addInitScript(() => Object.defineProperty(globalThis, "BarcodeDetector", { configurable: true, value: undefined }));
  await login(page, beat, "arbitro.academia-cumbres@demo.silkka.test", /\/arbitro$/);
  await beat("Aquí ves tus partidos de hoy. Toca el tuyo.", page.getByRole("link", { name: /Atlético Centro vs Unión Fuentes/ }));
  const ready = page.getByRole("button", { name: "A punto de empezar" });
  await beat("Unos minutos antes del partido, toca «A punto de empezar».", ready);
  await page.getByText(/Plantilla descargada a las/).waitFor();
  await beat("Toca «Escanear QR» y apunta a la credencial de cada jugador. Funciona aunque no haya señal.", page.getByRole("button", { name: "Escanear QR" }), { duration: 6 });
  await page.getByText(/Código leído para/).waitFor();
  await page.waitForTimeout(800);
  await beat("Compara la foto con el jugador y toca «Confirmar registro».", page.getByRole("button", { name: "Confirmar registro" }), { duration: 5 });
  await page.waitForTimeout(800);
  const scanner = page.getByRole("button", { name: "Cerrar escáner" });
  if (await scanner.isVisible()) await scanner.click();
  await beat("A la hora del partido, toca «Iniciar partido».", page.getByRole("button", { name: "Iniciar partido" }));
  await page.getByRole("button", { name: "Sí, iniciar" }).click();
  await page.clock.fastForward("12:00");
  const goal = page.locator("button[aria-label^='Gol de ']").first();
  await beat("¿Gol? Tócalo en el equipo que anotó. El marcador se guarda solo.", goal, { duration: 5 });
  await page.waitForTimeout(800);
  await beat("Si te equivocas, toca «Deshacer» al momento.", null, { duration: 4 });
  // Medio tiempo y segundo tiempo sin capturas: solo se adelanta el reloj.
  for (const [wait, finish] of [["20:00", "Terminar 1er tiempo"], ["40:00", null]]) {
    await page.clock.fastForward(wait);
    const none = page.getByRole("button", { name: "Sin agregado" });
    if (await none.isVisible().catch(() => false)) await none.click();
    if (finish) {
      await page.clock.fastForward("05:00");
      await page.getByRole("button", { name: finish }).click();
      await page.getByRole("button", { name: "Sí, terminar" }).click();
      await page.clock.fastForward("08:00");
      await page.getByRole("button", { name: "Iniciar 2º tiempo" }).click();
      await page.getByRole("button", { name: "Sí, iniciar" }).click();
    }
  }
  await page.clock.fastForward("05:00");
  await beat("Al terminar, toca «Finalizar partido».", page.getByRole("button", { name: "Finalizar partido" }));
  await page.getByRole("button", { name: "Sí, finalizar" }).click();
  // Con el reloj falso, la sincronización espera a que avance el tiempo.
  for (let i = 0; i < 15 && !(await page.getByText("Todo guardado").isVisible()); i++) await page.clock.runFor(2000);
  await page.getByText("Todo guardado").waitFor({ timeout: 5_000 });
  await beat("Revisa el marcador y toca «Enviar acta». Según tu liga, se aprueba sola o la revisa el organizador.", page.getByRole("button", { name: /^Enviar acta/ }), { duration: 5 });
  for (let i = 0; i < 10 && !(await page.getByText(/Acta enviada/).isVisible()); i++) await page.clock.runFor(1000);
  await page.getByText(/Acta enviada/).waitFor();
  for (let i = 0; i < 20 && sql(`select count(*) from public.matches where status = 'submitted' and scheduled_at < now() - interval '100 minutes'`) === "0"; i++) {
    await page.clock.runFor(2000);
    await page.waitForTimeout(500);
  }
  await beat("¡Acta enviada! Así de fácil es arbitrar con Silkka.", null, { pose: "thumbs", duration: 4 });
}, { permissions: ["camera"] });
await camBrowser.close();
rmSync(camDir, { recursive: true, force: true });

await tutorial(browser, { id: "05-resultados-portal", number: 5, title: "Resultados, tabla y portal público", subtitle: "Aprueba actas y comparte tu liga" }, "desktop", async (page, beat) => {
  await silentLogin(page, ORGANIZER, /\/panel\//);
  const org = new URL(page.url()).pathname.split("/")[2];
  await beat("Cuando el árbitro envía el acta, entra a «Partidos».", page.locator(".app-side").getByRole("link", { name: /^Partidos/ }), { settle: 1200 });
  await page.getByRole("heading", { name: "Partidos", exact: true }).waitFor();
  await beat("Si tu torneo pide aprobar actas, llegan a «Por aprobar» y ahí tocas «Aprobar acta».", page.getByRole("tab", { name: /Por aprobar/ }), { action: "none", duration: 6 });
  await beat("Este torneo las aprueba en automático: el resultado ya está en «Terminados».", page.getByRole("tab", { name: /Terminados/ }), { duration: 5 });
  const card = page.locator(".match-item").filter({ hasText: "Atlético Centro" }).filter({ hasText: "Unión Fuentes" }).first();
  await beat("Toca «Ver resumen» para ver goles, tarjetas y jugadores registrados.", card.getByRole("link", { name: /^Ver resumen de / }), { duration: 5 });
  await page.getByRole("heading", { name: "Cómo fue el partido" }).waitFor();
  await beat("Así queda el resumen del partido, firmado por el árbitro.", null, { duration: 4.5, settle: 1200 });
  const comp = sql(`select c.id from competitions c join organizations o on o.id=c.organization_id where o.slug='academia-cumbres' and c.name='Torneo Regular' limit 1`);
  await page.goto(`${BASE}/panel/${org}/torneos/${comp}`);
  await page.locator(".standings, table").first().waitFor();
  await beat("La tabla se actualiza sola con cada acta aprobada.", page.locator("table").first(), { action: "none", zoom: 1.15, duration: 5 });
  await page.goto(`${BASE}/l/academia-cumbres/femenil-f11?torneo=${comp}`);
  await page.getByRole("tab", { name: "Resultados" }).waitFor();
  await beat("Y tu portal público la muestra a todos, sin que tengan que crear cuenta.", null, { duration: 5, settle: 1500 });
  await beat("Ahí los jugadores y sus familias ven resultados…", page.getByRole("tab", { name: "Resultados" }));
  await beat("…y el resumen de cada partido. ¡Comparte el link de tu liga!", page.getByRole("button", { name: /^Ver resumen/ }).first(), { duration: 5 });
  await page.waitForTimeout(1000);
  await beat("Eso es todo. ¡Bienvenido a Silkka Sports!", null, { pose: "thumbs", duration: 4 });
});

await browser.close();
