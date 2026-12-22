/**
 * Capturas de los tutoriales. Recorre la app LOCAL con datos ficticios del seed y, en cada paso, guarda la
 * pantalla real, la caja del elemento y el subtítulo. Escribe salida/<id>/storyboard.json para render.mjs.
 *
 *   npx supabase db reset
 *   (build servido en BASE_URL, por omisión http://127.0.0.1:4174)
 *   NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs [01 02 ...]     (03 a 05 dependen de 01 y 02)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4174";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(BASE)) throw new Error("Solo contra la app local");
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "SilkkaDemo2026";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "salida");
const only = process.argv.slice(2);
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const sql = (text) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-qAtc", text], { encoding: "utf8" }).trim();

// Los datos siguen siendo ficticios: solo se quita la etiqueta (DEMO) y las canchas reciben horarios para el calendario.
sql(`set session_replication_role = replica;
  update public.organizations set name = replace(name, ' (DEMO)', '');
  update public.venues set name = replace(name, 'Ciudad Demo ', '');
  update public.profiles set display_name = (array['Ana López','Mara Vega','Hugo Salas','Mateo Ruiz'])[case split_part(display_name, ' ', 1)
    when 'Propietario' then 1 when 'Coordinador' then 2 when 'Entrenador' then 3 else 4 end] where display_name ~ '^(Propietario|Coordinador|Entrenador|Árbitro) [0-9] Demo$';
  update public.players set last_name = 'Torres Lima' where last_name = 'Credencial Ficticia';
  update public.announcements set body = replace(body, ' (Comunicado de demostración)', '');
  insert into public.venue_availability (organization_id, venue_id, weekday, starts_at, ends_at)
  select v.organization_id, v.id, d, '08:00', '14:00' from public.venues v join public.organizations o on o.id = v.organization_id
  cross join (values (6), (0)) as w(d) where o.slug = 'academia-cumbres' on conflict do nothing`);

const DEVICES = { desktop: { width: 1440, height: 900, scale: 2 }, phone: { width: 390, height: 844, scale: 3 } };
const NEXT = { 1: "Equipos y jugadores", 2: "Calendario y árbitros", 3: "El árbitro el día del partido", 4: "Resultados, tabla y portal" };
// La ayuda flotante y los avisos temporales taparían lo que se explica.
const captureCss = ".help-trigger, .sk-toast, .toast { visibility: hidden !important } ::-webkit-scrollbar { display: none }";

/** Un tutorial: abre su propio contexto y acumula pasos. */
async function tutorial(browser, meta, device, fn, extra = {}) {
  if (only.length && !only.includes(meta.id.slice(0, 2))) return;
  const vp = DEVICES[device];
  const dir = join(OUT, meta.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "shots"), { recursive: true });
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.scale,
    reducedMotion: "reduce", locale: "es-MX", timezoneId: "America/Mexico_City", serviceWorkers: device === "phone" ? "allow" : "block",
    hasTouch: device === "phone", isMobile: device === "phone", ...extra,
  });
  await context.addInitScript((css) => addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: css }))), captureCss);
  const page = await context.newPage();
  const steps = [];
  let n = 0, chapter = "";
  const shoot = async () => {
    const file = `shots/${String(++n).padStart(2, "0")}.png`;
    // La app corre en local: los links se enseñan con la dirección que verá el cliente.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll("input, textarea")) if (el.value.includes(location.origin)) el.value = el.value.replaceAll(location.origin, "https://silkkasports.com");
    });
    await page.screenshot({ path: join(dir, file) });
    return file;
  };

  const box = async (on) => {
    const b = await on.boundingBox();
    const x = Math.max(4, b.x), y = Math.max(4, b.y);
    return { x, y, w: Math.min(b.x + b.width, vp.width - 4) - x, h: Math.min(b.y + b.height, vp.height - 4) - y };
  };

  /** Captura la pantalla y luego hace la acción sobre `on`. Sin acción (`show`) solo se ilumina esa parte. */
  async function beat(caption, on = null, { action = on ? "click" : "none", typed = null, extra: more = 0, zoom = null, settle = 350, scroll = true, keep = false } = {}) {
    let target = null;
    if (on) {
      await on.waitFor({ state: "visible" });
      if (scroll) await on.evaluate((el) => {
        const r = el.getBoundingClientRect(), top = 90, bottom = innerHeight - (innerWidth < 600 ? 110 : 60);
        if (r.top < top || r.bottom > bottom) scrollBy(0, r.top - Math.max(top + 20, (innerHeight - r.height) / 2.4));
      });
      await page.waitForTimeout(150);
    }
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.locator(".sk-skeleton, .brand-loader").first().waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(settle);
    if (on) {
      target = await box(on);
    }
    const shot = keep ? steps.at(-1).after ?? steps.at(-1).shot : await shoot();
    const step = { chapter, shot, caption, target, action: ["check", "select"].includes(action) ? "click" : action, typed, zoom };
    if (action === "click") await on.click();
    else if (action === "type") await on.fill(typed);
    else if (action === "check") await on.check();
    else if (action === "select") await on.selectOption({ index: 1 });
    if (["type", "check", "select"].includes(action)) { await page.waitForTimeout(900); step.after = await shoot(); step.targetAfter = await box(on); }
    // Tiempo para leer con calma, más lo que tardan el cursor y el tecleo.
    step.duration = +(Math.max(2.2 + caption.split(/\s+/).length * .27, 3.2) + (typed ? Math.min(2.2, typed.length * .055) + .4 : 0) + more).toFixed(2);
    steps.push(step);
  }
  const show = (caption, on, options = {}) => beat(caption, on, { action: "none", ...options });
  const part = (name) => { chapter = name; };

  try {
    await fn(page, { beat, show, part });
  } catch (error) {
    await page.screenshot({ path: join(dir, "error.png") }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
  writeFileSync(join(dir, "storyboard.json"), JSON.stringify({ ...meta, total: 5, next: NEXT[meta.number], device, viewport: vp, steps }, null, 2));
  console.log(`✔ ${meta.id}: ${steps.length} pasos, ${steps.reduce((sum, s) => sum + s.duration, 0).toFixed(0)} s`);
}

async function silentLogin(page, email, where) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(where);
}

