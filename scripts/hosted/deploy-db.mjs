#!/usr/bin/env node
// Aplica las migraciones (y, solo en PRUEBAS, el seed ficticio) a un proyecto de Supabase
// usando la Management API por HTTPS. No guarda llaves: el token lo inyecta el proxy del entorno
// o se pasa en SUPABASE_ACCESS_TOKEN. Uso:
//   SUPABASE_PROJECT_REF=xxxx node scripts/hosted/deploy-db.mjs [--seed]
// El sitio definitivo exige SILKKA_ENTORNO=definitivo y el visto bueno del propietario (entorno.mjs).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACCESO, consulta, literal, proyecto, supabase } from "./entorno.mjs";

const { ref, live } = proyecto();
if (live && process.argv.includes("--seed")) throw new Error("El sitio definitivo nunca lleva datos de demostración");
const root = new URL("../../supabase/", import.meta.url).pathname;
const query = consulta(ref);

await query(`create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
const applied = new Set((await query("select version from supabase_migrations.schema_migrations")).map((row) => row.version));

// Una base definitiva nueva nace con el registro cerrado y sin compras simuladas: así nadie se activa a media instalación.
// El registro se abre al final, con el anti-bots (setup-turnstile.mjs --enable).
if (live && !applied.size) await supabase("PATCH", `/projects/${ref}/config/auth`, { disable_signup: true });
const CERRAR = `update public.platform_settings set value = '"invite"' where key = 'billing.mode' and value = '"simulated"';`;

for (const file of readdirSync(join(root, "migrations")).filter((name) => name.endsWith(".sql")).sort()) {
  const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
  if (applied.has(version)) continue;
  const sql = readFileSync(join(root, "migrations", file), "utf8") + (live && version >= "20261231006900" ? `\n;\n${CERRAR}` : "");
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
  reauthentication: "{{ .Token }} es tu código de Silkka Sports",
  password_changed_notification: "Cambió la contraseña de tu cuenta de Silkka Sports",
};
const auth = { ...ACCESO };
for (const [kind, subject] of Object.entries(emails)) {
  auth[`mailer_subjects_${kind}`] = subject;
  auth[`mailer_templates_${kind}_content`] = readFileSync(join(root, "templates", `${kind}.html`), "utf8");
}
process.stdout.write("Reglas de acceso y correos en español… ");
try {
  await supabase("PATCH", `/projects/${ref}/config/auth`, auth);
  console.log("ok");
} catch (error) {
  console.log(`no se aplicaron (${error.message.slice(0, 300)})`);
  process.exitCode = 1;
}
