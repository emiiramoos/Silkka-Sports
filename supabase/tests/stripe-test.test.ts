/**
 * T-11 · Stripe Checkout en modo de prueba (migración 5900).
 * Un servidor simulado sustituye a la API de Stripe; la BD lo alcanza por la red de Docker.
 * Llaves, cuentas, organizaciones e importes ficticios. Nunca se llama a Stripe real.
 */
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anon, confirmedFixture, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const KEY = ["sk", "test", "llaveFicticiaDePrueba0123456789"].join("_"); // ficticia, armada en partes
const PRICE = 250000;
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);
const setMode = (mode: string) => sql(`update public.platform_settings set value = '"${mode}"' where key = 'billing.mode'`);

type Session = { id: string; mode: string; amount_total: number; currency: string; client_reference_id: string; status: string; payment_status: string; payment_intent: string | null };
type Call = { method: string; path: string; auth?: string; idempotency?: string; form?: URLSearchParams };
let server: Server;
let mockUrl = "";
let calls: Call[] = [];
const sessions = new Map<string, Session>();
let nextId = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const call: Call = { method: req.method ?? "", path: req.url ?? "", auth: req.headers.authorization,
        idempotency: req.headers["idempotency-key"] as string | undefined };
      res.setHeader("content-type", "application/json");
      if (req.method === "POST" && req.url === "/v1/checkout/sessions") {
        const form = new URLSearchParams(raw);
        call.form = form;
        const id = nextId || `cs_test_${randomUUID().replace(/-/g, "")}`;
        nextId = "";
        sessions.set(id, { id, mode: "payment", amount_total: Number(form.get("line_items[0][price_data][unit_amount]")),
          currency: form.get("line_items[0][price_data][currency]") ?? "", client_reference_id: form.get("client_reference_id") ?? "",
          status: "open", payment_status: "unpaid", payment_intent: null });
        calls.push(call);
        res.end(JSON.stringify({ id, url: `https://checkout.stripe.com/c/pay/${id}` }));
        return;
      }
      const match = /^\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)$/.exec(req.url ?? "");
      calls.push(call);
      if (req.method === "GET" && match && sessions.has(match[1]!)) { res.end(JSON.stringify(sessions.get(match[1]!))); return; }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: `No such session ${raw}` } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  mockUrl = `http://${sql("select host(inet_client_addr())")}:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  setMode("simulated");
  sql("delete from vault.secrets where name in ('stripe_secret_key', 'stripe_api_url', 'stripe_webhook_secret')");
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  calls = [];
  setMode("stripe_test");
  setVault("stripe_secret_key", KEY);
  setVault("stripe_api_url", mockUrl);
});

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data;
}
async function account(label: string) {
  const address = `pago.${label}.${randomUUID().slice(0, 8)}@demo.silkka.test`;
  const { id, client } = await confirmedFixture(address);
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  return { id, client, address };
}
const pay = (sessionId: string, patch: Partial<Session> = {}) =>
  sessions.set(sessionId, { ...sessions.get(sessionId)!, status: "complete", payment_status: "paid", payment_intent: "pi_test_ficticio", ...patch });
const sessionOf = (order: string) => sql(`select stripe_session_id from public.payment_orders where id = '${order}'`);
type Checkout = { status: string; order?: string; url?: string };
type Applied = { status: string; kind: string; result?: { id: string; org: string }; error?: string };
const checkout = async (client: SupabaseClient, kind: string, params: Record<string, unknown>) =>
  must(await client.rpc("create_checkout", { p_kind: kind, p_params: params })) as Checkout;
// Cada orden se consulta en Stripe como mucho cada 3 s; en las pruebas se libera antes de consultar.
const apply = async (client: SupabaseClient, order: string) => {
  sql(`update public.payment_orders set checked_at = null where id = '${order}'`);
  return must(await client.rpc("apply_paid_order", { p_order: order })) as Applied;
};

describe("Stripe en modo de prueba", () => {
  it("billing_info refleja el modo y solo acepta llaves de prueba", async () => {
    const { client } = await account("info");
    expect(must(await client.rpc("billing_info"))).toEqual({ mode: "stripe_test", ready: true });
    setVault("stripe_secret_key", ["sk", "live", "llaveFicticiaNoPermitida0123456789"].join("_")); // armada en partes: no es una llave real
    expect(must(await client.rpc("billing_info"))).toEqual({ mode: "stripe_test", ready: false });
    const denied = await client.rpc("create_checkout", { p_kind: "start_license", p_params: { p_organization: "Org ficticia", p_total_cents: PRICE } });
    expect(denied.error?.hint).toBe("stripe_not_ready");
    expect(calls).toEqual([]);
    setMode("simulated");
    expect(must(await client.rpc("billing_info"))).toEqual({ mode: "simulated", ready: true });
    expect(() => sql(`update public.platform_settings set value = '"stripe_live"' where key = 'billing.mode'`)).toThrow();
  });

  it("con Stripe la compra directa exige pagar con tarjeta y no deja nada a medias", async () => {
    const { client } = await account("directa");
    const direct = await client.rpc("start_license", { p_organization: "Org ficticia directa", p_total_cents: PRICE });
    expect(direct.error?.code).toBe("42501");
    expect(direct.error?.hint).toBe("checkout_required");
    expect(must(await client.rpc("signup_progress"))).toEqual({});
  });

  it("licencia inicial: ensaya, cobra en Stripe, confirma con Stripe y aplica una sola vez", async () => {
    const owner = await account("licencia");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia Stripe", p_total_cents: PRICE });
    expect(started.status).toBe("checkout");
    expect(started.url).toMatch(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/);
    // El ensayo no dejó organización ni licencia.
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.auth).toBe(`Bearer ${KEY}`);
    expect(post.idempotency).toBe(started.order);
    expect(post.form?.get("mode")).toBe("payment");
    expect(post.form?.get("line_items[0][price_data][currency]")).toBe("mxn");
    expect(post.form?.get("line_items[0][price_data][unit_amount]")).toBe(String(PRICE));
    expect(post.form?.get("client_reference_id")).toBe(started.order);
    expect(post.form?.get("customer_email")).toBeNull();
    // Otra pestaña con la misma compra reutiliza la misma sesión: no hay dos pagos posibles.
    expect(await checkout(owner.client, "start_license", { p_organization: " Org ficticia Stripe ", p_total_cents: String(PRICE) }))
      .toEqual(started);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(post.form?.get("success_url")).toBe(`https://silkkasports.com/pago/listo?orden=${started.order}`);

    // Antes de pagar, Stripe dice que no: sigue pendiente.
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "pending", kind: "start_license" });
    pay(sessionOf(started.order!));
    const applied = await apply(owner.client, started.order!);
    expect(applied.status).toBe("applied");
    const org = applied.result!.id;
    expect(applied.result!.org).toBe(org);
    expect(must(await owner.client.from("category_licenses").select("price_cents").eq("organization_id", org))).toEqual([{ price_cents: PRICE }]);
    expect(sql(`select count(*) from public.audit_log where action = 'license.stripe' and organization_id = '${org}'`)).toBe("1");
    expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id = '${started.order}'`)).toBe("1");

    // Volver a aplicar no da otra licencia ni vuelve a preguntar a Stripe.
    calls = [];
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "applied", result: { id: org } });
    expect(calls).toEqual([]);
    expect(sql(`select count(*) from public.category_licenses where organization_id = '${org}'`)).toBe("1");

    // Credenciales de esa organización, también por Stripe.
    const creds = await checkout(owner.client, "credentials", { p_org: org, p_quantity: " 25", ajeno: "no se guarda" });
    const credPost = calls.find((c) => c.method === "POST")?.form;
    expect(credPost?.get("line_items[0][price_data][unit_amount]")).toBe(String(25 * 5000));
    expect(credPost?.get("line_items[0][price_data][product_data][name]")).toBe("Credenciales de jugador (25)");
    expect(sql(`select params::text from public.payment_orders where id = '${creds.order}'`)).toBe(`{"p_org": "${org}", "p_quantity": 25}`);
    pay(sessionOf(creds.order!));
    const bought = await apply(owner.client, creds.order!);
    expect(bought.status).toBe("applied");
    expect(sql(`select provider || '|' || total_cents from public.credential_purchases where id = '${bought.result!.id}'`)).toBe("stripe|125000");
  });

  it("los errores de la compra llegan igual y no crean orden ni llaman a Stripe", async () => {
    const { client } = await account("validacion");
    const wrong = await client.rpc("create_checkout", { p_kind: "start_license", p_params: { p_organization: "Org", p_total_cents: 100 } });
    expect(wrong.error?.code).toBe("22023");
    expect(wrong.error?.message).toBe("El precio cambió. Recarga la página.");
    for (const kind of ["otra_cosa", null]) {
      expect((await client.rpc("create_checkout", { p_kind: kind as string, p_params: {} })).error?.code).toBe("22023");
    }
    expect(calls).toEqual([]);
    expect(sql(`select count(*) from public.payment_orders where params ->> 'p_organization' = 'Org'`)).toBe("0");
  });

  it("no aplica si Stripe no confirma el importe, la moneda o la orden", async () => {
    const { client } = await account("importe");
    for (const patch of [{ amount_total: 100 }, { currency: "usd" }, { client_reference_id: randomUUID() }, { payment_status: "unpaid" }]) {
      const started = await checkout(client, "start_license", { p_organization: "Org ficticia importe", p_total_cents: PRICE });
      pay(sessionOf(started.order!), patch);
      expect(await apply(client, started.order!)).toMatchObject({ status: "pending" });
      if (!("payment_status" in patch)) expect(sql(`select last_error is not null from public.payment_orders where id = '${started.order}'`)).toBe("t");
      sql(`update public.payment_orders set status = 'expired' where id = '${started.order}'`);
    }
    expect(must(await client.rpc("signup_progress"))).toEqual({});
  });

  it("una sesión vencida queda vencida; nadie más ve ni aplica la orden", async () => {
    const owner = await account("vencida");
    const other = await account("ajena");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia vencida", p_total_cents: PRICE });
    expect((await other.client.rpc("apply_paid_order", { p_order: started.order! })).error?.code).toBe("P0002");
    // La tabla no se lee ni se escribe directo: el estado sale solo por apply_paid_order.
    expect((await owner.client.from("payment_orders").select("status").eq("id", started.order!)).error?.code).toBe("42501");
    expect((await owner.client.from("payment_orders").update({ status: "paid" }).eq("id", started.order!)).error).not.toBeNull();
    // Una respuesta vencida de otra sesión no cierra esta orden.
    const id = sessionOf(started.order!);
    sessions.set(id, { ...sessions.get(id)!, status: "expired", id: "cs_test_otraSesionFicticia" });
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "pending" });
    sessions.set(id, { ...sessions.get(id)!, status: "expired", id });
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "expired" });
  });

  it("si ya no se puede aplicar, queda pagada con el motivo y se puede reintentar", async () => {
    const owner = await account("fallida");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia fallida", p_total_cents: PRICE });
    pay(sessionOf(started.order!));
    // Mientras tanto cambió el precio: la compra ya no corresponde al pago.
    sql(`update public.plans set category_price_cents = ${PRICE + 100} where id = 'silkka_pro'`);
    try {
      const failed = await apply(owner.client, started.order!);
      expect(failed.status).toBe("failed");
      expect(failed.error).toBe("El precio cambió. Recarga la página.");
      expect(sql(`select status || '|' || (last_error is not null) from public.payment_orders where id = '${started.order}'`)).toBe("paid|true");
      expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
    } finally { sql(`update public.plans set category_price_cents = ${PRICE} where id = 'silkka_pro'`); }
    expect((await apply(owner.client, started.order!)).status).toBe("applied");
  });

  it("si la compra no cuesta, no va a Stripe y se hace directo", async () => {
    const owner = await account("gratis");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia gratis", p_total_cents: PRICE });
    pay(sessionOf(started.order!));
    const org = (await apply(owner.client, started.order!)).result!.id;
    for (const [step, data] of [[1, { fullName: "Persona ficticia", phone: "55 1234 5678" }],
      [2, { name: "Liga ficticia gratis", city: "Ciudad ficticia", country: "México" }],
      [3, { modality: "rapido", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" }],
      [4, { quantity: 1 }]] as const) {
      expect((await owner.client.rpc("save_signup", { p_step: step, p_org: org, p_data: data })).error).toBeNull();
    }
    calls = [];
    expect(await checkout(owner.client, "finish_signup", { p_org: org, p_quantity: 1, p_total_cents: 0 })).toEqual({ status: "free" });
    expect(calls).toEqual([]);
    expect(sql(`select step from app.organizer_signup where organization_id = '${org}'`)).toBe("5");
    expect((await owner.client.rpc("finish_signup", { p_org: org, p_quantity: 1, p_total_cents: 0 })).error).toBeNull();
    expect(sql(`select step from app.organizer_signup where organization_id = '${org}'`)).toBe("6");
  });

  it("rechaza una sesión que no sea de prueba: la orden queda en error y cuenta para el límite", async () => {
    const { client, id } = await account("live");
    nextId = "cs_live_sesionRealNoPermitida";
    const res = await checkout(client, "start_license", { p_organization: "Org ficticia live", p_total_cents: PRICE });
    expect(res).toEqual({ status: "unavailable", error: "Stripe respondió algo inesperado. No se hizo ningún cargo." });
    expect(sql(`select status || '|' || (stripe_session_id is null) from public.payment_orders where user_id = '${id}'`)).toBe("error|true");
  });

  it("dos confirmaciones a la vez aplican una sola compra; las consultas a Stripe se espacian", async () => {
    const owner = await account("carrera");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia carrera", p_total_cents: PRICE });
    calls = [];
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "pending" });
    expect(must(await owner.client.rpc("apply_paid_order", { p_order: started.order! }))).toMatchObject({ status: "pending" });
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(1);
    pay(sessionOf(started.order!));
    sql(`update public.payment_orders set checked_at = null where id = '${started.order}'`);
    const both = await Promise.all([1, 2].map(async () => must(await owner.client.rpc("apply_paid_order", { p_order: started.order! })) as Applied));
    const org = both.find((b) => b.status === "applied")!.result!.id;
    expect(both.every((b) => b.status === "applied" || b.status === "pending")).toBe(true);
    expect((await apply(owner.client, started.order!)).result?.id).toBe(org);
    expect(sql(`select count(*) from public.category_licenses where organization_id = '${org}'`)).toBe("1");
    expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id = '${started.order}'`)).toBe("1");
  });

  it("sin la fila billing.mode las compras se cierran, y la fila no se puede borrar", async () => {
    expect(() => sql(`delete from public.platform_settings where key = 'billing.mode'`)).toThrow();
    expect(sql(`begin; alter table public.platform_settings disable trigger platform_settings_keep_billing_mode;
      delete from public.platform_settings where key = 'billing.mode'; select app.billing_open()::text; rollback;`)).toBe("false");
  });

  it("la tabla de órdenes tiene RLS forzado y sin escritura directa", async () => {
    expect(sql(`select relrowsecurity::text || relforcerowsecurity::text from pg_class where oid = 'public.payment_orders'::regclass`)).toBe("truetrue");
    expect(sql(`select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'payment_orders' and grantee in ('authenticated', 'anon')`)).toBe("");
  });
});

