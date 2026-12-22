/** L1 · Ligas invitadas (migración 6900): sin invitación nadie se activa ni compra; el superadmin
 *  invita por correo o agrega cortesías. Cuentas y ligas ficticias, solo en Supabase local. */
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
  const address = `invitada.${label}.${randomUUID().slice(0, 8)}@demo.silkka.test`;
  const { id, client } = await confirmedFixture(address);
  const docs = (await client.rpc("my_pending_legal", { p_organizer: true })).data as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  return { id, client, address };
}
const start = (client: SupabaseClient) => client.rpc("start_license", { p_organization: "Organización ficticia invitada", p_total_cents: PRICE });
const invite = (client: SupabaseClient, email: string, categories = 3, credentials = 40) =>
  client.rpc("admin_invite_league", { p_email: email, p_categories: categories, p_credentials: credentials, p_note: "Liga piloto ficticia" });

let admin: SupabaseClient;
beforeAll(async () => { admin = await signIn("superadmin@demo.silkka.test"); mode("invite"); });
afterAll(() => { mode("simulated"); });

describe("ligas invitadas", () => {
  it("sin invitación no se activa ni compra nadie", async () => {
    const u = await account("sin");
    expect((await u.client.rpc("billing_info")).data).toEqual({ mode: "invite", ready: true, invite: null });
    expect((await start(u.client)).error?.hint).toBe("invite_required");
    expect(sql(`select count(*) from public.organizations where created_by = '${u.id}'`)).toBe("0");
    expect((await u.client.rpc("create_checkout", { p_kind: "start_license", p_params: { p_organization: "X ficticia", p_total_cents: PRICE } })).error?.hint).toBe("billing_not_stripe");
    // Player Plus simulado tampoco se regala en un sitio real.
    expect((await u.client.rpc("activate_player_plus")).error).not.toBeNull();
  });

  it("la invitación entrega sus categorías y credenciales una sola vez, en $0", async () => {
    const u = await account("con");
    expect((await invite(admin, `  ${u.address.toUpperCase()} `)).error).toBeNull();
    expect((await u.client.rpc("billing_info")).data).toMatchObject({ mode: "invite", invite: { categories: 3, credentials: 40 } });
    const { data: org, error } = await start(u.client);
    expect(error).toBeNull();
    expect(sql(`select count(*) || '|' || sum(price_cents) from public.category_licenses where organization_id = '${org}'`)).toBe("3|0");
    expect(sql(`select quantity || '|' || total_cents || '|' || provider from public.credential_purchases where organization_id = '${org}'`)).toBe("40|0|courtesy");
    expect(sql(`select (email is null) || '|' || (used_at is not null) from app.courtesy_grants where organization_id = '${org}'`)).toBe("true|true");
    expect((await u.client.rpc("billing_info")).data).toMatchObject({ invite: null });

    // El alta termina sin cobrar; pedir categorías extra se rechaza.
    const save = async (step: number, data: object) => expect((await u.client.rpc("save_signup", { p_step: step, p_org: org, p_data: data })).error).toBeNull();
    await save(1, { fullName: "Persona ficticia", phone: "55 1234 5678" });
    await save(2, { name: "Liga ficticia invitada", city: "Ciudad ficticia", country: "México" });
    await save(3, { modality: "f7", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" });
    await save(4, { quantity: 2 });
    expect((await u.client.rpc("finish_signup", { p_org: org, p_quantity: 2, p_total_cents: PRICE })).error?.hint).toBe("purchases_closed");
    await save(4, { quantity: 1 });
    expect((await u.client.rpc("finish_signup", { p_org: org, p_quantity: 1, p_total_cents: 0 })).error).toBeNull();
    expect((await u.client.rpc("purchase_credentials", { p_org: org, p_quantity: 25 })).error?.hint).toBe("purchases_closed");

    // Usa sus tres licencias; la cuarta categoría ya no se puede pagar.
    const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const league = sql(`select id from public.leagues where organization_id = '${org}'`);
    const { data: comp, error: failed } = await u.client.rpc("create_tournament", { p_org: org, p_name: "Torneo ficticio", p_league: league, p_starts_on: day(1), p_ends_on: day(90) });
    expect(failed).toBeNull();
    for (const [i, name] of ["Libre", "Juvenil", "Infantil", "Máster"].entries()) {
      const cat = (await u.client.rpc("draft_category", { p_org: org, p_competition: comp, p_name: `${name} ficticia` })).data;
      const done = await u.client.rpc("license_category", { p_org: org, p_competition: comp, p_category: cat, p_expected_cents: i < 3 ? 0 : PRICE });
      if (i < 3) expect(done.error).toBeNull(); else expect(done.error?.hint).toBe("purchases_closed");
    }

    // El superadmin agrega una cortesía a la organización que ya existe.
    const grant = { p_org: org, p_categories: 1, p_credentials: 0, p_note: "Categoría extra del piloto", p_request: randomUUID() };
    // Repetir la misma (doble clic o respuesta perdida), incluso a la vez, la entrega una sola vez.
    const twice = await Promise.all([admin.rpc("admin_grant_courtesy", grant), admin.rpc("admin_grant_courtesy", grant)]);
    expect(twice.map((r) => r.error)).toEqual([null, null]);
    expect(twice[0]!.data).toBe(twice[1]!.data);
    expect((await admin.rpc("admin_grant_courtesy", { ...grant, p_request: null })).error?.code).toBe("22023");
    expect((await admin.rpc("admin_grant_courtesy", { ...grant, p_request: randomUUID(), p_note: "Para ana@ficticia.mx" })).error?.code).toBe("22023");
    expect(sql(`select count(*) from public.category_licenses where organization_id = '${org}' and category_id is null and purchased_by = '${u.id}'`)).toBe("1");
    const list = (await admin.rpc("admin_courtesies", { p_org: org })).data as { status: string; email: string | null }[];
    expect(list.map((g) => [g.status, g.email])).toEqual([["used", null], ["used", null]]);
  });

  it("una invitación cancelada, vencida, ajena o de un correo sin confirmar no sirve", async () => {
    const [cancelled, expired, other, unconfirmed] = await Promise.all(["cancelada", "vencida", "otra", "sin-confirmar"].map(account));
    const id = (await invite(admin, cancelled!.address)).data;
    expect((await admin.rpc("admin_cancel_invite", { p_id: id })).error).toBeNull();
    expect((await admin.rpc("admin_cancel_invite", { p_id: id })).error).not.toBeNull();
    expect((await start(cancelled!.client)).error?.hint).toBe("invite_required");

    await invite(admin, expired!.address);
    // Con una invitación de otra persona abierta, la ajena sigue sin poder usarla.
    expect((await start(other!.client)).error?.hint).toBe("invite_required");
    expect(sql(`select count(*) from app.courtesy_grants where email = '${expired!.address}'`)).toBe("1");
    sql(`update app.courtesy_grants set expires_at = now() - interval '1 minute' where email = '${expired!.address}'`);
    expect((await start(expired!.client)).error?.hint).toBe("invite_required");
    // La lista ya no enseña el correo vencido y la limpieza diaria lo borra sin marcarla como cancelada.
    const rows = (await admin.rpc("admin_courtesies")).data as { status: string; email: string | null }[];
    expect(rows.filter((r) => r.status === "expired").every((r) => r.email === null)).toBe(true);
    const job = sql("select command from cron.job where jobname = 'silkka-limpieza'");
    expect(sql(`begin; ${job}; select count(*) || '|' || count(*) filter (where cancelled_at is not null) from app.courtesy_grants where expires_at <= now() and email is null and used_at is null; rollback;`)).toMatch(/^[1-9]\d*\|0$/);

    await invite(admin, unconfirmed!.address);
    sql(`update auth.users set email_confirmed_at = null where id = '${unconfirmed!.id}'`);
    expect((await start(unconfirmed!.client)).error).not.toBeNull();
    sql(`update auth.users set email_confirmed_at = now() where id = '${unconfirmed!.id}'`);

    // Dos altas a la vez con la misma invitación: solo una se activa.
    const both = await Promise.all([start(unconfirmed!.client), start(unconfirmed!.client)]);
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    // Una invitación nueva sustituye a la abierta y borra el correo de la vencida.
    await invite(admin, other!.address, 1, 0);
    expect((await invite(admin, other!.address, 2, 0)).error).toBeNull();
    expect(sql(`select count(*) || '|' || max(categories) from app.courtesy_grants where email = '${other!.address}'`)).toBe("1|2");
    expect(sql(`select count(*) from app.courtesy_grants where email = '${expired!.address}'`)).toBe("0");
  });

  it("solo el superadmin invita, y nadie lee la lista por la API", async () => {
    const [u, target] = await Promise.all([account("curiosa"), account("destino")]);
    const open = (await invite(admin, target.address)).data as string;
    const org = sql("select organization_id from public.subscriptions where plan_id = 'silkka_pro' and status = 'active' limit 1");
    for (const client of [u.client, anon()]) {
      expect((await invite(client, u.address)).error).not.toBeNull();
      expect((await client.rpc("admin_courtesies")).error).not.toBeNull();
      expect((await client.rpc("admin_cancel_invite", { p_id: open })).error?.code).toBe("42501");
      expect((await client.rpc("admin_grant_courtesy", { p_org: org, p_categories: 1, p_credentials: 0, p_note: "nota ficticia", p_request: randomUUID() })).error?.code).toBe("42501");
    }
    expect(sql(`select email is not null from app.courtesy_grants where id = '${open}'`)).toBe("t");
    expect(sql(`select has_table_privilege('authenticated', 'app.courtesy_grants', 'select') or has_table_privilege('anon', 'app.courtesy_grants', 'select')`)).toBe("f");
    for (const [email, categories, credentials] of [["sin-arroba", 1, 0], [u.address, 0, 0], [u.address, 101, 0], [u.address, 1, 5001]] as const) {
      expect((await invite(admin, email, categories, credentials)).error).not.toBeNull();
    }
    // Con el correo configurado pide el código, como cualquier cambio de precio.
    sql("select vault.create_secret('re_llave_ficticia', 'resend_api_key')");
    try {
      expect((await invite(admin, u.address)).error?.hint).toBe("verificacion_requerida");
      expect((await admin.rpc("admin_cancel_invite", { p_id: open })).error?.hint).toBe("verificacion_requerida");
    }
    finally { sql("delete from vault.secrets where name = 'resend_api_key'"); }
  });

  it("los otros modos siguen igual", async () => {
    mode("simulated");
    try {
      const u = await account("simulada");
      expect((await u.client.rpc("billing_info")).data).toEqual({ mode: "simulated", ready: true });
      expect((await invite(admin, u.address)).error).not.toBeNull();
      const { data: org } = await start(u.client);
      expect(sql(`select price_cents from public.category_licenses where organization_id = '${org}'`)).toBe(String(PRICE));
    } finally { mode("invite"); }
  });
});
