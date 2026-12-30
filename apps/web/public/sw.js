/*
 * Service worker de Silkka Sports (v0).
 * Estrategia controlada:
 *  - App shell (navegación): network-first con respaldo en caché → funciona sin red.
 *  - Recursos estáticos con hash (/assets/*): cache-first (inmutables).
 *  - API de Supabase: NUNCA se cachea aquí (datos privados y frescos). El panel
 *    arbitral usa su propia cola offline (IndexedDB/localStorage) e idempotencia.
 */
const VERSION = "silkka-v0.1.0";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icon.svg", "/brand/silkka-icon.svg"];
const save = (req, res) => { if (res.ok) { const copy = res.clone(); void caches.open(VERSION).then((c) => c.put(req, copy)); } return res; };

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  // Lo que se bajó antes de activarse: sin esto, la app instalada no abría sin señal hasta la segunda visita.
  const saved = event.data?.assets;
  if (!Array.isArray(saved)) return;
  event.waitUntil(caches.open(VERSION).then((c) => Promise.all(saved.map(async (item) => {
    const url = new URL(item, self.location.origin);
    if (url.origin !== self.location.origin || !url.pathname.startsWith("/assets/") || await c.match(url, { ignoreVary: true })) return;
    const res = await fetch(url).catch(() => null);
    if (res?.ok) await c.put(url, res);
  }))));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // no tocar API externa

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => save("/index.html", res))
        .catch(() => caches.match("/index.html", { ignoreVary: true })),
    );
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      // El nombre ya cambia con el contenido: las cabeceras de la petición no importan (ignoreVary).
      caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => save(req, res))),
    );
    return;
  }
  // Iconos y manifiesto: siempre los de la red; la copia solo cubre la falta de señal.
  if (SHELL.includes(url.pathname)) {
    event.respondWith(fetch(req).catch(async () => (await caches.match(url.pathname, { ignoreVary: true })) ?? Response.error()));
  }
});
