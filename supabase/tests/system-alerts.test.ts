/** L5 · Avisos de fallas (migración 7100). Correos ficticios contra un servidor local; nunca se llama a Resend. */
import { execFile, execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
// Asíncrono: la BD llama al servidor simulado de este mismo proceso.
const check = () => promisify(execFile)("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-c", "call app.check_system()"]);
const mails: Array<{ to: string[]; subject: string; text: string }> = [];
const ADMIN = "vigilancia@silkka-ficticio.invalid";
let server: Server;
let status = 200;
let admin: SupabaseClient;
const clean = () => sql(`
  delete from app.client_errors; delete from app.system_alerts;
  delete from app.public_attempts where bucket = 'client_error'; delete from app.email_log where kind = 'alert';
  delete from vault.secrets where name in ('resend_api_key', 'resend_api_url');
  update public.platform_settings set value = '500' where key = 'database.limit_mb';`);

beforeAll(async () => {
  clean();
  admin = await signIn("superadmin@demo.silkka.test") as unknown as SupabaseClient;
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => { mails.push(JSON.parse(raw)); res.statusCode = status; res.setHeader("content-type", "application/json"); res.end('{"id":"simulado"}'); });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  const host = process.env.MOCK_HOST ?? execFileSync("docker", ["network", "inspect", "supabase_network_silkka-sports", "-f", "{{(index .IPAM.Config 0).Gateway}}"], { encoding: "utf8" }).trim();
  sql(`insert into auth.users (id, email, email_confirmed_at) values ('f7100000-0000-4000-8000-000000000001', '${ADMIN}', now());
    insert into public.platform_admins (user_id) values ('f7100000-0000-4000-8000-000000000001');
    select vault.create_secret('llave-ficticia', 'resend_api_key');
    select vault.create_secret('http://${host}:${(server.address() as AddressInfo).port}/emails', 'resend_api_url');`);
});
afterAll(async () => {
  clean();
  sql("delete from public.platform_admins where user_id = 'f7100000-0000-4000-8000-000000000001'; delete from auth.users where id = 'f7100000-0000-4000-8000-000000000001';");
  await new Promise((resolve) => server.close(resolve));
});

