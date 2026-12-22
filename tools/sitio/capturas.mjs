/**
 * Pantallas reales de la app para el sitio público (Inicio y Cómo funciona).
 * Recorre la app LOCAL con la liga ficticia del seed y guarda WebP en apps/web/public/media/panel/.
 * Vuelve a correrlo cada vez que cambie el diseño del panel. Modifica la BD local: después, `npx supabase db reset`.
 *
 *   npx supabase db reset
 *   (build servido en BASE_URL, por omisión http://127.0.0.1:4174)
 *   NODE_PATH=$(npm root -g) node tools/sitio/capturas.mjs [organizador] [arbitro] [jugador] [aficion]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4174";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(BASE)) throw new Error("Solo contra la app local");
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const OUT = new URL("../../apps/web/public/media/panel/", import.meta.url).pathname;
const only = process.argv.slice(2);
const tmp = mkdtempSync(join(tmpdir(), "panel-"));
mkdirSync(OUT, { recursive: true });
const sql = (text) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-qAtc", text], { encoding: "utf8" }).trim();

// Los datos siguen siendo los ficticios del seed: solo se quita la etiqueta (DEMO) de los nombres y se activan credenciales.
sql(`set session_replication_role = replica;
  update public.organizations set name = replace(name, ' (DEMO)', '');
  update public.venues set name = replace(name, 'Ciudad Demo ', '');
  update public.players set first_name = 'Camila', last_name = 'Ríos Vega' where first_name || ' ' || last_name ilike 'Camila Credencial%';
  update public.profiles set display_name = (array['Ana López','Mara Vega','Hugo Salas','Mateo Ruiz'])[case split_part(display_name, ' ', 1)
    when 'Propietario' then 1 when 'Coordinador' then 2 when 'Entrenador' then 3 else 4 end] where display_name ~ '^(Propietario|Coordinador|Entrenador|Árbitro) [0-9] Demo$';
  insert into public.player_credentials (organization_id, player_id, source, expires_at)
    select p.organization_id, p.id, 'included', now() + interval '180 days' from public.players p
    join public.organizations o on o.id = p.organization_id
    where (o.slug = 'liga-del-valle' or p.first_name = 'Camila' and p.last_name = 'Ríos Vega')
      and not exists (select 1 from public.player_credentials c where c.player_id = p.id);
  update public.matches set scheduled_at = now() - interval '70 minutes' where id = (select m.id from public.matches m
    join public.organizations o on o.id = m.organization_id where o.slug = 'liga-del-valle' and m.status = 'scheduled'
    and m.referee_id is not null order by m.scheduled_at limit 1);`);

// Un encabezado opaco evita que se transparente el contenido cortado al desplazar.
const sessionCss = `.help-trigger, .sk-toast, .toast { visibility: hidden !important } ::-webkit-scrollbar { display: none }
  :root[data-shell="app"] .app-header.sk-glass { background: #fff !important }`;

const PC = { width: 1440, height: 900 }, PHONE = { width: 390, height: 800 };
const browser = await chromium.launch();

async function session(email, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce", locale: "es-MX", timezoneId: "America/Mexico_City", hasTouch: viewport === PHONE });
  // El botón flotante de ayuda taparía contenido en una imagen fija.
  await context.addInitScript((css) => addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
  }), sessionCss);
  const page = await context.newPage();
  if (email) {
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill("SilkkaDemo2026");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => url.pathname !== "/entrar");
  }
  return page;
}

async function save(page, name) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const png = join(tmp, `${name}.png`);
  await page.screenshot({ path: png });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", png, "-c:v", "libwebp", "-quality", "82", join(OUT, `${name}.webp`)]);
  console.log("✓", name);
}

const jobs = {
  async organizador() {
    await Promise.all([[PC, ""], [PHONE, "-m"]].map(async ([viewport, suffix]) => {
      const page = await session("owner.liga-del-valle@demo.silkka.test", viewport);
      await page.waitForURL(/\/panel\/[a-f0-9-]{36}/);
      const panel = `${BASE}/panel/${/panel\/([a-f0-9-]{36})/.exec(page.url())[1]}`;
      const main = page.getByRole("main");
      await main.getByText("Resumen de la liga").waitFor();
      await save(page, `resumen${suffix}`);
      await page.goto(`${panel}/partidos`);
      await main.getByRole("button", { name: "Aprobar acta" }).first().waitFor();
      // Se ve la lista, no los filtros.
      await page.locator(".stage-competition").first().evaluate((el, top) => scrollTo(0, el.getBoundingClientRect().top + scrollY - top), suffix ? 90 : 150);
      await save(page, `partidos${suffix}`);
      const comp = sql(`select c.id from competitions c join organizations o on o.id = c.organization_id where o.slug = 'liga-del-valle' limit 1`);
      await page.goto(`${panel}/torneos/${comp}`);
      await main.locator("table.sk-table").first().waitFor();
      await main.locator("table.sk-table").first().evaluate((el, top) => scrollTo(0, el.getBoundingClientRect().top + scrollY - top), 175);
      await save(page, `tabla${suffix}`);
      await page.goto(`${panel}/rankings`);
      await main.locator(".rank-poster").waitFor();
      await main.locator(".rank-poster").evaluate((el, top) => scrollTo(0, el.getBoundingClientRect().top + scrollY - top), suffix ? 84 : 96);
      await save(page, `rankings${suffix}`);
      if (suffix) {
        await page.goto(`${panel}/equipo-de-trabajo`);
        await main.getByRole("heading").first().waitFor();
        await save(page, "equipo-m");
      }
    }));
  },
  async arbitro() {
    const page = await session("arbitro.liga-del-valle@demo.silkka.test", PHONE);
    await page.goto(`${BASE}/arbitro`);
    await page.locator("a.card-link").first().waitFor();
    await save(page, "arbitro-m");
    await page.locator("a.card-link").first().click();
    await page.waitForURL(/\/arbitro\/partido\//);
    await page.getByRole("button", { name: "Iniciar partido" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await page.getByRole("timer").waitFor();
    await page.locator("button[aria-label^='Gol ']").first().click();
    await page.locator("button[aria-label^='Gol ']").nth(2).click();
    await page.locator("button[aria-label^='Amarilla a ']").nth(1).click();
    await page.getByText("Todo guardado").waitFor();
    // El partido va en el minuto 23 y el aviso de «Deshacer» ya se quitó.
    sql(`set session_replication_role = replica; update public.matches set clock = jsonb_set(clock, '{first_start}', to_jsonb(to_char((now() - interval '22 minutes 40 seconds') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) where status = 'in_progress'`);
    await page.reload();
    await page.getByRole("timer").waitFor();
    await save(page, "acta-m");
  },
  async jugador() {
    const page = await session("jugadora.credencial@demo.silkka.test", PHONE);
    await page.goto(`${BASE}/mi-credencial`);
    await page.getByRole("img", { name: "Código QR de la credencial" }).waitFor();
    await save(page, "credencial-m");
  },
  async aficion() {
    const page = await session(null, PHONE);
    await page.goto(`${BASE}/l/liga-del-valle/libre-varonil`);
    const tabs = page.getByRole("tablist", { name: "Secciones de la liga" });
    await tabs.waitFor();
    for (const [tab, name] of [["Tabla", "portal-tabla-m"], ["Calendario", "portal-calendario-m"]]) {
      await tabs.getByRole("tab", { name: tab }).click();
      await tabs.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 92));
      await save(page, name);
    }
  },
};
try {
  const results = await Promise.allSettled(Object.entries(jobs).filter(([name]) => !only.length || only.includes(name)).map(([name, run]) => run().catch((e) => { throw new Error(`${name}: ${e.message.split("\n")[0]}`); })));
  for (const r of results) if (r.status === "rejected") { console.error("✗", r.reason.message); process.exitCode = 1; }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
