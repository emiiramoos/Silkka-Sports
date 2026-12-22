#!/usr/bin/env node
// Q-02 · Prueba de carga contra la base LOCAL. Abre las pantallas reales con Chromium, anota las consultas que hacen
// y las repite con muchas personas a la vez, sin pausas (peor que el uso real). Nunca apunta a un sitio en internet.
//   BASE_URL=http://127.0.0.1:4174 NODE_PATH=$(npm root -g) node tests/load/carga.mjs [segundos por nivel]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://127.0.0.1:4174";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(base)) throw new Error("La prueba de carga solo corre en local");
const seconds = Number(process.argv[2] ?? 8);
const LEVELS = [10, 50, 100, 200];
const PASSWORD = process.env.DEMO_PASSWORD ?? "SilkkaDemo2026";

const browser = await chromium.launch();
async function record(page, path) {
  const found = [];
  const listen = (req) => { if (/\/(rest|auth)\/v1\//.test(req.url()) && !req.url().includes("/token") && req.method() !== "OPTIONS") found.push(req); };
  // Solo las que terminaron: las canceladas al cambiar de pantalla no tienen datos completos.
  page.on("requestfinished", listen);
  await page.goto(base + path, { waitUntil: "networkidle" });
  page.off("requestfinished", listen);
  if (!found.length) throw new Error(`${path} no hizo consultas`);
  // La web pudo compilarse contra internet: se detiene antes de cargar nada.
  if (found.some((r) => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(r.url()))) throw new Error("Esta web no usa la base local");
  return { path, calls: found.map((r) => ({ url: r.url(), method: r.method(), headers: Object.fromEntries(Object.entries(r.headers()).filter(([k]) => /^(apikey|authorization|accept|content-type|accept-profile|content-profile|prefer|range|range-unit)$/.test(k))), body: r.postData() ?? undefined })) };
}

const visitor = await (await browser.newContext()).newPage();
const publicScreens = [await record(visitor, "/ligas"), await record(visitor, "/l/liga-del-valle/libre-varonil")];
const organizer = await (await browser.newContext()).newPage();
await organizer.goto(`${base}/entrar`);
await organizer.getByLabel("Correo").fill(process.env.DEMO_EMAIL ?? "owner.liga-del-valle@demo.silkka.test");
await organizer.getByLabel("Contraseña").fill(PASSWORD);
await organizer.getByRole("button", { name: "Entrar" }).click();
await organizer.waitForURL((url) => !url.pathname.startsWith("/entrar"));
await organizer.goto(`${base}/panel`);
await organizer.waitForURL(/\/panel\/[0-9a-f-]{36}/);
const org = new URL(organizer.url()).pathname.split("/")[2];
const panelScreens = [];
for (const path of ["", "/torneos", "/partidos", "/jugadores"]) panelScreens.push(await record(organizer, `/panel/${org}${path}`));
await browser.close();
for (const s of [...publicScreens, ...panelScreens]) console.log(`${s.path.replace(org, "…")}: ${s.calls.length} consultas`);

async function run(screens, users) {
  const times = [], failures = new Map();
  let requests = 0;
  const end = performance.now() + seconds * 1000;
  await Promise.all(Array.from({ length: users }, async (_, i) => {
    for (let n = i; performance.now() < end; n++) {
      const start = performance.now();
      // Como un navegador: máximo 6 consultas a la vez por persona.
      const queue = [...screens[n % screens.length].calls];
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          requests++;
          const fail = (why) => failures.set(why, (failures.get(why) ?? 0) + 1);
          try {
            const res = await fetch(c.url, { method: c.method, headers: c.headers, body: c.body, signal: AbortSignal.timeout(30_000) });
            await res.arrayBuffer();
            if (!res.ok) fail(`HTTP ${res.status}`);
          } catch (error) { fail(error.cause?.code ?? error.name); }
        }
      }));
      times.push(performance.now() - start);
    }
  }));
  times.sort((a, b) => a - b);
  const p = (q) => (times[Math.min(times.length - 1, Math.floor(times.length * q))] / 1000).toFixed(2);
  const errors = [...failures.values()].reduce((a, b) => a + b, 0);
  return { personas: users, "pantallas/s": (times.length / seconds).toFixed(1), "p50 (s)": p(0.5), "p95 (s)": p(0.95), consultas: requests, errores: errors, tipo: [...failures.keys()].join(", ") };
}
for (const [name, screens] of [["Portal público", publicScreens], ["Panel del organizador", panelScreens]]) {
  const rows = [];
  for (const users of LEVELS) rows.push(await run(screens, users));
  console.log(`\n${name}`);
  console.table(rows);
}
