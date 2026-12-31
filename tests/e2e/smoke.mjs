/**
 * Prueba E2E de humo (navegador real) contra la app + Supabase LOCAL.
 *   1) pnpm db:start && pnpm db:reset
 *   2) pnpm --filter @silkka/web build && pnpm --filter @silkka/web preview --port 4173
 *   3) node tests/e2e/smoke.mjs   (BASE_URL y SHOTS_DIR opcionales)
 * Cubre: landing con planes reales, portal público con tabla calculada,
 * panel arbitral con captura OFFLINE y resincronización idempotente,
 * panel del organizador y superadmin. Móvil y escritorio.
 */
import { createHmac, randomUUID } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// Resuelve playwright del proyecto o, si no está, el preinstalado (NODE_PATH).
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const SHOTS = process.env.SHOTS_DIR;
const PASSWORD = "SilkkaDemo2026";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const fixtureDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const tournamentDates = { starts_on: fixtureDay(-30), ends_on: fixtureDay(120) };
const results = [];
async function step(name, fn) {
  // STEP=texto ejecuta solo los pasos cuyo nombre lo contiene (depuración).
  if (process.env.STEP && !process.env.STEP.split("|").some((part) => name.includes(part))) return;
  try {
    await fn();
    results.push(["✔", name]);
  } catch (e) {
    results.push(["✘", name, process.env.STEP ? e.message : e.message.split("\n").slice(0, 3).join(" · ")]);
  }
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

async function login(page, email, destination) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(destination);
}

const browser = await chromium.launch();

// D-14b. Detectar si una superficie blanca vuelve a cubrir el degradado y deja el texto claro.
async function checkMatchGlass(card) {
  await card.waitFor();
  const issue = await card.evaluate((node) => {
    const style = getComputedStyle(node);
    if (!style.backgroundImage.includes("linear-gradient") || !style.backgroundImage.includes("radial-gradient")) return "Falta el vidrio verde";
    if (getComputedStyle(node, "::before").maskImage === "none") return "Falta la marca de agua";
    for (const label of node.querySelectorAll(".score-row__name,.score-row__meta,.score-row__score,.fixture__cta,.sk-btn--ghost,.sk-score__value,.stadium-board__score")) {
      if (!label.getClientRects().length) continue;
      const { color, backgroundColor } = getComputedStyle(label);
      if (color === backgroundColor || backgroundColor === "rgb(255, 255, 255)") return "Fondo incorrecto en " + label.className;
    }
    return null;
  });
  if (issue) throw new Error(issue);
}

async function checkPlans(page) {
  const plans = page.locator(".h-plans article");
  await plans.nth(2).waitFor();
  if (await plans.count() !== 3) throw new Error("El catálogo debe tener tres planes");
  for (const [index, name] of ["Silkka Pro", "Player Plus", "Coach Pro"].entries()) {
    await plans.nth(index).getByRole("heading", { name, exact: true }).waitFor();
  }
  const pro = page.getByRole("article", { name: "Plan Silkka Pro" });
  await pro.getByText("$2,500", { exact: true }).waitFor();
  await pro.getByText(/Credenciales digitales a \$50 MXN cada una, por separado/).waitFor();
  await pro.getByText(/pago único por categoría · la licencia dura lo que dura tu torneo/i).waitFor();
  await plans.nth(1).getByText("$299", { exact: true }).waitFor();
  const coach = plans.nth(2);
  await coach.getByText("Próximamente", { exact: true }).waitFor();
  // D-14d: Coach Pro aún no se vende, solo se canjea el pase de regalo.
  if (await coach.locator("button").count() || await coach.locator("a").count() !== 1) throw new Error("Coach Pro todavía no se vende");
  await coach.getByRole("link", { name: "Tengo un código" }).waitFor();
  if (await page.getByText(/Starter|Elite|gratis/i).count()) throw new Error("Oferta retirada visible");
  await withinViewport(page);
}

async function checkBenefits(page) {
  await page.goto(`${BASE}/precios`);
  await checkPlans(page);
  const pro = page.getByRole("article", { name: "Plan Silkka Pro" });
  const count = pro.getByRole("spinbutton", { name: "¿Cuántas categorías tienes?" });
  const total = pro.locator("output");
  // D-14e: la primera categoría a precio completo; desde 3 categorías, 10 % en las extra.
  await count.fill("2");
  await total.filter({ hasText: /^2 categorías = \$5,000 MXN$/ }).waitFor();
  await pro.getByText("Con 1 categoría más, las extra llevan 10% de descuento").waitFor();
  await count.fill("4");
  await total.filter({ hasText: /^4 categorías = \$9,250 MXN$/ }).waitFor();
  await pro.getByText("Ahorras $750 MXN · 10% en las 3 categorías extra").waitFor();
  await pro.getByRole("button", { name: "Agregar una categoría" }).click();
  await total.filter({ hasText: /^5 categorías = \$11,500 MXN$/ }).waitFor();
  await pro.getByRole("button", { name: "Quitar una categoría" }).click();
  await total.filter({ hasText: /^4 categorías = \$9,250 MXN$/ }).waitFor();
  await count.fill("0");
  await total.filter({ hasText: /número entero positivo/ }).waitFor();
  await count.fill("1");
  await total.filter({ hasText: /^1 categoría = \$2,500 MXN$/ }).waitFor();
  await pro.getByRole("link", { name: "Arma tu torneo" }).waitFor();
  const questions = page.locator(".license-faq .sk-disclosure button");
  await questions.nth(0).press("Enter");
  await questions.nth(1).press("Space");
  await questions.nth(2).press("Enter");
  for (const index of [0, 1, 2]) {
    if (await questions.nth(index).getAttribute("aria-expanded") !== "true") throw new Error("No se abrió la respuesta");
    await questions.nth(index).click();
    if (await questions.nth(index).getAttribute("aria-expanded") !== "false") throw new Error("No se cerró la respuesta");
  }
  await withinViewport(page);
}

// D-13. El póster público nunca solicita fotos, tampoco con movimiento reducido.
for (const width of [360, 1440]) {
  await step(`D-13 · Ranking público por teclado y privacidad a ${width} px`, async () => {
    const reduced = width === 360;
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
    let photoRequest = false;
    page.on("request", (request) => { if (request.url().includes("/player-photos/")) photoRequest = true; });
    try {
      await page.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
      await page.getByRole("tab", { name: "Tabla", exact: true }).press("ArrowRight");
      const poster = page.locator(".rank-poster");
      await poster.locator(".rank-medal").nth(2).waitFor();
      if (await poster.locator(".rank-list li").count() !== 5) throw new Error("Top 5 incompleto");
      await page.evaluate(() => document.fonts.ready);
      const overlap = await poster.locator(".rank-portrait").evaluateAll((rows) => rows.some((row) => {
        const medal = row.querySelector(".rank-medal").getBoundingClientRect();
        const avatar = row.querySelector(".player-avatar").getBoundingClientRect();
        return medal.left < avatar.right && medal.right > avatar.left && medal.top < avatar.bottom && medal.bottom > avatar.top;
      }));
      if (overlap) throw new Error("La medalla tapa el avatar de goleo");
      if (await poster.locator(".rank-leader .avatar-star").evaluateAll((stars) =>
        stars.some((star) => getComputedStyle(star).color === getComputedStyle(star.closest(".rank-leader")).backgroundColor))) {
        throw new Error("Estrella del líder sin contraste");
      }
      if (photoRequest || await poster.locator(".player-avatar img, img.player-avatar").count()) throw new Error("Foto privada en el portal");
      const animation = await poster.locator(".rank-medal").first().evaluate((el) => getComputedStyle(el, "::after").animationName);
      if ((animation === "none") !== reduced) throw new Error("El brillo no respeta la preferencia de movimiento");
      await withinViewport(page);
      if (SHOTS) await poster.screenshot({ path: `${SHOTS}/d13-rankings-${width}.png` });
    } finally { await page.close(); }
  });
}

// ---------- Escritorio ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await step("la portada muestra los rankings; no anuncia ligas todavía", async () => {
    await page.goto(BASE);
    if (await page.locator('a[href$="/ligas"]').count()) throw new Error("Ligas sigue en el sitio público");
    const poster = page.locator("#rankings .rank-poster");
    if (await poster.locator(".rank-list li").count() !== 5 || await poster.locator(".rank-medal").count() !== 3 ||
      await poster.locator("img").count()) throw new Error("Ranking ficticio incompleto o con foto");
    if (await page.getByRole("button", { name: /animaciones/ }).count()) throw new Error("Volvió el botón de pausar animaciones");
    await shot(page, "01-landing");
  });

  await step("preguntas de licencias se abren y cierran de forma independiente", () => checkBenefits(page));

  await step("el directorio de ligas está cerrado y el portal abre con su enlace, con tabla calculada", async () => {
    await page.goto(`${BASE}/ligas`);
    await page.waitForURL(`${BASE}/`);
    await page.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
    await page.getByRole("table", { name: "Tabla de posiciones" }).waitFor();
    const rows = await page.locator("table tbody tr").count();
    if (rows !== 20) throw new Error(`esperaba 20 equipos, hay ${rows}`);
    await page.locator("text=¡Arranca la Temporada 2027-I!").waitFor();
    await shot(page, "02-portal-tabla");
    await page.getByRole("tab", { name: "Goleadores" }).click();
    await page.getByRole("table", { name: "Tabla de goleadores" }).waitFor();
    await shot(page, "03-portal-goleadores");
  });

  await step("Imágenes de jornada: resultados, tabla y goleo listos para descargar (390 px)", async () => {
    const portal = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await portal.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
      await portal.getByRole("tab", { name: "Imágenes" }).click();
      const imgs = portal.locator(".matchday-card img");
      await imgs.nth(2).waitFor();
      const alt = await imgs.first().getAttribute("alt");
      if (!/^Resultados de la jornada \d+: .+ \d+-\d+ /.test(alt ?? "")) throw new Error(`texto alternativo inesperado: ${alt}`);
      const size = await imgs.first().evaluate((img) => [img.naturalWidth, img.naturalHeight]);
      if (size[0] !== 1080 || size[1] !== 1350) throw new Error(`tamaño inesperado ${size}`);
      const [download] = await Promise.all([portal.waitForEvent("download"), portal.getByRole("link", { name: "Descargar" }).first().click()]);
      if (!/-jornada-\d+-resultados\.png$/.test(download.suggestedFilename())) throw new Error(`archivo ${download.suggestedFilename()}`);
      // Una jornada anterior: la tabla se corta en esa jornada.
      const select = portal.getByRole("combobox", { name: "Jornada" });
      await select.selectOption({ label: "Jornada 1" });
      await portal.locator('.matchday-card img[alt^="Tabla general tras la jornada 1:"]').waitFor();
      await withinViewport(portal);
      await shot(portal, "portal-imagenes-jornada-390");
    } finally {
      await portal.close();
    }
  });

  await step("organizador ve su panel con límites del plan y finanzas", async () => {
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    await page.getByRole("heading", { name: "Liga del Valle (DEMO)" }).waitFor();
    await page.getByText(/de 4,?000 en tu plan/).waitFor();
    await page.getByText("Tu plan no tiene límite de torneos.", { exact: false }).waitFor();
    await page.getByText("Por cobrar (adeudos)").waitFor();
    await shot(page, "04-panel-organizador");
    await page.goto(BASE);
    await page.getByRole("link", { name: "Ir a mi app" }).waitFor();
    await page.getByRole("link", { name: "Ir a mi app" }).click();
    await page.waitForURL(/\/panel\//);
    await page.getByRole("button", { name: "Salir" }).click();
  });

  await step("superadmin ve métricas de negocio", async () => {
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("Correo electrónico").fill("superadmin@demo.silkka.test");
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/admin$/);
    await page.getByRole("heading", { name: "Negocio" }).waitFor();
    await page.locator(".kpi", { hasText: "MRR" }).first().waitFor();
    await shot(page, "05-superadmin");
  });

  await step("superadmin ve una organización por dentro, solo lectura", async () => {
    await page.getByRole("link", { name: "Clientes" }).click();
    await page.getByPlaceholder("Buscar por nombre o ciudad").fill("valle");
    await page.locator(".admin-org").filter({ hasText: "Liga del Valle (DEMO)" }).click();
    await page.waitForURL(/\/admin\/clientes\/[a-f0-9-]{36}$/);
    await page.getByRole("heading", { name: "Liga del Valle (DEMO)" }).waitFor();
    await page.getByText("Solo lectura", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "Equipo de trabajo" }).waitFor();
    await page.getByText(/equipos · .* jugadores/).first().waitFor();
    if (await page.locator(".admin-client").getByRole("button", { name: /Guardar|Eliminar|Editar/ }).count()) throw new Error("La vista de cliente permite editar");
    await shot(page, "d17-cliente");
  });

  await step("D-17c: superadmin edita el precio de Silkka Pro y la página de precios lo refleja", async () => {
    const setPrice = async (pesos) => {
      await page.goto(`${BASE}/admin/planes`);
      const form = page.getByRole("form", { name: "Editar Silkka Pro" });
      await form.getByLabel("Precio por categoría (MXN)").fill(String(pesos));
      page.once("dialog", (dialog) => void dialog.accept());
      await form.getByRole("button", { name: "Guardar cambios" }).click();
      await page.getByText("Guardado. Ya se ve en la página de precios.").waitFor();
    };
    await setPrice(2600);
    const site = await page.context().newPage();
    try {
      await site.goto(`${BASE}/precios`);
      await site.getByRole("article", { name: "Plan Silkka Pro" }).getByText("$2,600", { exact: true }).waitFor();
    } finally {
      await setPrice(2500);
      await site.close();
    }
    await page.getByRole("form", { name: "Editar Silkka Pro" }).getByLabel("Precio por categoría (MXN)").waitFor();
    await shot(page, "d17-planes");
  });

  await step("D-17c: programas vigentes y productos con «Editar»", async () => {
    await page.getByRole("link", { name: "Beneficios y tienda" }).click();
    for (const name of ["Silkka Pro", "Player Plus", "Coach Pro"]) await page.getByRole("button", { name: `Editar ${name}` }).waitFor();
    if (await page.getByRole("button", { name: /^Editar (Pro|Elite)$/ }).count()) throw new Error("Pro o Elite siguen como programas");
    await page.getByText(/Ya no se ofrecen: .*Pro.*Elite|Ya no se ofrecen: .*Elite.*Pro/).waitFor();
    const product = page.locator(".admin-list__row").filter({ hasText: "Termo" }).first();
    await product.getByRole("button", { name: /^Editar / }).click();
    await page.getByLabel("Precio público (MXN)").first().waitFor();
    await page.getByRole("button", { name: "Cancelar" }).click();
    if (await page.getByText("Asignación de categorías").count()) throw new Error("Sigue el bloque viejo de asignación");
    await shot(page, "d17-tienda");
  });

  await step("D-17d: con correo activo, guardar un precio pide «¿Estás seguro?» y el código por correo", async () => {
    // Resend simulado: la BD (Docker) le manda el correo a este servidor local. Llave ficticia.
    const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
    const sql = (query) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
    const mails = [];
    const mock = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => { raw += chunk; });
      req.on("end", () => { mails.push(JSON.parse(raw)); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ id: `simulado-${mails.length}` })); });
    });
    await new Promise((resolve) => mock.listen(0, "0.0.0.0", resolve));
    const mockUrl = `http://${sql("select host(inet_client_addr())")}:${mock.address().port}/emails`;
    const setVault = (name, value) => sql(`delete from vault.secrets where name = '${name}'; select vault.create_secret('${value}', '${name}');`);
    try {
      setVault("resend_api_key", "re_llave_ficticia_e2e");
      setVault("resend_api_url", mockUrl);
      await page.goto(`${BASE}/admin/planes`);
      const form = page.getByRole("form", { name: "Editar Silkka Pro" });
      await form.getByLabel("Precio por categoría (MXN)").fill("2550");
      let asked = "";
      page.once("dialog", (dialog) => { asked = dialog.message(); void dialog.accept(); });
      await form.getByRole("button", { name: "Guardar cambios" }).click();
      const modal = page.getByRole("dialog", { name: "Confirma que eres tú" });
      await modal.getByText(/Te enviamos un código de 6 dígitos a su•••@demo\.silkka\.test/).waitFor();
      if (!asked.startsWith("¿Estás seguro?")) throw new Error(`Faltó el «¿Estás seguro?»: ${asked}`);
      const code = /\n\n(\d{6})\n\n/.exec(mails.at(-1)?.text ?? "")?.[1];
      if (!code) throw new Error("No llegó el código al correo simulado");
      await modal.getByLabel("Código de verificación").fill(code === "000000" ? "111111" : "000000");
      await modal.getByRole("button", { name: "Verificar y guardar" }).click();
      await modal.getByText("Código incorrecto. Te quedan 4 intentos.").waitFor();
      await shot(page, "d17-codigo");
      await modal.getByLabel("Código de verificación").fill(code);
      await modal.getByRole("button", { name: "Verificar y guardar" }).click();
      await page.getByText("Guardado. Ya se ve en la página de precios.").waitFor();
      if (sql("select category_price_cents from public.plans where id = 'silkka_pro'") !== "255000") throw new Error("No se guardó el precio");
      // Dentro de los 15 minutos ya no se vuelve a pedir el código.
      await page.goto(`${BASE}/admin/planes`);
      await form.getByLabel("Precio por categoría (MXN)").fill("2500");
      page.once("dialog", (dialog) => void dialog.accept());
      await form.getByRole("button", { name: "Guardar cambios" }).click();
      await page.getByText("Guardado. Ya se ve en la página de precios.").waitFor();
      if (await modal.isVisible()) throw new Error("Volvió a pedir el código dentro de la ventana de 15 minutos");
      if (mails.length !== 1) throw new Error(`Se mandaron ${mails.length} correos`);
    } finally {
      sql("delete from vault.secrets where name in ('resend_api_key', 'resend_api_url'); delete from app.admin_step_up;"
        + " update public.plans set category_price_cents = 250000 where id = 'silkka_pro';");
      await new Promise((resolve) => mock.close(resolve));
    }
  });

  await step("D-17e: el superadmin manda un aviso y el dueño lo ve en su panel con contador", async () => {
    const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
    const sql = (query) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
    const title = `Tu plan termina pronto ${Date.now()}`;
    const owner = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.goto(`${BASE}/admin/clientes`);
      await page.getByPlaceholder("Buscar por nombre o ciudad").fill("valle");
      await page.locator(".admin-org").filter({ hasText: "Liga del Valle (DEMO)" }).click();
      await page.getByRole("heading", { name: "Avisos a la liga" }).waitFor();
      await page.getByLabel("Tipo").selectOption("plan_ending");
      await page.getByLabel("Título").fill(title);
      await page.getByLabel("Mensaje").fill("Renueva antes del día 31 para no perder tus torneos. Aviso ficticio de prueba.");
      await page.getByRole("button", { name: "Enviar aviso" }).click();
      await page.getByText(/Aviso enviado/).waitFor();
      await page.locator(".org-notice").filter({ hasText: title }).getByText("Sin leer en el panel").waitFor();
      await shot(page, "d17e-superadmin-aviso");

      await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
      const link = owner.getByRole("link", { name: /Avisos de Silkka \(1 sin leer\)/ });
      await link.waitFor();
      await owner.getByRole("link", { name: "Tienes 1 aviso nuevo de Silkka" }).waitFor();
      await shot(owner, "d17e-panel-contador-390");
      await link.click();
      await owner.getByRole("heading", { name: "Avisos de Silkka" }).waitFor();
      const item = owner.locator(".org-notice").filter({ hasText: title });
      await item.getByText("Fin de plan").waitFor();
      await item.getByText("Nuevo").waitFor();
      await withinViewport(owner);
      await shot(owner, "d17e-avisos-390");
      // Al volver al panel ya no hay pendientes.
      await owner.goto(owner.url().replace(/\/avisos$/, ""));
      await owner.getByRole("link", { name: "Avisos de Silkka" }).waitFor();
      if (await owner.getByRole("link", { name: /sin leer|aviso nuevo/ }).count()) throw new Error("El contador no bajó tras leer el aviso");

      await page.reload();
      await page.locator(".org-notice").filter({ hasText: title }).getByText("Ya lo leyeron en el panel").waitFor();
    } finally {
      await owner.close();
      sql("delete from public.org_notices where title like 'Tu plan termina pronto %'");
    }
  });

  await step("sin errores de JavaScript en escritorio", async () => {
    if (errors.length) throw new Error(errors.join(" | "));
  });
  await ctx.close();
}

