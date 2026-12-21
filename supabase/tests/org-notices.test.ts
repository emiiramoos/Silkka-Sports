/**
 * D-17e · Avisos de Silkka para las organizaciones (migración 5500).
 * El superadmin escribe; solo el propietario y los administradores de liga de ESA
 * organización los leen. Un servidor simulado sustituye a Resend. Datos ficticios.
 */
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anon, confirmedFixture, email, ORG, service, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const ADMIN = "superadmin@demo.silkka.test";
const LEAGUE_ADMIN = "admin-liga.avisos@demo.silkka.test";
// Otras pruebas agregan administradores a la misma liga: se calcula quién debe recibir.
const recipients = (org: string) => sql(`select string_agg(distinct lower(u.email), ',' order by lower(u.email)) from public.memberships m
  join auth.users u on u.id = m.user_id where m.organization_id = '${org}' and m.role in ('owner', 'league_admin')`).split(",");
const orgId = (slug: string) => sql(`select id from public.organizations where slug = '${slug}'`);
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);
const clearVault = () => sql("delete from vault.secrets where name in ('resend_api_key', 'resend_api_url', 'site_url')");

let server: Server;
let mockUrl = "";
let calls: Array<Record<string, unknown>> = [];
let failFor = "";
let valle = "";
let cumbres = "";
let leagueAdminId = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      calls.push(body);
      res.setHeader("content-type", "application/json");
      if (failFor && JSON.stringify(body.to).includes(failFor)) { res.statusCode = 422; res.end(JSON.stringify({ message: "Rechazado (simulado)" })); return; }
      res.end(JSON.stringify({ id: `correo-simulado-${calls.length}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  mockUrl = `http://${sql("select host(inet_client_addr())")}:${(server.address() as AddressInfo).port}/emails`;
  valle = orgId(ORG.valle);
  cumbres = orgId(ORG.cumbres);
  leagueAdminId = (await confirmedFixture(LEAGUE_ADMIN, "Administradora ficticia")).id;
  sql(`insert into public.memberships (organization_id, user_id, role) values ('${valle}', '${leagueAdminId}', 'league_admin')`);
});

afterAll(async () => {
  clearVault();
  sql("delete from public.org_notices");
  sql(`delete from public.memberships where user_id = '${leagueAdminId}'`);
  await service().auth.admin.deleteUser(leagueAdminId);
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { calls = []; failFor = ""; clearVault(); sql("delete from public.org_notices"); });

async function send(client: SupabaseClient, org: string, kind = "billing", title = "Tu pago vence pronto", body = "Recuerda renovar antes del día 30. Mensaje ficticio.") {
  return client.rpc("admin_send_org_notice", { p_org: org, p_kind: kind, p_title: title, p_body: body });
}

describe("avisos de Silkka a las organizaciones", () => {
  it("el superadmin envía y sin Resend queda solo en el panel", async () => {
    const admin = await signIn(ADMIN);
    const { data, error } = await send(admin, valle);
    expect(error).toBeNull();
    expect(data).toMatchObject({ emailed: 0, email_status: "not_configured" });
    expect(calls).toEqual([]);
    expect(sql(`select count(*) from public.audit_log where action = 'org_notice_sent' and entity_id = '${(data as { id: string }).id}'`)).toBe("1");
  });

  it("solo el propietario y los administradores de liga de esa organización lo leen", async () => {
    const admin = await signIn(ADMIN);
    const { data } = await send(admin, valle);
    const id = (data as { id: string }).id;

    for (const reader of [email("owner", ORG.valle), LEAGUE_ADMIN]) {
      const client = await signIn(reader);
      const rows = await client.from("org_notices").select("id, title, kind").eq("organization_id", valle);
      expect(rows.error).toBeNull();
      expect(rows.data).toEqual([{ id, title: "Tu pago vence pronto", kind: "billing" }]);
    }
    for (const outsider of [email("coordinador", ORG.valle), email("entrenador", ORG.valle), email("arbitro", ORG.valle), email("owner", ORG.cumbres)]) {
      const client = await signIn(outsider);
      expect((await client.from("org_notices").select("id")).data).toEqual([]);
      const read = await client.rpc("mark_org_notice_read", { p_notice: id });
      expect(read.error?.code).toBe("P0002");
    }
    expect((await anon().from("org_notices").select("id")).data ?? []).toEqual([]);
    expect((await admin.from("org_notices").select("id")).data).toEqual([{ id }]);
  });

  it("nadie que no sea superadmin puede enviar ni escribir directo", async () => {
    const owner = await signIn(email("owner", ORG.valle));
    expect((await send(owner, valle)).error?.code).toBe("42501");
    expect((await owner.from("org_notices").insert({ organization_id: valle, kind: "general", title: "Falso", body: "Falso" })).error).not.toBeNull();
    expect((await anon().rpc("admin_send_org_notice", { p_org: valle, p_kind: "general", p_title: "Falso", p_body: "x" })).error).not.toBeNull();

    const admin = await signIn(ADMIN);
    const { data } = await send(admin, valle);
    const id = (data as { id: string }).id;
    const edit = await owner.from("org_notices").update({ title: "Editado" }).eq("id", id).select("id");
    expect(edit.data ?? []).toEqual([]);
    const drop = await owner.from("org_notices").delete().eq("id", id).select("id");
    expect(drop.data ?? []).toEqual([]);
    expect((await owner.from("org_notice_reads").insert({ notice_id: id, organization_id: valle, user_id: leagueAdminId })).error).not.toBeNull();
    expect(sql(`select title from public.org_notices where id = '${id}'`)).toBe("Tu pago vence pronto");
  });

  it("valida tipo, título, mensaje y organización", async () => {
    const admin = await signIn(ADMIN);
    expect((await send(admin, valle, "spam")).error?.code).toBe("22023");
    expect((await send(admin, valle, "general", "ab")).error?.code).toBe("22023");
    expect((await send(admin, valle, "general", "Título válido", "   ")).error?.code).toBe("22023");
    expect((await send(admin, valle, "general", "Título válido", "x".repeat(4001))).error?.code).toBe("22023");
    expect((await send(admin, "00000000-0000-0000-0000-000000000000")).error?.code).toBe("P0002");
    expect(sql("select count(*) from public.org_notices")).toBe("0");
  });

  it("marcar como leído es por persona y el superadmin ve quién lo leyó", async () => {
    const admin = await signIn(ADMIN);
    const id = ((await send(admin, valle)).data as { id: string }).id;
    const owner = await signIn(email("owner", ORG.valle));
    const leagueAdmin = await signIn(LEAGUE_ADMIN);
    expect((await owner.rpc("mark_org_notice_read", { p_notice: id })).error).toBeNull();
    expect((await owner.rpc("mark_org_notice_read", { p_notice: id })).error).toBeNull();
    expect((await owner.from("org_notice_reads").select("notice_id")).data).toEqual([{ notice_id: id }]);
    expect((await leagueAdmin.from("org_notice_reads").select("notice_id")).data).toEqual([]);
    expect((await admin.from("org_notice_reads").select("notice_id")).data).toHaveLength(1);
  });

  it("con Resend manda un correo por persona (propietario y administradores) sin mostrar los demás correos", async () => {
    setVault("resend_api_key", "re_llave_ficticia_de_prueba");
    setVault("resend_api_url", mockUrl);
    setVault("site_url", "https://pruebas.silkka.test/");
    const admin = await signIn(ADMIN);
    const expected = recipients(valle);
    expect(expected).toEqual(expect.arrayContaining([LEAGUE_ADMIN, email("owner", ORG.valle)]));
    expect(expected).not.toContain(email("coordinador", ORG.valle));
    const { data, error } = await send(admin, valle, "plan_ending", "Tu plan termina el 31", "Renueva para no perder tus torneos.");
    expect(error).toBeNull();
    expect(data).toMatchObject({ emailed: expected.length, email_status: "sent" });
    // Uno por persona: cada correo lleva un solo destinatario.
    expect(calls.map((c) => (c.to as string[]).join(",")).sort()).toEqual([...expected].sort());
    for (const call of calls) {
      expect(call.from).toBe("Silkka Sports <avisos@silkkasports.com.mx>");
      expect(call.subject).toBe("Fin de plan: Tu plan termina el 31");
      expect(call.reply_to).toBe("soporte@silkkasports.com.mx");
      expect(String(call.text)).toContain(`https://pruebas.silkka.test/panel/${valle}/avisos`);
      expect(String(call.text)).toContain("Renueva para no perder tus torneos.");
    }
    expect(sql(`select emailed_count || '|' || email_status from public.org_notices where id = '${(data as { id: string }).id}'`)).toBe(`${expected.length}|sent`);
  });

  it("el correo lleva el diseño de Silkka y escapa lo que escribe el superadmin", async () => {
    setVault("resend_api_key", "re_llave_ficticia_de_prueba");
    setVault("resend_api_url", mockUrl);
    setVault("site_url", "https://pruebas.silkka.test");
    const admin = await signIn(ADMIN);
    const { error } = await send(admin, valle, "general", "<script>alert(1)</script> & %%URL%%", "Línea 1\n<img src=x onerror=alert(1)>\n\"comillas\"");
    expect(error).toBeNull();
    const html = String(calls[0]?.html);
    expect(html).toContain("Aviso de Silkka para tu liga");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &#37;&#37;URL&#37;&#37;");
    expect(html).toContain("Línea 1<br>&lt;img src=x onerror=alert(1)&gt;<br>&quot;comillas&quot;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain(`href="https://pruebas.silkka.test/panel/${valle}/avisos"`);
    expect(html).toContain('src="https://pruebas.silkka.test/brand/email/silkka-lockup-white.png"');
    expect(html).not.toMatch(/%%[A-Z_]+%%/);
    expect(String(calls[0]?.text)).toContain("<script>alert(1)</script>");
  });

  it("si un correo falla queda como parcial y el aviso se guarda igual", async () => {
    setVault("resend_api_key", "re_llave_ficticia_de_prueba");
    setVault("resend_api_url", mockUrl);
    failFor = LEAGUE_ADMIN;
    const admin = await signIn(ADMIN);
    const total = recipients(valle).length;
    const { data } = await send(admin, valle);
    expect(data).toMatchObject({ emailed: total - 1, email_status: "partial" });
    expect(String(calls[0]?.text)).toContain(`https://silkkasports.com/panel/${valle}/avisos`);
    expect(sql("select count(*) from public.org_notices")).toBe("1");
  });

  it("las tablas tienen RLS forzado y organization_id", () => {
    expect(sql(`select string_agg(relname || ':' || relrowsecurity || relforcerowsecurity, ',' order by relname)
      from pg_class where relname in ('org_notices', 'org_notice_reads') and relnamespace = 'public'::regnamespace`))
      .toBe("org_notice_reads:truetrue,org_notices:truetrue");
  });
});
