#!/usr/bin/env node
// Aplica las migraciones (y opcionalmente el seed ficticio) a un proyecto Supabase de PRUEBAS
// usando la Management API por HTTPS. No guarda llaves: el token lo inyecta el proxy del entorno
// o se pasa en SUPABASE_ACCESS_TOKEN. Uso:
//   SUPABASE_PROJECT_REF=xxxx node scripts/hosted/deploy-db.mjs [--seed]
// Nunca usar contra producción sin aprobación del propietario.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ref = process.env.SUPABASE_PROJECT_REF;
if (!ref) throw new Error("Falta SUPABASE_PROJECT_REF");
const token = process.env.SUPABASE_ACCESS_TOKEN ?? "proxy-injected";
const root = new URL("../../supabase/", import.meta.url).pathname;

export async function query(sql) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query: sql }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 2000)}`);
  return text ? JSON.parse(text) : [];
}

const literal = (value) => `'${value.replaceAll("'", "''")}'`;

await query(`create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
const applied = new Set((await query("select version from supabase_migrations.schema_migrations")).map((row) => row.version));

for (const file of readdirSync(join(root, "migrations")).filter((name) => name.endsWith(".sql")).sort()) {
  const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
  if (applied.has(version)) continue;
  const sql = readFileSync(join(root, "migrations", file), "utf8");
  process.stdout.write(`Migración ${file}… `);
  await query(`begin;\n${sql}\n;\ninsert into supabase_migrations.schema_migrations (version, name, statements) values (${literal(version)}, ${literal(rest.join("_"))}, array[]::text[]);\ncommit;`);
  console.log("ok");
}

if (process.argv.includes("--seed")) {
  const seed = readFileSync(join(root, "seed", "seed.sql"), "utf8");
  process.stdout.write("Seed ficticio… ");
  await query(`begin;\n${seed}\n;\ncommit;`);
  console.log("ok");
}

// Correos de autenticación en español (mismas plantillas que supabase/config.jsonc).
const emails = {
  confirmation: "Confirma tu correo en Silkka Sports",
  recovery: "Restablece tu contraseña de Silkka Sports",
  invite: "Te invitaron a Silkka Sports",
  magic_link: "Tu enlace para entrar a Silkka Sports",
  email_change: "Confirma tu nuevo correo en Silkka Sports",
};
const auth = {};
for (const [kind, subject] of Object.entries(emails)) {
  auth[`mailer_subjects_${kind}`] = subject;
  auth[`mailer_templates_${kind}_content`] = readFileSync(join(root, "templates", `${kind}.html`), "utf8");
}
process.stdout.write("Correos de autenticación en español… ");
const patched = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify(auth),
});
console.log(patched.ok ? "ok" : `no se aplicaron (HTTP ${patched.status}: ${(await patched.text()).slice(0, 300)})`);