// ── T-11b · Webhook (migración 6100) ────────────────────────────────────────────────────
const WHSEC = ["whsec", "llaveFicticiaWebhook0123456789"].join("_"); // ficticia, armada en partes
const event = (type: string, object: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id: `evt_${randomUUID().replace(/-/g, "")}`, object: "event", livemode: false, type, data: { object }, ...extra });
const sign = (payload: string, t = Math.floor(Date.now() / 1000), secret = WHSEC) =>
  `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
const hook = (payload: string, signature = sign(payload)) => anon().rpc("stripe_webhook", { p_payload: payload, p_signature: signature });
const statusOf = (order: string) => sql(`select status || '|' || coalesce(paid_via, '-') from public.payment_orders where id = '${order}'`);

describe("Webhook de Stripe", () => {
  beforeEach(() => setVault("stripe_webhook_secret", WHSEC));

  it("sin secreto no está disponible; firmas falsas, viejas o de otra llave se rechazan sin tocar nada", async () => {
    const owner = await account("firma");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia firma", p_total_cents: PRICE });
    pay(sessionOf(started.order!));
    const payload = event("checkout.session.completed", sessions.get(sessionOf(started.order!)));
    sql("delete from vault.secrets where name = 'stripe_webhook_secret'");
    expect((await hook(payload)).error?.hint).toBe("webhook_not_ready");
    setVault("stripe_webhook_secret", WHSEC);
    for (const signature of [sign(payload, undefined, ["whsec", "otraLlaveFicticia0123456789"].join("_")),
      sign(payload, Math.floor(Date.now() / 1000) - 600), sign(payload + " "), "t=1,v1=00", ""]) {
      expect((await hook(payload, signature)).error?.hint).toBe("bad_signature");
    }
    expect(statusOf(started.order!)).toBe("pending|-");
    const live = event("checkout.session.completed", sessions.get(sessionOf(started.order!)), { livemode: true });
    expect((await hook(live)).error?.code).toBe("22023");
    expect(statusOf(started.order!)).toBe("pending|-");
  });

  it("si paga y no regresa, el webhook la marca pagada una sola vez y se aplica cuando vuelve", async () => {
    const owner = await account("sinregreso");
    const started = await checkout(owner.client, "start_license", { p_organization: "Org ficticia sin regreso", p_total_cents: PRICE });
    pay(sessionOf(started.order!));
    const payload = event("checkout.session.completed", sessions.get(sessionOf(started.order!)));
    expect((await hook(payload)).data).toEqual({ ok: true });
    expect((await hook(payload)).data).toEqual({ ok: true, duplicate: true });
    expect(statusOf(started.order!)).toBe("paid|webhook");
    expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id = '${started.order}'`)).toBe("1");
    // Al volver a la app ve su pago por aplicar; aplicarlo ya no pregunta a Stripe.
    expect(must(await owner.client.rpc("my_paid_orders"))).toMatchObject([{ id: started.order, kind: "start_license", amount_cents: PRICE }]);
    calls = [];
    const applied = await apply(owner.client, started.order!);
    expect(applied.status).toBe("applied");
    expect(calls).toEqual([]);
    expect(must(await owner.client.rpc("my_paid_orders"))).toEqual([]);
    // Un evento tardío de la misma sesión no cambia nada.
    expect((await hook(event("checkout.session.completed", sessions.get(sessionOf(started.order!))))).data).toEqual({ ok: true });
    expect(sql(`select result from app.stripe_events order by received_at desc limit 1`)).toBe("already_applied");
    expect(sql(`select count(*) from public.category_licenses where organization_id = '${applied.result!.id}'`)).toBe("1");
  });

  it("vencida, importe distinto, orden desconocida y eventos ajenos", async () => {
    const owner = await account("eventos");
    const a = await checkout(owner.client, "start_license", { p_organization: "Org ficticia eventos A", p_total_cents: PRICE });
    expect((await hook(event("checkout.session.expired", { ...sessions.get(sessionOf(a.order!)), status: "expired" }))).error).toBeNull();
    expect(statusOf(a.order!)).toBe("expired|-");
    const b = await checkout(owner.client, "start_license", { p_organization: "Org ficticia eventos B", p_total_cents: PRICE });
    pay(sessionOf(b.order!), { amount_total: 100 });
    await hook(event("checkout.session.completed", sessions.get(sessionOf(b.order!))));
    expect(sql(`select status || '|' || (last_error is not null) from public.payment_orders where id = '${b.order}'`)).toBe("pending|true");
    // Otra sesión que dice ser de esta orden tampoco la paga.
    await hook(event("checkout.session.completed", { ...sessions.get(sessionOf(b.order!)), id: "cs_test_otraSesionFicticia", amount_total: PRICE, payment_status: "paid", status: "complete" }));
    expect(statusOf(b.order!)).toBe("pending|-");
    await hook(event("checkout.session.completed", { client_reference_id: randomUUID() }));
    expect(sql(`select result from app.stripe_events order by received_at desc limit 1`)).toBe("unknown_order");
    await hook(event("customer.created", { id: "cus_ficticio" }));
    expect(sql(`select result from app.stripe_events order by received_at desc limit 1`)).toBe("ignored");
    expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id in ('${a.order}', '${b.order}')`)).toBe("0");
  });

  it("el superadmin ve los pagos, revisa con Stripe y anula una orden pagada sin aplicar", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const owner = await account("admin");
    expect((await owner.client.rpc("admin_payment_orders", {})).error?.code).toBe("42501");
    expect((await owner.client.rpc("admin_void_payment_order", { p_order: randomUUID(), p_reason: "Prueba" })).error?.code).toBe("42501");

    const a = await checkout(owner.client, "start_license", { p_organization: "Org ficticia admin A", p_total_cents: PRICE });
    pay(sessionOf(a.order!));
    // Sin webhook: el superadmin la revisa con Stripe.
    expect(must(await admin.rpc("admin_check_payment_order", { p_order: a.order! }))).toBe("paid");
    expect(statusOf(a.order!)).toBe("paid|admin");
    const list = must(await admin.rpc("admin_payment_orders", { p_status: "attention" })) as { id: string; buyer_email: string; status: string }[];
    expect(list.find((o) => o.id === a.order)).toMatchObject({ status: "paid", buyer_email: owner.address });

    expect((await admin.rpc("admin_void_payment_order", { p_order: a.order!, p_reason: " " })).error?.code).toBe("22023");
    expect((await admin.rpc("admin_void_payment_order", { p_order: a.order!, p_reason: "Reembolsada en Stripe (prueba)" })).error).toBeNull();
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
    expect(must(await owner.client.rpc("my_paid_orders"))).toEqual([]);
    expect(sql(`select count(*) from public.audit_log where action = 'payment.void' and entity_id = '${a.order}'`)).toBe("1");
    // Lo ya aplicado no se anula.
    const b = await checkout(owner.client, "start_license", { p_organization: "Org ficticia admin B", p_total_cents: PRICE });
    pay(sessionOf(b.order!));
    expect((await apply(owner.client, b.order!)).status).toBe("applied");
    expect((await admin.rpc("admin_void_payment_order", { p_order: b.order!, p_reason: "No debe pasar" })).error?.code).toBe("22023");
  });

  it("los eventos no se leen desde la API y el webhook solo admite la firma", async () => {
    expect(sql(`select count(*) from information_schema.role_table_grants where table_schema = 'app' and table_name = 'stripe_events'
      and grantee in ('anon', 'authenticated', 'service_role')`)).toBe("0");
    expect(sql(`select has_function_privilege('anon', 'public.stripe_webhook(text, text)', 'execute')::text
      || has_function_privilege('anon', 'public.admin_payment_orders(text, integer)', 'execute')::text
      || has_function_privilege('anon', 'public.my_paid_orders()', 'execute')::text`)).toBe("truefalsefalse");
  });
});
