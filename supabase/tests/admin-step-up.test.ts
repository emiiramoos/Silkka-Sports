/**
 * D-17d · Doble verificación del superadmin con código por correo (migración 5400).
 * Un servidor simulado sustituye a Resend; el código se lee del correo simulado.
 * Llave, correos y datos ficticios. Cada prueba deja los valores como estaban.
 */
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { email, ORG, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const KEY = "re_llave_ficticia_de_prueba";
const ADMIN = "superadmin@demo.silkka.test";
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);
const clearVault = () => sql("delete from vault.secrets where name in ('resend_api_key', 'resend_api_url', 'security_enforced')");
const enableEmail = () => { setVault("resend_api_key", KEY); setVault("resend_api_url", mockUrl); };

let server: Server;
let mockUrl = "";
let calls: Array<{ auth: string | undefined; body: Record<string, unknown> }> = [];
let failNext = false;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      calls.push({ auth: req.headers.authorization, body: JSON.parse(raw) as Record<string, unknown> });
      res.setHeader("content-type", "application/json");
      // El simulador refleja datos de la petición en su error, para comprobar que no se copian (REVISION-5600 #11).
      if (failNext) { res.statusCode = 422; res.end(JSON.stringify({ message: `Dominio sin verificar (simulado) MARCADOR-REFLEJADO ${raw.slice(0, 80)}` })); return; }
      res.end(JSON.stringify({ id: `correo-simulado-${calls.length}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  mockUrl = `http://${sql("select host(inet_client_addr())")}:${(server.address() as AddressInfo).port}/emails`;
});

afterAll(async () => {
  clearVault();
  sql("delete from app.admin_step_up");
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { calls = []; failNext = false; clearVault(); sql("delete from app.admin_step_up"); });

const lastCode = () => /\n\n(\d{6})\n\n/.exec(String(calls.at(-1)?.body.text ?? ""))?.[1] ?? "";
const price = () => sql("select category_price_cents from public.plans where id = 'silkka_pro'");
async function request(client: SupabaseClient) {
  const { data, error } = await client.rpc("admin_request_step_up");
  if (error) throw error;
  return data as { status: string; email?: string; error?: string };
}
async function verify(client: SupabaseClient, code: string) {
  const { data, error } = await client.rpc("admin_verify_step_up", { p_code: code });
  if (error) throw error;
  return data as { ok: boolean; reason?: string; remaining?: number; verified_until?: string };
}

describe("doble verificación del superadmin", () => {
  it("sin Resend no se pide código y el superadmin guarda como antes", async () => {
    const admin = await signIn(ADMIN);
    expect((await admin.rpc("admin_step_up_status")).data).toEqual({ required: false, verified_until: null });
    expect(await request(admin)).toEqual({ status: "not_required" });
    const before = price();
    try {
      expect((await admin.from("plans").update({ category_price_cents: 250100 }).eq("id", "silkka_pro")).error).toBeNull();
      expect(price()).toBe("250100");
    } finally { sql(`update public.plans set category_price_cents = ${before} where id = 'silkka_pro'`); }
    expect(calls).toEqual([]);
  });

  it("con Resend la BD rechaza los cambios públicos sin código, aunque se brinque la pantalla", async () => {
    enableEmail();
    const admin = await signIn(ADMIN);
    expect((await admin.rpc("admin_step_up_status")).data).toEqual({ required: true, verified_until: null });
    const before = price();
    const attempts = [
      admin.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro"),
      admin.from("benefit_programs").update({ summary: "Resumen ficticio alterado" }).eq("id", "player_plus"),
      admin.from("benefit_categories").update({ name: "Categoría alterada" }).neq("id", "00000000-0000-0000-0000-000000000000"),
      admin.from("store_products").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
      admin.from("store_product_costs").delete().neq("product_id", "00000000-0000-0000-0000-000000000000"),
      admin.from("partner_agreements").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
      admin.from("platform_settings").update({ value: 5 }).eq("key", "store.min_gross_margin_pct"),
      admin.rpc("admin_set_program_categories", { p_program: "player_plus", p_categories: [] }),
    ];
    for (const [i, attempt] of attempts.entries()) {
      const { error } = await attempt;
      expect(error?.code, String(i)).toBe("42501");
      expect(error?.hint, String(i)).toBe("verificacion_requerida");
    }
    expect(price()).toBe(before);
    expect(sql("select count(*) > 0 from public.benefit_program_categories where program_id = 'player_plus'")).toBe("t");
  });

  it("el código llega al correo de la cuenta, solo se guarda su hash y abre 15 minutos para guardar", async () => {
    enableEmail();
    const admin = await signIn(ADMIN);
    const sent = await request(admin);
    expect(sent).toMatchObject({ status: "sent", email: "su•••@demo.silkka.test" });
    expect(Object.keys(sent).sort()).toEqual(["email", "expires_at", "status"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.auth).toBe(`Bearer ${KEY}`);
    expect(calls[0]?.body).toMatchObject({ from: "Silkka Sports <seguridad@silkkasports.com.mx>", to: [ADMIN] });
    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);
    // D-18b: el correo lleva el diseño de Silkka con el mismo código.
    expect(String(calls[0]?.body.html)).toContain(`>${code}</`);
    expect(String(calls[0]?.body.html)).not.toMatch(/%%[A-Z_]+%%/);
    const stored = sql("select code_hash from app.admin_step_up");
    expect(stored).toMatch(/^\$2[abxy]?\$/);
    expect(stored).not.toContain(code);

    const ok = await verify(admin, code);
    expect(ok.ok).toBe(true);
    const minutes = (Date.parse(ok.verified_until!) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
    expect((await admin.rpc("admin_step_up_status")).data).toMatchObject({ required: true, verified_until: expect.any(String) });
    expect(await verify(admin, code)).toMatchObject({ ok: false, reason: "expired" });
    expect(sql(`select count(*) from public.audit_log where action = 'admin_step_up_verified' and created_at > now() - interval '1 minute'`)).not.toBe("0");

    const before = price();
    try {
      expect((await admin.from("plans").update({ category_price_cents: 250200 }).eq("id", "silkka_pro")).error).toBeNull();
      expect((await admin.from("platform_settings").update({ value: 31 }).eq("key", "store.min_gross_margin_pct")).error).toBeNull();
      expect(price()).toBe("250200");
    } finally {
      sql(`update public.plans set category_price_cents = ${before} where id = 'silkka_pro';
           update public.platform_settings set value = '30' where key = 'store.min_gross_margin_pct'`);
    }

    sql("update app.admin_step_up set verified_until = now() - interval '1 second'");
    expect((await admin.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro")).error?.hint).toBe("verificacion_requerida");
  });

  it("cinco intentos fallidos bloquean el código, aunque después se escriba el correcto", async () => {
    enableEmail();
    const admin = await signIn(ADMIN);
    await request(admin);
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    const results = [];
    for (let i = 0; i < 5; i += 1) results.push(await verify(admin, wrong));
    expect(results.map((r) => r.remaining)).toEqual([4, 3, 2, 1, 0]);
    expect(results.at(-1)?.reason).toBe("locked");
    expect((await verify(admin, code)).ok).toBe(false);
    expect(sql("select code_hash is null and verified_until is null from app.admin_step_up")).toBe("t");
    expect((await verify(admin, "abc")).ok).toBe(false);
    // REVISION-5600 #12: el bloqueo queda en la bitácora, sin código ni hash.
    const locked = sql(`select data::text from public.audit_log where action = 'admin_step_up_locked' and created_at > now() - interval '1 minute' order by created_at desc limit 1`);
    expect(locked).toBe("{}");
  });

  it("la verificación vale solo en la sesión que pidió y confirmó el código (REVISION-5600 #1)", async () => {
    enableEmail();
    const a = await signIn(ADMIN);
    const b = await signIn(ADMIN);
    await request(a);
    const code = lastCode();
    // Otra sesión no puede usar el código de A, y el intento no le cuesta intentos a A.
    expect(await verify(b, code)).toMatchObject({ ok: false, reason: "expired" });
    expect(sql("select attempts from app.admin_step_up")).toBe("0");
    expect((await verify(a, code)).ok).toBe(true);
    // A puede guardar; B sigue bloqueada aunque A esté verificada.
    expect((await b.rpc("admin_step_up_status")).data).toEqual({ required: true, verified_until: null });
    const before = price();
    try {
      expect((await b.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro")).error?.hint).toBe("verificacion_requerida");
      expect(price()).toBe(before);
      expect((await a.from("plans").update({ category_price_cents: 250400 }).eq("id", "silkka_pro")).error).toBeNull();
      expect(price()).toBe("250400");
    } finally { sql(`update public.plans set category_price_cents = ${before} where id = 'silkka_pro'`); }
    // Una sesión nueva tras cerrar e iniciar otra vez tampoco hereda la ventana.
    const c = await signIn(ADMIN);
    expect((await c.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro")).error?.hint).toBe("verificacion_requerida");
  });

  it("en el sitio publicado, sin llave de Resend nadie cambia precios (REVISION-5600 #5)", async () => {
    setVault("security_enforced", "true");
    const admin = await signIn(ADMIN);
    expect((await admin.rpc("admin_step_up_status")).data).toEqual({ required: true, verified_until: null });
    expect(await request(admin)).toEqual({ status: "failed", error: "sin servicio de correo" });
    const before = price();
    const { error } = await admin.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro");
    expect(error?.hint).toBe("verificacion_requerida");
    expect(price()).toBe(before);
    expect(calls).toEqual([]);
  });

  it("el código vence a los 10 minutos", async () => {
    enableEmail();
    const admin = await signIn(ADMIN);
    await request(admin);
    expect(sql("select code_expires_at between now() + interval '9 minutes' and now() + interval '10 minutes' from app.admin_step_up")).toBe("t");
    sql("update app.admin_step_up set code_expires_at = now() - interval '1 second'");
    expect(await verify(admin, lastCode())).toMatchObject({ ok: false, reason: "expired" });
  });

  it("limita los envíos: uno cada 30 segundos y cinco por hora", async () => {
    enableEmail();
    const admin = await signIn(ADMIN);
    await request(admin);
    const again = await admin.rpc("admin_request_step_up");
    expect(again.error?.hint).toBe("rate_limited");
    sql("update app.admin_step_up set last_sent_at = now() - interval '1 minute', sends_in_window = 5");
    expect((await admin.rpc("admin_request_step_up")).error?.hint).toBe("rate_limited");
    sql("update app.admin_step_up set sends_window_start = now() - interval '61 minutes'");
    expect((await request(admin)).status).toBe("sent");
    expect(calls).toHaveLength(2);
  });

  it("si Resend falla no queda ningún código válido y no se filtra la llave", async () => {
    enableEmail();
    failNext = true;
    const admin = await signIn(ADMIN);
    const result = await request(admin);
    expect(result).toEqual({ status: "failed", error: "el servicio de correo rechazó los datos del mensaje" });
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(result)).not.toContain("MARCADOR-REFLEJADO");
    expect(sql("select code_hash is null from app.admin_step_up")).toBe("t");
  });

  it("solo el superadmin usa la verificación; la tabla no se lee desde la API; el servidor no se bloquea", async () => {
    enableEmail();
    const owner = await signIn(email("owner", ORG.valle));
    for (const call of [owner.rpc("admin_step_up_status"), owner.rpc("admin_request_step_up"), owner.rpc("admin_verify_step_up", { p_code: "123456" })]) {
      expect((await call).error?.code).toBe("42501");
    }
    expect(calls).toEqual([]);
    const admin = await signIn(ADMIN);
    expect((await admin.schema("app" as "public").from("admin_step_up" as "plans").select("*")).error).not.toBeNull();
    const before = price();
    sql(`update public.plans set category_price_cents = 250300 where id = 'silkka_pro'`);
    expect(price()).toBe("250300");
    sql(`update public.plans set category_price_cents = ${before} where id = 'silkka_pro'`);
  });
});
