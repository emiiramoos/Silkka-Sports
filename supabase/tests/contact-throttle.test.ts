/**
 * S-02 · Límite de intentos del formulario público de contacto (migración 4800).
 * IPs de documentación (RFC 5737) y correos ficticios.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { ANON_KEY, API_URL } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const fromIp = (ip?: string) => createClient(API_URL, ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: ip ? { "cf-connecting-ip": ip } : {} },
});
const message = () => ({
  p_name: "Contacto ficticio", p_email: `limite.${randomUUID()}@demo.silkka.test`,
  p_kind: "other", p_message: "Mensaje ficticio para probar el límite.",
});
const ip = () => `203.0.113.${Math.floor(Math.random() * 250) + 1}`;

describe("límite de intentos del contacto", () => {
  it("5 mensajes por hora por IP aunque cambie el correo; otra IP sigue pudiendo", async () => {
    const address = ip();
    sql(`delete from app.public_attempts where key_hash = extensions.digest('silkka-ip:${address}', 'sha256')`);
    const client = fromIp(address);
    for (let i = 0; i < 5; i++) expect((await client.rpc("submit_contact_message", message())).error).toBeNull();
    const blocked = await client.rpc("submit_contact_message", message());
    expect(blocked.error?.hint).toBe("rate_limited");
    const other = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    sql(`delete from app.public_attempts where key_hash = extensions.digest('silkka-ip:${other}', 'sha256')`);
    expect((await fromIp(other).rpc("submit_contact_message", message())).error).toBeNull();
    // No se guarda la IP, solo su hash; y x-forwarded-for no sirve para saltarse el límite.
    expect(sql(`select count(*) from app.public_attempts where encode(key_hash, 'escape') like '%${address}%'`)).toBe("0");
    const spoof = createClient(API_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { "cf-connecting-ip": address, "x-forwarded-for": "192.0.2.10" } },
    });
    expect((await spoof.rpc("submit_contact_message", message())).error?.hint).toBe("rate_limited");
  });

  it("el freno global detiene una ráfaga distribuida", async () => {
    const marker = randomUUID();
    sql(`insert into app.public_attempts (bucket, key_hash, tried_at)
      select 'contact', extensions.digest('prueba-global:${marker}:' || g, 'sha256'), clock_timestamp() from generate_series(1, 200) g`);
    try {
      expect((await fromIp(ip()).rpc("submit_contact_message", message())).error?.hint).toBe("rate_limited");
      expect((await fromIp().rpc("submit_contact_message", message())).error?.hint).toBe("rate_limited");
    } finally {
      sql(`delete from app.public_attempts where key_hash in (
        select extensions.digest('prueba-global:${marker}:' || g, 'sha256') from generate_series(1, 200) g)`);
    }
    expect((await fromIp().rpc("submit_contact_message", message())).error).toBeNull();
  });
});
