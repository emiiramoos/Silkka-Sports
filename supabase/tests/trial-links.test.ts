/** L8 · Links de prueba gratis (migración 7600): únicos, de un solo uso, cancelables y con vencimiento.
 *  Cuentas y ligas ficticias, solo en Supabase local. */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, confirmedFixture, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const mode = (value: string) => sql(`update public.platform_settings set value = '"${value}"' where key = 'billing.mode'`);
const PRICE = 250000;

async function account(label: string) {
  const address = `prueba.${label}.${randomUUID().slice(0, 8)}@demo.silkka.test`;
  const { id, client } = await confirmedFixture(address);
  const docs = (await client.rpc("my_pending_legal", { p_organizer: true })).data as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  return { id, client, address };
}
async function link(credentials = 200, days = 30) {
  const { data, error } = await admin.rpc("admin_create_trial_link", { p_credentials: credentials, p_days: days, p_note: "Liga ficticia de prueba" });
  expect(error).toBeNull();
  return data as { id: string; token: string; expires_at: string };
}
const claim = (client: SupabaseClient, token: string) => client.rpc("claim_trial_link", { p_token: token });
const status = async (client: SupabaseClient, token: string) => ((await client.rpc("trial_link", { p_token: token })).data as { status: string }).status;
const start = (client: SupabaseClient) => client.rpc("start_license", { p_organization: "Organización ficticia a prueba", p_total_cents: PRICE });
const until = (org: string) => sql(`select to_json(free_until)#>>'{}' from public.subscriptions where organization_id = '${org}'`);

let admin: SupabaseClient;
beforeAll(async () => { admin = await signIn("superadmin@demo.silkka.test"); mode("invite"); });
afterAll(() => { mode("simulated"); });