await step("L5 · Una pantalla que falla ofrece recargar y avisa a Silkka sin detalles técnicos", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    const headers = { "access-control-allow-origin": "*", "content-range": "0-0/1" };
    await page.route("**/rest/v1/seasons*", (route) => route.fulfill({ contentType: "application/json", headers, body: "[null]" }));
    const PORTAL = "/l/liga-del-valle/libre-varonil";
    const report = page.waitForRequest((r) => r.url().endsWith("/rpc/report_client_error") && r.method() === "POST");
    await page.goto(`${BASE}${PORTAL}`);
    await page.getByText("No pudimos mostrar esta información.").waitFor();
    // Sale del navegador solo la sección: el resto de la dirección nombra a la liga.
    if (JSON.parse((await report).postData()).p_page !== "/l") throw new Error("El reporte debe traer solo la sección");
    // El archivo de la pantalla no llega: tras recargar una vez, aparece la pantalla de falla.
    await page.route(/\/assets\/LeaguePortal-[^/]+\.js/, (route) => route.fulfill({ status: 500, body: "" }));
    await page.goto(`${BASE}${PORTAL}`);
    await page.getByRole("heading", { name: "Esta pantalla falló" }).waitFor();
    await shot(page, "pantalla-fallo");
    await page.unrouteAll();
    await page.getByRole("button", { name: "Volver a cargar" }).click();
    await page.getByRole("table", { name: "Tabla de posiciones" }).waitFor();
  } finally { await context.close(); }
});

await step("L9 · App instalada: abre en Entrar, y sin señal y con la sesión vencida deja seguir el partido", async () => {
  const browserTab = await browser.newContext({ ...devices["iPhone 15"], serviceWorkers: "block" });
  try {
    const page = await browserTab.newPage();
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    await page.getByRole("link", { name: "Instala Silkka en tu celular" }).click();
    await page.getByRole("heading", { name: "Instala Silkka" }).waitFor();
    await page.getByText("Agregar a inicio").first().waitFor();
    await shot(page, "instalar-iphone");
  } finally { await browserTab.close(); }
  const app = await browser.newContext({ ...devices["iPhone 15"] });
  await app.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  try {
    let page = await app.newPage();
    await page.goto(`${BASE}/inicio`);
    await page.waitForURL(/\/entrar$/);
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    const match = page.locator('.referee-home a[href^="/arbitro/partido/"]').first();
    await match.click();
    await page.waitForFunction(() => Object.keys(localStorage).some((key) => key.startsWith("silkka.match.")));
    if (await page.getByRole("complementary", { name: "Instalar app" }).count()) throw new Error("La app instalada no debe ofrecer instalarse");
    // La primera visita ya debe bastar para abrir sin señal.
    await page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => r.url)))).flat().some((url) => /\/assets\/index-.+\.js$/.test(url)));
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.endsWith("-auth-token"));
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), expires_at: 1000 }));
    });
    await page.close();
    await app.setOffline(true);
    page = await app.newPage();
    await page.goto(`${BASE}/inicio`);
    await page.getByRole("heading", { name: "Estás sin señal" }).waitFor();
    await page.waitForFunction(() => document.getElementById("splash").hasAttribute("data-done"));
    await shot(page, "app-sin-senal");
    await page.locator('main a[href^="/arbitro/partido/"]').first().click();
    await page.getByText("Sin señal · se guarda en tu teléfono").first().waitFor();
    await page.goto(`${BASE}/inicio`);
    await page.getByRole("heading", { name: "Estás sin señal" }).waitFor();
    await app.setOffline(false);
    await page.waitForURL(/\/arbitro$/);
  } finally { await app.close(); }
});

await step("L10 · App de Google Play: sin compras dentro, y la cuenta se puede pedir borrar", async () => {
  const play = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  try {
    const page = await play.newPage();
    // La página para borrar la cuenta es pública: Google la revisa sin entrar.
    await page.goto(`${BASE}/eliminar-cuenta`);
    await page.getByRole("link", { name: "Entrar para pedirlo" }).waitFor();
    await page.goto(`${BASE}/precios`);
    if (!page.url().endsWith("/precios")) throw new Error("En el navegador, Precios debe abrir");
    await page.goto(`${BASE}/inicio?origen=play`);
    await page.waitForURL(/\/entrar$/);
    await page.goto(`${BASE}/precios`);
    await page.waitForURL(/\/entrar$/);
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    const org = page.url().match(/\/panel\/([^/?]+)/)[1];
    await page.goto(`${BASE}/panel/${org}/credenciales`);
    await page.getByLabel("Saldo de credenciales").waitFor();
    if (await page.getByRole("button", { name: /^(Comprar|Pagar|Pedir más)/ }).count()) throw new Error("La app de Google Play no debe vender");
    await page.goto(`${BASE}/cuenta`);
    await page.getByRole("link", { name: "Eliminar mi cuenta" }).click();
    const ask = page.getByRole("button", { name: "Pedir que eliminen mi cuenta" });
    if (!(await ask.isDisabled())) throw new Error("Debe pedir confirmación");
    await page.getByRole("checkbox").check();
    await shot(page, "eliminar-cuenta");
    await ask.click();
    await page.getByRole("heading", { name: "Recibimos tu solicitud" }).waitFor();
  } finally { await play.close(); }
});

await step("L11 · App de iPhone: avisos de partido, sin compras y limpieza al salir", async () => {
  const phone = await browser.newContext({ ...devices["iPhone 15"], serviceWorkers: "block" });
  try {
    // Hace el papel de la app: guarda lo que la web le manda y contesta como el iPhone.
    await phone.addInitScript(() => {
      let on = false;
      const sent = JSON.parse(sessionStorage.getItem("enviado") ?? "[]");
      window.webkit = { messageHandlers: { silkka: { postMessage: async (message) => {
        sent.push(message);
        sessionStorage.setItem("enviado", JSON.stringify(sent));
        if (message.type === "reminders") on = message.on;
        return { on, denied: false };
      } } } };
    });
    const page = await phone.newPage();
    const sent = (type) => page.evaluate((wanted) => JSON.parse(sessionStorage.getItem("enviado") ?? "[]").filter((item) => item.type === wanted), type);
    await page.goto(`${BASE}/precios`);
    await page.waitForURL(/\/entrar$/);
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro/);
    const toggle = page.getByRole("switch", { name: "Avisarme una hora antes de cada partido" });
    await toggle.waitFor();
    if (await page.getByText("Instala Silkka en tu celular").count()) throw new Error("Dentro de la app no se ofrece instalar");
    const { matches } = (await sent("matches")).at(-1);
    if (!matches.length || matches.some((m) => m.at <= Date.now() || !m.title.includes(" vs ") || !m.path.startsWith("/arbitro/partido/"))) throw new Error(`Partidos mal enviados: ${JSON.stringify(matches[0])}`);
    await toggle.check();
    if (!(await sent("reminders")).at(-1).on) throw new Error("El aviso no se encendió");
    await shot(page, "iphone-avisos");
    await page.goto(`${BASE}/cuenta`);
    if (await page.getByText("Tengo un código").count()) throw new Error("La app de iPhone no debe canjear códigos");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.waitForURL(/\/entrar$/);
    if ((await sent("matches")).at(-1).matches.length) throw new Error("Al salir deben borrarse los partidos del iPhone");
  } finally { await phone.close(); }
});

await step("planes en móvil y tablet (360, 390 y 768 px)", async () => {
  const page = await browser.newPage();
  try {
    for (const width of [360, 390, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ reducedMotion: width === 360 ? "reduce" : "no-preference" });
      await checkBenefits(page);
    }
  } finally {
    await page.close();
  }
});

// ---------- Móvil: árbitro con captura offline ----------
{
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await ctx.newPage();
  await step("árbitro: captura sin conexión y resincroniza sin duplicar", async () => {
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    await page.goto(`${BASE}/arbitro`);
    await page.locator("a.card-link").first().click();
    await page.waitForURL(/\/arbitro\/partido\//);
    await page.locator(".sk-score__value").waitFor();
    const scoreEl = page.locator(".sk-score__value");
    const before = (await scoreEl.textContent()).trim();
    // Sin iniciar el partido no se puede anotar.
    if (!(await page.locator("button[aria-label^='Gol de ']").first().isDisabled())) throw new Error("Se puede anotar sin iniciar el partido");
    await page.getByRole("button", { name: "Iniciar partido" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await page.getByRole("timer").waitFor();
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });

    await ctx.setOffline(true);
    await page.getByText("Sin conexión").waitFor();
    await page.locator("button[aria-label^='Gol ']").first().click();
    await page.locator("button[aria-label^='Amarilla a ']").first().click();
    await page.locator("button[aria-label^='Roja a ']").first().click();
    await page.getByText("Sin señal · 3 por enviar").waitFor();
    if (await page.locator(".roster__row").first().locator(".roster__count").count() !== 3) throw new Error("Faltan los contadores de gol y tarjetas");
    await shot(page, "06-arbitro-offline");

    await ctx.setOffline(false);
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    const [h, a] = before.split("–").map((x) => Number(x.trim()));
    // El marcador se recalcula tras la sincronización (registros y luego eventos).
    await page.waitForFunction((expected) => document.querySelector(".sk-score__value")?.textContent?.trim() === expected,
      `${h + 1} – ${a}`, { timeout: 10_000 }).catch(() => {});
    const after = (await scoreEl.textContent()).trim();
    if (after !== `${h + 1} – ${a}`) throw new Error(`marcador ${before} → ${after}`);
    // Recarga: el gol sincronizado se mantiene una sola vez.
    await page.reload();
    await page.locator(".sk-score__value").waitFor();
    await page.getByText(/^En juego$/).first().waitFor();
    const reloaded = (await scoreEl.textContent()).trim();
    if (await page.locator(".roster__row").first().locator(".roster__count").count() !== 3) throw new Error("Las tarjetas no persistieron al recargar");
    if (reloaded !== after) throw new Error(`tras recargar ${reloaded} ≠ ${after}`);
    await shot(page, "07-arbitro-sincronizado");
  });
  await ctx.close();
}

await step("el árbitro no puede iniciar un partido antes de su hora programada", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: "America/Mexico_City" });
  const page = await ctx.newPage();
  // El seed tiene fechas fijas: la jornada 8 es el sáb 12 dic 2026. El reloj del navegador se fija
  // el día anterior para que siga siendo "futura" sin importar cuándo corra la prueba.
  await page.clock.install({ time: new Date("2026-12-11T12:00:00-06:00") });
  try {
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    await page.locator("a.card-link", { hasText: "Jornada 8" }).first().click();
    await page.waitForURL(/\/arbitro\/partido\//);
    await page.getByText(/Podrás iniciarlo desde la hora programada/).waitFor();
    if (!(await page.getByRole("button", { name: "Iniciar partido" }).isDisabled())) throw new Error("Se puede iniciar un partido futuro");
    if (!(await page.locator("button[aria-label^='Gol de ']").first().isDisabled())) throw new Error("Se puede anotar antes de la hora");
    await shot(page, "arbitro-antes-de-la-hora-390");
  } finally {
    await ctx.close();
  }
});

await step("Reloj del árbitro: iniciar, quitar gol, tiempo agregado y finalizar", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  // Reloj falso que arranca hora y media antes: así se adelanta el partido sin esperar.
  await page.clock.install({ time: new Date(Date.now() - 90 * 60_000) });
  try {
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    await page.locator("a.card-link").nth(1).click();
    await page.waitForURL(/\/arbitro\/partido\//);
    const score = page.locator(".sk-score__value");
    await score.waitFor();
    const start = (await score.textContent()).trim();
    const [h0, a0] = start.split("–").map((x) => Number(x.trim()));
    await page.getByText(/Tiempo de juego: 1 hora \(2 tiempos de 30\)/).waitFor();
    await shot(page, "reloj-antes-de-iniciar-390");
    await page.getByRole("button", { name: "Iniciar partido" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await page.getByText("1er tiempo", { exact: true }).waitFor();
    await page.clock.fastForward("04:10");
    await page.getByRole("timer").filter({ hasText: "04:1" }).waitFor();

    // Gol y "Deshacer" inmediato.
    const goal = page.locator("button[aria-label^='Gol de ']").first();
    await goal.click();
    await page.getByText(/^Gol de .* · 5'$/).waitFor();
    await page.waitForTimeout(600);
    await shot(page, "reloj-gol-deshacer-390");
    await page.getByRole("button", { name: "Deshacer" }).click();
    await page.waitForFunction((v) => document.querySelector(".sk-score__value")?.textContent?.trim() === v, start);

    // Gol enviado al servidor y luego quitado desde "Jugadas del partido".
    await goal.click();
    await page.waitForFunction((v) => document.querySelector(".sk-score__value")?.textContent?.trim() === v, `${h0 + 1} – ${a0}`);
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    await page.getByRole("button", { name: /^Quitar gol de / }).first().click();
    await page.getByRole("button", { name: "Sí, quitar" }).click();
    await page.waitForFunction((v) => document.querySelector(".sk-score__value")?.textContent?.trim() === v, start);
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    await page.reload();
    await score.waitFor();
    if ((await score.textContent()).trim() !== start) throw new Error("El gol quitado regresó al recargar");

    // Señal lenta: lo anotado o deshecho mientras se envía lo anterior también se manda, sin tocar nada más.
    const slowEvents = async (route) => { if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500)); await route.continue(); };
    await page.route("**/rest/v1/match_events*", slowEvents);
    const quickGoal = async () => {
      const sending = page.waitForRequest((r) => r.url().includes("/match_events") && r.method() === "POST");
      await goal.click();
      await sending;
    };
    const removeLast = async () => {
      await page.getByRole("button", { name: /^Quitar gol de / }).first().click();
      await page.getByRole("button", { name: "Sí, quitar" }).click();
    };
    await quickGoal();
    await page.getByRole("button", { name: "Deshacer" }).click();
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    if ((await score.textContent()).trim() !== start) throw new Error("El gol deshecho durante el envío regresó");
    await quickGoal();
    await goal.click();
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    if ((await score.textContent()).trim() !== `${h0 + 2} – ${a0}`) throw new Error("Falta un gol anotado durante el envío");
    await removeLast();
    await removeLast();
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    await page.unroute("**/rest/v1/match_events*", slowEvents);
    await page.reload();
    await score.waitFor();
    if ((await score.textContent()).trim() !== start) throw new Error("El servidor no quedó igual que el teléfono");

    // Tiempo agregado: se pregunta 2 minutos antes del final del primer tiempo.
    await page.clock.fastForward("24:00");
    await page.getByText("¿Habrá tiempo agregado en el primer tiempo?").waitFor();
    await page.waitForTimeout(600);
    await shot(page, "reloj-tiempo-agregado-390");
    await page.getByRole("button", { name: "+3 min" }).click();
    await page.getByRole("button", { name: /Tiempo agregado: 3 minutos/ }).waitFor();
    await page.clock.fastForward("05:30");
    await page.getByText("Se cumplió el tiempo agregado. Termina cuando lo decidas.").waitFor();
    await page.waitForTimeout(600);
    await shot(page, "reloj-tiempo-cumplido-390");
    await page.getByRole("button", { name: "Terminar 1er tiempo" }).click();
    await page.getByRole("button", { name: "Sí, terminar" }).click();
    await page.getByText("Medio tiempo", { exact: true }).first().waitFor();
    if (!(await goal.isDisabled())) throw new Error("Se puede anotar gol en el medio tiempo");
    await page.clock.fastForward("08:00");
    await page.getByRole("button", { name: "Iniciar 2º tiempo" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await page.getByText("2º tiempo", { exact: true }).waitFor();
    await page.clock.fastForward("28:30");
    await page.getByText("¿Habrá tiempo agregado en el segundo tiempo?").waitFor();
    await page.getByRole("button", { name: "Sin agregado" }).click();
    await page.getByRole("button", { name: "Finalizar partido" }).click();
    await page.getByRole("button", { name: "Sí, finalizar" }).click();
    await page.getByText("Partido finalizado", { exact: true }).waitFor();
    await page.getByText("Todo guardado").waitFor({ timeout: 10_000 });
    await withinViewport(page);
    await shot(page, "reloj-finalizado-390");
    await page.getByRole("button", { name: /^Enviar acta/ }).click();
    await page.getByText(/Acta enviada/).waitFor();
  } finally {
    await ctx.close();
  }
});

for (const width of [360, 768, 1366]) {
  await step(`Vitrina pública a ${width} px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      for (const route of ["/", "/como-funciona", "/precios", "/tienda", "/player-plus", "/nosotros", "/contacto"]) {
        await page.goto(`${BASE}${route}`);
        await page.getByRole("heading", { level: 1 }).waitFor();
        await withinViewport(page);
        if (width !== 768 && ["/", "/como-funciona", "/precios", "/contacto"].includes(route)) {
          if (route === "/precios") await page.getByRole("article", { name: "Plan Silkka Pro" }).waitFor();
          await shot(page, `vitrina-${route.slice(1) || "inicio"}-${width}`);
          if (route === "/" && SHOTS) {
            for (const [index, selector] of ["#gol", "#producto", "#rankings", "#preguntas", ".h-closing"].entries()) {
              await page.locator(selector).scrollIntoViewIfNeeded();
              await shot(page, `vitrina-inicio-${width}-${index + 1}`);
            }
            await page.evaluate(() => window.scrollTo(0, 0));
          }
        }
      }
      if (width < 1160) {
        const trigger = page.getByRole("button", { name: "Abrir menú" });
        await trigger.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Menú" });
        await dialog.waitFor();
        for (let index = 0; index < 12; index++) {
          await page.keyboard.press("Tab");
          const focusTrapped = await dialog.evaluate((node) => node.contains(document.activeElement));
          if (!focusTrapped) throw new Error("El foco salió del menú");
        }
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        // El evento close del <dialog> llega después de ocultarse: se espera al estado final.
        await page.waitForFunction(() => document.querySelector('[aria-controls="site-menu"]')?.getAttribute("aria-expanded") === "false", null, { timeout: 2000 })
          .catch(() => { throw new Error("El menú no actualizó aria-expanded"); });
        if (!await trigger.evaluate((node) => node === document.activeElement)) throw new Error("El foco no volvió al control del menú");
        await page.keyboard.press("Enter");
        const pricing = dialog.getByRole("link", { name: "Precios" });
        await pricing.focus();
        await page.keyboard.press("Enter");
        await page.waitForURL("**/precios");
        await dialog.waitFor({ state: "hidden" });
      }
      if (errors.length) throw new Error(errors.join(" | "));
    } finally {
      await page.close();
    }
  });
}

for (const width of [360, 1366]) {
  await step(`Portada: panel de ejemplo, preguntas, planes y teléfonos con teclado a ${width} px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(BASE);
      await page.getByRole("heading", { level: 1, name: /como un profesional/ }).waitFor();
      // Pantallas reales del panel: pestañas con clic y teclado; cada imagen carga.
      const tabs = page.getByRole("tablist", { name: "Pantallas del panel" });
      await tabs.getByRole("tab", { name: "Resumen", selected: true }).waitFor();
      await tabs.getByRole("tab", { name: "Tabla" }).click();
      await tabs.getByRole("tab", { name: "Tabla", selected: true }).waitFor();
      await tabs.getByRole("tab", { name: "Rankings" }).focus();
      await page.keyboard.press("Enter");
      await tabs.getByRole("tab", { name: "Rankings", selected: true }).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("#panel-view img")].some((img) => img.checkVisibility() && img.naturalWidth > 700));
      // El gol termina con el acta aprobada y la tabla al día.
      await page.locator("#gol").scrollIntoViewIfNeeded();
      await page.getByRole("group", { name: /Panel de ejemplo: Deportivo Norte 2, Club Brisa 1/ }).waitFor();
      await page.locator('.goal-panel[data-step="4"]').waitFor({ timeout: 30_000 });
      // Preguntas frecuentes nativas: se abren con teclado.
      const question = page.locator("summary", { hasText: "¿Qué pasa si no hay señal en la cancha?" });
      await question.focus();
      await page.keyboard.press("Enter");
      await page.getByText(/descarga la plantilla antes del partido/).waitFor();
      // Cierre dentro del pie: tarifa de Silkka Pro desde la BD.
      await page.locator(".h-closing").getByText("por categoría y torneo").waitFor();
      await withinViewport(page);

      await page.goto(`${BASE}/como-funciona`);
      const phones = page.getByRole("group", { name: /Pantallas por rol/ });
      await phones.press("End");
      await page.waitForFunction(() => document.querySelector(".cinema-coverflow [aria-live]")?.textContent === "Aficionado");
      await withinViewport(page);

      await page.goto(`${BASE}/precios`);
      await page.getByRole("article", { name: "Plan Silkka Pro" }).getByRole("link", { name: "Arma tu torneo" }).click();
      await page.waitForURL(/\/entrar\?modo=registro&plan=silkka_pro/);
      if (errors.length) throw new Error(errors.join(" | "));
    } finally {
      await page.close();
    }
  });
}

