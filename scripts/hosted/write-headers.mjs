#!/usr/bin/env node
// Escribe <dist>/_headers para Cloudflare Pages (producción) con los mismos encabezados
// de seguridad que el Worker de pruebas. Uso: node scripts/hosted/write-headers.mjs apps/web/dist
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildCsp } from "./csp.mjs";

const dist = resolve(process.argv[2] ?? "apps/web/dist");
const headers = {
  "Content-Security-Policy": buildCsp(dist),
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
};
const body = ["/*", ...Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`),
  "/assets/*", "  Cache-Control: public, max-age=31536000, immutable", ""].join("\n");
writeFileSync(join(dist, "_headers"), body);
console.log(`_headers escrito en ${dist}`);