const browser = await chromium.launch({ args: ["--lang=es-MX"], env: { ...process.env, LANGUAGE: "es_MX", LANG: "es_MX.UTF-8" } });
const ORGANIZER = "owner.academia-cumbres@demo.silkka.test";
const tournament = "Torneo Apertura";
const category = "Libre femenil";
/** Dirección del torneo del video 1, para poder regrabar los demás por separado. */
const tournamentUrl = () => {
  const [org, comp] = sql(`select organization_id||'|'||id from public.competitions where name = '${tournament}' order by created_at desc limit 1`).split("|");
  return `${BASE}/panel/${org}/torneos/${comp}`;
};

await tutorial(browser, { id: "01-crear-torneo", number: 1, title: "Crea tu torneo y activa la licencia", subtitle: "Panel del organizador", cover: "hero" }, "desktop", async (page, { beat, show, part }) => {
  // Lo que ve un cliente con pagos activos; el pago de este ejemplo se simula fuera de cámara.
  const live = (route) => route.fulfill({ json: { mode: "stripe_test", ready: true } });
  await page.route("**/rpc/billing_info", live);
  part("Entra a tu panel");
  await page.goto(`${BASE}/entrar`);
  await beat("Escribe el correo de tu cuenta.", page.getByLabel("Correo electrónico"), { action: "type", typed: "ana@tuliga.mx" });
  await page.getByLabel("Correo electrónico").fill(ORGANIZER);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByLabel("Correo electrónico").evaluate((el) => { el.dataset.real = el.value; });
  await page.addStyleTag({ content: "input[type=email]{color:transparent!important}" });
  await beat("Escribe tu contraseña y toca «Entrar».", page.getByRole("button", { name: "Entrar" }));
  await page.waitForURL(/\/panel\//);
  const main = page.getByRole("main");
  const create = main.getByRole("link", { name: "Armar torneo", exact: true });
  await create.waitFor();
  part("Conoce el panel");
  await show("Este es tu panel: aquí ves toda tu liga de un vistazo.", null, { settle: 1200 });
  await show("En el menú de la izquierda están partidos, equipos, jugadores, credenciales y todo lo demás.", page.locator(".app-side"), { keep: true, zoom: 1, scroll: false });
  await show("Arriba, los números de tu liga: equipos, jugadores, credenciales y partidos.", main.locator(".stat-pills").first(), { keep: true, zoom: 1.2, scroll: false });
  await show("En «Pendientes» aparece lo que necesita tu atención.", main.locator(".sk-card, section, article").filter({ has: page.getByRole("heading", { name: "Pendientes" }) }).last(), { zoom: 1.35 });
  part("Arma el torneo");
  await beat("Para empezar, toca «Armar torneo».", create);
  await beat("Escribe el nombre de tu torneo.", page.getByLabel("Nombre del torneo"), { action: "type", typed: tournament });
  await page.getByLabel("Fecha de inicio del torneo").fill(day(-3));
  await page.getByLabel("Fecha de fin del torneo").fill(day(120));
  await page.evaluate(() => document.activeElement.blur());
  await show("Elige cuándo empieza y cuándo termina. La licencia dura todo ese tiempo.", page.getByLabel("Fecha de fin del torneo"));
  await beat("Toca «Continuar».", page.getByRole("button", { name: "Continuar" }), { keep: true });
  await beat("Puedes subir el logo ahora o después. Aquí lo dejamos para luego: «Omitir».", page.getByRole("button", { name: "Omitir" }));
  await page.locator("#tournament-league").waitFor();
  await show("Revisa a qué liga y temporada pertenece.", page.locator("#tournament-league"));
  await beat("Todo listo: toca «Crear torneo».", page.getByRole("button", { name: "Crear torneo" }), { keep: true });
  await page.waitForURL(/\/torneos\/[a-f0-9-]{36}$/);
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  part("Agrega una categoría");
  await beat("Este es tu torneo. Agrega la primera categoría.", page.getByRole("button", { name: "Nueva categoría" }));
  await beat("Ponle nombre: Infantil, Juvenil, Libre femenil…", page.getByLabel("Nombre de la categoría"), { action: "type", typed: category });
  await beat("Toca «Crear categoría».", page.getByRole("button", { name: "Crear categoría", exact: true }), { keep: true });
  await page.getByText("Licencia pendiente").waitFor();
  part("Activa la licencia");
  await page.addStyleTag({ content: ".category-card p.sk-help { display: none !important }" });
  await show("Cada categoría lleva su licencia: un solo pago que dura todo el torneo.", page.locator(".category-card").first(), { zoom: 1.3 });
  await show("Toca «Pagar licencia» y paga con tarjeta. Al terminar, regresas aquí.", page.getByRole("button", { name: /Pagar licencia/ }));
  await page.unroute("**/rpc/billing_info", live);
  await page.reload();
  const pay = page.getByRole("button", { name: /Simular pago de licencia/ });
  await page.locator(".category-summary").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  if (!await pay.isVisible().catch(() => false)) await page.locator(".category-summary").first().click();
  await pay.click();
  await page.getByText("Licencia pagada").first().waitFor();
  await page.route("**/rpc/billing_info", live);
  await page.reload();
  await page.locator(".category-summary").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  if (!await page.locator(".category-list input").first().isVisible().catch(() => false)) await page.locator(".category-summary").first().click();
  part("Inscribe equipos");
  await show("Con la licencia pagada, la categoría queda lista para recibir equipos.", page.locator(".category-summary").first());
  const boxes = page.locator(".category-list input");
  await boxes.nth(2).waitFor();
  await beat("¿Ya tienes equipos en tu liga? Márcalos…", boxes.first(), { action: "check" });
  await boxes.nth(1).check();
  await boxes.nth(2).check();
  await beat("…y toca «Inscribir equipos».", page.getByRole("button", { name: /Inscribir equipos/ }));
  await page.getByText(/3 equipos/).first().waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await show("¡Listo! Tu torneo ya tiene categoría, licencia y equipos.", null, { extra: .5 });
});

await tutorial(browser, { id: "02-equipos-jugadores", number: 2, title: "Agrega equipos y jugadores", subtitle: "Panel del organizador", cover: "vestuario" }, "desktop", async (page, { beat, show, part }) => {
  await page.route("**/rpc/billing_info", (route) => route.fulfill({ json: { mode: "stripe_test", ready: true } }));
  await silentLogin(page, ORGANIZER, /\/panel\//);
  await page.goto(tournamentUrl());
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  part("Crea un equipo");
  const link = page.getByRole("link", { name: "Agregar equipos", exact: true });
  await page.waitForLoadState("networkidle");
  if (await link.count() === 0) await page.locator(".category-summary").filter({ hasText: category }).click();
  await beat("Dentro de tu torneo, en la categoría, toca «Agregar equipos».", link);
  await page.waitForURL(/\/equipos\?categoria=/);
  await page.getByRole("button", { name: "Nuevo equipo" }).waitFor();
  await show("Aquí están los equipos de la categoría. Con los botones de arriba cambias de torneo.", null);
  await beat("Toca «Nuevo equipo».", page.getByRole("button", { name: "Nuevo equipo" }), { keep: true });
  await beat("Escribe el nombre. La abreviatura del marcador se sugiere sola.", page.getByLabel("Nombre del equipo", { exact: true }), { action: "type", typed: "Halcones del Norte" });
  await beat("Elige el color del equipo…", page.getByRole("button", { name: "Azul", exact: true }));
  await beat("…y confírmalo.", page.getByRole("button", { name: "Confirmar color" }));
  await show("Si tienes el escudo, súbelo aquí. Es opcional.", page.getByText("Elegir escudo").first());
  await beat("Toca «Crear equipo».", page.getByRole("button", { name: "Crear equipo", exact: true }));
  const row = page.locator(".org-teams > li").filter({ hasText: "Halcones del Norte" });
  await row.waitFor();
  await show("El equipo ya quedó inscrito. Desde esta línea ves su plantilla y lo editas.", row, { zoom: 1.2 });
  part("Agrega jugadores");
  await beat("Toca «Agregar jugador».", row.getByRole("link", { name: "Agregar jugador" }));
  await page.locator("#add-team").waitFor();
  await beat("Escribe el nombre…", page.locator("#add-first"), { action: "type", typed: "Valeria" });
  await beat("…y los apellidos.", page.locator("#add-last"), { action: "type", typed: "Ruiz Campos" });
  await beat("Guarda con «Agregar jugador».", page.locator("form.add-player").getByRole("button", { name: "Agregar jugador" }));
  await page.getByText("Valeria Ruiz Campos quedó registrado.").waitFor();
  await show("Aparece en la plantilla. Repite con cada jugador o importa tu lista desde Excel.", null, { extra: .5 });
  part("Link de inscripción");
  await page.getByRole("link", { name: "← Atrás" }).click();
  await page.waitForURL(/\/equipos\?categoria=/);
  await beat("¿Prefieres que ellos se registren? Toca «Link de inscripción».", row.getByRole("link", { name: "Link de inscripción" }));
  await page.locator("#reg-places").waitFor();
  await show("Decide cuántos lugares tiene el link y cuántos días dura.", page.locator("#reg-places"));
  await beat("Toca «Crear link».", page.getByRole("button", { name: "Crear link" }));
  await page.getByRole("button", { name: "Copiar", exact: true }).waitFor();
  await show("Compártelo por WhatsApp con el equipo. Cada jugador llena sus datos.", page.getByRole("link", { name: "Compartir por WhatsApp" }));
  await show("Tú tienes la última palabra: cada solicitud llega a «Registros por revisar».", page.locator(".app-side").getByRole("link", { name: /^Registros por rev/ }), { scroll: false, extra: .5 });
});

await tutorial(browser, { id: "03-calendario-arbitros", number: 3, title: "Arma el calendario y asigna árbitros", subtitle: "Panel del organizador", cover: "aerea" }, "desktop", async (page, { beat, show, part }) => {
  await page.route("**/rpc/billing_info", (route) => route.fulfill({ json: { mode: "stripe_test", ready: true } }));
  await silentLogin(page, ORGANIZER, /\/panel\//);
  await page.goto(tournamentUrl());
  await page.getByRole("heading", { name: tournament, exact: true }).waitFor();
  part("Genera el calendario");
  await beat("Con tus equipos inscritos, entra a «Configuración del torneo».", page.getByRole("link", { name: "Configuración del torneo" }));
  await page.getByRole("heading", { name: "Configurar torneo" }).waitFor();
  await show("Aquí cambias el logo, las fechas, las reglas y el calendario de cada categoría.", null, { settle: 900 });
  await beat("Abre la sección «Calendario».", page.locator("summary").filter({ hasText: /^Calendario/ }));
  await beat("Toca «Regenerar calendario». Silkka arma las jornadas sin encimar partidos ni canchas.", page.getByRole("button", { name: "Regenerar calendario" }));
  const saveCalendar = page.getByRole("button", { name: "Guardar calendario" });
  await saveCalendar.waitFor();
  await show("Revisa la propuesta: jornada, día, hora y cancha de cada partido.", page.locator("details").filter({ hasText: /^Jornada 1/ }).last(), { settle: 900, zoom: 1.15 });
  await beat("¿Todo bien? Toca «Guardar calendario».", saveCalendar);
  await page.getByText(/partidos guardados/).waitFor();
  part("Revisa los partidos");
  await page.goto(tournamentUrl());
  await beat("Regresa a tu torneo y entra a «Partidos, fechas y árbitros».", page.getByRole("link", { name: "Partidos, fechas y árbitros" }));
  await page.getByRole("heading", { name: "Partidos", exact: true }).waitFor();
  await show("Cada tarjeta es un partido: equipos, fecha, hora y cancha.", page.locator(".match-item").first(), { zoom: 1.25, settle: 900 });
  part("Asigna al árbitro");
  await beat("Abre «Más opciones» del partido.", page.locator("button[aria-label^='Acciones de ']").first());
  await beat("Elige al árbitro de la lista.", page.locator("select[aria-label^='Árbitro de ']").first(), { action: "select" });
  await page.waitForTimeout(1200);
  await show("Se guarda solo, y el partido aparece en el celular del árbitro.", page.locator(".match-item").first(), { zoom: 1.2 });
  await show("¿Muchos partidos? Con «Asignar árbitro a la jornada» lo haces de una vez.", page.locator("summary").filter({ hasText: "Asignar árbitro a la jornada" }), { zoom: 1.2 });
  part("Si algo cambia");
  await show("¿Lluvia o cancha ocupada? Desde el mismo menú suspendes el partido o le pones otra fecha.", page.locator(".match-actions").first(), { extra: .5 });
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

await tutorial(camBrowser, { id: "04-arbitro", number: 4, title: "El árbitro el día del partido", subtitle: "Desde el celular del árbitro", cover: "saque" }, "phone", async (page, { beat, show, part }) => {
  // El servidor no acepta horas futuras: el partido demo empieza hace 110 min y el reloj del
  // navegador arranca hace 100 min, así el partido completo cabe antes de la hora real.
  sql(`update public.matches set scheduled_at = now() - interval '110 minutes' where id = (select m.id from public.matches m
    join public.teams h on h.id = m.home_team_id join public.teams a on a.id = m.away_team_id
    where h.name = 'Atlético Centro' and a.name = 'Unión Fuentes' and m.status = 'scheduled' order by m.scheduled_at desc limit 1)`);
  await page.clock.install({ time: new Date(Date.now() - 100 * 60_000) });
  await page.context().addInitScript(() => Object.defineProperty(globalThis, "BarcodeDetector", { configurable: true, value: undefined }));
  await silentLogin(page, "arbitro.academia-cumbres@demo.silkka.test", /\/arbitro$/);
  const mine = page.getByRole("link", { name: /Atlético Centro vs Unión Fuentes/ });
  await mine.waitFor();
  part("Tus partidos");
  await show("El árbitro entra con su cuenta y ve los partidos que le asignaron.", null, { settle: 900 });
  await beat("Toca el partido de hoy.", mine);
  const ready = page.getByRole("button", { name: "A punto de empezar" });
  await beat("Antes de empezar, toca «A punto de empezar». Se descarga la plantilla para trabajar sin señal.", ready);
  await page.getByText(/Plantilla descargada a las/).waitFor();
  part("Registro con QR");
  await beat("Toca «Escanear QR» y apunta a la credencial de cada jugador.", page.getByRole("button", { name: "Escanear QR" }));
  await page.getByText(/Código leído para/).waitFor();
  await page.waitForTimeout(800);
  await show("Aparecen el nombre, el equipo y la foto, si la tiene. También avisa si hay suspensión.", null);
  await beat("Compara con la persona y toca «Confirmar registro».", page.getByRole("button", { name: "Confirmar registro" }));
  await page.waitForTimeout(800);
  const scanner = page.getByRole("button", { name: "Cerrar escáner" });
  if (await scanner.isVisible()) await scanner.click();
  part("Durante el partido");
  await beat("A la hora del juego, toca «Iniciar partido». El reloj empieza a correr.", page.getByRole("button", { name: "Iniciar partido" }));
  await page.getByRole("button", { name: "Sí, iniciar" }).click();
  await page.clock.fastForward("12:00");
  const goal = page.locator("button[aria-label^='Gol de ']").first();
  await goal.waitFor();
  await show("Arriba están el marcador y el reloj del partido.", page.locator(".referee__score"));
  await show("Cada jugador tiene sus botones: gol, tarjeta amarilla y tarjeta roja.", page.locator(".roster__row").first());
  await beat("¡Gol! Toca el balón junto al jugador que anotó.", goal);
  await page.waitForTimeout(800);
  await show("¿Te equivocaste? Toca «Deshacer».", page.locator(".undo-toast"), { scroll: false });
  await page.evaluate(() => scrollTo(0, 0));
  await show("El marcador ya cambió. Todo se guarda, aunque no tengas señal.", page.locator(".referee__score"));
  // Medio tiempo y segundo tiempo sin capturas: solo se adelanta el reloj.
  for (const [wait, finish] of [["31:00", "Terminar 1er tiempo"], ["43:00", null]]) {
    await page.clock.fastForward(wait);
    const none = page.getByRole("button", { name: "Sin agregado" });
    if (await none.isVisible().catch(() => false)) {
      if (!finish) await show("Cerca del final, elige cuánto tiempo se agrega.", page.locator(".added-sheet"), { scroll: false });
      await none.click();
    }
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
  part("Cierra y envía el acta");
  await beat("Al silbatazo final, toca «Finalizar partido».", page.getByRole("button", { name: "Finalizar partido" }));
  await page.getByRole("button", { name: "Sí, finalizar" }).click();
  // Con el reloj falso, la sincronización espera a que avance el tiempo.
  for (let i = 0; i < 15 && !(await page.getByText("Todo guardado").isVisible()); i++) await page.clock.runFor(2000);
  await page.getByText("Todo guardado").waitFor({ timeout: 5_000 });
  await beat("Revisa el marcador y toca «Enviar acta».", page.getByRole("button", { name: /^Enviar acta/ }));
  for (let i = 0; i < 10 && !(await page.getByText(/Acta enviada/).isVisible()); i++) await page.clock.runFor(1000);
  await page.getByText(/Acta enviada/).waitFor();
  for (let i = 0; i < 20 && sql(`select count(*) from public.matches where status in ('submitted', 'approved') and scheduled_at between now() - interval '125 minutes' and now() - interval '100 minutes'`) === "0"; i++) {
    await page.clock.runFor(2000);
    await page.waitForTimeout(500);
  }
  await show("¡Acta enviada! El resultado le llega al organizador al momento.", null, { extra: .5 });
}, { permissions: ["camera"] });
await camBrowser.close();
rmSync(camDir, { recursive: true, force: true });

await tutorial(browser, { id: "05-resultados-portal", number: 5, title: "Resultados, tabla y portal público", subtitle: "Organizador y afición", cover: "trofeo" }, "desktop", async (page, { beat, show, part }) => {
  await silentLogin(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
  const org = new URL(page.url()).pathname.split("/")[2];
  part("Aprueba el acta");
  await beat("Cuando el árbitro envía el acta, el número aparece en «Partidos». Entra ahí.", page.locator(".app-side").getByRole("link", { name: /^Partidos/ }), { settle: 1200, scroll: false });
  await page.getByRole("heading", { name: "Partidos", exact: true }).waitFor();
  const card = page.locator(".match-item").filter({ has: page.getByRole("button", { name: "Aprobar acta" }) }).first();
  await show("En «Por aprobar» están las actas que esperan tu revisión.", page.getByRole("tab", { name: /Por aprobar/ }));
  const summary = card.getByRole("link", { name: /^Ver resumen de / });
  await beat("Toca «Ver resumen» para revisar cómo fue el partido.", summary);
  await page.getByRole("heading", { name: "Cómo fue el partido" }).waitFor();
  await show("Goles, tarjetas y minuto a minuto, tal como los capturó el árbitro.", null, { settle: 1200 });
  await page.goBack();
  await beat("Si todo está bien, toca «Aprobar acta».", card.getByRole("button", { name: "Aprobar acta" }));
  await page.waitForTimeout(1500);
  // El resto de la jornada se aprueba fuera de cámara para que tabla e imágenes salgan completas.
  const pending = page.getByRole("button", { name: "Aprobar acta" });
  for (let left = await pending.count(); left > 0; left = await pending.count()) {
    await pending.first().click();
    for (let i = 0; i < 40 && await pending.count() >= left; i++) await page.waitForTimeout(100);
  }
  part("Tabla y rankings");
  const comp = sql(`select c.id from public.competitions c join public.organizations o on o.id = c.organization_id where o.slug = 'liga-del-valle' limit 1`);
  await page.goto(`${BASE}/panel/${org}/torneos/${comp}`);
  const table = page.locator("table.sk-table").first();
  await table.waitFor();
  await show("La tabla se actualiza sola: puntos, goles y posiciones.", table, { zoom: 1.1 });
  await page.goto(`${BASE}/panel/${org}/rankings`);
  await page.locator(".rank-poster").waitFor();
  await show("En «Rankings» ves a los goleadores y a los mejores equipos.", page.locator(".rank-poster"), { zoom: 1.05, settle: 900 });
  part("Tu portal público");
  await page.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
  const tabs = page.getByRole("tablist", { name: "Secciones de la liga" });
  await tabs.waitFor();
  await show("Esta es la página de tu liga. Jugadores y familias la ven sin crear cuenta.", null, { settle: 1500 });
  await beat("En «Resultados» están los marcadores de cada jornada.", tabs.getByRole("tab", { name: "Resultados" }));
  await show("Cada partido tiene su resumen con goles y tarjetas.", page.getByRole("button", { name: /^Ver resumen/ }).first());
  part("Comparte la jornada");
  await beat("En «Imágenes» tienes la jornada lista para tus redes.", tabs.getByRole("tab", { name: "Imágenes" }));
  await page.locator(".matchday-card img").nth(2).waitFor();
  await show("Descarga los resultados, la tabla y el goleo, y compártelos con tu liga.", page.locator(".matchday-card").first(), { zoom: 1.15, settle: 900, extra: .5 });
});

await browser.close();