await step("la portada respeta el movimiento reducido", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(BASE);
    await page.getByRole("heading", { name: "Preguntas sobre planes, señal y pagos" }).waitFor();
    const still = await page.locator(".h-hero h1, .h-btn, .goal-word b, .goal-panel, .panel-frame, .h-features li").evaluateAll(
      (nodes) => nodes.every((node) => {
        const css = getComputedStyle(node);
        return css.animationName === "none" && css.opacity === "1" && css.visibility === "visible";
      }),
    );
    if (!still) throw new Error("El contenido sigue animado o quedó oculto con movimiento reducido");
    await page.locator(".h-closing").scrollIntoViewIfNeeded();
    await page.locator(".h-figures").getByText("$0", { exact: true }).waitFor();
    await withinViewport(page);
  } finally {
    await page.close();
  }
});

await step("tienda en construcción: sin productos ni precios, con y sin sesión", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    const check = async () => {
      await page.goto(`${BASE}/tienda`);
      await page.getByRole("region", { name: "Estamos armando la tienda" }).getByText("En construcción").waitFor();
      if (await page.getByText(/Precio público|Solicitar cotización/).count()) throw new Error("La tienda cerrada muestra productos");
      await withinViewport(page);
    };
    await check();
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    await check();
    // Con sesión se ve la misma página pública, no el marco del panel.
    await page.getByRole("heading", { level: 1, name: "Silkka Store" }).waitFor();
    const site = () => page.evaluate(() => document.documentElement.dataset.shell);
    if (await site() !== "site") throw new Error("La tienda pública se abrió dentro del panel");
    await shot(page, "tienda-construccion-390");
    await page.goto(`${BASE}/player-plus`);
    await page.getByText("Tu plan semanal de entrenamiento").first().waitFor();
    if (await site() !== "site") throw new Error("Player Plus se abrió dentro del panel");
    await page.goto(`${BASE}/tienda?app=1`);
    await page.getByRole("region", { name: "Estamos armando la tienda" }).waitFor();
    if (await site() !== "app") throw new Error("La tienda del panel perdió su menú");
  } finally { await page.close(); }
});

await step("contacto recibe un mensaje ficticio", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
  try {
    await page.goto(`${BASE}/contacto`);
    await page.getByLabel("Nombre", { exact: true }).fill("Contacto ficticio E2E");
    const contactEmail = `contacto.${randomUUID()}@demo.silkka.test`;
    await page.getByLabel("Correo", { exact: true }).fill(contactEmail);
    await page.getByLabel("Tipo de consulta").selectOption("organizer");
    await page.getByLabel("Mensaje", { exact: true }).fill("Mensaje de prueba ficticio.");
    await page.getByRole("button", { name: "Enviar mensaje" }).click();
    await page.getByRole("status").filter({ hasText: "Recibimos tu mensaje" }).waitFor();
    await login(page, "superadmin@demo.silkka.test", /\/admin$/);
    await page.getByRole("link", { name: /Mensajes/ }).click();
    await page.getByRole("button", { name: /Organizador de liga/ }).click();
    const card = page.locator(".admin-message").filter({ hasText: contactEmail });
    await card.getByText("Abierto", { exact: true }).waitFor();
    await card.getByText("Mensaje de prueba ficticio.").waitFor();
    await withinViewport(page);
    await shot(page, "d17-mensajes-360");
    await card.getByRole("button", { name: "Marcar como atendido" }).click();
    await card.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Atendidos", exact: true }).click();
    await page.locator(".admin-message").filter({ hasText: contactEmail }).getByText("Atendido", { exact: true }).waitFor();
  } finally {
    await page.close();
  }
});

