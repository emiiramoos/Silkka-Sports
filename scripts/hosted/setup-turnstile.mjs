#!/usr/bin/env node
// S-02 · Anti-bots gratuito (Cloudflare Turnstile) para la versión de PRUEBAS.
//
//   1. Crea (o reutiliza) el widget «silkka-pruebas» en Cloudflare y escribe su llave PÚBLICA
//      en apps/web/.env.hosted (VITE_TURNSTILE_SITE_KEY).
//   2. Con --enable además guarda la llave SECRETA en el servidor, sin imprimirla nunca:
//        * Supabase Auth (captcha nativo: registro, inicio de sesión, recuperación y reenvío).
//        * Vault de la BD (`turnstile_secret`), que usa el formulario de contacto (migración 5000).
//      Correr --enable SOLO después de publicar la web que ya muestra el widget; si no, nadie
//      podría entrar. --disable apaga ambos (vuelta atrás).
//
// Las llaves de Cloudflare y Supabase las inyecta el proxy del entorno (o CLOUDFLARE_API_TOKEN y
// SUPABASE_ACCESS_TOKEN). Uso:
//   CLOUDFLARE_ACCOUNT_ID=... SUPABASE_PROJECT_REF=... node scripts/hosted/setup-turnstile.mjs [--enable|--disable]
import { readFileSync, writeFileSync } from "node:fs";
import { proyecto } from "./entorno.mjs";

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const ref = process.env.SUPABASE_PROJECT_REF;
if (!account || !ref) throw new Error("Faltan CLOUDFLARE_ACCOUNT_ID o SUPABASE_PROJECT_REF");
const cfToken = process.env.CLOUDFLARE_API_TOKEN ?? "proxy-injected";
const sbToken = process.env.SUPABASE_ACCESS_TOKEN ?? "proxy-injected";
const mode = process.argv[2] ?? "";
if (!["", "--enable", "--disable"].includes(mode)) throw new Error(`Opción desconocida: ${mode}`);
const { worker: NAME, envFile: ENV_NAME, live } = proyecto();
const DOMAINS = [`${NAME}.emiliorp-srch-uni.workers.dev`, "silkkasports.com"];
const envFile = new URL(`../../apps/web/${ENV_NAME}`, import.meta.url);

async function cf(method, path, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/challenges/widgets${path}`, {
    method, headers: { Authorization: `Bearer ${cfToken}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!data.success) throw new Error(`Cloudflare ${method} ${path}: ${JSON.stringify(data.errors)}`);
  return data.result;
}

async function supabase(method, path, body) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    method, headers: { Authorization: `Bearer ${sbToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Supabase ${method} ${path}: HTTP ${response.status}`);
}

if (mode === "--disable") {
  await supabase("PATCH", "/config/auth", { security_captcha_enabled: false });
  await supabase("POST", "/database/query", { query: "delete from vault.secrets where name = 'turnstile_secret';" });
  console.log("Anti-bots apagado en Auth y en el contacto.");
  process.exit(0);
}

const existing = (await cf("GET", "?per_page=50")).find((w) => w.name === NAME);
const widget = existing
  ? await cf("GET", `/${existing.sitekey}`)
  : await cf("POST", "", { name: NAME, domains: DOMAINS, mode: "managed", region: "world" });
console.log(`${existing ? "Widget existente" : "Widget creado"}: ${NAME} (llave pública ${widget.sitekey})`);

const faltan = DOMAINS.filter((d) => !widget.domains?.includes(d));
if (live && faltan.length) throw new Error(`El widget no acepta ${faltan.join(", ")}. Agrégalo en Cloudflare → Turnstile.`);
// Encenderlo con una llave que la web publicada no tiene dejaría a todos sin poder entrar.
if (mode === "--enable" && !readFileSync(envFile, "utf8").includes(`VITE_TURNSTILE_SITE_KEY=${widget.sitekey}\n`)) {
  throw new Error("La web se compiló sin esta llave del anti-bots: corre este script sin opciones, compila, publica y repite con --enable");
}
const env = readFileSync(envFile, "utf8").split("\n").filter((line) => line && !line.startsWith("VITE_TURNSTILE_SITE_KEY="));
writeFileSync(envFile, [...env, `VITE_TURNSTILE_SITE_KEY=${widget.sitekey}`, ""].join("\n"));
console.log(`Llave pública escrita en apps/web/${ENV_NAME}`);

if (mode === "--enable") {
  if (!/^[A-Za-z0-9_.\-]+$/.test(widget.secret ?? "")) throw new Error("Cloudflare no devolvió una llave secreta válida");
  await supabase("PATCH", "/config/auth", {
    security_captcha_enabled: true, security_captcha_provider: "turnstile", security_captcha_secret: widget.secret,
    // Con el anti-bots puesto ya se puede abrir el registro del definitivo.
    ...(live ? { disable_signup: false } : {}),
  });
  await supabase("POST", "/database/query", { query: `
    delete from vault.secrets where name = 'turnstile_secret';
    select vault.create_secret('${widget.secret}', 'turnstile_secret', 'Turnstile: formulario de contacto (S-02)');` });
  console.log("Anti-bots encendido: Supabase Auth y formulario de contacto (llave secreta guardada solo en el servidor).");
}