describe("links de prueba gratis", () => {
  it("cada link es distinto y la base solo guarda su huella", async () => {
    const links = await Promise.all(Array.from({ length: 12 }, () => link()));
    expect(new Set(links.map((l) => l.token)).size).toBe(12);
    for (const l of links) expect(l.token).toMatch(/^[0-9a-f]{64}$/);
    expect(sql(`select count(*) from app.courtesy_grants g where to_jsonb(g)::text like '%${links[0]!.token}%'`)).toBe("0");
    expect(sql(`select count(*) from public.audit_log a where to_jsonb(a)::text like '%${links[0]!.token}%'`)).toBe("0");
    // Ni a mano se puede repetir una huella.
    expect(() => sql(`insert into app.courtesy_grants (token_hash, trial_days, categories, credentials, note, expires_at)
      select token_hash, 30, 1, 0, 'repetido', now() + interval '1 day' from app.courtesy_grants where id = '${links[0]!.id}'`)).toThrow();
    // El superadmin ve el estado, no el link.
    const list = (await admin.rpc("admin_courtesies")).data as { id: string; status: string; link: boolean }[];
    expect(list.find((g) => g.id === links[0]!.id)).toMatchObject({ status: "open", link: true, trial_days: 30, credentials: 200, categories: 1 });
    expect(JSON.stringify(list)).not.toContain(links[0]!.token);
  });

  it("si varias personas lo usan a la vez, solo una se lo queda", async () => {
    const people = await Promise.all(["uno", "dos", "tres", "cuatro"].map(account));
    for (let round = 0; round < 3; round += 1) {
      const { id, token } = await link();
      const results = await Promise.all(people.map((p) => claim(p.client, token)));
      expect(results.filter((r) => !r.error)).toHaveLength(1);
      for (const r of results) if (r.error) expect(r.error.hint).toBe("link_used");
      const winner = results.findIndex((r) => !r.error);
      expect(sql(`select claimed_by from app.courtesy_grants where id = '${id}'`)).toBe(people[winner]!.id);
      const loser = people[(winner + 1) % 4]!;
      expect([await status(people[winner]!.client, token), await status(loser.client, token), await status(anon(), token)]).toEqual(["mine", "used", "used"]);
      // Quien no lo ganó tampoco puede activar una liga.
      expect((await start(loser.client)).error?.hint).toBe("invite_required");
      expect((await admin.rpc("admin_cancel_invite", { p_id: id })).error).toBeNull();
    }
  });

  it("verlo no lo gasta; al activarse da 30 días y ya no vuelve a servir", async () => {
    const [u, other] = await Promise.all([account("activa"), account("tarde")]);
    const { token } = await link();
    for (let i = 0; i < 3; i += 1) expect(await status(anon(), token)).toBe("open");
    expect((await anon().rpc("claim_trial_link", { p_token: token })).error).not.toBeNull();
    expect((await claim(u.client, token)).error).toBeNull();
    expect((await claim(u.client, token)).error).toBeNull(); // doble clic de la misma persona
    expect((await u.client.rpc("billing_info")).data).toMatchObject({ invite: { categories: 1, credentials: 200, trial_days: 30 } });

    // Dos activaciones a la vez entregan una sola liga.
    const both = await Promise.all([start(u.client), start(u.client)]);
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    const org = both.find((r) => !r.error)!.data as string;
    expect(sql(`select count(*) || '|' || sum(price_cents) from public.category_licenses where organization_id = '${org}'`)).toBe("1|0");
    expect(sql(`select sum(quantity) from public.credential_purchases where organization_id = '${org}'`)).toBe("200");
    const days = (Date.parse(until(org)) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9); expect(days).toBeLessThanOrEqual(30);

    for (const p of [u, other]) expect((await claim(p.client, token)).error?.hint).toBe("link_used");
    expect([await status(u.client, token), await status(other.client, token), await status(anon(), token)]).toEqual(["used", "used", "used"]);
    // La base tampoco deja reabrirlo.
    const id = sql(`select id from app.courtesy_grants where organization_id = '${org}'`);
    for (const change of ["used_at = null, organization_id = null", "claimed_at = null", "token_hash = sha256('x')", `claimed_by = '${other.id}'`]) {
      expect(() => sql(`update app.courtesy_grants set ${change} where id = '${id}'`)).toThrow();
    }
    // Una prueba por cuenta: el segundo link se rechaza sin gastarse.
    const second = await link();
    expect((await claim(u.client, second.token)).error?.hint).toBe("trial_used");
    expect(await status(other.client, second.token)).toBe("open");
    expect((await claim(other.client, second.token)).error).toBeNull();
  });

  it("no sirve cancelado, vencido, inventado, ni con el correo sin confirmar", async () => {
    const u = await account("no");
    const cancelled = await link();
    expect((await admin.rpc("admin_cancel_invite", { p_id: cancelled.id })).error).toBeNull();
    expect((await admin.rpc("admin_cancel_invite", { p_id: cancelled.id })).error).not.toBeNull();
    expect((await claim(u.client, cancelled.token)).error?.hint).toBe("link_cancelled");

    const expired = await link();
    expect((Date.parse(expired.expires_at) - Date.now()) / 86400000).toBeCloseTo(15, 1);
    sql(`update app.courtesy_grants set expires_at = now() - interval '1 minute' where id = '${expired.id}'`);
    expect((await claim(u.client, expired.token)).error?.hint).toBe("link_expired");
    expect([await status(u.client, cancelled.token), await status(u.client, expired.token)]).toEqual(["cancelled", "expired"]);

    const good = await link();
    for (const bad of ["ab".repeat(32), "", "x", good.token.toUpperCase(), `${good.token} `]) {
      expect((await claim(u.client, bad)).error?.hint).toBe("link_invalid");
      expect(await status(u.client, bad)).toBe("invalid");
    }
    sql(`update auth.users set email_confirmed_at = null where id = '${u.id}'`);
    expect((await claim(u.client, good.token)).error).not.toBeNull();
    sql(`update auth.users set email_confirmed_at = now() where id = '${u.id}'`);
    expect(await status(u.client, good.token)).toBe("open");

    // Tomado pero cancelado antes de activar: tampoco se activa.
    expect((await claim(u.client, good.token)).error).toBeNull();
    expect((await admin.rpc("admin_cancel_invite", { p_id: good.id })).error).toBeNull();
    expect((await start(u.client)).error?.hint).toBe("invite_required");
  });

  it("al vencer queda en solo lectura; el superadmin la alarga o la deja activa", async () => {
    const [u, outsider] = await Promise.all([account("vence"), account("ajena")]);
    const { token } = await link(5, 30);
    expect((await claim(u.client, token)).error).toBeNull();
    const { data: org } = await start(u.client);
    const venue = (name: string) => u.client.from("venues").insert({ organization_id: org, name }).select("id");
    expect((await venue("Cancha ficticia 1")).error).toBeNull();

    // Los permisos normales no alcanzan para moverle la fecha.
    expect((await u.client.from("subscriptions").update({ free_until: null }).eq("organization_id", org).select()).data ?? []).toEqual([]);
    for (const c of [u.client, outsider.client, anon()]) {
      expect((await c.rpc("admin_set_trial", { p_org: org, p_days: null, p_seen: until(org), p_note: "intento ficticio" })).error?.code).toBe("42501");
      expect((await c.rpc("admin_create_trial_link", { p_credentials: 200, p_days: 30, p_note: "intento ficticio" })).error?.code).toBe("42501");
    }
    expect((await outsider.client.from("subscriptions").select("free_until").eq("organization_id", org)).data).toEqual([]);

    // Sin días de gracia: se cierra en cuanto termina, y todo se sigue leyendo.
    sql(`update public.subscriptions set free_until = now() - interval '1 second' where organization_id = '${org}'`);
    expect((await venue("Cancha ficticia 2")).error).not.toBeNull();
    expect((await u.client.from("venues").select("name").eq("organization_id", org)).data).toEqual([{ name: "Cancha ficticia 1" }]);
    expect((await u.client.from("subscriptions").select("status, free_until").eq("organization_id", org).single()).data?.status).toBe("active");

    const seen = until(org);
    const extend = { p_org: org, p_days: 15, p_seen: seen, p_note: "Pidió más tiempo" };
    const twice = await Promise.all([admin.rpc("admin_set_trial", extend), admin.rpc("admin_set_trial", extend)]);
    expect(twice.filter((r) => !r.error)).toHaveLength(1); // doble clic: 15 días, no 30
    const days = (Date.parse(until(org)) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(14.9); expect(days).toBeLessThanOrEqual(15);
    expect((await venue("Cancha ficticia 2")).error).toBeNull();

    for (const [p_days, p_note] of [[0, "motivo"], [91, "motivo"], [5, ""], [5, "ana@ficticia.mx"]] as const) {
      expect((await admin.rpc("admin_set_trial", { p_org: org, p_days, p_seen: until(org), p_note })).error?.code).toBe("22023");
    }
    expect((await admin.rpc("admin_set_trial", { p_org: org, p_days: null, p_seen: until(org), p_note: "Pagó por transferencia" })).error).toBeNull();
    expect(until(org)).toBe("");
    expect((await venue("Cancha ficticia 3")).error).toBeNull();
    expect((await admin.rpc("admin_set_trial", { ...extend, p_seen: seen })).error?.code).toBe("P0002");
    expect(sql(`select string_agg(action, ',' order by created_at) from public.audit_log where organization_id = '${org}' and action like 'trial.%'`)).toBe("trial.extend,trial.activate");
  });

  it("con el correo configurado pide el código, y no se pisa con una invitación por correo", async () => {
    const u = await account("doble");
    const open = await link();
    expect((await admin.rpc("admin_invite_league", { p_email: u.address, p_categories: 2, p_credentials: 0, p_note: "Liga ficticia" })).error).toBeNull();
    expect((await claim(u.client, open.token)).error?.hint).toBe("invite_ready");
    expect(await status(u.client, open.token)).toBe("open");
    // La invitación por correo sigue sin fecha de fin.
    const { data: org } = await start(u.client);
    expect(until(org as string)).toBe("");

    const t = await account("codigo");
    expect((await claim(t.client, open.token)).error).toBeNull();
    const trial = (await start(t.client)).data as string;
    const pending = await link();
    sql("select vault.create_secret('re_llave_ficticia', 'resend_api_key')");
    try {
      expect((await admin.rpc("admin_create_trial_link", { p_credentials: 200, p_days: 30, p_note: "Liga ficticia" })).error?.hint).toBe("verificacion_requerida");
      expect((await admin.rpc("admin_cancel_invite", { p_id: pending.id })).error?.hint).toBe("verificacion_requerida");
      expect((await admin.rpc("admin_set_trial", { p_org: trial, p_days: 5, p_seen: until(trial), p_note: "Más tiempo" })).error?.hint).toBe("verificacion_requerida");
      expect((await admin.rpc("admin_set_subscription_status", { p_org: trial, p_status: "active", p_reason: "Motivo ficticio" })).error?.hint).toBe("verificacion_requerida");
      // A quien recibe el link no se le pide ese código.
      const v = await account("sin-codigo");
      expect((await claim(v.client, pending.token)).error).toBeNull();
      expect((await start(v.client)).error).toBeNull();
    } finally { sql("delete from vault.secrets where name = 'resend_api_key'"); }
  });

  it("una cuenta no junta dos pruebas: ni cambiando de correo, ni activando una mientras toma otra", async () => {
    const u = await account("junta");
    const [a, b] = [await link(), await link()];
    expect((await claim(u.client, a.token)).error).toBeNull();
    // El link sigue a la cuenta, no al correo: con otro correo tampoco puede tomar el segundo.
    sql(`update auth.users set email = 'otro.${u.address}' where id = '${u.id}'`);
    expect((await claim(u.client, b.token)).error?.hint).toBe("invite_ready");
    // Otra persona con el correo anterior no hereda la prueba.
    const heir = await account("hereda");
    sql(`update auth.users set email = '${u.address}' where id = '${heir.id}'`);
    expect((await heir.client.rpc("billing_info")).data).toMatchObject({ invite: null });

    const [started, second] = await Promise.all([start(u.client), claim(u.client, b.token)]);
    expect(started.error).toBeNull();
    expect(["invite_ready", "trial_used"]).toContain(second.error?.hint);
    expect(await status(anon(), b.token)).toBe("open");
    // Última barrera, aunque falle otra función.
    expect(() => sql(`update app.courtesy_grants set claimed_by = '${u.id}', claimed_at = now(), used_at = now() where id = '${b.id}'`)).toThrow();

    // Con link guardado y una invitación por correo, activa la del correo y el link deja de servir.
    const both = await account("ambas");
    expect((await claim(both.client, b.token)).error).toBeNull();
    expect((await admin.rpc("admin_invite_league", { p_email: both.address, p_categories: 2, p_credentials: 0, p_note: "Liga ficticia" })).error).toBeNull();
    const { data: org } = await start(both.client);
    expect(until(org as string)).toBe("");
    expect((await both.client.rpc("billing_info")).data).toMatchObject({ invite: null });

    // Borrar la cuenta que lo tomó no lo vuelve a abrir.
    const c = await link();
    // Sin textos legales aceptados: una cuenta que ya los aceptó no se puede borrar.
    const gone = await confirmedFixture(`prueba.borrada.${randomUUID().slice(0, 8)}@demo.silkka.test`);
    expect((await claim(gone.client, c.token)).error).toBeNull();
    sql(`delete from auth.users where id = '${gone.id}'`);
    expect(await status(heir.client, c.token)).toBe("used");
    expect((await claim(heir.client, c.token)).error?.hint).toBe("link_used");
  });

  it("al vencer también se cierran el alta a medias y los pases sin canjear", async () => {
    const [u, coach] = await Promise.all([account("alta"), account("coach")]);
    expect((await claim(u.client, (await link()).token)).error).toBeNull();
    const org = (await start(u.client)).data as string;
    const save = () => u.client.rpc("save_signup", { p_step: 1, p_org: org, p_data: { fullName: "Persona ficticia", phone: "55 1234 5678" } });
    const logo = (name: string) => sql(`begin; select set_config('request.jwt.claims', '{"sub":"${u.id}","role":"authenticated"}', true); select app.manage_league_logo('${name}'); rollback;`).split("\n").pop();
    const path = sql(`select organization_id || '/' || league_id || '/logo' from app.organizer_signup where organization_id = '${org}'`);
    expect((await save()).error).toBeNull();
    expect(logo(path)).toBe("t");
    const code = sql(`select code from public.category_licenses where organization_id = '${org}'`);
    const redeem = () => coach.client.rpc("redeem_coach_pass", { p_code: code, p_email: coach.address });
    sql(`update public.subscriptions set free_until = now() - interval '1 second' where organization_id = '${org}'`);
    expect((await save()).error?.hint).toBe("subscription_not_writable");
    expect(logo(path)).toBe("f");
    expect((await redeem()).error?.hint).toBe("subscription_not_writable");
    expect(sql(`select app.link_is_licensed('${org}', gen_random_uuid())`)).toBe("f");
    expect((await admin.rpc("admin_set_trial", { p_org: org, p_days: 5, p_seen: until(org), p_note: "Pidió más tiempo" })).error).toBeNull();
    expect((await save()).error).toBeNull();
    expect((await redeem()).data).toBe("saved");
  });

  it("fuera del modo de invitación los links no hacen nada", async () => {
    const [u, l] = [await account("modo"), await link()];
    mode("simulated");
    try {
      expect(await status(u.client, l.token)).toBe("invalid");
      expect((await claim(u.client, l.token)).error).not.toBeNull();
      expect((await admin.rpc("admin_create_trial_link", { p_credentials: 1, p_days: 30, p_note: "Liga ficticia" })).error).not.toBeNull();
    } finally { mode("invite"); }
    expect(await status(u.client, l.token)).toBe("open");
  });
});
