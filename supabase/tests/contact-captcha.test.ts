/**
 * S-02 · Captcha (Turnstile) del formulario de contacto (migración 5000).
 * Un verificador simulado sustituye a Cloudflare: la BD lo llama por la red de Docker.
 * Llave secreta, tokens, IPs (RFC 5737) y correos ficticios.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ANON_KEY, API_URL } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const SECRET = "secreto-ficticio-de-prueba";
const ip = () => `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
const fromIp = (address: string) => createClient(API_URL, ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { "cf-connecting-ip": address } },
});
const message = (token?: string) => ({
  p_name: "Contacto ficticio", p_email: `captcha.${randomUUID()}@demo.silkka.test`,
  p_kind: "other", p_message: "Mensaje ficticio para probar el captcha.",
  ...(token === undefined ? {} : { p_captcha_token: token }),
});
const stored = (email: string) => sql(`select count(*) from public.contact_messages where email = '${email}'`);
const clearIp = (address: string) =>
  sql(`delete from app.public_attempts where key_hash = extensions.digest('silkka-ip:${address}', 'sha256')`);
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);

let server: Server;
let calls: Array<Record<string, unknown>> = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      calls.push(body);
      const valid = body.secret === SECRET;
      const reply = ["token-bueno", "token-lento"].includes(String(body.response)) && valid ? { success: true, action: "contact" }
        : body.response === "token-otra-accion" && valid ? { success: true, action: "login" }
        // Respuestas incompletas o mal tipadas del verificador (REVISION-5600 #10).
        : body.response === "token-sin-success" && valid ? { action: "contact" }
        : body.response === "token-success-texto" && valid ? { success: "true", action: "contact" }
        : body.response === "token-success-nulo" && valid ? { success: null, action: "contact" }
        : { success: false, "error-codes": ["invalid-input-response"] };
      res.setHeader("content-type", "application/json");
      setTimeout(() => res.end(JSON.stringify(reply)), body.response === "token-lento" ? 1500 : 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  // Desde el contenedor de la BD, el host se ve con la IP desde la que llega esta conexión.
  const host = sql("select host(inet_client_addr())");
  setVault("turnstile_secret", SECRET);
  setVault("turnstile_verify_url", `http://${host}:${(server.address() as AddressInfo).port}/siteverify`);
});

afterAll(async () => {
  sql("delete from vault.secrets where name in ('turnstile_secret', 'turnstile_verify_url')");
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { calls = []; });

describe("captcha del contacto", () => {
  it("acepta un token válido y manda a Cloudflare la IP real y la llave secreta", async () => {
    const address = ip();
    clearIp(address);
    const body = message("token-bueno");
    const { data, error } = await fromIp(address).rpc("submit_contact_message", body);
    expect(error).toBeNull();
    expect(data).toBe("ok");
    expect(stored(body.p_email)).toBe("1");
    expect(calls).toEqual([{ secret: SECRET, response: "token-bueno", remoteip: address }]);
  });

  it("rechaza sin token (sin llamar a Cloudflare), con token falso o de otra pantalla, y no guarda nada", async () => {
    const address = ip();
    clearIp(address);
    const client = fromIp(address);
    for (const token of [undefined, "", "token-falso", "token-otra-accion"]) {
      const body = message(token);
      const { data, error } = await client.rpc("submit_contact_message", body);
      expect(error).toBeNull();
      expect(data).toBe("captcha");
      expect(stored(body.p_email)).toBe("0");
    }
    expect(calls.map((c) => c.response)).toEqual(["token-falso", "token-otra-accion"]);
  });

  it("solo acepta success booleano verdadero (REVISION-5600 #10)", async () => {
    const address = ip();
    clearIp(address);
    for (const token of ["token-sin-success", "token-success-texto", "token-success-nulo"]) {
      const body = message(token);
      const { data, error } = await fromIp(address).rpc("submit_contact_message", body);
      expect(error, token).toBeNull();
      expect(data, token).toBe("captcha");
      expect(stored(body.p_email), token).toBe("0");
    }
  });

  it("en el sitio publicado, sin llave de Turnstile el contacto se rechaza (REVISION-5600 #5)", async () => {
    const address = ip();
    clearIp(address);
    sql("delete from vault.secrets where name = 'turnstile_secret'");
    setVault("security_enforced", "true");
    try {
      const body = message("token-bueno");
      const { data, error } = await fromIp(address).rpc("submit_contact_message", body);
      expect(error).toBeNull();
      expect(data).toBe("captcha");
      expect(stored(body.p_email)).toBe("0");
      expect(calls).toEqual([]);
    } finally {
      sql("delete from vault.secrets where name = 'security_enforced'");
      setVault("turnstile_secret", SECRET);
    }
  });

  it("sin IP de Cloudflare los intentos comparten un límite en vez de no limitar (REVISION-5600 #7)", async () => {
    const shared = "extensions.digest('silkka-ip:sin-ip', 'sha256')";
    sql(`delete from app.public_attempts where key_hash = ${shared}`);
    try {
      sql(`insert into app.public_attempts (bucket, key_hash) select 'captcha', ${shared} from generate_series(1, 10)`);
      const { anon } = await import("./env.ts");
      const { error } = await anon().rpc("submit_contact_message", message("token-bueno"));
      expect(error?.hint).toBe("rate_limited");
      expect(calls).toEqual([]);
    } finally { sql(`delete from app.public_attempts where key_hash = ${shared}`); }
  });

  it("falla cerrado si el verificador no responde", async () => {
    const address = ip();
    clearIp(address);
    const url = sql("select decrypted_secret from vault.decrypted_secrets where name = 'turnstile_verify_url'");
    setVault("turnstile_verify_url", "http://127.0.0.1:9/siteverify");
    try {
      const body = message("token-bueno");
      expect((await fromIp(address).rpc("submit_contact_message", body)).data).toBe("captcha");
      expect(stored(body.p_email)).toBe("0");
    } finally {
      setVault("turnstile_verify_url", url);
    }
  });

  it("los intentos fallidos cuentan: al 11.º en 10 minutos la IP queda frenada", async () => {
    const address = ip();
    clearIp(address);
    const client = fromIp(address);
    for (let i = 0; i < 10; i++) expect((await client.rpc("submit_contact_message", message("token-falso"))).data).toBe("captcha");
    const blocked = await client.rpc("submit_contact_message", message("token-bueno"));
    expect(blocked.error?.hint).toBe("rate_limited");
    expect(calls).toHaveLength(10);
    const other = ip();
    clearIp(other);
    expect((await fromIp(other).rpc("submit_contact_message", message("token-bueno"))).data).toBe("ok");
  });

  it("el honeypot y los campos inválidos se resuelven antes del captcha", async () => {
    const address = ip();
    clearIp(address);
    const client = fromIp(address);
    expect((await client.rpc("submit_contact_message", { ...message(), p_website: "https://spam.invalid" })).data).toBe("ok");
    expect((await client.rpc("submit_contact_message", { ...message("token-bueno"), p_email: "no-es-correo" })).error?.code).toBe("22023");
    expect(calls).toEqual([]);
  });

  it("una verificación lenta de una IP no deja en fila a las demás (sin candado global durante la llamada)", async () => {
    const [slowIp, fastIp] = [ip(), `198.51.100.${Math.floor(Math.random() * 250) + 1}`];
    clearIp(slowIp);
    clearIp(fastIp);
    // .then() envía la petición ya; el builder de supabase-js es perezoso.
    const slow = fromIp(slowIp).rpc("submit_contact_message", message("token-lento")).then((result) => result);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const started = Date.now();
    expect((await fromIp(fastIp).rpc("submit_contact_message", message("token-bueno"))).data).toBe("ok");
    expect(Date.now() - started).toBeLessThan(900);
    expect((await slow).data).toBe("ok");
  });
});
