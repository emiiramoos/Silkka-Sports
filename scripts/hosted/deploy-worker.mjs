#!/usr/bin/env node
// Publica la web como un Cloudflare Worker gratuito: la de PRUEBAS (apps/web/dist-hosted) o, con
// SILKKA_ENTORNO=definitivo y visto bueno del propietario, la definitiva (apps/web/dist-definitivo).
// Los archivos estáticos van incrustados como módulos del Worker, así que la subida usa solo
// la API de scripts (la llave la inyecta el proxy del entorno o CLOUDFLARE_API_TOKEN).
// Uso: CLOUDFLARE_ACCOUNT_ID=... node scripts/hosted/deploy-worker.mjs [--abrir]
// El definitivo se publica escondido de los buscadores; --abrir lo muestra, y solo si revisar.mjs no encuentra pendientes.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { buildCsp } from "./csp.mjs";
import { entorno, proyecto, TEST_REF } from "./entorno.mjs";
import { revisar } from "./revisar.mjs";

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!account) throw new Error("Falta CLOUDFLARE_ACCOUNT_ID");
const site = entorno();
const name = site.worker;
const open = process.argv.includes("--abrir");
if (open) {
  if (!site.live) throw new Error("La versión de pruebas nunca se muestra a los buscadores");
  proyecto(); // El ensayo contra la base local no sirve para abrir.
  const missing = (await revisar()).filter((i) => !i.ok);
  if (missing.length) throw new Error(`No se abre todavía. Falta:\n${missing.map((i) => `- ${i.texto}: ${i.falta}`).join("\n")}`);
}
const token = process.env.CLOUDFLARE_API_TOKEN ?? "proxy-injected";
const dist = new URL(`../../apps/web/${site.dist}/`, import.meta.url).pathname;
const api = `https://api.cloudflare.com/client/v4/accounts/${account}/workers`;

const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".json": "application/json",
  ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".woff": "font/woff",
  ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};
const textual = new Set([".html", ".js", ".css", ".svg", ".webmanifest", ".json", ".txt"]);

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const csp = buildCsp(dist);
// Webhook de Stripe: el Worker reenvía el cuerpo tal cual y la firma a la BD, que la verifica con el
// secreto del Vault (ver stripe-webhook.mjs). Aquí solo van la URL y la llave publicable (públicas, ya están en la app).
const envFile = readFileSync(new URL(`../../apps/web/${site.envFile}`, import.meta.url), "utf8");
const envVar = (key) => new RegExp(`^${key}=(.+)$`, "m").exec(envFile)?.[1]?.trim();
const supabaseUrl = envVar("VITE_SUPABASE_URL");
const publishableKey = envVar("VITE_SUPABASE_ANON_KEY");
if (!supabaseUrl?.startsWith("https://") || !publishableKey?.startsWith("sb_publishable_")) {
  throw new Error(`Falta la URL o la llave publicable de Supabase en apps/web/${site.envFile}`);
}
// Cada sitio habla solo con su base de datos.
if (site.live === supabaseUrl.includes(TEST_REF)) throw new Error(`La web de ${site.name} apunta a la base equivocada`);
// En el definitivo, el proyecto revisado, el de la configuración y el de la web ya compilada son el mismo.
if (site.live && new URL(supabaseUrl).hostname !== `${proyecto().ref}.supabase.co`) throw new Error(`apps/web/${site.envFile} no apunta a SUPABASE_PROJECT_REF`);
const compilado = walk(join(dist, "assets")).filter((path) => path.endsWith(".js")).map((path) => readFileSync(path, "utf8")).join("");
if (!compilado.includes(supabaseUrl) || !compilado.includes(publishableKey) || (site.live && compilado.includes(TEST_REF))) {
  throw new Error(`${site.dist} se compiló con otra configuración: vuelve a compilar con --mode ${site.mode}`);
}
// Los videos (tutoriales y portadas) pesan demasiado para un Worker gratuito: se sirven desde el bucket
// público site-media (scripts/hosted/upload-media.mjs).
const files = walk(dist).filter((path) => !path.endsWith(".map") && !path.endsWith("_headers") && !path.endsWith("_redirects")
  && !path.endsWith(".mp4") && !relative(dist, path).split("\\").join("/").startsWith("videos/"));