describe("Avisos de fallas", () => {
  it("guarda la falla de pantalla sin datos personales y con límite", async () => {
    const report = (p_message: string, p_page: string) => (anon() as unknown as SupabaseClient).rpc("report_client_error", { p_message, p_page });
    // Texto libre: no queda ni una palabra, aunque los nombres vengan sin comillas y el teléfono separado.
    const { error } = await report("TypeError: Juan Pérez no se leyó, 'Ana' de ana@x.mx, tel 55 12 34 56 78, código ABCDEF https://a.mx/i#t=abc", "/panel/3e60b43e-940d-4ef8-9f40-73dc583edc6c/jugadores");
    expect(error).toBeNull();
    expect(sql("select page || '|' || message from app.client_errors")).toBe("/panel|TypeError: sin detalle");
    // Lo que sirve para encontrar la falla sí se guarda.
    await report("TypeError: Cannot read properties of undefined (reading 'name') [index-Ab_1.js:12:3456]", "/juan-perez/x");
    expect(sql("select page || '|' || message from app.client_errors where page = '/'"))
      .toBe("/|TypeError: Cannot read properties of undefined (reading 'name') [index-Ab_1.js:12:3456]");
    // La misma falla suma al mismo renglón.
    await report("TypeError: Cannot read properties of undefined (reading 'name') [index-Ab_1.js:12:3456]", "/juan-perez/x");
    expect(sql("select hits from app.client_errors where page = '/'")).toBe("2");
    // Al pasar el límite se ignora en silencio.
    sql("insert into app.public_attempts (bucket) select 'client_error' from generate_series(1, 200)");
    expect((await report("ReferenceError: x is not a function", "/l/demo")).error).toBeNull();
    expect(sql("select count(*) || '|' || sum(hits) from app.client_errors")).toBe("2|3");
  });

  it("nadie más lee el estado ni las tablas; la salud pública solo dice sí o no", async () => {
    const owner = await signIn(sql("select u.email from public.memberships m join auth.users u on u.id = m.user_id where m.role = 'owner' and u.email like '%@demo.silkka.test' and not exists (select from public.platform_admins a where a.user_id = u.id) order by 1 limit 1")) as unknown as SupabaseClient;
    expect((await owner.rpc("admin_system_status")).error?.code).toBe("42501");
    expect((await (anon() as unknown as SupabaseClient).rpc("admin_system_status")).error).not.toBeNull();
    for (const role of ["anon", "authenticated", "service_role"]) {
      expect(sql(`select bool_or(has_table_privilege('${role}', t, 'select, insert, update, delete')) or has_function_privilege('${role}', 'app.check_system()', 'execute')
        from unnest(array['app.client_errors', 'app.system_alerts', 'app.system_state']) t`)).toBe("f");
    }
    await check();
    expect((await (anon() as unknown as SupabaseClient).rpc("health")).data).toEqual({ ok: true });
    // Si la revisión deja de correr, lo dice.
    sql("update app.system_state set checked_at = now() - interval '31 minutes'");
    expect((await (anon() as unknown as SupabaseClient).rpc("health")).data).toEqual({ ok: false });
    await check();
  });

  it("avisa por correo una sola vez, después de 10 minutos, y deja constancia al resolverse", async () => {
    sql("update public.platform_settings set value = '10' where key = 'database.limit_mb'");
    await check();
    // En una base recién creada los pagos aún no se revisan: ese aviso no es parte de esta prueba.
    sql("delete from app.system_alerts where code <> 'space'");
    expect(mails).toHaveLength(0);
    sql("update app.system_alerts set since = now() - interval '11 minutes'");
    status = 500;
    await check();
    expect(mails).toHaveLength(1);
    expect(sql("select notified_at is null from app.system_alerts where code = 'space'")).toBe("t");
    status = 200;
    await check();
    await check();
    expect(mails).toHaveLength(2);
    // Las cuentas de demostración (.test) no reciben correos.
    expect(mails[1]).toMatchObject({ to: [ADMIN], subject: "Silkka necesita atención" });
    expect(mails[1]?.text).toContain("La base de datos usa");
    const { data } = await admin.rpc("admin_system_status");
    expect(data).toMatchObject({ running: true, limit_mb: 10, emails_ready: true, problems: expect.arrayContaining([expect.objectContaining({ code: "space" })]) });
    sql("update public.platform_settings set value = '500' where key = 'database.limit_mb'");
    await check();
    expect((await admin.rpc("admin_system_status")).data.problems).not.toContainEqual(expect.objectContaining({ code: "space" }));
    expect(sql("select resolved_at is not null from app.system_alerts where code = 'space'")).toBe("t");
  });

  it("detecta pantallas que fallan seguido y tareas apagadas", () => {
    const screens = () => sql("select detail from app.system_problems() where code = 'screens'");
    const fail = (page: string, hits: number, hours: number) => sql(`insert into app.client_errors (signature, message, page, hits, slot)
      values (extensions.digest(random()::text, 'sha256'), 'TypeError: sin detalle', '${page}', ${hits}, date_trunc('hour', now()) - interval '${hours} hours')`);
    sql("delete from app.client_errors");
    // Fallas repartidas en el día o entre secciones distintas no son una pantalla caída.
    fail("/panel", 9, 0); fail("/panel", 50, 5); fail("/cuenta", 9, 0);
    expect(screens()).toBe("");
    fail("/panel", 1, 1);
    expect(screens()).toBe("La sección /panel falló 10 veces en las últimas dos horas.");
    expect(sql("begin; select from cron.unschedule('silkka-limpieza'); select detail from app.system_problems() where code = 'jobs'; rollback;")).toContain("limpieza");
    // Sin el ajuste se vigila contra el límite gratuito, y una falla vieja de Stripe no avisa si ya no hay llave.
    expect(sql("begin; delete from public.platform_settings where key = 'database.limit_mb'; select app.database_limit_mb(); rollback;")).toBe("500");
    expect(sql("begin; insert into cron.job_run_details (runid, jobid, status, start_time, end_time) select -1, jobid, 'succeeded', now(), now() from cron.job where jobname = 'silkka-pagos'; update app.payment_runs set failing_since = now() - interval '1 day'; delete from vault.secrets where name like 'stripe_secret%'; select coalesce(app.payment_problem(), 'bien'); rollback;")).toBe("bien");
    expect(sql("begin; select from cron.job j, lateral cron.alter_job(j.jobid, active := false) where jobname = 'silkka-limpieza'; select detail from app.system_problems() where code = 'jobs'; rollback;")).toContain("limpieza");
  });
});
