#!/usr/bin/env node
// Sube los videos del sitio (apps/web/public/media/*.mp4 → sitio/) y los tutoriales
// (apps/web/public/videos/tutoriales → tutoriales/) al bucket público `site-media` del
// proyecto de PRUEBAS. La llave privilegiada se pide a la API de administración (el proxy del
// entorno inyecta el token), vive solo en memoria y nunca llega al frontend ni se imprime.
// Uso: SUPABASE_PROJECT_REF=... node scripts/hosted/upload-media.mjs [sitio|tutoriales]
import { readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";

const ref = process.env.SUPABASE_PROJECT_REF;
if (!ref) throw new Error("Falta SUPABASE_PROJECT_REF");
const token = process.env.SUPABASE_ACCESS_TOKEN ?? "proxy-injected";
const publicDir = new URL("../../apps/web/public/", import.meta.url).pathname;
const types = { ".mp4": "video/mp4", ".jpg": "image/jpeg" };
const sets = { sitio: "media", tutoriales: "videos/tutoriales" };
const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(sets);
if (wanted.some((name) => !sets[name])) throw new Error("Usa sitio o tutoriales");

const keys = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${token}` } });
if (!keys.ok) throw new Error(`No se pudieron leer las llaves (${keys.status})`);
const list = await keys.json();
const secret = (list.find((k) => k.type === "secret") ?? list.find((k) => k.name === "service_role"))?.api_key;
if (!secret) throw new Error("El proyecto no tiene llave privilegiada");
const headers = secret.startsWith("sb_secret_") ? { apikey: secret } : { apikey: secret, Authorization: `Bearer ${secret}` };

for (const set of wanted) for (const file of readdirSync(join(publicDir, sets[set])).filter((f) => types[extname(f)])) {
  const res = await fetch(`https://${ref}.supabase.co/storage/v1/object/site-media/${set}/${file}`, {
    method: "POST",
    headers: { ...headers, "content-type": types[extname(file)], "x-upsert": "true", "cache-control": "max-age=86400" },
    body: readFileSync(join(publicDir, sets[set], file)),
  });
  console.log(res.ok ? "✓" : "✗", `${set}/${file}`, res.ok ? "" : `${res.status} ${(await res.text()).slice(0, 200)}`);
  if (!res.ok) process.exitCode = 1;
}