const form = new FormData();
const imports = [];
const table = [];
files.forEach((path, index) => {
  const rel = relative(dist, path).split("\\").join("/");
  const ext = extname(rel).toLowerCase();
  const type = types[ext];
  if (!type) throw new Error(`Tipo no soportado: ${rel}`);
  const module = `site/${rel}`;
  form.append(module, new Blob([readFileSync(path)], { type: textual.has(ext) ? "text/plain" : "application/octet-stream" }), module);
  imports.push(`import f${index} from "./${module}";`);
  table.push(`${JSON.stringify("/" + rel)}: [f${index}, ${JSON.stringify(type)}]`);
});

const worker = `${imports.join("\n")}
import { stripeWebhook } from "./stripe-webhook.mjs";
const FILES = {${table.join(",\n")}};
const BASE = {
${open ? "" : '  "x-robots-tag": "noindex, nofollow",\n'}  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), microphone=(), geolocation=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "cross-origin-opener-policy": "same-origin",
  "content-security-policy": ${JSON.stringify(csp)},
};
const SUPABASE_URL = ${JSON.stringify(supabaseUrl)};
const PUBLISHABLE_KEY = ${JSON.stringify(publishableKey)};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Una sola dirección: con «www» o sin https se manda a la principal.
    const www = url.hostname.startsWith("www.");
    if (url.protocol === "http:" || www) {
      url.protocol = "https:";
      if (www) url.hostname = url.hostname.slice(4);
      return Response.redirect(url.href, 308);
    }
    if (request.method === "POST" && url.pathname === "/api/stripe/webhook") return stripeWebhook(request, { url: SUPABASE_URL, key: PUBLISHABLE_KEY, token: env.STRIPE_WORKER_TOKEN, limiter: env.STRIPE_LIMIT, headers: BASE });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Método no permitido", { status: 405, headers: BASE });
    let path = decodeURIComponent(url.pathname);
    let file = FILES[path] ?? (path.endsWith("/") ? FILES[path + "index.html"] : undefined);
    if (!file) {
      if (path.startsWith("/assets/") || /\\.[a-z0-9]+$/i.test(path)) return new Response("No encontrado", { status: 404, headers: BASE });
      path = "/index.html";
      file = FILES[path];
    }
    const headers = new Headers(BASE);
    headers.set("content-type", file[1]);
    // «no-transform»: Cloudflare no debe meter su medidor de visitas en la página (el aviso de privacidad dice que no hay analítica de terceros).
    headers.set("cache-control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache, no-transform");
    return new Response(request.method === "HEAD" ? null : file[0], { headers });
  },
};
`;
form.append("stripe-webhook.mjs", new Blob([readFileSync(new URL("./stripe-webhook.mjs", import.meta.url))], { type: "application/javascript+module" }), "stripe-webhook.mjs");
form.append("worker.js", new Blob([worker], { type: "application/javascript+module" }), "worker.js");
form.append("metadata", new Blob([JSON.stringify({
  main_module: "worker.js", compatibility_date: "2026-11-01",
  // Avisos de Stripe por dirección: 300 por minuto. El token (secreto) lo pone stripe-setup.mjs y se conserva al subir.
  bindings: [{ type: "ratelimit", name: "STRIPE_LIMIT", namespace_id: "6300", simple: { limit: 300, period: 60 } }],
  keep_bindings: ["secret_text"],
})], { type: "application/json" }));

async function call(method, path, body, json = false) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(json ? { "Content-Type": "application/json" } : {}) },
    body,
  });
  const data = await response.json();
  if (!data.success) throw new Error(`${method} ${path}: ${JSON.stringify(data.errors)}`);
  return data.result;
}

console.log(`Subiendo ${files.length} archivos…`);
await call("PUT", `/scripts/${name}`, form);
await call("POST", `/scripts/${name}/subdomain`, JSON.stringify({ enabled: true, previews_enabled: false }), true);
const { subdomain } = await call("GET", "/subdomain");
console.log(`Listo: https://${name}.${subdomain}.workers.dev`);
