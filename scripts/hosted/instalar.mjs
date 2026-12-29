#!/usr/bin/env node
// Prepara la base del sitio DEFINITIVO después de deploy-db.mjs (nunca carga cuentas de demostración):
// compras cerradas, Player Plus apagado, dirección del sitio y reglas de acceso. Se puede repetir.
//   SILKKA_ENTORNO=definitivo SILKKA_APROBADO=si SUPABASE_PROJECT_REF=... SITE_URL=https://... node scripts/hosted/instalar.mjs
//   … instalar.mjs --correos                     (el propietario ya pegó resend_api_key en Vault: los correos de acceso salen por Resend)
//   … instalar.mjs --superadmin correo@dominio   (la persona ya creó y confirmó su cuenta en el sitio)
// Las llaves (Resend, Turnstile) las pega el propietario en Supabase; este script no las pide ni las imprime.
import { pathToFileURL } from "node:url";
import { ACCESO, consulta, literal, proyecto, supabase } from "./entorno.mjs";

export const ajustes = (site) => `
update public.platform_settings set value = '"invite"' where key = 'billing.mode' and value <> '"invite"';
update public.benefit_programs set is_active = false where id = 'player_plus' and is_active;
update public.platform_settings set value = '8192' where key = 'database.limit_mb' and value = '500';
delete from vault.secrets where name in ('site_url', 'security_enforced');
select vault.create_secret(${literal(site)}, 'site_url');
select vault.create_secret('true', 'security_enforced');`;

export const superadmin = (email) => `do $$
declare v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(${literal(email)}) and email_confirmed_at is not null;
  if v_user is null then raise exception 'Esa cuenta no existe o no ha confirmado su correo'; end if;
  insert into public.platform_admins (user_id) values (v_user) on conflict do nothing;
end $$;`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { ref, live } = proyecto();
  if (!live) throw new Error("Este script es solo para el sitio definitivo");
  const sql = consulta(ref);
  const [flag, email] = process.argv.slice(2);
  // Una opción mal escrita no debe correr la instalación completa.
  if (flag && !["--superadmin", "--correos"].includes(flag)) throw new Error(`Opción desconocida: ${flag}`);
  if (flag === "--superadmin") {
    if (!/^[^@\s']+@[^@\s']+\.[^@\s']+$/.test(email ?? "")) throw new Error("Escribe el correo del superadmin");
    await sql(superadmin(email));
    console.log("Superadmin agregado.");
  } else if (flag === "--correos") {
    const [row] = await sql("select decrypted_secret as llave from vault.decrypted_secrets where name = 'resend_api_key'");
    if (!/^re_[A-Za-z0-9_]+$/.test(row?.llave ?? "")) throw new Error("Falta resend_api_key en Supabase Vault");
    await supabase("PATCH", `/projects/${ref}/config/auth`, {
      smtp_host: "smtp.resend.com", smtp_port: "465", smtp_user: "resend", smtp_pass: row.llave,
      smtp_admin_email: "no-responder@silkkasports.com.mx", smtp_sender_name: "Silkka Sports", rate_limit_email_sent: 30,
    });
    console.log("Correos de acceso conectados a Resend.");
  } else {
    const site = process.env.SITE_URL;
    if (!/^https:\/\/[a-z0-9.-]+$/.test(site ?? "")) throw new Error("Falta SITE_URL (https://… sin diagonal al final)");
    await sql(`begin;${ajustes(site)}\ncommit;`);
    await supabase("PATCH", `/projects/${ref}/config/auth`, {
      site_url: site, uri_allow_list: `${site}/**`, ...ACCESO,
      password_hibp_enabled: true, // Rechaza contraseñas filtradas en internet (incluido en Pro).
    });
    console.log("Ajustes del sitio definitivo listos. El registro sigue cerrado hasta encender el anti-bots (setup-turnstile.mjs --enable).");
  }
}