await step("panel y captura arbitral se adaptan a 360, 768 y 1366 px", async () => {
  for (const width of [360, 768, 1366]) {
    const owner = await browser.newPage({ viewport: { width, height: 900 } });
    const referee = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
      await owner.getByRole("heading", { name: "Liga del Valle (DEMO)" }).waitFor();
      await withinViewport(owner);
      await checkMatchGlass(owner.locator(".bento--fixtures .fixture").first());
      if (width !== 768) await shot(owner, `panel-organizador-${width}`);
      const team = owner.getByRole("heading", { name: "Equipo de trabajo", exact: true });
      if (width === 360) {
        const bottom = owner.getByRole("navigation", { name: "Aplicación", exact: true });
        await bottom.getByRole("link", { name: "Equipo", exact: true }).click();
        await owner.waitForURL(/\/equipo-de-trabajo$/);
        await team.waitFor();
        await owner.waitForFunction(() => document.querySelector('nav.app-bottom a[href$="/equipo-de-trabajo"]')?.getAttribute("aria-current") === "page", null, { timeout: 3000 })
          .catch(() => { throw new Error("Equipo no queda activo"); });
        await bottom.getByRole("link", { name: "Cuenta", exact: true }).click();
        await owner.getByRole("heading", { name: "Mi cuenta", exact: true }).waitFor();
        if (await bottom.getByRole("link", { name: "Cuenta", exact: true }).getAttribute("aria-current") !== "page") throw new Error("Cuenta no queda activa");
        await bottom.getByRole("link", { name: "Inicio", exact: true }).click();
        await owner.getByRole("heading", { name: "Inicio", exact: true }).waitFor();
        if (await bottom.getByRole("link", { name: "Inicio", exact: true }).getAttribute("aria-current") !== "page") throw new Error("Inicio no queda activo");
        await bottom.getByRole("link", { name: "Equipo", exact: true }).click();
      } else await owner.goto(owner.url().replace(/(\/panel\/[^/?#]+).*/, "$1/equipo-de-trabajo"));
      await team.scrollIntoViewIfNeeded();
      await owner.getByRole("heading", { name: /^Administradores/ }).waitFor();
      if (width !== 768) await shot(owner, `equipo-de-trabajo-${width}`);
      await login(referee, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
      await referee.locator("a.card-link").first().waitFor();
      await withinViewport(referee);
      await checkMatchGlass(referee.locator(".referee-tile").first());
      if (width !== 768) await shot(referee, `lista-arbitral-${width}`);
      await referee.locator("a.card-link").first().click();
      await referee.locator(".sk-score__value").waitFor();
      await checkMatchGlass(referee.locator(".referee__score"));
      await withinViewport(referee);
      if (width === 360) {
        const visiblePlayers = await referee.locator(".roster__row").evaluateAll((rows) => {
          const navTop = document.querySelector(".app-bottom").getBoundingClientRect().top;
          const headerBottom = document.querySelector(".app-header").getBoundingClientRect().bottom;
          return rows.filter((row) => {
            const bounds = row.getBoundingClientRect();
            return bounds.top >= headerBottom && bounds.bottom <= navTop;
          }).length;
        });
        if (visiblePlayers < 10) throw new Error(`Solo caben ${visiblePlayers} jugadores completos a 360 px`);
      }
      if (width !== 768) await shot(referee, `captura-arbitral-${width}`);
    } finally {
      await owner.close();
      await referee.close();
    }
  }
});

for (const width of [360, 1366]) {
  await step(`Player Plus: activación y plan a ${width} px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await page.goto(`${BASE}/player-plus`);
      await page.getByText("Solo mayores de 18 años").waitFor();
      await page.getByRole("link", { name: "Activar Player Plus" }).click();
      await page.getByLabel("Correo electrónico").fill("player-plus-adulto@demo.silkka.test");
      await page.getByLabel("Contraseña").fill(PASSWORD);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL(/\/player-plus\?app=1$/);
      const activation = page.getByRole("button", { name: "Activar Player Plus" });
      const cancel = page.getByRole("button", { name: "Cancelar membresía simulada" });
      await activation.or(cancel).first().waitFor();
      if (await cancel.isVisible()) await cancel.click();
      await activation.click();
      await page.getByRole("heading", { name: "Cuestionario de aptitud" }).waitFor();
      for (const choice of await page.getByRole("radio", { name: "No", exact: true }).all()) await choice.check();
      await page.getByRole("radio", { name: "Sí", exact: true }).first().check();
      await page.getByText("Consulta a un médico antes de usar el plan").waitFor();
      const next = page.getByRole("button", { name: "Continuar a los términos" });
      if (await next.isEnabled()) throw new Error("El cuestionario debe exigir la declaración médica");
      await page.getByRole("checkbox", { name: /ya tengo autorización médica/ }).check();
      await next.click();
      await page.getByText("Versión 1", { exact: true }).waitFor();
      await page.getByRole("checkbox", { name: /Autorizo expresamente a Silkka/ }).check();
      await page.getByRole("checkbox", { name: /Acepto estos términos/ }).check();
      await page.getByRole("button", { name: "Confirmar activación simulada" }).click();
      await page.getByRole("heading", { name: "Mi plan", exact: true }).waitFor();
      await page.getByText("Por qué", { exact: true }).first().waitFor();
      await page.getByText("Fundamento", { exact: true }).first().waitFor();
      await page.getByText("Contenido de ejemplo pendiente de validación profesional", { exact: true }).first().waitFor();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error("Player Plus desborda el viewport");
      await shot(page, `player-plus-${width}`);
      await cancel.click();
      await activation.waitFor();
    } finally {
      await page.close();
    }
  });
}

await step("Player Plus: aviso de edad para un menor", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  try {
    await login(page, "player-plus-menor@demo.silkka.test", /\/inicio$/);
    await page.goto(`${BASE}/player-plus?app=1`);
    await page.getByText(/Player Plus está disponible para mayores de 18 años/).waitFor();
    if (await page.getByRole("button", { name: "Activar Player Plus" }).count()) throw new Error("El menor no debe poder activar");
  } finally {
    await page.close();
  }
});

const MAILPIT = "http://127.0.0.1:54324";

async function authMailLink(address, type) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const response = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    if (!response.ok) throw new Error(`No se pudo consultar Mailpit (${response.status})`);
    const { messages = [] } = await response.json();
    for (const { ID } of messages) {
      const mail = await fetch(`${MAILPIT}/api/v1/message/${encodeURIComponent(ID)}`);
      if (!mail.ok) throw new Error("No se pudo abrir el mensaje de Mailpit");
      const { Text, HTML } = await mail.json();
      for (const link of `${Text ?? ""} ${HTML ?? ""}`.match(/https?:\/\/[^\s<>"')]+/g) ?? []) {
        const url = new URL(link.replaceAll("&amp;", "&"));
        if (["127.0.0.1", "localhost"].includes(url.hostname)
          && url.port === "54321" && url.pathname === "/auth/v1/verify"
          && url.searchParams.get("type") === type) return url.href;
      }
    }
    await delay(250);
  }
  throw new Error(`Mailpit no recibió el mensaje de ${type}`);
}

async function withinViewport(page) {
  // Las pantallas de alta y bienvenida tienen su propio scroll (position: fixed), así que también se revisan.
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth
    || [...document.querySelectorAll(".signup, .welcome")].some((el) => el.scrollWidth > el.clientWidth + 1))) {
    throw new Error("La pantalla desborda el ancho disponible");
  }
}

for (const width of [360, 1366]) {
  const address = `arbitro.e2e.${randomUUID()}@demo.silkka.test`;
  const options = { viewport: { width, height: 900 } };
  await step(`Invitación, confirmación y aceptación legal de árbitro a ${width} px`, async () => {
    const owner = await browser.newPage(options);
    const invited = await browser.newContext(options);
    const page = await invited.newPage();
    try {
      await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
      // D-12: el equipo de trabajo vive en su página y la invitación se abre con un botón.
      await owner.goto(owner.url().replace(/(\/panel\/[^/?#]+).*/, "$1/equipo-de-trabajo"));
      await owner.getByRole("button", { name: "Invitar a alguien" }).click();
      await owner.getByLabel("Correo de la persona invitada").fill(address);
      await owner.getByLabel("Rol", { exact: true }).selectOption("referee");
      await owner.getByRole("button", { name: "Crear enlace de invitación" }).click();
      const input = owner.getByLabel("Enlace de un solo uso");
      await input.waitFor();
      const link = await input.inputValue();
      if (!/\/invitacion#t=[a-f0-9]{64}$/.test(link)) throw new Error("Falta el token en el fragmento");
      await withinViewport(owner);
      await page.goto(link);
      await page.getByRole("button", { name: "Crear cuenta" }).click();
      if (await page.getByLabel("Correo electrónico").inputValue() !== address) throw new Error("Falta el correo prellenado");
      await page.getByLabel("Nombre", { exact: true }).fill("Árbitro ficticio E2E");
      await page.getByLabel("Contraseña").fill(PASSWORD);
      await page.getByRole("checkbox", { name: /Acepto el Aviso de privacidad/ }).check();
      await page.getByRole("button", { name: "Crear cuenta" }).click();
      await page.getByRole("heading", { name: "Revisa tu correo para confirmar tu cuenta" }).waitFor();
      const confirmation = await invited.newPage();
      await confirmation.goto(await authMailLink(address, "signup"));
      // Las casillas marcadas al crear la cuenta se registran al primer inicio de sesión:
      // no se vuelve a pedir la aceptación.
      await confirmation.getByRole("button", { name: "Aceptar invitación" }).waitFor();
      if (await confirmation.getByRole("heading", { name: "Revisa y acepta los documentos" }).count()) throw new Error("Se pidió otra vez aceptar los documentos");
      await withinViewport(confirmation);
      await shot(confirmation, `aceptacion-legal-${width}`);
      await confirmation.getByRole("button", { name: "Aceptar invitación" }).click();
      await confirmation.waitForURL(/\/arbitro$/);
      await confirmation.getByRole("heading", { name: "Mis partidos" }).waitFor();
      await withinViewport(confirmation);
      await confirmation.getByRole("link", { name: /^(Mi )?[Cc]uenta$/ }).click();
      // D-12: los documentos aceptados están en Ajustes → Privacidad y datos.
      await confirmation.getByText("Documentos que aceptaste").click();
      await confirmation.getByRole("listitem").filter({ hasText: "Aviso de privacidad integral" }).getByText(/Versión 6/).waitFor();
      await withinViewport(confirmation);
    } finally {
      await owner.close();
      await invited.close();
    }
  });

  await step(`Recuperación de contraseña con Mailpit a ${width} px`, async () => {
    const page = await browser.newPage(options);
    try {
      await page.goto(`${BASE}/entrar`);
      await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
      await page.waitForURL(/\/recuperar$/);
      await page.getByRole("heading", { name: "Recupera tu contraseña" }).waitFor();
      await page.getByLabel("Correo electrónico").fill(address);
      await page.getByRole("button", { name: "Enviar enlace" }).click();
      await page.getByText(/Si hay una cuenta/).waitFor();
      await withinViewport(page);
      await page.goto(await authMailLink(address, "recovery"));
      await page.getByLabel("Nueva contraseña").fill("SilkkaDemoNueva2027");
      await page.getByRole("button", { name: "Guardar contraseña" }).click();
      await page.getByText(/Contraseña actualizada/).waitFor();
      await page.getByLabel("Correo electrónico").fill(address);
      await page.getByLabel("Contraseña").fill("SilkkaDemoNueva2027");
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL(/\/arbitro$/);
      await withinViewport(page);
      // D-12: lo legal vive en Mi cuenta → Privacidad y datos, ya no en el pie de la app.
      await page.getByRole("link", { name: /^(Mi )?[Cc]uenta$/ }).click();
      await page.getByRole("link", { name: "Aviso de privacidad", exact: true }).click();
      await page.getByRole("heading", { name: "Aviso de privacidad integral" }).waitFor();
      await page.getByRole("heading", { name: "En corto", exact: true }).waitFor();
      await withinViewport(page);
    } finally {
      await page.close();
    }
  });
}

for (const width of [360, 1366]) {
  await step(`Delegación de Finanzas y Operación deportiva a ${width} px`, async () => {
    const options = { viewport: { width, height: 900 } };
    const owner = await browser.newPage(options);
    const delegate = await browser.newContext(options);
    const address = `admin.e2e.${randomUUID()}@demo.silkka.test`;
    const name = `Administrador ficticio ${address.slice(10, 18)}`;
    owner.on("dialog", (dialog) => void dialog.accept());
    try {
      await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
      // D-12: Equipo de trabajo y Equipos tienen su propia página.
      const subpage = (page, path) => page.goto(page.url().replace(/(\/panel\/[^/?#]+).*/, `$1/${path}`));
      await subpage(owner, "equipo-de-trabajo");
      await owner.getByRole("heading", { name: /^Administradores \(/ }).waitFor();
      await owner.getByRole("button", { name: "Invitar administrador", exact: true }).first().click();
      await owner.getByLabel("Correo de la persona invitada").fill(address);
      await owner.getByLabel("Perfil de permisos").selectOption({ label: "Finanzas" });
      await withinViewport(owner);
      await shot(owner, `delegar-admin-${width}`);
      await owner.getByRole("button", { name: "Crear enlace de invitación" }).click();
      const input = owner.getByLabel("Enlace de un solo uso");
      await input.waitFor();
      const registration = await delegate.newPage();
      await registration.goto(await input.inputValue());
      await registration.getByRole("button", { name: "Crear cuenta" }).click();
      await registration.getByLabel("Nombre", { exact: true }).fill(name);
      await registration.getByLabel("Contraseña").fill(PASSWORD);
      await registration.getByRole("checkbox", { name: /Acepto el Aviso de privacidad/ }).check();
      await registration.getByRole("button", { name: "Crear cuenta" }).click();
      await registration.getByRole("heading", { name: "Revisa tu correo para confirmar tu cuenta" }).waitFor();
      const panel = await delegate.newPage();
      await panel.goto(await authMailLink(address, "signup"));
      await panel.getByRole("button", { name: "Aceptar invitación" }).waitFor();
      if (await panel.getByRole("heading", { name: "Revisa y acepta los documentos" }).count()) throw new Error("Se pidió otra vez aceptar los documentos");
      await panel.getByRole("button", { name: "Aceptar invitación" }).click();
      await panel.waitForURL(/\/panel\//);
      await panel.getByRole("heading", { name: "Finanzas de la organización" }).waitFor();
      await subpage(panel, "equipo-de-trabajo");
      await panel.getByRole("heading", { name: "Tus permisos" }).waitFor();
      const editTeam = panel.getByRole("button", { name: "Editar equipo", exact: true });
      await subpage(panel, "equipos");
      await panel.getByText(/Puedes consultar equipos/).waitFor();
      if (await editTeam.count()) throw new Error("Finanzas tiene acceso asignado a edición de equipos");
      await withinViewport(panel);
      await shot(panel, `permisos-finanzas-${width}`);
      await owner.reload();
      const member = owner.getByRole("listitem").filter({ hasText: name });
      await member.getByRole("button", { name: "Editar permisos" }).click();
      await member.getByLabel("Perfil de permisos").selectOption({ label: "Personalizado" });
      await member.getByRole("switch", { name: "Gestionar operación deportiva" }).check();
      await member.getByRole("switch", { name: "Gestionar resultados y sanciones" }).check();
      await withinViewport(owner);
      await shot(owner, `editar-permisos-${width}`);
      await member.getByRole("button", { name: "Guardar permisos" }).click();
      await owner.getByText("Permisos actualizados.").waitFor();
      await panel.reload();
      await panel.getByRole("heading", { name: "Lista de equipos" }).waitFor();
      await editTeam.first().click();
      await panel.getByLabel("Nombre del equipo").waitFor();
      await withinViewport(panel);
    } finally {
      try {
        const remove = owner.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "Quitar administrador" });
        const revoke = owner.getByRole("listitem").filter({ hasText: address }).getByRole("button", { name: "Revocar" });
        if (await remove.count()) {
          await remove.click();
          await owner.getByText("Acceso retirado.").waitFor();
        } else if (await revoke.count()) {
          await revoke.click();
          await owner.getByText("Invitación revocada.").waitFor();
        }
      } finally {
        await owner.close();
        await delegate.close();
      }
    }
  });
}

await step("un organizador publica una liga F7 ficticia de ocho equipos a 390 px", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const publicPage = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const tag = randomUUID().slice(0, 8);
  const address = `armador.e2e.${tag}@demo.silkka.test`;
  const name = `Liga ficticia F7 ${tag}`;
  const next = () => page.getByRole("button", { name: "Siguiente", exact: true }).click();
  try {
    await page.goto(`${BASE}/entrar?modo=registro&plan=silkka_pro`);
    await page.getByLabel("Nombre", { exact: true }).fill("Organizador ficticio E2E");
    await page.getByLabel("Correo electrónico").fill(address);
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("checkbox", { name: /Acepto el Aviso de privacidad/ }).check();
    await page.getByRole("checkbox", { name: /Acepto los Términos para organizadores/ }).check();
    await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await page.getByRole("heading", { name: "Revisa tu correo para confirmar tu cuenta" }).waitFor();
    await page.goto(await authMailLink(address, "signup"));
    // D-14e: licencia pagada primero → bienvenida (sin saltar) → cuestionario sin CURP → categorías extra → panel.
    await page.getByRole("heading", { name: "Activa tu licencia" }).waitFor();
    if (await page.getByRole("heading", { name: "Revisa y acepta los documentos" }).count()) throw new Error("Se pidió otra vez aceptar los documentos");
    await page.getByText("Correo confirmado").waitFor();
    await page.getByLabel("Nombre de la organización").fill(`Organización ficticia ${tag}`);
    await withinViewport(page);
    await shot(page, "licencia-390");
    await page.getByRole("button", { name: "Pagar $2,500 MXN (simulado)" }).click();
    await page.getByRole("heading", { name: "Bienvenido a Silkka Sports" }).waitFor();
    if (await page.getByRole("button", { name: /Saltar/ }).count()) throw new Error("La bienvenida no debe poder saltarse");
    await withinViewport(page);
    await shot(page, "bienvenida-390");
    for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await page.getByRole("heading", { name: "Empecemos a hablar de fútbol" }).waitFor();
    await page.getByRole("button", { name: "Configurar mi liga" }).click();
    await page.getByLabel("Nombre completo").fill("Organizador ficticio E2E");
    await page.getByLabel("Teléfono").fill("5512345678");
    if (await page.getByLabel("CURP").count()) throw new Error("Al creador de la liga no se le pide CURP");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByLabel("Ciudad").fill("Ciudad ficticia");
    await page.getByLabel("Nombre de la liga").fill(name);
    await page.reload();
    await page.getByRole("heading", { name: "Tu liga" }).waitFor();
    await page.getByLabel("Nombre de la liga").fill(name);
    await page.getByLabel("Ciudad").fill("Ciudad ficticia");
    await page.getByText("Subir imagen", { exact: true }).waitFor();
    await withinViewport(page);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("heading", { name: "Cómo se juega en tu liga" }).waitFor();
    await page.getByText("Sáb", { exact: true }).click();
    await page.getByLabel("Sede o canchas").fill("Sede ficticia");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("1 categoría ya incluida").waitFor();
    await page.getByRole("button", { name: "Agregar una categoría" }).click();
    await page.getByText("$2,500 MXN", { exact: true }).first().waitFor();
    await page.getByLabel("Categorías en tu torneo").fill("4");
    await page.getByText("$6,750 MXN", { exact: true }).first().waitFor();
    await withinViewport(page);
    await shot(page, "cuestionario-categorias-390");
    await page.getByLabel("Categorías en tu torneo").fill("2");
    await page.getByRole("button", { name: "Revisar", exact: true }).click();
    await page.getByRole("button", { name: "Pagar $2,500 MXN (simulado)" }).click();
    await page.getByRole("heading", { name: "Que empiece el juego" }).waitFor();
    await page.getByRole("button", { name: "Entrar al panel" }).click();
    await page.waitForURL(/\/panel\/[0-9a-f-]{36}$/);
    await page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true }).click();
    await page.getByRole("link", { name: "Configurar primera liga con equipos y calendario" }).click();

    await page.getByLabel("Nombre de la liga").fill(name);
    await next();
    await page.getByLabel("Nombre de la temporada").fill("Temporada ficticia");
    await page.getByLabel("Fecha de inicio").fill("2030-01-05");
    await page.getByLabel("Fecha de término").fill("2030-03-30");
    await page.reload();
    await page.getByRole("heading", { name: "Temporada", exact: true }).waitFor();
    if (await page.getByLabel("Nombre de la temporada").inputValue() !== "Temporada ficticia") {
      throw new Error("El borrador perdió la temporada al recargar");
    }
    await next();
    await page.getByLabel("Nombre de la competición").fill("Competición ficticia");
    await next();
    await page.getByRole("button", { name: "Agregar sede", exact: true }).click();
    await page.getByLabel("Nombre de la sede").fill("Sede ficticia de la prueba");
    await page.getByLabel("Número de canchas").fill("2");
    await page.getByRole("button", { name: "Agregar horario", exact: true }).click();
    await page.getByLabel("Día de la semana").selectOption("6");
    await withinViewport(page);
    await next();
    await page.getByLabel("Lista de equipos (uno por renglón)").fill(
      Array.from({ length: 8 }, (_, index) => `Club ficticio ${index + 1}`).join("\n"),
    );
    await page.getByRole("button", { name: "Agregar equipos", exact: true }).click();
    await page.getByText(/8 en esta liga/).waitFor();
    await next();
    await page.getByText(/28 partidos ·/).waitFor();
    await withinViewport(page);
    await shot(page, "armador-calendario-390");
    for (const width of [360, 1366, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await withinViewport(page);
    }
    await next();
    await page.getByRole("checkbox", { name: /Usar una licencia disponible/ }).check();
    await page.getByRole("button", { name: "Publicar liga", exact: true }).click();
    const portal = page.getByRole("link", { name: "Abrir portal público" });
    await portal.waitFor();
    await publicPage.goto(new URL(await portal.getAttribute("href"), BASE).href);
    await publicPage.getByRole("heading", { name, exact: true }).waitFor();
    await publicPage.getByText("8 equipos", { exact: true }).waitFor();
    await publicPage.getByRole("tab", { name: "Calendario" }).click();
    await publicPage.getByText(/Sede ficticia de la prueba · Cancha 2/).first().waitFor();
    await withinViewport(publicPage);

    // La publicación inicial también crea la primera categoría.
    await page.getByRole("link", { name: "Agregar equipos", exact: true }).waitFor();
    await page.getByRole("link", { name: "Agregar jugadores", exact: true }).waitFor();
    await page.getByRole("link", { name: "Editar liga", exact: true }).click();
    // D-16a. La liga solo organiza: el calendario se arma por categoría en el editor del torneo.
    await page.locator("summary").filter({ hasText: /^Calendario$/ }).click();
    await page.getByRole("link", { name: "Configurar torneo Competición ficticia" }).click();
    await page.waitForURL(/\/torneos\/[0-9a-f-]{36}\/configurar\?seccion=calendario/);
    const configured = new URL(page.url()).pathname.replace(/\/configurar$/, "");
    await page.getByRole("heading", { name: "Configurar torneo" }).waitFor();
    await page.getByRole("group", { name: "Categorías del torneo" }).waitFor();
    await page.getByRole("button", { name: "Regenerar calendario" }).click();
    await page.getByRole("button", { name: "Guardar calendario" }).click();
    await page.getByText("28 partidos guardados.", { exact: true }).waitFor();
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await withinViewport(page);
      await shot(page, `editor-torneo-${width}`);
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.locator("summary").filter({ hasText: /^Reglas$/ }).click();
    await page.getByText(/Este torneo usa las reglas de/).waitFor();

    // D-15a. Se usa la liga desechable de esta prueba para no alterar las plantillas del seed.
    await page.goto(new URL(configured, BASE).href);
    await page.getByRole("link", { name: "Configuración del torneo" }).waitFor();
    await withinViewport(page);
    await shot(page, "boton-configuracion-390");
    await page.locator(".category-summary").first().click();
    await page.getByRole("link", { name: "Agregar equipos", exact: true }).click();
    await page.waitForURL(/\/equipos\?categoria=/);
    const filtered = page.url();
    await page.getByRole("button", { name: "Nuevo equipo" }).click();
    await page.getByLabel("Nombre del equipo", { exact: true }).fill("Club Prueba Ficticio");
    if (await page.getByLabel("Nombre corto").inputValue() !== "CPF") throw new Error("Falta la abreviatura sugerida");
    const color = page.locator(".team-color [role=status]");
    const before = await color.textContent();
    await page.getByRole("button", { name: "Azul", exact: true }).click();
    if (await color.textContent() !== before) throw new Error("Color aplicado sin confirmar");
    await page.getByRole("button", { name: "Confirmar color" }).click();
    await page.getByText("Color actual · #1559A7", { exact: true }).waitFor();
    for (const width of [360, 390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await withinViewport(page);
      await shot(page, `nuevo-equipo-${width}`);
    }
    await page.getByRole("button", { name: "Crear equipo", exact: true }).click();
    const row = page.locator(".org-teams > li").filter({ hasText: "Club Prueba Ficticio" });
    await row.getByRole("link", { name: "Agregar jugador" }).click();
    await page.locator("#add-team").waitFor();
    if (await page.locator("#add-team option:checked").textContent() !== "Club Prueba Ficticio") throw new Error("Equipo equivocado");
    await page.locator("#add-first").fill("Jugador");
    await page.locator("#add-last").fill("Ficticio D15");
    await page.locator("form.add-player").getByRole("button", { name: "Agregar jugador" }).click();
    await page.getByText("Jugador Ficticio D15 quedó registrado.").waitFor();
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.waitForURL(filtered);
    await row.getByRole("link", { name: "Link de inscripción" }).click();
    await page.locator("#reg-places").waitFor();
    if (await page.locator("#reg-places").inputValue() !== "25" || await page.locator("#reg-days").inputValue() !== "14")
      throw new Error("Cupo o plazo inicial incorrectos");
    await page.getByRole("button", { name: "Crear link" }).click();
    await page.getByRole("button", { name: "Copiar", exact: true }).waitFor();
    await page.getByRole("link", { name: "Compartir por WhatsApp" }).waitFor();
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.waitForURL(filtered);
    await row.getByRole("button", { name: "Editar equipo" }).click();
    await row.getByRole("link", { name: /Editar color/ }).click();
    await page.waitForURL(/seccion=equipos&equipo=/);
    await page.reload();
    await page.getByLabel("Equipo a editar").waitFor();
    if (await page.getByLabel("Nombre del equipo", { exact: true }).inputValue() !== "Club Prueba Ficticio")
      throw new Error("El editor no recuperó el equipo");
    await withinViewport(page);
  } finally {
    await page.close();
    await publicPage.close();
  }
});

const demoPlayer = "Camila Credencial Ficticia";
const demoFixture = "Atlético Centro vs Unión Fuentes";

async function openCumbresMatch(page) {
  await login(page, "arbitro.academia-cumbres@demo.silkka.test", /\/arbitro$/);
  await page.getByRole("link", { name: new RegExp(demoFixture) }).click();
  // D-15b: antes del primer registro, el árbitro abre el lector con «A punto de empezar».
  const ready = page.getByRole("button", { name: "A punto de empezar" });
  await ready.or(page.getByText(/Plantilla descargada a las/)).first().waitFor();
  if (await ready.isVisible()) {
    if (await ready.isDisabled()) throw new Error("«A punto de empezar» sigue apagado en un partido que ya puede empezar.");
    await shot(page, "a-punto-de-empezar-360");
    await ready.click();
  }
  await page.getByText(/Plantilla descargada a las/).waitFor();
}

await step("Credenciales Cumbres: compra, renovación, impresión, QR y revisión de registro manual offline", async () => {
  const organizer = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  const player = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const referee = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const context = referee.context();
  try {
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    const panel = organizer.url();
    await organizer.getByRole("link", { name: "Credenciales", exact: true }).click();
    await organizer.getByRole("button", { name: "Comprar más" }).click();
    await organizer.getByRole("button", { name: "Comprar paquete", exact: true }).click();
    await organizer.getByRole("button", { name: "Confirmar compra simulada" }).click();
    await organizer.getByText("Compra simulada confirmada.").waitFor();
    await organizer.getByText("25 compradas disponibles").waitFor();
    await organizer.getByLabel("Buscar jugador").fill(demoPlayer);
    const row = organizer.getByRole("listitem").filter({ hasText: demoPlayer });
    await row.getByRole("checkbox").check();
    await organizer.getByRole("button", { name: "Activar seleccionadas (1)" }).click();
    await row.getByText(/Renovación programada/).waitFor();
    await organizer.getByText("24 compradas disponibles").waitFor();
    for (const width of [1366, 360]) {
      await organizer.setViewportSize({ width, height: 860 });
      await withinViewport(organizer);
      await shot(organizer, `credenciales-cumbres-${width}`);
    }
    await row.getByRole("link", { name: "Imprimir credencial" }).click();
    await organizer.getByRole("img", { name: "Código QR de la credencial" }).waitFor();
    await organizer.emulateMedia({ media: "print" });
    if (await organizer.getByRole("button", { name: "Imprimir o guardar como PDF" }).isVisible()) {
      throw new Error("La vista impresa conserva los controles.");
    }
    await organizer.emulateMedia({ media: "screen" });

    await login(player, "jugadora.credencial@demo.silkka.test", /\/player-plus/);
    await player.getByRole("navigation", { name: "Aplicación" }).getByRole("link", { name: "Credencial" }).click();
    await player.getByRole("heading", { name: demoPlayer }).waitFor();
    const qr = player.getByRole("img", { name: "Código QR de la credencial" });
    await qr.waitFor();
    await withinViewport(player);
    await shot(player, "mi-credencial-360");
    await player.route("**/rest/v1/rpc/my_credentials", (route) => route.abort("internetdisconnected"));
    await player.reload();
    await player.getByText(/credencial descargada en este dispositivo/).waitFor();
    await qr.waitFor();

    await openCumbresMatch(referee);
    const goals = referee.locator("button[aria-label^='Gol de ']");
    if (await goals.count()) throw new Error("El acta ofrece jugadores sin registrar.");
    await context.setOffline(true);
    await referee.getByText(/Sin conexión/).waitFor();
    await referee.getByRole("searchbox", { name: /Registro manual/ }).fill(demoPlayer);
    await referee.getByRole("button", { name: new RegExp(demoPlayer) }).click();
    await referee.getByText(/revisará este registro sin QR/).waitFor();
    await referee.getByRole("button", { name: "Confirmar registro" }).click();
    await referee.getByText(/Local 1 · Visitante 0 · 1 por sincronizar/).waitFor();
    await referee.getByRole("button", { name: "Iniciar partido" }).click();
    await referee.getByRole("button", { name: "Sí, iniciar" }).click();
    await referee.getByRole("button", { name: `Gol de ${demoPlayer}` }).click();
    if (await goals.count() !== 1) throw new Error("La captura incluye jugadores sin registro.");
    await withinViewport(referee);
    await shot(referee, "registro-arbitral-offline-360");
    await context.setOffline(false);
    await referee.getByText("Todo guardado").waitFor({ timeout: 15_000 });
    await referee.getByText(/Pendiente de revisión/).first().waitFor();

    await organizer.goto(panel);
    await organizer.getByRole("link", { name: "Registros por revisar (1)" }).click();
    await organizer.getByRole("heading", { name: demoPlayer }).waitFor();
    await organizer.getByLabel("Nota para el registro").fill("Registro manual ficticio verificado.");
    await organizer.getByRole("button", { name: "Aprobar", exact: true }).click();
    await organizer.getByText("Registro aprobado.").waitFor();
    await organizer.getByText("No hay registros pendientes.").waitFor();
    await withinViewport(organizer);
  } finally {
    await Promise.all([organizer.close(), player.close(), referee.close()]);
  }
});

await step("Fotos de jugadores: el organizador sube la foto y el árbitro la ve al leer el QR desde una foto", async () => {
  const organizer = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  const player = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const referee = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const dir = mkdtempSync(join(tmpdir(), "silkka-photo-"));
  try {
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: "Credenciales", exact: true }).click();
    // D-12: los equipos están plegados; la búsqueda abre el del jugador.
    await organizer.getByLabel("Buscar jugador").fill(demoPlayer);
    const fixture = fileURLToPath(new URL("../../apps/web/public/brand/hero-cancha-960.webp", import.meta.url));
    await organizer.getByLabel(`Agregar foto de ${demoPlayer}`).setInputFiles(fixture);
    await organizer.getByText(`Foto guardada para ${demoPlayer}.`).waitFor();
    await organizer.getByRole("img", { name: `Foto de ${demoPlayer}` }).waitFor();
    await withinViewport(organizer);

    await login(player, "jugadora.credencial@demo.silkka.test", /\/player-plus/);
    await player.getByRole("navigation", { name: "Aplicación" }).getByRole("link", { name: "Credencial" }).click();
    const qrFile = join(dir, "qr.png");
    await player.getByRole("img", { name: "Código QR de la credencial" }).screenshot({ path: qrFile });

    await openCumbresMatch(referee);
    await referee.getByRole("button", { name: "Escanear QR" }).click();
    await referee.locator(".credential-photo-input input[type=file]").setInputFiles(qrFile);
    await referee.getByText(`Código leído para ${demoPlayer}.`).waitFor();
    const photo = referee.getByRole("img", { name: `Foto de ${demoPlayer}` });
    await photo.waitFor();
    await referee.waitForFunction((name) => {
      const img = document.querySelector(`img[alt="Foto de ${name}"]`);
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
    }, demoPlayer);
    await withinViewport(referee);
    await shot(referee, "registro-arbitral-foto-360");
  } finally {
    await Promise.all([organizer.close(), player.close(), referee.close()]);
    rmSync(dir, { recursive: true, force: true });
  }
});

await step("Importar jugadores: detecta número, nombre, apellidos y apodo desde un CSV", async () => {
  const organizer = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const dir = mkdtempSync(join(tmpdir(), "silkka-import-"));
  try {
    const csv = join(dir, "plantilla.csv");
    const suffix = randomUUID().slice(0, 6);
    writeFileSync(csv, "\uFEFFLista ficticia de prueba\r\n\r\n"
      + "No.;Jugador;Sobrenombre;Fecha de nac.;Posición;Equipo\r\n"
      + `88;"Raúl ""Tanque"" Prueba${suffix} Ficticio";;03/04/1998;Delantero;Unión Fuentes\r\n`
      + `77;PÉREZ${suffix} LÓPEZ, JOSÉ LUIS;Chepo;15/08/2001;Portero;\r\n`
      + `66;Solo${suffix};;;;Unión Fuentes\r\n`);
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: "Jugadores", exact: true }).click();
    await organizer.getByRole("button", { name: "Importar Excel" }).click();
    await organizer.getByRole("heading", { name: "Importar desde Excel o CSV" }).waitFor();
    const value = await organizer.locator("#import-team option").filter({ hasText: "Atlético Centro" }).first().getAttribute("value");
    await organizer.locator("#import-team").selectOption(value);
    await organizer.getByLabel("Subir lista de jugadores (Excel o CSV)").setInputFiles(csv);
    const detected = organizer.getByLabel("Columnas detectadas");
    for (const label of ["Número", "Nombre completo", "Apodo", "Fecha de nacimiento", "Posición", "Equipo"]) {
      await detected.getByText(label, { exact: true }).waitFor();
    }
    if (await organizer.getByLabel("Apodo, fila 4").inputValue() !== "Tanque") throw new Error("No separó el apodo entre comillas.");
    if (await organizer.getByLabel("Apellidos, fila 4").inputValue() !== `Prueba${suffix} Ficticio`) throw new Error("No separó los apellidos.");
    if (await organizer.getByLabel("Nombre, fila 5").inputValue() !== "José Luis") throw new Error("No interpretó «Apellidos, Nombre».");
    if (await organizer.getByLabel("Apodo, fila 5").inputValue() !== "Chepo") throw new Error("No leyó la columna de apodos.");
    await organizer.getByText("Falta el apellido").waitFor();
    const importButton = organizer.getByRole("button", { name: /^Importar \d+ jugador/ });
    if (await importButton.isEnabled()) throw new Error("Permite importar con filas en error.");
    await organizer.getByLabel("Apellidos, fila 6").fill("Ficticio");
    await organizer.getByRole("button", { name: "Importar 3 jugadores" }).waitFor();
    await withinViewport(organizer);
    await shot(organizer, "importar-jugadores-360");
    await organizer.getByRole("button", { name: "Importar 3 jugadores" }).click();
    await organizer.getByText("Listo: se agregaron 3 jugadores.").waitFor();
    await organizer.locator(".team-card").filter({ hasText: "Unión Fuentes" }).click();
    await organizer.getByText(`Raúl Prueba${suffix} Ficticio`).waitFor();
    await organizer.getByText("«Tanque»").waitFor();

    await organizer.getByRole("link", { name: "← Atrás" }).click();
    // El historial restaura la herramienta que estaba abierta antes de ver la plantilla.
    await organizer.locator("#import-team").selectOption(value);
    await organizer.getByLabel("Subir lista de jugadores (Excel o CSV)").setInputFiles(csv);
    await organizer.getByLabel("Apellidos, fila 6").fill("Ficticio");
    await organizer.getByText("3 ya registrados (se omiten)").waitFor();
  } finally {
    await organizer.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

await step("Jugadores: editar, transferir, dar de baja, reactivar y borrar", async () => {
  const organizer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    const suffix = randomUUID().slice(0, 6);
    const name = `Gael Gestión${suffix} Ficticio`;
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: "Jugadores", exact: true }).click();
    await organizer.getByRole("button", { name: "Nuevo jugador" }).click();
    await organizer.getByRole("heading", { name: "Agregar un jugador" }).waitFor();
    await organizer.locator("#add-first").fill("Gael");
    await organizer.locator("#add-last").fill(`Gestión${suffix} Ficticio`);
    await organizer.locator("#add-number").fill("97");
    const centro = await organizer.locator("#add-team option").filter({ hasText: "Atlético Centro" }).first().getAttribute("value");
    await organizer.locator("#add-team").selectOption(centro);
    await organizer.getByRole("button", { name: "Agregar jugador" }).click();
    await organizer.getByText(`${name} quedó registrado.`).waitFor();

    // Editar y transferir (cada equipo abre su propia plantilla).
    await organizer.locator(".team-card").filter({ hasText: "Atlético Centro" }).click();
    await organizer.getByRole("button", { name: `Editar a ${name}` }).click();
    const editor = organizer.getByRole("form", { name: `Editar a ${name}` });
    await editor.getByLabel("Apodo (opcional)").fill("Relámpago");
    await editor.getByLabel("Posición").selectOption("MED");
    const fuentes = await editor.getByLabel("Equipo").locator("option").filter({ hasText: "Unión Fuentes" }).first().getAttribute("value");
    await editor.getByLabel("Equipo").selectOption(fuentes);
    await editor.getByText(/sus goles y tarjetas\s+ya jugados se quedan con su equipo anterior/).waitFor();
    await withinViewport(organizer);
    await shot(organizer, "jugadores-transferir-390");
    await editor.getByRole("button", { name: "Transferir y guardar" }).click();
    await organizer.getByText(`${name} ahora juega en Unión Fuentes.`).waitFor();
    await organizer.getByRole("link", { name: "← Atrás" }).click();
    await organizer.locator(".team-card").filter({ hasText: "Unión Fuentes" }).click();
    const row = organizer.locator(".roster-team:not(.roster-archived) .roster-list li").filter({ hasText: name });
    await row.getByText("«Relámpago»").waitFor();
    await row.getByText("Medio").waitFor();

    // Dar de baja y reactivar.
    await organizer.getByRole("button", { name: `Editar a ${name}` }).click();
    await editor.waitFor();
    await editor.getByRole("button", { name: "Dar de baja", exact: true }).click();
    await organizer.getByRole("button", { name: "Sí, dar de baja" }).click();
    await organizer.getByText(`${name} quedó dado de baja.`).waitFor();
    await row.waitFor({ state: "detached", timeout: 5000 }).catch(() => { throw new Error("El jugador dado de baja sigue en la plantilla."); });
    await organizer.getByRole("link", { name: "← Atrás" }).click();
    await organizer.locator("summary").filter({ hasText: "Dados de baja" }).click();
    await shot(organizer, "jugadores-baja-390");
    await organizer.getByRole("button", { name: `Reactivar a ${name}` }).click();
    await organizer.getByText(`${name} volvió a Unión Fuentes.`).waitFor();

    // Quien ya tiene historial no se borra: se ofrece la baja.
    await organizer.locator(".team-card").filter({ hasText: "Atlético Centro" }).click();
    await organizer.getByRole("button", { name: "Editar a Camila Castillo González" }).click();
    await organizer.getByRole("button", { name: "Borrar", exact: true }).click();
    await organizer.getByRole("button", { name: "Sí, borrar" }).click();
    await organizer.getByText(/ya tiene historial/).waitFor();
    await organizer.getByRole("button", { name: "Darlo de baja" }).waitFor();
    await organizer.getByRole("button", { name: "Cancelar" }).click();

    // Un jugador sin historial sí se borra.
    await organizer.getByRole("link", { name: "← Atrás" }).click();
    await organizer.locator(".team-card").filter({ hasText: "Unión Fuentes" }).click();
    await organizer.getByRole("button", { name: `Editar a ${name}` }).click();
    await organizer.getByRole("button", { name: "Borrar", exact: true }).click();
    await organizer.getByRole("button", { name: "Sí, borrar" }).click();
    await organizer.getByText(`${name} se borró.`).waitFor();
    await organizer.locator(".roster-list li").filter({ hasText: name }).waitFor({ state: "detached", timeout: 5000 })
      .catch(() => { throw new Error("El jugador borrado sigue visible."); });
  } finally {
    await organizer.close();
  }
});

await step("Sanciones: suspensión manual, aviso al escanear y anulación", async () => {
  const organizer = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const player = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const referee = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const dir = mkdtempSync(join(tmpdir(), "silkka-sanction-"));
  try {
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: "Sanciones", exact: true }).click();
    await organizer.getByRole("heading", { name: /Suspendidos ahora/ }).waitFor();
    await organizer.getByLabel("Buscar jugador").fill("Camila Credencial");
    const option = await organizer.locator("#sanction-player option").filter({ hasText: demoPlayer }).first().getAttribute("value");
    await organizer.locator("#sanction-player").selectOption(option);
    await organizer.getByLabel("Partidos de suspensión").fill("1");
    await organizer.getByLabel("Motivo").fill("Conducta antideportiva ficticia");
    await organizer.getByRole("button", { name: "Suspender" }).click();
    await organizer.getByText(`${demoPlayer} quedó suspendido 1 partido.`).waitFor();
    await organizer.getByText("Falta 1 de 1").waitFor();
    await withinViewport(organizer);
    await shot(organizer, "sanciones-360");

    await login(player, "jugadora.credencial@demo.silkka.test", /\/player-plus/);
    await player.getByRole("navigation", { name: "Aplicación" }).getByRole("link", { name: "Credencial" }).click();
    const qrFile = join(dir, "qr.png");
    await player.getByRole("img", { name: "Código QR de la credencial" }).screenshot({ path: qrFile });
    await openCumbresMatch(referee);
    await referee.getByRole("button", { name: "Escanear QR" }).click();
    await referee.locator(".credential-photo-input input[type=file]").setInputFiles(qrFile);
    await referee.getByText("Jugador suspendido").waitFor();
    if (await referee.getByText("Credencial válida").count()) throw new Error("Muestra palomita a un jugador suspendido.");
    await shot(referee, "registro-arbitral-suspendido-360");

    await organizer.getByRole("button", { name: `Anular sanción de ${demoPlayer}` }).click();
    await organizer.getByRole("button", { name: "Sí, anular" }).click();
    await organizer.getByText(`Sanción anulada para ${demoPlayer}.`).waitFor();
    await organizer.getByText("Nadie suspendido").waitFor();
  } finally {
    await Promise.all([organizer.close(), player.close(), referee.close()]);
    rmSync(dir, { recursive: true, force: true });
  }
});

await step("Partidos: el organizador suspende y reprograma un partido sin choques", async () => {
  const organizer = await browser.newPage({ viewport: { width: 360, height: 800 } });
  try {
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: /^Partidos/ }).click();
    await organizer.getByRole("heading", { name: "Partidos", exact: true }).waitFor();
    await organizer.getByLabel("Buscar equipo").fill("Leones Mirador");
    const card = () => organizer.locator(".match-item").filter({ hasText: "Leones Mirador vs Atlético Río" }).last();
    await card().getByRole("button", { name: "Suspender" }).click();
    await card().getByLabel("Motivo").fill("Lluvia ficticia");
    await card().getByRole("button", { name: "Suspender partido" }).click();
    await organizer.getByText("Leones Mirador vs Atlético Río quedó suspendido.").waitFor();

    await organizer.getByRole("tab", { name: /Suspendidos/ }).click();
    await card().getByRole("button", { name: "Reprogramar" }).click();
    // El seed desplaza la temporada cada semana. Elegir un lunes posterior a la última jornada.
    const makeup = new Date(fixtureDay(100) + "T12:00:00Z");
    makeup.setUTCDate(makeup.getUTCDate() + (8 - makeup.getUTCDay()) % 7);
    await card().getByLabel("Nueva fecha y hora").fill(makeup.toISOString().slice(0, 10) + "T10:00");
    await card().getByLabel("Motivo").fill("Se repone la jornada por lluvia");
    await shot(organizer, "partidos-reprogramar-360");
    await card().getByRole("button", { name: "Guardar nueva fecha" }).click();
    await organizer.getByText(/Leones Mirador vs Atlético Río se reprogramó para/).waitFor();
    await organizer.getByRole("tab", { name: /Programados/ }).click();
    await card().getByText("Reprogramado").waitFor();
    const month = makeup.toLocaleDateString("es-MX", { month: "short", timeZone: "UTC" }).slice(0, 3);
    await card().getByText(new RegExp(makeup.getUTCDate() + " de " + month + ".*10:00", "i")).waitFor();
    await withinViewport(organizer);
    await shot(organizer, "partidos-360");
  } finally {
    await organizer.close();
  }
});

// Cliente de la API con la llave pública (la misma de la app), para jugar partidos ficticios
// como lo haría el organizador desde su panel.
async function apiAs(address) {
  const env = Object.fromEntries(readFileSync(new URL("../../apps/web/.env.local", import.meta.url), "utf8")
    .split("\n").filter((line) => line.includes("=")).map((line) => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()]));
  const { createClient } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("@supabase/supabase-js");
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: address, password: PASSWORD });
  if (error) throw error;
  return client;
}
const ok = (result) => { if (result.error) throw new Error(result.error.message); return result.data; };

await step("Jugadores en varias ligas: inscribir en otra liga, historial por torneo y goles en el portal", async () => {
  // Segunda liga ficticia de Cumbres (otra categoría) con un equipo.
  const api = await apiAs("owner.academia-cumbres@demo.silkka.test");
  const org = ok(await api.from("organizations").select("id").eq("slug", "academia-cumbres").single()).id;
  const existing = ok(await api.from("leagues").select("id").eq("organization_id", org).eq("slug", "veteranos-e2e"));
  const leagueId = existing[0]?.id;
  if (!leagueId) throw new Error("Falta la segunda liga histórica de Cumbres");
  const teams = ok(await api.from("teams").select("id").eq("league_id", leagueId));
  if (!teams.length) ok(await api.from("teams").insert({ organization_id: org, league_id: leagueId, name: "Olmo Veteranos E2E" }).select("id"));

  const organizer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const portal = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    const name = "Camila Castillo González";
    await login(organizer, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await organizer.getByRole("link", { name: "Jugadores", exact: true }).click();
    await organizer.locator(".team-card").filter({ hasText: "Atlético Centro" }).click();
    await organizer.getByRole("button", { name: `Editar a ${name}` }).click();
    await organizer.locator("summary").filter({ hasText: "Inscribir en otra liga" }).click();
    const team = organizer.locator("select[id^='register-']");
    // Solo ofrece equipos de otras ligas (en la suya ya juega).
    if (await team.locator("option").filter({ hasText: "Unión Fuentes" }).count()) throw new Error("Ofrece un equipo de la misma liga");
    await team.selectOption({ label: "Olmo Veteranos E2E" });
    await organizer.getByLabel("Número en ese equipo").fill("21");
    await withinViewport(organizer);
    await shot(organizer, "jugadores-otra-liga-390");
    await organizer.getByRole("button", { name: "Inscribir", exact: true }).click();
    await organizer.getByText(`${name} también juega ahora en Olmo Veteranos E2E (Veteranos E2E).`).waitFor();
    const row = organizer.locator(".roster-team:not(.roster-archived) .roster-list li").filter({ hasText: name }).first();
    await row.getByText("También en Olmo Veteranos E2E (Veteranos E2E)").waitFor();

    // Historial por torneo (todas sus ligas).
    await organizer.getByRole("button", { name: `Editar a ${name}` }).first().click();
    await organizer.locator("summary").filter({ hasText: "Historial por torneo" }).click();
    const history = organizer.getByRole("list", { name: `Historial de ${name} por torneo` });
    await history.getByText("Actual").first().waitFor();
    await history.scrollIntoViewIfNeeded();
    await shot(organizer, "jugadores-historial-torneos-390");

    // Portal público: tocar a un goleador muestra sus goles por torneo.
    await portal.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
    await portal.getByRole("tab", { name: "Goleadores" }).click();
    const scorer = portal.locator(".scorer-name").first();
    await scorer.click();
    await portal.getByText(/^Goles de .+ por torneo$/).waitFor();
    if (await scorer.getAttribute("aria-expanded") !== "true") throw new Error("El goleador no indica que se abrió su historial");
    await withinViewport(portal);
    await shot(portal, "portal-goles-por-torneo-390");
  } finally {
    await organizer.close();
    await portal.close();
  }
});

async function licenseFixture(api, org, competition, teams) {
  const base = { p_org: org, p_competition: competition };
  const p_category = ok(await api.rpc("draft_category", { ...base, p_name: "Libre ficticia E2E" }));
  const terms = ok(await api.rpc("tournament_terms", { p_org: org }))[0];
  ok(await api.rpc("license_category", { ...base, p_category, p_expected_cents: terms.category_price_cents }));
  ok(await api.rpc("enroll_category_teams", { ...base, p_category, p_teams: teams.map((t) => t.id) }));
}

await step("D-14 · Bandeja, rankings y cierre de torneo sin comprar cupos (390 px)", async () => {
  let page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    await page.getByText("Tu plan no tiene límite de torneos.").waitFor();
    if (await page.getByRole("button", { name: /Comprar torneo extra/ }).count()) throw new Error("Ofrece un cupo innecesario");
    await page.getByRole("link", { name: "Torneos", exact: true }).click();
    await page.getByRole("heading", { name: "Torneos", exact: true }).waitFor();
    await page.getByText("Licencia pagada").first().waitFor();
    await page.getByText("20 equipos", { exact: true }).first().waitFor();
    await withinViewport(page);
    await shot(page, "bandeja-390");
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.getByRole("link", { name: "Rankings", exact: true }).click();
    await page.waitForURL(/\/rankings$/);
    await page.locator(".rank-poster .rank-list li").nth(4).waitFor();
    await withinViewport(page);
    await shot(page, "rankings-panel-390");

    const api = await apiAs("owner.academia-cumbres@demo.silkka.test");
    const org = ok(await api.from("organizations").select("id").eq("slug", "academia-cumbres").single()).id;
    const season = ok(await api.from("seasons").select("id, league_id").eq("organization_id", org).order("created_at").limit(1).single());
    const competition = ok(await api.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season.id, name: "Copa Invierno E2E" }).select("id").single());
    const teams = ok(await api.from("teams").select("id").eq("league_id", season.league_id).eq("status", "active").limit(2));
    await licenseFixture(api, org, competition.id, teams);
    ok(await api.from("matches").insert({ organization_id: org, competition_id: competition.id, round: 1, home_team_id: teams[0].id,
      away_team_id: teams[1].id, scheduled_at: new Date(Date.now() + 7 * 86_400_000).toISOString() }).select("id"));
    await page.close();
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await login(page, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    await page.getByText("Tu plan no tiene límite de torneos.").waitFor();
    await page.getByRole("link", { name: /Copa Invierno E2E/ }).click();
    await page.getByRole("heading", { name: "Copa Invierno E2E" }).waitFor();
    await page.getByRole("button", { name: "Terminar torneo" }).click();
    await page.getByText("El partido sin jugar se cancela.", { exact: false }).waitFor();
    await shot(page, "terminar-torneo-confirmar-390");
    await page.getByRole("button", { name: "Sí, terminar torneo" }).click();
    await page.getByText("Este torneo terminó. La tabla y los resultados quedan guardados.").waitFor();
    await shot(page, "terminar-torneo-listo-390");
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.getByRole("link", { name: "Torneos", exact: true }).click();
    await page.locator("summary").filter({ hasText: "Terminados y archivados" }).click();
    await page.locator("details").getByText("Copa Invierno E2E", { exact: true }).first().waitFor();
  } finally {
    await page.close();
  }
});

await step("D-14 · Crear torneo, pagar licencia simulada e inscribir un equipo", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
  const email = "owner.academia-cumbres@demo.silkka.test";
  const api = await apiAs(email);
  const org = ok(await api.from("organizations").select("id").eq("slug", "academia-cumbres").single()).id;
  const season = ok(await api.from("seasons").select("id,league_id").eq("organization_id", org)
    .eq("status", "active").order("created_at").limit(1).single());
  const name = `Copa ficticia ${randomUUID().slice(0, 6)}`;
  let created;
  try {
    await login(page, email, /\/panel\//);
    const add = page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true });
    await add.waitFor();
    await page.locator(".bento--fixtures").nth(1).waitFor();
    for (const width of [390, 1280, 1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await withinViewport(page);
      const issue = await page.evaluate(() => {
        const cards = [...document.querySelectorAll(".org-bento-grid > .bento")];
        if (cards.some(card => getComputedStyle(card).animationName !== "none")) return "Tarjeta de vidrio animada";
        const side = document.querySelector(".app-side__scroll");
        if (innerWidth >= 1160 && (!side || getComputedStyle(side).scrollbarWidth !== "none" ||
          getComputedStyle(side).overflowY !== "auto" || side.tabIndex !== 0)) return "Desplazamiento lateral incorrecto";
        return "";
      });
      if (issue) throw new Error(issue);
    }
    await shot(page, "d13-panel-360");
    await page.setViewportSize({ width: 1440, height: 900 });
    await withinViewport(page);
    await shot(page, "d13-panel-1440");
    await page.locator(".app-side").getByRole("link", { name: "Equipos", exact: true }).click();
    await page.getByRole("button", { name: "Nuevo equipo" }).waitFor();
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.locator("#bento-results").waitFor();
    await page.setViewportSize({ width: 360, height: 900 });
    await add.click();
    await page.getByLabel("Nombre del torneo").fill(name);
    await page.getByLabel("Fecha de inicio del torneo").fill(tournamentDates.starts_on);
    await page.getByLabel("Fecha de fin del torneo").fill(tournamentDates.ends_on);
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Omitir" }).click();
    await page.locator("#tournament-league").selectOption(season.league_id);
    await page.locator("#tournament-season").selectOption(season.id);
    await withinViewport(page);
    await shot(page, "d13-crear-torneo-360");
    await page.getByRole("button", { name: "Crear torneo" }).click();
    await page.waitForURL(/\/torneos\/[a-f0-9-]{36}$/);
    created = new URL(page.url()).pathname.split("/").at(-1);
    await page.getByRole("heading", { name, exact: true }).waitFor();
    await page.getByRole("button", { name: "Nueva categoría" }).click();
    await page.getByLabel("Nombre de la categoría").fill("Libre ficticia");
    await page.getByRole("button", { name: "Crear categoría", exact: true }).click();
    await page.getByText("Licencia pendiente").waitFor();
    // D-16b: sin licencia pagada no se ofrece agregar equipos ni jugadores.
    await page.getByRole("button", { name: /Simular pago de licencia/ }).waitFor();
    if (await page.getByRole("link", { name: /^Agregar (equipos|jugadores)$/ }).count()) throw new Error("Ofrece agregar equipos o jugadores antes de pagar la licencia");
    if (await page.locator(".category-list input").count()) throw new Error("Inscripción habilitada antes de la licencia");
    await withinViewport(page);
    await shot(page, "licencia-pendiente-360");
    await page.getByRole("button", { name: "Simular pago de licencia · $2,500 MXN" }).click();
    await page.getByText("Licencia pagada").waitFor();
    await page.getByRole("link", { name: "Agregar jugadores", exact: true }).waitFor();
    await page.locator(".category-list input").first().check();
    await page.getByRole("button", { name: "Inscribir equipos (1)" }).click();
    await page.getByText("1 equipo", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("Libre ficticia", { exact: true }).waitFor();
    await page.getByText("1 equipo", { exact: true }).waitFor();
    await page.goto(`${BASE}/panel/${org}/torneos`);
    const tile = page.locator(".tournament-tile").filter({ hasText: name });
    await tile.getByText("Licencia pagada").waitFor();
    await tile.getByText("1 equipo", { exact: true }).waitFor();
    await withinViewport(page);
  } finally {
    await page.close();
    if (created) ok(await api.rpc("finish_competition", { p_competition: created }));
  }
});

await step("D-14c · Ayuda local, vigencia, alerta semanal, dos superadmins y carta imprimible", async () => {
  const owner = await browser.newPage({ viewport: { width: 360, height: 900 } });
  const first = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const second = await browser.newPage({ viewport: { width: 360, height: 900 } });
  const name = "Copa larga ficticia " + randomUUID().slice(0, 8);
  const proof = "Evidencia reservada ficticia " + randomUUID().slice(0, 8);
  try {
    await login(owner, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    const panel = owner.url();
    const trigger = owner.getByRole("button", { name: "Ayuda de Silkka" });
    const icon = trigger.locator("img");
    await trigger.waitFor();
    if (await icon.evaluate((node) => getComputedStyle(node).animationName) !== "silkka-compass") throw new Error("Falta la brújula");
    await owner.emulateMedia({ reducedMotion: "reduce" });
    if (await icon.evaluate((node) => getComputedStyle(node).animationName) !== "none") throw new Error("La brújula sigue girando");
    await trigger.click();
    const help = owner.getByRole("dialog", { name: "Ayuda de Silkka" });
    await help.getByLabel("Buscar en la ayuda").fill("¿cómo armo un torneo?");
    await help.getByRole("button", { name: "Buscar respuesta" }).click();
    await help.getByText(/El máximo es de 8 meses/).waitFor();
    await withinViewport(owner);
    await shot(owner, "d14c-ayuda-360");
    await help.getByRole("link", { name: "Armar torneo" }).click();
    await owner.getByLabel("Nombre del torneo").fill(name);
    await owner.getByLabel("Fecha de inicio del torneo").fill(tournamentDates.starts_on);
    const end = owner.getByLabel("Fecha de fin del torneo");
    if (await end.evaluate((input) => input.checkValidity())) throw new Error("Fin opcional");
    await end.fill(fixtureDay(300));
    await owner.getByText(/El torneo supera el máximo de 8 meses/).waitFor();
    await withinViewport(owner);
    await shot(owner, "d14c-aviso-360");
    await owner.getByRole("button", { name: "Continuar" }).click();
    await owner.getByRole("button", { name: "Omitir" }).click();
    await owner.getByRole("button", { name: "Crear torneo" }).click();
    await owner.waitForURL(/\/torneos\/[a-f0-9-]{36}$/);
    const tournament = owner.url();
    await owner.getByRole("heading", { name, exact: true }).waitFor();
    await login(first, "superadmin@demo.silkka.test", /\/admin$/);
    await first.goto(`${BASE}/admin/torneos`);
    const notice = first.locator(".review-entry").filter({ hasText: name });
    await notice.getByText(/Aviso 1/).waitFor();
    await notice.scrollIntoViewIfNeeded();
    await withinViewport(first);
    await shot(first, "d14c-alerta-1440");
    await notice.getByRole("button", { name: "Levantar acta" }).click();
    await first.getByLabel("Duración del torneo", { exact: true }).check();
    await first.getByLabel("Explicación para la liga").fill("El periodo registrado excede la duración permitida.");
    await first.getByLabel("Evidencia interna").fill(proof);
    await first.getByRole("button", { name: "Registrar acta" }).click();
    await first.getByText("Requiere otra persona", { exact: true }).first().waitFor();
    const own = first.locator(".review-entry").filter({ hasText: proof });
    await own.waitFor();
    if (await own.getByText("Aprobar acta").count()) throw new Error("El autor puede aprobar");
    await login(second, "aprobacion@demo.silkka.test", /\/admin$/);
    await second.goto(`${BASE}/admin/torneos`);
    const act = second.locator(".review-entry").filter({ hasText: proof });
    await act.getByText("Aprobar acta", { exact: true }).click();
    await withinViewport(second);
    await shot(second, "d14c-acta-360");
    await act.getByRole("button", { name: "Confirmar deshabilitación" }).click();
    await second.getByText(/Deshabilitación confirmada/).waitFor();
    await owner.goto(panel);
    const letter = owner.locator(".tournament-notice").filter({ hasText: name });
    await letter.locator("summary").click();
    await letter.getByText(/admin\+soporte@silkkasports.com.mx/).waitFor();
    if ((await owner.locator("body").textContent()).includes(proof)) throw new Error("Se filtró la evidencia");
    await letter.scrollIntoViewIfNeeded();
    await withinViewport(owner);
    await shot(owner, "d14c-carta-360");
    await owner.evaluate(() => { window.print = () => { document.body.dataset.printed = document.querySelector(".letter-print")?.textContent; }; });
    await letter.getByRole("button", { name: "Imprimir o guardar PDF" }).click();
    if (!(await owner.locator("body").getAttribute("data-printed"))?.includes(name)) throw new Error("Carta sin formato de impresión");
    await owner.goto(tournament);
    await owner.getByText("Torneo deshabilitado por Silkka", { exact: true }).waitFor();
    await owner.getByText("Sin categorías.", { exact: true }).waitFor();
    if (await owner.getByRole("button", { name: "Nueva categoría" }).count()) throw new Error("Se puede editar el torneo deshabilitado");
  } finally { await Promise.all([owner.close(), first.close(), second.close()]); }
});

await step("Temporada: tabla, liguilla con penales, final automática y campeón en el portal", async () => {
  const api = await apiAs("owner.liga-del-valle@demo.silkka.test");
  const league = ok(await api.from("leagues").select("id, slug, organization_id, organizations(slug)").eq("slug", "libre-varonil").single());
  const org = league.organization_id;
  const teams = ok(await api.from("teams").select("id, name").eq("league_id", league.id).eq("status", "active").order("name").limit(4));
  const season = ok(await api.from("seasons").insert({ organization_id: org, league_id: league.id, name: "Relámpago E2E", starts_on: "2027-08-01", ends_on: "2027-08-31" }).select("id").single());
  const competition = ok(await api.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season.id, name: "Copa Relámpago E2E", rules: { qualifiers: 4 } }).select("id").single());
  await licenseFixture(api, org, competition.id, teams);
  // Fase regular: todos contra todos; gana siempre el de menor índice (el orden de la tabla es predecible).
  let round = 0;
  for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
    const match = ok(await api.from("matches").insert({ organization_id: org, competition_id: competition.id, round: ++round,
      home_team_id: teams[i].id, away_team_id: teams[j].id, scheduled_at: new Date(Date.now() - round * 3_600_000).toISOString() }).select("id").single());
    ok(await api.rpc("submit_match_result", { p_match: match.id, p_home: 2, p_away: 0 }));
    const approved = await api.rpc("approve_match_result", { p_match: match.id });
    if (approved.error && !/pendiente de aprobación/.test(approved.error.message)) throw new Error(approved.error.message);
  }

  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    await page.getByRole("link", { name: /Copa Relámpago E2E/ }).click();
    await page.getByRole("heading", { name: "Copa Relámpago E2E" }).waitFor();
    await page.getByText(`${teams[0].name} vs ${teams[3].name}`).waitFor();
    await page.getByRole("button", { name: "Armar liguilla con 4 equipos" }).click();
    await page.getByRole("button", { name: "Sí, armar liguilla" }).click();
    await page.getByRole("heading", { name: "Liguilla" }).waitFor();
    await withinViewport(page);
    await shot(page, "temporada-liguilla-390");

    // La liguilla se arma en segundo plano: se espera a que existan las dos semifinales.
    let semis = [];
    for (let tries = 0; semis.length < 2 && tries < 40; tries++) {
      if (tries) await new Promise((resolve) => setTimeout(resolve, 250));
      semis = ok(await api.from("matches").select("id").eq("competition_id", competition.id).eq("playoff_round", 1).order("playoff_slot"));
    }
    if (semis.length < 2) throw new Error("La liguilla no creó las semifinales");
    ok(await api.rpc("submit_match_result", { p_match: semis[0].id, p_home: 1, p_away: 0 }));
    ok(await api.rpc("approve_match_result", { p_match: semis[0].id }));
    ok(await api.rpc("submit_match_result", { p_match: semis[1].id, p_home: 1, p_away: 1 }));

    // Empate de liguilla: no se aprueba sin penales.
    await page.goto(`${BASE}/panel/${org}/partidos`);
    await page.getByRole("tab", { name: /Por aprobar/ }).click();
    const tied = page.locator(".match-item").filter({ hasText: `${teams[1].name} 1 – 1 ${teams[2].name}` });
    await checkMatchGlass(tied);
    if (!(await tied.getByRole("button", { name: "Aprobar acta" }).isDisabled())) throw new Error("Se puede aprobar un empate de liguilla sin penales");
    await tied.getByLabel(`Penales ${teams[1].name}`).fill("3");
    await tied.getByLabel(`Penales ${teams[2].name}`).fill("4");
    await tied.getByRole("button", { name: "Guardar penales" }).click();
    await page.getByText(/Penales guardados/).waitFor();
    await tied.getByRole("button", { name: "Aprobar acta" }).click();
    await page.getByText(/Acta aprobada/).waitFor();

    const final = ok(await api.from("matches").select("id, home_team_id, away_team_id").eq("competition_id", competition.id).eq("playoff_round", 2).single());
    if (final.home_team_id !== teams[0].id || final.away_team_id !== teams[2].id) throw new Error("La final no se armó con los ganadores");
    ok(await api.rpc("submit_match_result", { p_match: final.id, p_home: 2, p_away: 1 }));
    ok(await api.rpc("approve_match_result", { p_match: final.id }));

    await page.goto(`${BASE}/panel/${org}/torneos/${competition.id}`);
    await page.getByText("Campeón").first().waitFor();
    await page.locator(".champion-card").getByText(teams[0].name).waitFor();
    await shot(page, "temporada-campeon-390");
    await page.goto(`${BASE}/l/${league.organizations.slug}/${league.slug}?torneo=${competition.id}`);
    await page.getByText(`Campeón del Copa Relámpago E2E: ${teams[0].name}`).waitFor();
    await page.getByRole("tab", { name: "Liguilla", selected: true }).waitFor();
    await page.getByText("1 – 1 (3-4 pen.)").waitFor();
    await withinViewport(page);
    await shot(page, "temporada-portal-liguilla-390");
  } finally {
    await page.close();
  }
});

if (process.env.CHECKIN_CAMERA === "1") {
  await step("Credenciales Cumbres: cámara simulada y lector jsQR sin señal", async () => {
    const fixtureDir = mkdtempSync(join(tmpdir(), "silkka-camera-"));
    let cameraBrowser;
    try {
      const { encode } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("uqr");
      const qr = encode("SLK1.DEMOABCDEFGHIJKLMNOPQRST", { border: 4, ecc: "M" });
      const width = 320;
      const scale = 8;
      const offset = Math.floor((width - qr.size * scale) / 2);
      const frame = Buffer.alloc(width * width * 3 / 2, 128);
      frame.fill(235, 0, width * width);
      for (let y = 0; y < qr.size * scale; y++) {
        for (let x = 0; x < qr.size * scale; x++) {
          if (qr.data[Math.floor(y / scale)][Math.floor(x / scale)]) frame[(y + offset) * width + x + offset] = 16;
        }
      }
      const file = join(fixtureDir, "credencial.y4m");
      const videoFrame = Buffer.concat([Buffer.from("FRAME\n"), frame]);
      writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${width} F10:1 Ip A1:1 C420jpeg\n`),
        ...Array.from({ length: 10 }, () => videoFrame)]));
      cameraBrowser = await chromium.launch({
        args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${file}`],
      });
      const ctx = await cameraBrowser.newContext({ permissions: ["camera"], viewport: { width: 360, height: 800 } });
      await ctx.addInitScript(() => {
        Object.defineProperty(globalThis, "BarcodeDetector", { configurable: true, value: undefined });
      });
      const page = await ctx.newPage();
      await openCumbresMatch(page);
      await ctx.setOffline(true);
      await page.getByRole("button", { name: "Escanear QR" }).click();
      await page.getByText(`Código leído para ${demoPlayer}.`).waitFor();
      await page.getByText("Compara la foto con el jugador antes de confirmar.").waitFor();
      await withinViewport(page);
      await shot(page, "registro-arbitral-qr-360");
    } finally {
      await cameraBrowser?.close();
      rmSync(fixtureDir, { recursive: true, force: true });
    }
  });
}

await step("T-37 · Editor de reglas: la liga cambia una regla, el árbitro la ve sin señal, queda en el acta y el portal la muestra", async () => {
  const owner = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const referee = await ctx.newPage();
  const custom = "Sin barridas ficticia " + randomUUID().slice(0, 6);
  const sql = (query) => execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
  const save = async () => {
    await owner.getByRole("button", { name: "Guardar cambios" }).click();
    await owner.getByText("Reglas guardadas. Aplican a los partidos que empiecen desde ahora.").waitFor();
  };
  try {
    await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    const org = new URL(owner.url()).pathname.split("/")[2];
    await owner.goto(`${BASE}/panel/${org}/reglas`);
    await owner.getByRole("heading", { name: "Reglas", exact: true }).waitFor();
    await owner.getByRole("combobox", { name: "Tiempo de juego" }).waitFor();
    for (const quit = owner.getByRole("button", { name: /^Quitar regla propia/ }); await quit.count();) await quit.first().click();
    if (await owner.getByRole("button", { name: "Guardar cambios" }).count()) await save();
    if (await owner.getByRole("button", { name: "Guardar cambios" }).count()) throw new Error("Se ofrece guardar sin cambios");
    await owner.getByRole("combobox", { name: "Cambios por equipo" }).selectOption("3");
    await owner.getByRole("button", { name: "Agregar regla" }).click();
    await owner.getByRole("textbox", { name: "Regla propia 1" }).fill(custom);
    await withinViewport(owner);
    await shot(owner, "t37-editor-390");
    // Salir con cambios pregunta; al cancelar no se pierde nada.
    owner.once("dialog", (d) => d.dismiss());
    await owner.getByRole("link", { name: "← Atrás" }).click();
    if (await owner.getByRole("textbox", { name: "Regla propia 1" }).inputValue() !== custom) throw new Error("Se perdió la regla escrita");
    await save();
    await owner.reload();
    if (await owner.getByRole("combobox", { name: "Cambios por equipo" }).inputValue() !== "3") throw new Error("No se guardó el cambio");
    await owner.setViewportSize({ width: 320, height: 700 });
    await withinViewport(owner);
    await owner.setViewportSize({ width: 390, height: 844 });

    // El árbitro la recibe, también sin señal, y empieza el partido.
    await login(referee, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    // Un partido programado cuya hora ya llegó: los de la demo los usan otros pasos.
    const match = sql(`set session_replication_role = replica; update public.matches set scheduled_at = now() - interval '1 hour' where id = (
      select m.id from public.matches m join public.referees r on r.id = m.referee_id join auth.users u on u.id = r.user_id
      where u.email = 'arbitro.liga-del-valle@demo.silkka.test' and m.status = 'scheduled' order by m.scheduled_at desc limit 1) returning id`);
    await referee.goto(`${BASE}/arbitro/partido/${match}`);
    const rules = referee.locator("details").filter({ hasText: "Reglas del partido" });
    await rules.locator("summary").click();
    await rules.getByText(custom).waitFor();
    await rules.getByText("3 cambios por equipo").waitFor();
    await withinViewport(referee);
    await shot(referee, "t37-arbitro-390");
    await ctx.setOffline(true);
    await referee.getByText("Sin conexión · se guarda en tu teléfono").waitFor();
    if (await rules.getAttribute("open") === null) await rules.locator("summary").click();
    await rules.getByText(custom).waitFor();
    await ctx.setOffline(false);
    await referee.getByRole("button", { name: "Iniciar partido" }).click();
    await referee.getByRole("button", { name: "Sí, iniciar" }).click();
    await referee.getByText("Todo guardado").waitFor({ timeout: 10_000 });

    // Cambiar la regla después no altera el partido que ya empezó.
    await owner.getByRole("button", { name: "Quitar regla propia 1" }).click();
    await owner.getByRole("combobox", { name: "Cambios por equipo" }).selectOption("all");
    await save();
    await referee.reload();
    await rules.locator("summary").click();
    await rules.getByText(custom).waitFor();
    await owner.goto(`${BASE}/partido/${match}/resumen`);
    const played = owner.locator("details").filter({ hasText: "Reglas con las que se jugó" });
    await played.locator("summary").click();
    await played.getByText(custom).waitFor();
    await played.getByText("3 cambios por equipo").waitFor();
    await withinViewport(owner);
    await shot(owner, "t37-acta-390");

    // El portal muestra las reglas vigentes, ya sin la propia.
    await owner.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
    const portal = owner.locator("details.rules-details");
    await portal.locator("summary").click();
    await portal.getByText("Sin límite").waitFor();
    if (await portal.getByText(custom).count()) throw new Error("El portal muestra una regla retirada");
    await withinViewport(owner);
    await shot(owner, "t37-portal-390");
    // El árbitro no puede editar.
    await referee.goto(`${BASE}/panel/${org}/reglas`);
    await referee.waitForTimeout(1500);
    if (await referee.getByRole("button", { name: "Agregar regla" }).count()) throw new Error("El árbitro puede editar las reglas");
  } finally {
    await owner.close();
    await ctx.close();
  }
});

await step("T-36 · Bot de ayuda: conversa, usa la regla real de la liga, oculta datos y reconoce lo que no sabe", async () => {
  const owner = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    const org = new URL(owner.url()).pathname.split("/")[2];
    const sent = [];
    await owner.getByRole("button", { name: "Ayuda de Silkka" }).click();
    const help = owner.getByRole("dialog", { name: "Ayuda de Silkka" });
    const box = help.getByRole("searchbox", { name: "Buscar en la ayuda" });
    const ask = async (text) => { await box.fill(text); await box.press("Enter"); };
    const answer = help.locator(".help-turn").last().locator(".help-answer");
    await box.waitFor();
    owner.on("request", (request) => sent.push(request.url() + (request.postData() ?? "")));

    await ask("como armo un torneo");
    await answer.getByRole("listitem").first().waitFor();
    await ask("que hay en la luna de queso zzz");
    await answer.getByText("Eso no lo sé todavía").waitFor();
    // Un dato personal no se muestra ni sale del navegador.
    await ask("mi curp es XEXX010101HNEXXXA4");
    await answer.getByText("No hace falta escribir datos personales").waitFor();
    if ((await help.innerText()).includes("XEXX010101")) throw new Error("La ayuda mostró el dato personal");
    if (sent.some((entry) => entry.includes("XEXX010101") || entry.includes("luna"))) throw new Error("La pregunta salió del navegador");
    await withinViewport(owner);

    // Responde con lo que la liga guardó, no con el valor general.
    await help.getByRole("button", { name: "Cerrar ayuda" }).click();
    await owner.goto(`${BASE}/panel/${org}/reglas`);
    const wait = owner.getByRole("combobox", { name: "Cambios por equipo" });
    await wait.waitFor();
    const before = await wait.inputValue();
    const save = async () => {
      await owner.getByRole("button", { name: "Guardar cambios" }).click();
      await owner.getByText("Reglas guardadas. Aplican a los partidos que empiecen desde ahora.").waitFor();
    };
    await wait.selectOption("4");
    await save();
    await owner.getByRole("button", { name: "Ayuda de Silkka" }).click();
    await ask("cuantos cambios puede hacer un equipo");
    const league = answer.getByRole("combobox", { name: "Liga para esta respuesta" });
    await answer.getByText(/4 cambios|De qué liga/).waitFor();
    if (await league.count()) await league.selectOption({ label: await league.locator("option", { hasText: "Libre" }).first().innerText() });
    await answer.getByText(/4 cambios/).waitFor();
    await shot(owner, "t36-bot-390");
    await owner.setViewportSize({ width: 320, height: 700 });
    await withinViewport(owner);
    await owner.setViewportSize({ width: 390, height: 844 });
    await help.getByRole("button", { name: "Cerrar ayuda" }).click();
    await wait.selectOption(before);
    await save();
  } finally { await owner.close(); }
});

await step("Resumen de partidos terminados: árbitro, organizador y portal (390 px)", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    // Árbitro: sus partidos terminados quedan en una lista aparte con su resumen.
    await login(page, "arbitro.liga-del-valle@demo.silkka.test", /\/arbitro$/);
    await page.getByRole("heading", { name: "Partidos terminados" }).waitFor();
    // El acta enviada 0-0 sin jugadas también se lista; se abre uno ya finalizado con goles.
    await page.getByRole("link", { name: /^Ver resumen: / }).filter({ hasText: "Finalizado" }).first().click();
    await page.getByRole("heading", { name: "Resumen del partido" }).waitFor();
    await page.getByRole("heading", { name: "Cómo fue el partido" }).waitFor();
    await page.getByRole("table", { name: "Totales por equipo" }).waitFor();
    if (!(await page.locator(".match-report__event").count())) throw new Error("el resumen no muestra jugadas");
    await page.getByText(/^Árbitro: /).waitFor();
    await withinViewport(page);
    await checkMatchGlass(page.locator(".match-report .stadium-board"));
    await shot(page, "resumen-partido-arbitro-390");

    // Organizador: desde Partidos → Terminados.
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await login(page, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    const org = new URL(page.url()).pathname.split("/")[2];
    await page.goto(`${BASE}/panel/${org}/partidos`);
    await page.getByRole("tab", { name: /Terminados/ }).click();
    await checkMatchGlass(page.locator(".match-item").first());
    await page.getByRole("link", { name: /^Ver resumen de / }).first().click();
    await page.getByRole("heading", { name: "Cómo fue el partido" }).waitFor();
    await page.getByText(/^Registrados · /).first().waitFor();
    await shot(page, "resumen-partido-organizador-390");

    // Portal público: resumen dentro de Resultados, sin iniciar sesión.
    const portal = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await portal.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
      await portal.getByRole("tab", { name: "Resultados" }).click();
      await checkMatchGlass(portal.locator(".match-card").first());
      const more = portal.getByRole("button", { name: /^Ver resumen/ }).first();
      await more.click();
      await portal.locator(".match-card .match-report").first().waitFor();
      await portal.getByRole("heading", { name: "Cómo fue el partido" }).first().waitFor();
      if (await portal.getByText(/^Registrados · /).count()) throw new Error("el portal no debe mostrar registrados");
      await withinViewport(portal);
      await portal.locator(".match-card .match-report").first().scrollIntoViewIfNeeded();
      await shot(portal, "resumen-partido-portal-390");
    } finally {
      await portal.close();
    }
  } finally {
    await page.close();
  }
});

await step("D-15b: Mi cuenta abre páginas propias, guarda perfil con foto y teléfono y abre la ayuda", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await login(page, "player-plus-adulto@demo.silkka.test", /\/inicio/);
    await page.goto(`${BASE}/cuenta`);
    await page.getByRole("heading", { name: "Mi cuenta", exact: true }).waitFor();
    await shot(page, "mi-cuenta-390");
    await page.getByRole("link", { name: /^Mi perfil:/ }).click();
    await page.waitForURL(/\/cuenta\/perfil$/);
    await page.getByRole("heading", { name: "Mi perfil" }).waitFor();
    await page.getByLabel("Teléfono").fill("55 0000 0000");
    await page.getByRole("button", { name: "Guardar perfil" }).click();
    await page.getByText("Perfil actualizado.").waitFor();
    const fixture = fileURLToPath(new URL("../../apps/web/public/brand/hero-cancha-960.webp", import.meta.url));
    await page.getByLabel("Agregar mi foto").setInputFiles(fixture);
    await page.getByText("Foto actualizada.").waitFor();
    await page.locator(".settings-photo img.avatar-image").waitFor();
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#account-phone")?.value === "5500000000", null, { timeout: 10000 })
      .catch(() => { throw new Error("El teléfono no quedó guardado."); });
    await withinViewport(page);
    await shot(page, "mi-perfil-390");
    await page.getByRole("button", { name: "Quitar foto" }).click();
    await page.getByText("Quitamos tu foto.").waitFor();
    await page.getByRole("link", { name: "← Atrás" }).click();
    await page.waitForURL(/\/cuenta$/);
    await page.getByRole("link", { name: "Contraseña y seguridad" }).click();
    await page.getByRole("heading", { name: "Contraseña y seguridad" }).waitFor();
    await page.getByRole("button", { name: "Cerrar sesión en todos los dispositivos" }).waitFor();
    await withinViewport(page);
    await page.goBack();
    await page.getByRole("button", { name: "Ayuda y soporte" }).click();
    await page.getByRole("dialog", { name: "Ayuda de Silkka" }).getByRole("searchbox", { name: "Buscar en la ayuda" }).waitFor();
    await shot(page, "ayuda-desde-cuenta-390");
  } finally {
    await page.close();
  }
});

await step("D-14d: el pase de Coach Pro se regala con un código de 12 números y se canjea una vez", async () => {
  const owner = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const friend = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await login(owner, "owner.liga-del-valle@demo.silkka.test", /\/panel\//);
    await owner.goto(`${BASE}/cuenta`);
    await owner.getByText("Mis códigos para regalar").click();
    const item = owner.locator(".coach-codes li[data-status='Disponible']").first();
    const code = (await item.locator("code").innerText()).replace(/\D/g, "");
    if (!/^\d{12}$/.test(code)) throw new Error(`Código inesperado: ${code}`);
    await withinViewport(owner);
    await shot(owner, "mis-codigos-390");

    await login(friend, "player-plus-adulto@demo.silkka.test", /\/inicio/);
    await friend.goto(`${BASE}/codigo`);
    await friend.getByRole("heading", { name: "Tengo un código" }).waitFor();
    const field = friend.getByLabel("Código de 12 números");
    await field.fill("000000000000" === code ? "111111111111" : "000000000000");
    await friend.getByRole("button", { name: "Canjear código" }).click();
    await friend.getByText("Ese código no existe, ya se usó o fue anulado.").waitFor();
    await field.fill(code);
    await friend.getByRole("button", { name: "Canjear código" }).click();
    await friend.getByText("Tu pase quedó guardado. Te avisamos cuando Coach Pro esté listo.").waitFor();
    await withinViewport(friend);
    await shot(friend, "canje-codigo-390");
    await field.fill(code);
    await friend.getByRole("button", { name: "Canjear código" }).click();
    await friend.getByText("Ese código no existe, ya se usó o fue anulado.").waitFor();

    await owner.reload();
    await owner.getByText("Mis códigos para regalar").click();
    await owner.locator(".coach-codes li[data-status='Canjeado']").first().waitFor();
  } finally {
    await owner.close();
    await friend.close();
  }
});

await step("T-11 · Stripe en modo de prueba: salir del pago, volver a pagar, pagar sin regresar (webhook) y pagos del superadmin", async () => {
  // Stripe simulado: la BD (Docker) consulta este servidor local y Playwright hace de la página de pago de Stripe.
  const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  const sql = (query) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
  const sessions = new Map();
  const refunds = [];
  const mock = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method === "POST" && req.url === "/v1/checkout/sessions") {
        const form = new URLSearchParams(raw);
        const id = `cs_test_${randomUUID().replace(/-/g, "")}`;
        sessions.set(id, { id, mode: "payment", amount_total: Number(form.get("line_items[0][price_data][unit_amount]")), currency: form.get("line_items[0][price_data][currency]"),
          client_reference_id: form.get("client_reference_id"), status: "open", payment_status: "unpaid", payment_intent: null, livemode: false,
          expires_at: Number(form.get("expires_at")), success: form.get("success_url"), cancel: form.get("cancel_url") });
        res.end(JSON.stringify({ ...sessions.get(id), url: `https://checkout.stripe.com/c/pay/${id}` }));
        return;
      }
      if (req.url?.startsWith("/v1/refunds?")) { res.end(JSON.stringify({ has_more: false, data: refunds.map((r, i) => ({ id: `re_${i}`, ...r })).filter((r) => req.url.endsWith(`payment_intent=${r.payment_intent}`)) })); return; }
      const closing = sessions.get(/^\/v1\/checkout\/sessions\/(cs_test_\w+)\/expire$/.exec(req.url ?? "")?.[1]);
      if (req.method === "POST" && closing?.status === "open") { closing.status = "expired"; res.end(JSON.stringify(closing)); return; }
      const session = sessions.get(/^\/v1\/checkout\/sessions\/(cs_test_\w+)$/.exec(req.url ?? "")?.[1]);
      if (req.method === "GET" && session) { res.end(JSON.stringify(session)); return; }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: "No such session" } }));
    });
  });
  await new Promise((resolve) => mock.listen(0, "0.0.0.0", resolve));
  const mockUrl = `http://${sql("select host(inet_client_addr())")}:${mock.address().port}`;
  const setVault = (name, value) => sql(`delete from vault.secrets where name = '${name}'; select vault.create_secret('${value}', '${name}');`);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let pay = false;
  let stay = false;
  // «Página de Stripe»: paga o cancela y regresa a la URL que la BD le dio a Stripe (o se queda ahí, como quien cierra la pestaña).
  await page.route("https://checkout.stripe.com/**", (route) => {
    const session = sessions.get(/cs_test_\w+/.exec(route.request().url())?.[0]);
    if (!session) return route.fulfill({ status: 404, body: "sin sesión" });
    if (pay) Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: `pi_test_${randomUUID().slice(0, 8)}` });
    if (stay) return route.fulfill({ contentType: "text/html", body: "<h1>Pago recibido (Stripe simulado)</h1>" });
    const back = (pay ? session.success : session.cancel).replace("https://silkkasports.com", BASE).replace(/^http:\/\/(localhost|127\.0\.0\.1):\d+/, BASE);
    return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back)})</script>` });
  });
  try {
    sql(`update public.platform_settings set value = '"stripe_test"' where key = 'billing.mode'`);
    setVault("stripe_secret_key", ["sk", "test", "llaveFicticiaE2E0123456789"].join("_"));
    setVault("stripe_api_url", mockUrl);
    await login(page, "owner.academia-cumbres@demo.silkka.test", /\/panel\//);
    const org = /\/panel\/([0-9a-f-]{36})/.exec(page.url())[1];
    const before = Number(sql(`select count(*) from public.credential_purchases where organization_id = '${org}'`));
    const since = sql("select now()");
    const open = async () => {
      await page.goto(`${BASE}/panel/${org}/credenciales`);
      await page.getByRole("button", { name: "Comprar más" }).click();
      await page.getByRole("button", { name: "Comprar paquete", exact: true }).click();
      await page.getByText("Pagarás con tarjeta en Stripe (modo de prueba: no se cobra dinero real)").waitFor();
    };

    await open();
    await shot(page, "t11-stripe-confirmar-390");
    await page.getByRole("button", { name: "Ir a pagar" }).click();
    await page.getByRole("heading", { name: "Saliste de la página de pago" }).waitFor();
    await withinViewport(page);
    await shot(page, "t11-stripe-cancelado-390");
    await page.getByRole("link", { name: "Volver" }).click();
    await page.waitForURL(`${BASE}/panel/${org}/credenciales`);
    if (Number(sql(`select count(*) from public.credential_purchases where organization_id = '${org}'`)) !== before) throw new Error("Se aplicó una compra cancelada");

    pay = true;
    await open();
    await page.getByRole("button", { name: "Ir a pagar" }).click();
    await page.getByRole("heading", { name: "¡Pago aplicado!" }).waitFor();
    await withinViewport(page);
    await shot(page, "t11-stripe-aplicado-390");
    await page.waitForURL(`${BASE}/panel/${org}/credenciales`);
    await page.getByText(/compradas disponibles/).waitFor();
    const bought = sql(`select provider || '|' || quantity from public.credential_purchases where organization_id = '${org}' order by created_at desc limit 1`);
    if (bought !== "stripe|25") throw new Error(`Compra inesperada: ${bought}`);
    const orders = sql(`select string_agg(status, ',' order by created_at) from public.payment_orders where organization_id = '${org}' and created_at >= '${since}'`);
    // Pagar después de cancelar reutiliza la misma orden y sesión: no quedan dos pagos abiertos.
    if (orders !== "applied") throw new Error(`Órdenes inesperadas: ${orders}`);

    // T-11b · Paga y cierra la pestaña: Stripe avisa por webhook firmado y Silkka le pide aplicar el pago.
    const WHSEC = ["whsec", "llaveFicticiaE2E0123456789"].join("_");
    setVault("stripe_webhook_secret", WHSEC);
    stay = true;
    await open();
    await page.getByRole("button", { name: "Ir a pagar" }).click();
    await page.getByRole("heading", { name: "Pago recibido (Stripe simulado)" }).waitFor();
    const order = sql(`select id from public.payment_orders where organization_id = '${org}' and status = 'pending' order by created_at desc limit 1`);
    const session = [...sessions.values()].find((x) => x.client_reference_id === order);
    if (!session.payment_intent) throw new Error("El pago simulado no tiene referencia");
    const payload = JSON.stringify({ id: `evt_${randomUUID().replace(/-/g, "")}`, object: "event", livemode: false, type: "checkout.session.completed",
      data: { object: { id: session.id, mode: "payment", status: "complete", payment_status: "paid", amount_total: session.amount_total,
        currency: "mxn", client_reference_id: order, payment_intent: session.payment_intent, livemode: false } } });
    const t = Math.floor(Date.now() / 1000);
    const signature = `t=${t},v1=${createHmac("sha256", WHSEC).update(`${t}.${payload}`).digest("hex")}`;
    sql(`select public.stripe_webhook($p$${payload}$p$, '${signature}')`);
    if (sql(`select status || '|' || paid_via from public.payment_orders where id = '${order}'`) !== "paid|webhook") throw new Error("El webhook no marcó la orden");
    await page.goto(`${BASE}/panel/${org}`);
    const banner = page.getByRole("link", { name: /Pago confirmado/ });
    await banner.waitFor();
    await withinViewport(page);
    await shot(page, "t11b-pago-por-aplicar-390");
    await banner.click();
    await page.getByRole("heading", { name: "¡Pago aplicado!" }).waitFor();
    await page.waitForURL(`${BASE}/panel/${org}/credenciales`);
    if (sql(`select status from public.payment_orders where id = '${order}'`) !== "applied") throw new Error("No se aplicó el pago del webhook");
    await page.goto(`${BASE}/panel/${org}`);
    await page.getByRole("link", { name: "Partidos" }).first().waitFor();
    if (await banner.count()) throw new Error("El aviso sigue después de aplicar");
    // Con la sesión cerrada, el enlace del pago se retoma después de entrar.
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await guest.goto(`${BASE}/pago/listo?orden=${order}`);
      await guest.locator("main").getByRole("link", { name: "Entrar", exact: true }).click();
      await guest.fill("#email", "owner.academia-cumbres@demo.silkka.test");
      await guest.fill("#password", "SilkkaDemo2026");
      await guest.locator("form").getByRole("button", { name: "Entrar", exact: true }).click();
      await guest.getByRole("heading", { name: "¡Pago aplicado!" }).waitFor();
    } finally { await guest.close(); }

    // Una orden que quedó abierta: el superadmin la revisa con Stripe y la anula.
    stay = false;
    pay = false;
    await page.goto(`${BASE}/panel/${org}/credenciales`);
    await page.getByRole("button", { name: "Comprar más" }).click();
    await page.getByLabel("Paquete").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Comprar paquete", exact: true }).click();
    await page.getByRole("button", { name: "Ir a pagar" }).click();
    await page.getByRole("heading", { name: "Saliste de la página de pago" }).waitFor();
    const admin = await browser.newPage({ viewport: { width: 1366, height: 860 } });
    try {
      await login(admin, "superadmin@demo.silkka.test", /\/admin$/);
      await admin.goto(`${BASE}/admin/pagos`);
      await admin.getByRole("heading", { name: "Pagos" }).waitFor();
      await admin.getByRole("button", { name: "Todas" }).click();
      const card = admin.getByRole("listitem").filter({ hasText: "Paquete de credenciales" }).first();
      // El comprador la acaba de consultar: cada orden se pregunta a Stripe como mucho cada 3 s.
      sql(`update public.payment_orders set checked_at = null where organization_id = '${org}' and status = 'pending'`);
      await card.getByRole("button", { name: "Revisar con Stripe" }).click();
      await admin.getByText(/Orden [0-9a-f]{8} · Estado de la orden: pendiente de pago\./).waitFor();
      await card.getByRole("button", { name: "Anular" }).click();
      await card.getByLabel("Motivo de la anulación").fill(`Prueba E2E: compra abandonada ${order.slice(0, 8)}`);
      admin.once("dialog", (dialog) => void dialog.accept());
      await card.getByRole("button", { name: "Anular orden" }).click();
      await admin.getByText("El enlace de pago quedó cerrado en Stripe.").waitFor();
      // En «Todas» la tarjeta sigue a la vista: ya anulada, sin el formulario.
      await card.getByText("Anulada", { exact: true }).waitFor();
      if (await card.getByLabel("Motivo de la anulación").count()) throw new Error("El formulario sigue después de anular");
      if ([...sessions.values()].at(-1).status !== "expired") throw new Error("La sesión siguió abierta en Stripe");
      await admin.getByRole("button", { name: "Anuladas" }).click();
      await admin.getByText(`Motivo: Prueba E2E: compra abandonada ${order.slice(0, 8)}`).waitFor();
      // Un pago que entró cuando la orden ya estaba anulada: queda por reembolsar hasta que Stripe lo confirme.
      const late = [...sessions.values()].at(-1);
      const lateRef = `pi_test_tardio${randomUUID().slice(0, 8)}`; // única: el paso se puede repetir sin reiniciar la BD
      Object.assign(late, { status: "complete", payment_status: "paid", payment_intent: lateRef });
      sql(`update public.payment_orders set checked_at = null where stripe_session_id = '${late.id}'`);
      await admin.getByRole("button", { name: "Revisar con Stripe" }).first().click();
      await admin.getByText("Falta reembolsar: Stripe aún no confirma la devolución completa.").waitFor();
      await admin.getByRole("button", { name: "Requieren atención" }).click();
      const owed = admin.getByRole("listitem").filter({ hasText: lateRef });
      await owed.getByText("Por reembolsar").waitFor();
      await shot(admin, "t11b-pagos-por-reembolsar");
      refunds.push({ payment_intent: lateRef, amount: late.amount_total, status: "succeeded" });
      sql(`update public.payment_orders set checked_at = null where stripe_session_id = '${late.id}'`);
      await owed.getByRole("button", { name: "Revisar con Stripe" }).click();
      await admin.getByText("Stripe confirmó el reembolso completo.").waitFor();
      await owed.waitFor({ state: "detached" });
      await admin.getByRole("button", { name: "Anuladas" }).click();
      await admin.getByText("Reembolsada", { exact: true }).first().waitFor();
      await shot(admin, "t11b-pagos-superadmin");
      await admin.setViewportSize({ width: 390, height: 844 });
      await admin.reload();
      // El menú deslizable abre con la sección actual a la vista.
      const current = admin.locator(".admin-nav__link.active");
      await current.waitFor();
      const box = await current.boundingBox();
      if (box.x < 0 || box.x + box.width > 390) throw new Error("«Pagos» quedó fuera de la vista en el menú");
      await withinViewport(admin);
      await admin.getByRole("button", { name: "Anuladas" }).click();
      await admin.getByText("Reembolsada", { exact: true }).first().waitFor();
      await shot(admin, "t11b-pagos-superadmin-390");
      // T-11c · Se reembolsa en Stripe algo que ya se entregó: llega el aviso, la revisión automática lo registra y el superadmin decide.
      await admin.setViewportSize({ width: 1366, height: 860 });
      const delivered = [...sessions.values()].find((x) => x.status === "complete" && x.payment_intent !== lateRef);
      const pack = sql(`select result_id from public.payment_orders where stripe_session_id = '${delivered.id}'`);
      refunds.push({ payment_intent: delivered.payment_intent, amount: delivered.amount_total, status: "succeeded" });
      const notice = JSON.stringify({ id: `evt_${randomUUID().replace(/-/g, "")}`, object: "event", livemode: false, type: "charge.refunded",
        data: { object: { payment_intent: delivered.payment_intent } } });
      const at = Math.floor(Date.now() / 1000);
      sql(`select public.stripe_webhook($p$${notice}$p$, 't=${at},v1=${createHmac("sha256", WHSEC).update(`${at}.${notice}`).digest("hex")}')`);
      // Asíncrono: el Stripe simulado responde desde este mismo proceso.
      await promisify(execFile)("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-c", "call app.reconcile_payments()"]);
      await admin.reload();
      const refunded = admin.getByRole("listitem").filter({ hasText: delivered.payment_intent });
      await refunded.getByText(/de una compra que ya se entregó/).waitFor();
      await shot(admin, "t11c-reembolso-entregada");
      await admin.setViewportSize({ width: 390, height: 844 });
      await withinViewport(admin);
      await shot(admin, "t11c-reembolso-entregada-390");
      await refunded.getByRole("button", { name: "Retirar lo comprado" }).click();
      await refunded.getByLabel("Motivo para retirar la compra").fill("Prueba E2E: reembolso completo sin uso");
      admin.once("dialog", (dialog) => void dialog.accept());
      await refunded.getByRole("button", { name: "Retirar compra" }).click();
      await admin.getByText(/Compra retirada\./).first().waitFor();
      await refunded.waitFor({ state: "detached" });
      if (sql(`select status from public.credential_purchases where id = '${pack}'`) !== "cancelled") throw new Error("Las credenciales siguen activas");
      await admin.getByRole("button", { name: "Aplicadas" }).click();
      await refunded.getByText(/Motivo: Prueba E2E: reembolso completo sin uso/).waitFor();
    } finally { await admin.close(); }
    if (sql(`select count(*) from public.payment_orders where organization_id = '${org}' and status = 'void' and created_at >= '${since}'`) !== "1") throw new Error("No quedó anulada");
  } finally {
    sql(`update public.platform_settings set value = '"simulated"' where key = 'billing.mode';`
      + " delete from vault.secrets where name in ('stripe_secret_key', 'stripe_api_url', 'stripe_webhook_secret');");
    await page.close();
    await new Promise((resolve) => mock.close(resolve));
  }
});

await step("L8 · Link de prueba gratis: se crea, se usa una sola vez, avisa los días y vence en solo lectura (390 px)", async () => {
  const sql = (query) => execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
  const size = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
  const admin = await browser.newPage(size);
  const league = await browser.newContext(size);
  const late = await browser.newPage(size);
  const page = await league.newPage();
  const photo = async (target, name) => {
    await target.waitForFunction(() => { const splash = document.getElementById("splash"); return !splash || getComputedStyle(splash).visibility === "hidden"; });
    await shot(target, name);
  };
  const tag = randomUUID().slice(0, 8);
  const address = `prueba.e2e.${tag}@demo.silkka.test`;
  admin.on("dialog", (dialog) => void dialog.accept());
  sql(`update public.platform_settings set value = '"invite"' where key = 'billing.mode'`);
  try {
    await login(admin, "superadmin@demo.silkka.test", /\/admin$/);
    await admin.goto(`${BASE}/admin/clientes`);
    await admin.getByLabel("¿Para quién es?").fill(`Liga ficticia ${tag}`);
    if (await admin.getByLabel("Días de prueba").inputValue() !== "30" || await admin.locator("#prueba-credentials").inputValue() !== "200") throw new Error("Lo normal es 30 días y 200 credenciales");
    await admin.getByRole("button", { name: "Crear link" }).click();
    const input = admin.locator("#prueba-link");
    await input.waitFor();
    const link = await input.inputValue();
    if (!/\/prueba#t=[a-f0-9]{64}$/.test(link)) throw new Error("El link no trae su clave en el fragmento");
    await withinViewport(admin);
    await input.scrollIntoViewIfNeeded();
    await photo(admin, "l8-crear-link");

    // Dos personas abren el mismo link; la primera que lo usa se lo queda.
    await late.goto(link);
    await late.getByRole("heading", { name: "Prueba Silkka gratis 30 días" }).waitFor();
    await page.goto(link);
    await page.getByRole("heading", { name: "Prueba Silkka gratis 30 días" }).waitFor();
    await withinViewport(page);
    await photo(page, "l8-link");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Organizador ficticio L8");
    await page.getByLabel("Correo electrónico").fill(address);
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("checkbox", { name: /Acepto el Aviso de privacidad/ }).check();
    await page.getByRole("checkbox", { name: /Acepto los Términos para organizadores/ }).check();
    await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await page.getByRole("heading", { name: "Revisa tu correo para confirmar tu cuenta" }).waitFor();
    await page.goto(await authMailLink(address, "signup"));
    await page.getByRole("button", { name: "Usar mi link" }).waitFor();
    await withinViewport(page);
    await photo(page, "l8-usar");
    await page.getByRole("button", { name: "Usar mi link" }).click();
    await page.getByText(/Prueba gratis de 30 días/).waitFor();
    await late.reload();
    await late.getByRole("heading", { name: "Este link ya se usó" }).waitFor();
    await withinViewport(late);
    await photo(late, "l8-ya-usado");

    await page.getByLabel("Nombre de la organización").fill(`Organización ficticia ${tag}`);
    await page.locator(".signup-form button[type=submit]").click();
    await page.getByRole("heading", { name: "Bienvenido a Silkka Sports" }).waitFor();
    for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await page.getByRole("button", { name: "Configurar mi liga" }).click();
    await page.getByLabel("Nombre completo").fill("Organizador ficticio L8");
    await page.getByLabel("Teléfono").fill("5512345678");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByLabel("Nombre de la liga").fill(`Liga ficticia ${tag}`);
    await page.getByLabel("Ciudad").fill("Ciudad ficticia");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("Sáb", { exact: true }).click();
    await page.getByLabel("Sede o canchas").fill("Sede ficticia");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByText("Tus categorías ya están incluidas").waitFor();
    await page.locator(".signup-form button[type=submit]").click();
    await page.getByRole("heading", { name: "Todo listo" }).waitFor();
    await page.getByText("te quedan 30 días").waitFor();
    await page.locator(".signup-form button[type=submit]").click();
    await page.getByRole("button", { name: "Entrar al panel" }).click();
    await page.waitForURL(/\/panel\/[0-9a-f-]{36}$/);
    await page.getByText("te quedan 30 días").waitFor();
    await withinViewport(page);
    await photo(page, "l8-panel");
    const org = page.url().split("/").pop();
    // El mismo link ya no le sirve ni a quien lo usó.
    await page.goto(link);
    await page.getByRole("heading", { name: "Este link ya se usó" }).waitFor();

    // Vence: la liga lo ve todo, sin poder cambiarlo. El superadmin la deja activa cuando paga.
    sql(`update public.subscriptions set free_until = now() - interval '1 minute' where organization_id = '${org}'`);
    await page.goto(`${BASE}/panel/${org}`);
    await page.getByText(/Tu prueba gratis terminó/).waitFor();
    if (await page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true }).count()) throw new Error("La prueba terminada todavía deja armar torneos");
    await withinViewport(page);
    await photo(page, "l8-vencida");
    await admin.goto(`${BASE}/admin/clientes/${org}`);
    await admin.getByText("Prueba terminada").first().waitFor();
    await admin.getByLabel("Motivo").first().fill("Pidió unos días más");
    await admin.getByRole("button", { name: "Alargar prueba" }).click();
    await admin.getByText("Le quedan 15 días.").waitFor();
    await admin.locator("#trial-note").scrollIntoViewIfNeeded();
    await withinViewport(admin);
    await photo(admin, "l8-alargar");
    await admin.locator("#trial-note").fill("Pagó por transferencia");
    await admin.getByRole("button", { name: "Ya pagó: dejar activa" }).click();
    await admin.locator("#trial-note").waitFor({ state: "detached" });
    await page.reload();
    await page.getByRole("main").getByRole("link", { name: "Armar torneo", exact: true }).waitFor();
    if (await page.getByText(/prueba gratis/i).count()) throw new Error("La liga pagada sigue viendo el aviso de prueba");
  } finally {
    sql(`update public.platform_settings set value = '"simulated"' where key = 'billing.mode'`);
    await admin.close(); await late.close(); await league.close();
  }
});

await browser.close();
for (const r of results) console.log(r.join("  "));
const failed = results.filter((r) => r[0] === "✘").length;
console.log(`\n${results.length - failed}/${results.length} pasos OK`);
process.exit(failed ? 1 : 0);
