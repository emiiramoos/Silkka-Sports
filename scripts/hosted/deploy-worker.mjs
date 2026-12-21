#!/usr/bin/env node
// Publica la versión de PRUEBAS (apps/web/dist-hosted) como un Cloudflare Worker gratuito.
// Los archivos estáticos van incrustados como módulos del Worker, así que la subida usa solo
// la API de scripts (la llave la inyecta el proxy del entorno o CLOUDFLARE_API_TOKEN).
// Uso: CLOUDFLARE_ACCOUNT_ID=... node scripts/hosted/deploy-worker.mjs [nombre]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { buildCsp } from "./csp.mjs";

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!account) throw new Error("Falta CLOUDFLARE_ACCOUNT_ID");
const name = process.argv[2] ?? "silkka-pruebas";
const token = process.env.CLOUDFLARE_API_TOKEN ?? "proxy-injected";
const dist = new URL("../../apps/web/dist-hosted/", import.meta.url).pathname;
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
// secreto del Vault. Aquí solo van la URL y la llave publicable (públicas, ya están en la app).
const envFile = readFileSync(new URL("../../apps/web/.env.hosted", import.meta.url), "utf8");
const envVar = (key) => new RegExp(`^${key}=(.+)$`, "m").exec(envFile)?.[1]?.trim();
const supabaseUrl = envVar("VITE_SUPABASE_URL");
const publishableKey = envVar("VITE_SUPABASE_ANON_KEY");
if (!supabaseUrl?.startsWith("https://") || !publishableKey?.startsWith("sb_publishable_")) {
  throw new Error("Falta la URL o la llave publicable de Supabase en apps/web/.env.hosted");
}
// Los tutoriales en video pesan demasiado para un Worker gratuito: se sirven desde el bucket
// público site-media (scripts/hosted/upload-media.mjs).
const files = walk(dist).filter((path) => !path.endsWith(".map") && !path.endsWith("_headers") && !path.endsWith("_redirects")
  && !relative(dist, path).split("\\").join("/").startsWith("videos/"));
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
const FILES = {${table.join(",\n")}};
const BASE = {
  "x-robots-tag": "noindex, nofollow",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), microphone=(), geolocation=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "cross-origin-opener-policy": "same-origin",
  "content-security-policy": ${JSON.stringify(csp)},
};
const SUPABASE_URL = ${JSON.stringify(supabaseUrl)};
const PUBLISHABLE_KEY = ${JSON.stringify(publishableKey)};
async function stripeWebhook(request) {
  const signature = request.headers.get("stripe-signature");
  const length = Number(request.headers.get("content-length") ?? "0");
  if (!signature || signature.length > 2000 || length > 262144) return new Response("Solicitud no válida", { status: 400, headers: BASE });
  const payload = await request.text();
  if (payload.length > 262144) return new Response("Solicitud no válida", { status: 400, headers: BASE });
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/stripe_webhook", {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" },
    body: JSON.stringify({ p_payload: payload, p_signature: signature }),
  });
  // 2xx: recibido. 4xx: firma o evento no válidos (Stripe no debe insistir). 5xx: reintentar.
  const status = response.ok ? 200 : response.status >= 500 ? 503 : 400;
  return new Response(response.ok ? "ok" : "rechazado", { status, headers: BASE });
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/api/stripe/webhook") return stripeWebhook(request);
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
    headers.set("cache-control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
    return new Response(request.method === "HEAD" ? null : file[0], { headers });
  },
};
`;
form.append("worker.js", new Blob([worker], { type: "application/javascript+module" }), "worker.js");
form.append("metadata", new Blob([JSON.stringify({ main_module: "worker.js", compatibility_date: "2026-11-01" })], { type: "application/json" }));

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
