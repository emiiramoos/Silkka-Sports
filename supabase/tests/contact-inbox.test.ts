/**
 * D-17a · Bandeja de contacto por tipo y respuestas por correo (migración 5100).
 * Un servidor simulado sustituye a Resend; la BD lo alcanza por la red de Docker.
 * Llave, correos y textos ficticios.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anon, email, ORG, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const KEY = "re_llave_ficticia_de_prueba";
const KINDS = ["organizer", "player", "support", "billing", "privacy", "complaint", "partnership", "other"];
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);
const clearVault = () => sql("delete from vault.secrets where name in ('resend_api_key', 'resend_api_url')");

async function submit(kind: string) {
  const address = `bandeja.${randomUUID()}@demo.silkka.test`;
  const { error } = await anon().rpc("submit_contact_message", {
    p_name: "Persona Ficticia", p_email: address, p_kind: kind, p_message: "Primera línea ficticia\nSegunda línea ficticia",
  });
  if (error) throw error;
  return sql(`select id from public.contact_messages where email = '${address}'`);
}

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
      if (failNext) { res.statusCode = 422; res.end(JSON.stringify({ message: `Dominio sin verificar (simulado) MARCADOR-REFLEJADO ${raw.slice(0, 80)}` })); return; }
      res.end(JSON.stringify({ id: `correo-simulado-${calls.length}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  mockUrl = `http://${sql("select host(inet_client_addr())")}:${(server.address() as AddressInfo).port}/emails`;
});

afterAll(async () => {
  clearVault();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { calls = []; failNext = false; clearVault(); sql("delete from app.email_log"); });

describe("bandeja de contacto", () => {
  it("acepta los ocho tipos de consulta y rechaza uno desconocido", async () => {
    for (const kind of KINDS) expect(await submit(kind)).toMatch(/^[0-9a-f-]{36}$/);
    const { error } = await anon().rpc("submit_contact_message", {
      p_name: "Persona Ficticia", p_email: `bandeja.${randomUUID()}@demo.silkka.test`, p_kind: "spam", p_message: "x",
    });
    expect(error?.code).toBe("22023");
  });

  it("sin Resend la respuesta queda guardada como manual y el mensaje atendido", async () => {
    const id = await submit("support");
    const admin = await signIn("superadmin@demo.silkka.test");
    const { data, error } = await admin.rpc("reply_contact_message", { p_message: id, p_body: "Respuesta ficticia" });
    expect(error).toBeNull();
    expect(data).toBe("manual");
    expect(calls).toEqual([]);
    const replies = await admin.from("contact_replies").select("body, delivery, from_address").eq("message_id", id);
    expect(replies.data).toEqual([{ body: "Respuesta ficticia", delivery: "manual", from_address: "soporte@silkkasports.com.mx" }]);
    expect((await admin.from("contact_messages").select("status").eq("id", id).single()).data?.status).toBe("answered");
  });

  it("con Resend envía desde el área correcta, con la llave en el servidor y el mensaje original citado", async () => {
    setVault("resend_api_key", KEY);
    setVault("resend_api_url", mockUrl);
    const id = await submit("privacy");
    const to = sql(`select email from public.contact_messages where id = '${id}'`);
    const admin = await signIn("superadmin@demo.silkka.test");
    const { data, error } = await admin.rpc("reply_contact_message", { p_message: id, p_body: "Atendemos tu solicitud ficticia." });
    expect(error).toBeNull();
    expect(data).toBe("sent");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.auth).toBe(`Bearer ${KEY}`);
    expect(calls[0]?.body).toMatchObject({
      from: "Silkka Sports <privacidad@silkkasports.com.mx>", to: [to], reply_to: "privacidad@silkkasports.com.mx",
      subject: "Respuesta a tu mensaje · Silkka Sports",
    });
    expect(calls[0]?.body.text).toContain("Hola Persona Ficticia:\n\nAtendemos tu solicitud ficticia.");
    expect(calls[0]?.body.text).toContain("> Primera línea ficticia\n> Segunda línea ficticia");
    // D-18b: también va la versión con el diseño de Silkka, con saltos de línea como <br>.
    const html = String(calls[0]?.body.html);
    expect(html).toContain("Respuesta a tu mensaje");
    expect(html).toContain("Hola Persona Ficticia:<br><br>Atendemos tu solicitud ficticia.");
    expect(html).toContain("Primera línea ficticia<br>Segunda línea ficticia");
    expect(html).toContain("/brand/email/silkka-lockup-white.png");
    expect(html).not.toMatch(/%%[A-Z_]+%%/);
    const reply = await admin.from("contact_replies").select("delivery, provider_id").eq("message_id", id).single();
    expect(reply.data).toEqual({ delivery: "sent", provider_id: "correo-simulado-1" });
  });

  it("si Resend falla lo registra, no marca atendido y no filtra la llave", async () => {
    setVault("resend_api_key", KEY);
    setVault("resend_api_url", mockUrl);
    failNext = true;
    const id = await submit("complaint");
    const admin = await signIn("superadmin@demo.silkka.test");
    expect((await admin.rpc("reply_contact_message", { p_message: id, p_body: "Respuesta ficticia" })).data).toBe("failed");
    const reply = await admin.from("contact_replies").select("delivery, error").eq("message_id", id).single();
    expect(reply.data?.delivery).toBe("failed");
    // REVISION-5600 #11: mensaje propio; nunca el texto del proveedor.
    expect(reply.data?.error).toBe("el servicio de correo rechazó los datos del mensaje");
    expect(JSON.stringify(reply.data)).not.toContain("MARCADOR-REFLEJADO");
    expect(JSON.stringify(reply.data)).not.toContain(KEY);
    expect((await admin.from("contact_messages").select("status").eq("id", id).single()).data?.status).toBe("new");
  });

  it("cada respuesta queda en la bitácora con su resultado, sin contenido ni correo (REVISION-5600 #12)", async () => {
    const id = await submit("support");
    const admin = await signIn("superadmin@demo.silkka.test");
    expect((await admin.rpc("reply_contact_message", { p_message: id, p_body: "Respuesta ficticia" })).data).toBe("manual");
    const log = sql(`select data::text from public.audit_log where action = 'contact_reply' and data ->> 'message_id' = '${id}'`);
    expect(JSON.parse(log)).toEqual({ message_id: id, delivery: "manual" });
  });

  it("con el cupo diario agotado no manda y avisa que conteste desde Gmail (REVISION-5600 #6)", async () => {
    setVault("resend_api_key", KEY);
    setVault("resend_api_url", mockUrl);
    sql("insert into app.email_log (kind, to_hash) select 'notice', extensions.digest(g::text, 'sha256') from generate_series(1, 50) g");
    const id = await submit("support");
    const admin = await signIn("superadmin@demo.silkka.test");
    expect((await admin.rpc("reply_contact_message", { p_message: id, p_body: "Respuesta ficticia" })).data).toBe("failed");
    expect(calls).toEqual([]);
    const reply = await admin.from("contact_replies").select("error").eq("message_id", id).single();
    expect(reply.data?.error).toContain("límite diario");
  });

  it("rechaza correos de contacto con caracteres que alteran un mailto (REVISION-5600 #8)", async () => {
    for (const address of ["persona?subject=Otro@demo.silkka.test", "persona@demo.silkka.test?cc=x@demo.silkka.test",
      "per%20sona@demo.silkka.test", "persona&cc=x@demo.silkka.test"]) {
      const { error } = await anon().rpc("submit_contact_message", {
        p_name: "Persona Ficticia", p_email: address, p_kind: "other", p_message: "Mensaje ficticio",
      });
      expect(error?.code, address).toBe("22023");
    }
  });

  it("solo superadmin responde y lee respuestas; nadie escribe respuestas directo", async () => {
    const id = await submit("other");
    const owner = await signIn(email("owner", ORG.valle));
    expect((await owner.rpc("reply_contact_message", { p_message: id, p_body: "Intruso" })).error?.code).toBe("42501");
    expect((await anon().rpc("reply_contact_message", { p_message: id, p_body: "Intruso" })).error?.code).toBe("42501");
    const admin = await signIn("superadmin@demo.silkka.test");
    await admin.rpc("reply_contact_message", { p_message: id, p_body: "Respuesta ficticia" });
    expect((await owner.from("contact_replies").select("id").eq("message_id", id)).data).toEqual([]);
    expect((await anon().from("contact_replies").select("id")).error?.code).toBe("42501");
    for (const client of [owner, admin]) {
      const direct = await client.from("contact_replies").insert({
        message_id: id, body: "Directo", from_address: "x@silkkasports.com.mx", delivery: "sent", sent_by: randomUUID(),
      });
      expect(direct.error?.code).toBe("42501");
    }
    expect((await admin.from("contact_messages").update({ status: "read" }).eq("id", id)).error?.code).toBe("23514");
  });

  it("los tickets abiertos cuentan los mensajes sin atender, por tipo", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const before = (await admin.rpc("platform_metrics")).data as { open_tickets: number; open_by_kind: Record<string, number> };
    const id = await submit("billing");
    const after = (await admin.rpc("platform_metrics")).data as { open_tickets: number; open_by_kind: Record<string, number> };
    expect(after.open_tickets).toBe(before.open_tickets + 1);
    expect(after.open_by_kind.billing).toBe((before.open_by_kind.billing ?? 0) + 1);
    await admin.from("contact_messages").update({ status: "answered" }).eq("id", id);
    expect(((await admin.rpc("platform_metrics")).data as { open_tickets: number }).open_tickets).toBe(before.open_tickets);
  });
});
