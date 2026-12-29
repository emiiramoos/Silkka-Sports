#!/usr/bin/env node
// Lista de salida del sitio definitivo. Solo lee: dice qué está listo y qué falta, sin imprimir secretos.
//   SILKKA_ENTORNO=definitivo SILKKA_APROBADO=si SUPABASE_PROJECT_REF=... node scripts/hosted/revisar.mjs
//   SUPABASE_PROJECT_REF=local node scripts/hosted/revisar.mjs      (ensayo contra la base local)
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { consulta, proyecto, supabase } from "./entorno.mjs";

const STATE = `select jsonb_build_object(
  'migrations', (select jsonb_agg(version) from supabase_migrations.schema_migrations),
  'demo', (select count(*) from auth.users where email like '%.test' or email like '%@example.%'),
  'orgs_demo', (select count(*) from public.organizations where slug in ('liga-del-valle', 'academia-cumbres', 'complejo-alameda')),
  'mode', app.billing_mode(),
  'admins', (select count(*) from public.platform_admins a join auth.users u on u.id = a.user_id where u.email_confirmed_at is not null),
  'secrets', (select coalesce(jsonb_agg(name), '[]') from vault.secrets),
  'enforced', app.security_enforced(),
  'site', app.site_url(),
  'player_plus', exists(select from public.benefit_programs where id = 'player_plus' and is_active),
  'price', (select category_price_cents from public.plans where id = 'silkka_pro' and is_active and is_public),
  'legal_old', (select count(*) from public.legal_documents d where published_at <= now() and (legal_review_pending or body ~* 'simulad')
      and version = (select max(version) from public.legal_documents x where x.kind = d.kind and x.published_at <= now())),
  'no_rls', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity),
  'anon_write', (select count(*) from information_schema.role_table_grants where grantee in ('anon','PUBLIC') and table_schema in ('public','app')
      and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')),
  'jobs', (select count(*) from cron.job where active and jobname in ('silkka-pagos', 'silkka-limpieza', 'silkka-vigilancia')),
  'jobs_failed', (select count(*) from cron.job_run_details d join cron.job j using (jobid) where j.jobname like 'silkka-%' and d.status = 'failed' and d.start_time > now() - interval '1 day')
) as estado`;

/** Devuelve [{ ok, texto, falta }]. `falta`: qué hacer cuando no está listo. */
export function evaluar(e, { auth, backups, migraciones, sitio } = {}) {
  const items = [];
  const check = (ok, texto, falta) => items.push({ ok: Boolean(ok), texto, falta });
  const pending = (migraciones ?? []).filter((v) => !(e.migrations ?? []).includes(v));
  check(!pending.length, "La base de datos tiene todas las actualizaciones", `Faltan ${pending.length}`);
  check(e.demo === 0 && e.orgs_demo === 0, "No hay cuentas ni ligas de demostración", `Hay ${e.demo} cuentas y ${e.orgs_demo} ligas ficticias`);
  check(e.mode === "invite", "Compras en línea cerradas: solo ligas invitadas", `El modo es «${e.mode}»`);
  check(e.admins > 0, "Hay al menos un superadmin con correo confirmado", "Crear la cuenta y correr instalar.mjs --superadmin");
  for (const [name, texto] of [["resend_api_key", "Llave de correos guardada"], ["turnstile_secret", "Anti-bots en el formulario de contacto"], ["site_url", "Dirección del sitio configurada"]]) {
    check(e.secrets.includes(name), texto, `Falta «${name}» en Supabase Vault`);
  }
  check(e.enforced, "Candados de seguridad encendidos", "Correr instalar.mjs");
  check(!e.secrets.some((s) => s.startsWith("stripe_secret")), "Sin llaves de cobro (primera etapa)", "Quitar la llave de Stripe");
  if (sitio) check(e.site === sitio, `Los correos enlazan a ${sitio}`, `Hoy enlazan a ${e.site}`);
  check(!e.player_plus, "Player Plus apagado (próximamente)", "Apagar el programa en Beneficios");
  check(e.price > 0, "Silkka Pro a la venta con precio", "Revisar Planes");
  check(e.legal_old === 0, "Textos legales vigentes sin «simulado» ni borradores", `${e.legal_old} por actualizar`);
  check(e.no_rls === 0 && e.anon_write === 0, "Permisos de la base de datos cerrados", "Revisar RLS y permisos");
  check(e.jobs >= 3 && e.jobs_failed === 0, "Tareas automáticas trabajando", `${e.jobs} activas, ${e.jobs_failed} fallas en un día`);
  if (auth) {
    check(!auth.mailer_autoconfirm, "Se exige confirmar el correo", "Apagar la confirmación automática");
    check(auth.security_captcha_enabled, "Anti-bots en registro e inicio de sesión", "setup-turnstile.mjs --enable");
    check(auth.smtp_host, "Los correos de acceso salen por Resend", "Configurar SMTP");
    check(!sitio || auth.site_url === sitio, "Los correos de acceso regresan al sitio", `Hoy regresan a ${auth.site_url}`);
    check(auth.security_update_password_require_reauthentication && auth.password_required_characters, "Contraseñas con letras y números, y código para cambiarlas", "deploy-db.mjs");
    check(auth.password_min_length >= 10, "Contraseñas de 10 letras o más", `Hoy piden ${auth.password_min_length}`);
    check(auth.password_hibp_enabled, "Se rechazan contraseñas filtradas en internet", "instalar.mjs");
  }
  if (auth) {
    check(!auth.disable_signup, "Registro abierto", "setup-turnstile.mjs --enable");
    check(/confirma tu correo/i.test(auth.mailer_subjects_confirmation ?? "") && /silkka/i.test(auth.mailer_templates_confirmation_content ?? ""),
      "Correos de acceso en español", "Repetir deploy-db.mjs");
  }
  const reciente = backups?.backups?.some((b) => Date.now() - Date.parse(b.inserted_at) < 2 * 86400000 && (b.status ?? "COMPLETED") === "COMPLETED");
  if (backups) check(backups.pitr_enabled || reciente, "Respaldos diarios de Supabase funcionando", "Requiere Supabase Pro (decisión del propietario)");
  return items;
}

export async function revisar() {
  const migraciones = readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).map((f) => f.split("_")[0]);
  if (process.env.SUPABASE_PROJECT_REF === "local") {
    const out = execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-qAtc", STATE], { encoding: "utf8" });
    return evaluar(JSON.parse(out), { migraciones });
  }
  const { ref } = proyecto();
  if (!/^https:\/\/[a-z0-9.-]+$/.test(process.env.SITE_URL ?? "")) throw new Error("Falta SITE_URL (https://… sin diagonal al final)");
  const [[row], auth, backups] = await Promise.all([
    consulta(ref)(STATE), supabase("GET", `/projects/${ref}/config/auth`), supabase("GET", `/projects/${ref}/database/backups`),
  ]);
  return evaluar(row.estado, { auth, backups, migraciones, sitio: process.env.SITE_URL });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const items = await revisar();
  for (const i of items) console.log(i.ok ? `✅ ${i.texto}` : `⛔ ${i.texto} → ${i.falta}`);
  const missing = items.filter((i) => !i.ok).length;
  console.log(missing ? `\nFaltan ${missing} de ${items.length}.` : `\nTodo listo (${items.length}). Aparte, y fuera de este script: la revisión del abogado.`);
  process.exitCode = missing ? 1 : 0;
}
