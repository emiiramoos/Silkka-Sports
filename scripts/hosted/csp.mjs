// Política de seguridad de contenido (CSP) para el sitio publicado.
// Se calcula a partir del build: el hash del script en línea de index.html y el
// origen de Supabase que quedó incrustado en el bundle (VITE_SUPABASE_URL).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function buildCsp(dist) {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, body]) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`);
  const bundle = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(join(dist, "assets", f), "utf8")).join("\n");
  const supabase = [...new Set(bundle.match(/https:\/\/[a-z0-9]+\.supabase\.co/g) ?? [])];
  if (!supabase.length) throw new Error("No se encontró el origen de Supabase en el build");
  const ws = supabase.map((origin) => origin.replace("https://", "wss://"));
  // Anti-bots (Turnstile): solo si el build trae la llave del sitio y, con ella, el script de Cloudflare.
  const turnstile = bundle.includes("challenges.cloudflare.com/turnstile") ? " https://challenges.cloudflare.com" : "";
  return [
    "default-src 'self'",
    `script-src 'self' ${inline.join(" ")}${turnstile}`.trim(),
    // React aplica estilos en línea (style={...}); no ejecutan código.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase.join(" ")}`,
    "font-src 'self' data:",
    `connect-src 'self' ${supabase.join(" ")} ${ws.join(" ")}${turnstile}`,
    `frame-src 'self'${turnstile}`,
    `media-src 'self' blob: ${supabase.join(" ")}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}
