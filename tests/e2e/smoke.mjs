/**
 * Prueba E2E de humo (navegador real) contra la app + Supabase LOCAL.
 *   1) pnpm db:start && pnpm db:reset
 *   2) pnpm --filter @silkka/web build && pnpm --filter @silkka/web preview --port 4173
 *   3) node tests/e2e/smoke.mjs   (BASE_URL y SHOTS_DIR opcionales)
 * Cubre: landing con planes reales, portal público con tabla calculada,
 * panel arbitral con captura OFFLINE y resincronización idempotente,
 * panel del organizador y superadmin. Móvil y escritorio.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
// Resuelve playwright del proyecto o, si no está, el preinstalado (NODE_PATH).
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const SHOTS = process.env.SHOTS_DIR;
const PASSWORD = "SilkkaDemo2026";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push(["✔", name]);
  } catch (e) {
    results.push(["✘", name, e.message.split("\n")[0]]);
  }
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

async function login(page, email) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/panel/);
}

const browser = await chromium.launch();

// ---------- Escritorio ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await step("landing muestra los 3 planes desde la BD", async () => {
    await page.goto(BASE);
    await page.getByRole("heading", { name: "Organizador", exact: true }).waitFor();
    for (const p of ["Profesional", "Empresarial"]) await page.getByRole("heading", { name: p, exact: true }).waitFor();
    if (!(await page.getByText("$2,499", { exact: true }).count())) throw new Error("precio no visible");
    await shot(page, "01-landing");
  });

  await step("directorio y portal público con tabla calculada", async () => {
    await page.goto(`${BASE}/ligas`);
    await page.getByRole("link", { name: "Libre Varonil F7" }).click();
    await page.getByRole("table", { name: "Tabla de posiciones" }).waitFor();
    const rows = await page.locator("table tbody tr").count();
    if (rows !== 20) throw new Error(`esperaba 20 equipos, hay ${rows}`);
    await page.locator("text=¡Arranca la Temporada 2027-I!").waitFor();
    await shot(page, "02-portal-tabla");
    await page.getByRole("tab", { name: "Goleadores" }).click();
    await page.getByRole("table", { name: "Tabla de goleadores" }).waitFor();
    await shot(page, "03-portal-goleadores");
  });

  await step("organizador ve su panel con límites del plan y finanzas", async () => {
    await login(page, "owner.liga-del-valle@demo.silkka.test");
    await page.getByRole("heading", { name: "Liga del Valle (DEMO)" }).waitFor();
    await page.getByText("de 400 en tu plan").waitFor();
    await page.getByText("Por cobrar (adeudos)").waitFor();
    await shot(page, "04-panel-organizador");
    await page.getByRole("button", { name: "Salir" }).click();
  });

  await step("superadmin ve métricas de negocio", async () => {
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("Correo electrónico").fill("superadmin@demo.silkka.test");
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/panel/);
    await page.goto(`${BASE}/admin`);
    await page.getByRole("heading", { name: "Negocio" }).waitFor();
    await page.locator(".kpi", { hasText: "MRR" }).first().waitFor();
    await shot(page, "05-superadmin");
  });

  await step("sin errores de JavaScript en escritorio", async () => {
    if (errors.length) throw new Error(errors.join(" | "));
  });
  await ctx.close();
}

// ---------- Móvil: árbitro con captura offline ----------
{
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await ctx.newPage();
  await step("árbitro: captura sin conexión y resincroniza sin duplicar", async () => {
    await login(page, "arbitro.liga-del-valle@demo.silkka.test");
    await page.goto(`${BASE}/arbitro`);
    await page.locator("a.card-link").first().click();
    await page.getByText("En línea").waitFor();
    const scoreEl = page.locator(".sk-score__value");
    const before = (await scoreEl.textContent()).trim();

    await ctx.setOffline(true);
    await page.getByText("Sin conexión").waitFor();
    await page.locator("button[aria-label^='⚽ Gol']").first().click();
    await page.getByText("1 evento(s) pendientes de sincronizar.").waitFor();
    await shot(page, "06-arbitro-offline");

    await ctx.setOffline(false);
    await page.getByText(/evento\(s\) sincronizado/).waitFor({ timeout: 10_000 });
    const [h, a] = before.split("–").map((x) => Number(x.trim()));
    const after = (await scoreEl.textContent()).trim();
    if (after !== `${h + 1} – ${a}`) throw new Error(`marcador ${before} → ${after}`);
    // Recarga: el gol sincronizado se mantiene una sola vez.
    await page.reload();
    await page.getByText("En línea").waitFor();
    const reloaded = (await scoreEl.textContent()).trim();
    if (reloaded !== after) throw new Error(`tras recargar ${reloaded} ≠ ${after}`);
    await shot(page, "07-arbitro-sincronizado");
  });
  await ctx.close();
}

await browser.close();
for (const r of results) console.log(r.join("  "));
const failed = results.filter((r) => r[0] === "✘").length;
console.log(`\n${results.length - failed}/${results.length} pasos OK`);
process.exit(failed ? 1 : 0);
