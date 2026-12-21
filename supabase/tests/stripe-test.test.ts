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
import { stripeWebhook } from "../../scripts/hosted/stripe-webhook.mjs";
import { activatePro, ANON_KEY, anon, API_URL, confirmedFixture, signIn, tournamentDates } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const KEY = ["sk", "test", "llaveFicticiaDePrueba0123456789"].join("_"); // ficticia, armada en partes
const PRICE = 250000;
const setVault = (name: string, value: string) => sql(`
  delete from vault.secrets where name = '${name}';
  select vault.create_secret('${value}', '${name}');`);
const setMode = (mode: string) => sql(`update public.platform_settings set value = '"${mode}"' where key = 'billing.mode'`);

type Session = { id: string; mode: string; amount_total: number; currency: string; client_reference_id: string; status: string; payment_status: string; payment_intent: string | null; livemode: boolean; expires_at: number };
type Refund = { payment_intent: string; amount: number; status: string };
type Call = { method: string; path: string; auth?: string; idempotency?: string; form?: URLSearchParams };
let server: Server;
let mockUrl = "";
let calls: Call[] = [];
const sessions = new Map<string, Session>();
let nextId = "";
let nextUrl = "";
let refunds: Refund[] = [];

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
          status: "open", payment_status: "unpaid", payment_intent: null, livemode: false, expires_at: Number(form.get("expires_at")) });
        calls.push(call);
        res.end(JSON.stringify({ ...sessions.get(id), url: nextUrl || `https://checkout.stripe.com/c/pay/${id}#fragmento` }));
        nextUrl = "";
        return;
      }
      const match = /^\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)$/.exec(req.url ?? "");
      calls.push(call);
      const expire = /^\/v1\/checkout\/sessions\/(cs_test_[A-Za-z0-9]+)\/expire$/.exec(req.url ?? "");
      if (req.method === "POST" && expire && sessions.get(expire[1]!)?.status === "open") {
        const closed = { ...sessions.get(expire[1]!)!, status: "expired" };
        sessions.set(expire[1]!, closed);
        res.end(JSON.stringify(closed));
        return;
      }
      if (expire) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: "No abierta" } })); return; }
      const refund = /^\/v1\/refunds\?limit=100&payment_intent=(\w+)$/.exec(req.url ?? "");
      if (refund) { res.end(JSON.stringify({ data: refunds.filter((x) => x.payment_intent === refund[1]) })); return; }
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
  refunds = [];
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
  sessions.set(sessionId, { ...sessions.get(sessionId)!, status: "complete", payment_status: "paid", payment_intent: `pi_test_${randomUUID().replace(/-/g, "")}`, ...patch });
const sessionOf = (order: string) => sql(`select stripe_session_id from public.payment_orders where id = '${order}'`);
type Checkout = { status: string; order?: string; url?: string; error?: string };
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
    // Al volver a la app ve su pago por aplicar; antes de aplicarlo solo se pregunta si hubo reembolso.
    expect(must(await owner.client.rpc("my_paid_orders"))).toMatchObject([{ id: started.order, kind: "start_license", amount_cents: PRICE, organization_name: "Org ficticia sin regreso" }]);
    calls = [];
    const applied = await apply(owner.client, started.order!);
    expect(applied.status).toBe("applied");
    expect(calls.map((c) => c.path.split("?")[0])).toEqual(["/v1/refunds"]);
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
    // Un «pagada» contradictorio después de «vencida» no se entrega: queda por reembolsar.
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
    expect((await owner.client.rpc("admin_void_payment_order", { p_order: randomUUID(), p_reason: "Prueba", p_expected: "paid" })).error?.code).toBe("42501");

    const a = await checkout(owner.client, "start_license", { p_organization: "Org ficticia admin A", p_total_cents: PRICE });
    pay(sessionOf(a.order!));
    // Sin webhook: el superadmin la revisa con Stripe.
    expect(must(await admin.rpc("admin_check_payment_order", { p_order: a.order! }))).toEqual({ status: "paid", refund: null });
    expect(statusOf(a.order!)).toBe("paid|admin");
    const list = must(await admin.rpc("admin_payment_orders", { p_status: "attention" })) as { id: string; buyer_email: string; status: string }[];
    expect(list.find((o) => o.id === a.order)).toMatchObject({ status: "paid", buyer_email: owner.address });

    expect((await admin.rpc("admin_void_payment_order", { p_order: a.order!, p_reason: " ", p_expected: "paid" })).error?.code).toBe("22023");
    expect((await admin.rpc("admin_void_payment_order", { p_order: a.order!, p_reason: "Motivo interno ficticio", p_expected: "paid" })).data).toBe("void");
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
    expect(must(await owner.client.rpc("my_paid_orders"))).toEqual([]);
    expect(sql(`select count(*) from public.audit_log where action = 'payment.void' and entity_id = '${a.order}'`)).toBe("1");
    // Lo ya aplicado no se anula.
    const b = await checkout(owner.client, "start_license", { p_organization: "Org ficticia admin B", p_total_cents: PRICE });
    pay(sessionOf(b.order!));
    expect((await apply(owner.client, b.order!)).status).toBe("applied");
    expect((await admin.rpc("admin_void_payment_order", { p_order: b.order!, p_reason: "No debe pasar", p_expected: "applied" })).error?.code).toBe("22023");
  });

  it("los eventos no se leen desde la API y el webhook solo admite la firma", async () => {
    expect(sql(`select count(*) from information_schema.role_table_grants where table_schema = 'app' and table_name = 'stripe_events'
      and grantee in ('anon', 'authenticated', 'service_role')`)).toBe("0");
    expect(sql(`select has_function_privilege('anon', 'public.stripe_webhook(text, text)', 'execute')::text
      || has_function_privilege('anon', 'public.admin_payment_orders(text, integer, timestamptz, uuid)', 'execute')::text
      || has_function_privilege('anon', 'public.my_paid_orders()', 'execute')::text`)).toBe("truefalsefalse");
  });
});

// ── SEC-6200 · Cierre de REVISION-6100 ───────────────────────────────────────────────────
const row = (order: string, columns: string) => sql(`select concat_ws('|', ${columns}) from public.payment_orders where id = '${order}'`);
const release = (order: string) => sql(`update public.payment_orders set checked_at = null where id = '${order}'`);
const closed = (order: string) => sessions.get(sessionOf(order))!.status;
const completed = (order: string) => event("checkout.session.completed", sessions.get(sessionOf(order)));
const start = (client: SupabaseClient, name: string) => checkout(client, "start_license", { p_organization: name, p_total_cents: PRICE });
const review = async (admin: SupabaseClient, order: string) => {
  release(order);
  return must(await admin.rpc("admin_check_payment_order", { p_order: order })) as { status: string; refund: string | null };
};
const voidOrder = (admin: SupabaseClient, order: string, expected: string, reason = "Motivo ficticio") =>
  admin.rpc("admin_void_payment_order", { p_order: order, p_reason: reason, p_expected: expected });
async function licensed(label: string) {
  const owner = await account(label);
  const started = await start(owner.client, `Org ficticia ${label}`);
  pay(sessionOf(started.order!));
  return { ...owner, org: (await apply(owner.client, started.order!)).result!.id };
}

describe("Cierre de la revisión 6100", () => {
  let admin: SupabaseClient;
  beforeAll(async () => { admin = await signIn("superadmin@demo.silkka.test"); });
  beforeEach(() => setVault("stripe_webhook_secret", WHSEC));

  it("#1 anular una pendiente cierra la sesión en Stripe; un pago tardío deja evidencia y no se entrega", async () => {
    const owner = await account("tardio");
    const a = await start(owner.client, "Org ficticia tardía");
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("void");
    expect(closed(a.order!)).toBe("expired");
    expect(row(a.order!, "status, refund_status")).toBe("void");
    pay(sessionOf(a.order!));
    expect((await hook(completed(a.order!))).data).toEqual({ ok: true });
    expect(row(a.order!, "status, refund_status, paid_via, paid_cents, last_error is not null")).toBe(`void|pending|webhook|${PRICE}|t`);
    expect((await hook(completed(a.order!))).data).toEqual({ ok: true });
    expect(sql(`select count(*) from public.audit_log where action = 'payment.late' and entity_id = '${a.order}'`)).toBe("1");
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
    const attention = must(await admin.rpc("admin_payment_orders", { p_status: "attention" })) as { id: string; refund_status: string }[];
    expect(attention.find((o) => o.id === a.order)).toMatchObject({ refund_status: "pending" });
  });

  it("#1 una orden vencida que aparece cobrada no dice «sin cargo» y queda por reembolsar", async () => {
    const owner = await account("vencidapagada");
    const a = await start(owner.client, "Org ficticia vencida y pagada");
    sql(`update public.payment_orders set status = 'expired' where id = '${a.order}'`);
    pay(sessionOf(a.order!));
    await hook(completed(a.order!));
    expect(row(a.order!, "status, refund_status")).toBe("expired|pending");
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
  });

  it("#1 #11 si el pago entró antes de anular, no se anula; y se exige el estado que se vio", async () => {
    const owner = await account("entremedio");
    const a = await start(owner.client, "Org ficticia entremedio");
    pay(sessionOf(a.order!));
    // Aún no llega el webhook: Stripe ya no puede vencerla y dice que se pagó.
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("paid");
    expect(statusOf(a.order!)).toBe("paid|admin");
    expect((await voidOrder(admin, a.order!, "pending")).error?.hint).toBe("order_changed");
    expect(statusOf(a.order!)).toBe("paid|admin");
    expect((await apply(owner.client, a.order!)).status).toBe("applied");
  });

  it("#1 sin respuesta de Stripe no se anula una pendiente; si Stripe ya no la conoce y venció, sí", async () => {
    const owner = await account("sinstripe");
    const a = await start(owner.client, "Org ficticia sin Stripe");
    setVault("stripe_api_url", "http://127.0.0.1:9");
    expect((await voidOrder(admin, a.order!, "pending")).error?.code).toBe("P0001");
    expect(statusOf(a.order!)).toBe("pending|-");
    setVault("stripe_api_url", mockUrl);
    sessions.delete(sessionOf(a.order!));
    expect((await voidOrder(admin, a.order!, "pending")).error?.code).toBe("P0001");
    sql(`update public.payment_orders set expires_at = now() - interval '1 minute' where id = '${a.order}'`);
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("void");
  });

  it("#2 si se reembolsó en Stripe antes de aplicar, la compra no se entrega", async () => {
    const owner = await account("reembolso");
    const a = await start(owner.client, "Org ficticia reembolso");
    pay(sessionOf(a.order!));
    await hook(completed(a.order!));
    const pi = sessions.get(sessionOf(a.order!))!.payment_intent!;
    refunds = [{ payment_intent: pi, amount: PRICE, status: "succeeded" }];
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
    expect(row(a.order!, "status, refund_status, refunded_cents, refunded_at is not null")).toBe(`void|done|${PRICE}|t`);
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
  });

  it("#2 anular una pagada queda por reembolsar hasta que Stripe confirme el importe completo", async () => {
    const owner = await account("devolucion");
    const a = await start(owner.client, "Org ficticia devolución");
    pay(sessionOf(a.order!));
    await hook(completed(a.order!));
    const pi = sessions.get(sessionOf(a.order!))!.payment_intent!;
    expect((await voidOrder(admin, a.order!, "paid")).data).toBe("void");
    expect(await review(admin, a.order!)).toEqual({ status: "void", refund: "pending" });
    refunds = [{ payment_intent: pi, amount: 100, status: "succeeded" }, { payment_intent: pi, amount: PRICE, status: "failed" },
      { payment_intent: "pi_test_ajeno", amount: PRICE, status: "succeeded" }];
    expect(await review(admin, a.order!)).toEqual({ status: "void", refund: "pending" });
    expect(row(a.order!, "refunded_cents")).toBe("100");
    refunds.push({ payment_intent: pi, amount: PRICE - 100, status: "succeeded" });
    expect(await review(admin, a.order!)).toEqual({ status: "void", refund: "done" });
    expect(sql(`select count(*) from public.audit_log where action = 'payment.refunded' and entity_id = '${a.order}'`)).toBe("1");
    const attention = must(await admin.rpc("admin_payment_orders", { p_status: "attention" })) as { id: string }[];
    expect(attention.some((o) => o.id === a.order)).toBe(false);
  });

  it("#3 al minuto 26 sigue el mismo pago; al cambiar la compra se cierra el anterior; lo pagado se recupera", async () => {
    const owner = await account("minuto26");
    const a = await start(owner.client, "Org ficticia minuto 26");
    sql(`update public.payment_orders set created_at = now() - interval '26 minutes', expires_at = now() + interval '5 minutes' where id = '${a.order}'`);
    expect(await start(owner.client, "Org ficticia minuto 26")).toEqual(a);
    // Casi vencida: se cierra en Stripe antes de abrir otra.
    sql(`update public.payment_orders set expires_at = now() + interval '1 minute' where id = '${a.order}'`);
    const b = await start(owner.client, "Org ficticia minuto 26");
    expect(b.order).not.toBe(a.order);
    expect([closed(a.order!), closed(b.order!), statusOf(a.order!)]).toEqual(["expired", "open", "expired|-"]);
    const c = await start(owner.client, "Org ficticia con otro nombre");
    expect([closed(b.order!), closed(c.order!)]).toEqual(["expired", "open"]);
    // Pagó sin volver y sin webhook: al intentar otra compra igual, se recupera ese pago.
    pay(sessionOf(c.order!));
    calls = [];
    expect(await start(owner.client, "Org ficticia de nuevo")).toEqual({ status: "paid", order: c.order });
    expect(calls.some((x) => x.method === "POST" && x.path === "/v1/checkout/sessions")).toBe(false);
    expect(await start(owner.client, "Org ficticia de nuevo")).toEqual({ status: "paid", order: c.order });
    expect((await apply(owner.client, c.order!)).status).toBe("applied");
  });

  it("#3 dos paquetes distintos se pueden pagar por separado", async () => {
    const owner = await licensed("paquetes");
    const a = await checkout(owner.client, "credentials", { p_org: owner.org, p_quantity: 25 });
    const b = await checkout(owner.client, "credentials", { p_org: owner.org, p_quantity: 50 });
    expect(b.order).not.toBe(a.order);
    expect([closed(a.order!), closed(b.order!)]).toEqual(["open", "open"]);
  });

  it("#3 dos personas de la misma organización no abren dos pagos para la misma categoría", async () => {
    const [first, second] = [await account("primera"), await account("segunda")];
    const org = must(await first.client.rpc("create_organization", {
      p_name: "Org ficticia dos pagos", p_slug: `dos-${randomUUID().slice(0, 12)}`, p_plan_id: "silkka_pro" })) as string;
    await activatePro(org);
    sql(`insert into public.memberships (organization_id, user_id, role) values ('${org}', '${second.id}', 'owner')`);
    const competition = must(await first.client.rpc("create_tournament", { p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
      p_org: org, p_name: "Apertura ficticia", p_league_name: "Liga ficticia" })) as string;
    const category = must(await first.client.rpc("draft_category", { p_org: org, p_competition: competition, p_name: "Libre ficticia" })) as string;
    const params = { p_org: org, p_category: category, p_competition: competition, p_expected_cents: PRICE };
    const both = await Promise.all([first, second].map((who) => checkout(who.client, "license_category", params)));
    expect(both.map((x) => x.status).sort()).toEqual(["checkout", "unavailable"]);
    const won = both.findIndex((x) => x.status === "checkout");
    const [winner, loser] = won === 0 ? [first, second] : [second, first];
    expect(both[1 - won]!.error).toContain("está pagando esta compra");
    pay(sessionOf(both[won]!.order!));
    await hook(completed(both[won]!.order!));
    expect((await checkout(loser.client, "license_category", params)).error).toContain("ya pagó esta compra");
    expect(await checkout(winner.client, "license_category", params)).toEqual({ status: "paid", order: both[won]!.order });
    // El aviso solo lo ve quien pagó, con la organización del pago.
    expect(must(await loser.client.rpc("my_paid_orders"))).toEqual([]);
    expect(must(await winner.client.rpc("my_paid_orders"))).toMatchObject([{ organization_name: "Org ficticia dos pagos" }]);
    expect((await apply(winner.client, both[won]!.order!)).status).toBe("applied");
    expect(sql(`select price_cents || '|' || (paid_at is not null) from public.tournament_categories where id = '${category}'`)).toBe(`${PRICE}|true`);
  });

  it("#4 un aviso sin orden guarda su referencia, pide reintento y se procesa si la orden aparece", async () => {
    const owner = await account("huerfano");
    const a = await start(owner.client, "Org ficticia huérfana");
    pay(sessionOf(a.order!));
    const real = sessionOf(a.order!);
    const ghost = randomUUID();
    const payload = event("checkout.session.completed", { ...sessions.get(real), client_reference_id: ghost });
    expect((await hook(payload)).data).toEqual({ ok: true, retry: true });
    const id = JSON.parse(payload).id as string;
    expect(sql(`select result || '|' || order_id || '|' || session_id from app.stripe_events where id = '${id}'`)).toBe(`unknown_paid|${ghost}|${real}`);
    expect((must(await admin.rpc("admin_unmatched_payments")) as { order_id: string }[]).some((e) => e.order_id === ghost)).toBe(true);
    expect((await owner.client.rpc("admin_unmatched_payments")).error?.code).toBe("42501");
    // La orden aparece (transacción que tardó en confirmarse): el reenvío la paga.
    sql(`update public.payment_orders set id = '${ghost}' where id = '${a.order}'`);
    expect((await hook(payload)).data).toEqual({ ok: true });
    expect(statusOf(ghost)).toBe("paid|webhook");
    expect((await hook(payload)).data).toEqual({ ok: true, duplicate: true });
    // Pasada una hora ya no se le pide a Stripe que insista.
    const old = event("checkout.session.completed", { client_reference_id: randomUUID() });
    await hook(old);
    sql(`update app.stripe_events set received_at = now() - interval '2 hours' where id = '${JSON.parse(old).id}'`);
    expect((await hook(old)).data).toEqual({ ok: true, retry: false });
  });

  it("#4 una orden en error que Stripe sí cobró queda por reembolsar, no se entrega", async () => {
    const owner = await account("incierta");
    nextUrl = "https://checkout.stripe.com/c/pay/cs_test_otra#cs_test_esperada";
    expect((await start(owner.client, "Org ficticia incierta")).status).toBe("unavailable");
    const order = sql(`select id from public.payment_orders where user_id = '${owner.id}'`);
    const session = [...sessions.values()].find((x) => x.client_reference_id === order)!;
    pay(session.id);
    await hook(event("checkout.session.completed", sessions.get(session.id)));
    expect(row(order, "status, refund_status")).toBe("error|pending");
  });

  it("#5 las pendientes que ya debieron vencer requieren atención, y la lista tiene páginas", async () => {
    const owner = await account("antigua");
    const a = await start(owner.client, "Org ficticia antigua");
    type Row = { id: string; created_at: string; overdue: boolean; can_check: boolean };
    const attention = async () => (must(await admin.rpc("admin_payment_orders", { p_status: "attention", p_limit: 200 })) as Row[]).find((o) => o.id === a.order);
    expect(await attention()).toBeUndefined();
    sql(`update public.payment_orders set expires_at = now() - interval '20 minutes' where id = '${a.order}'`);
    expect(await attention()).toMatchObject({ overdue: true, can_check: true });
    const all = must(await admin.rpc("admin_payment_orders", { p_limit: 4 })) as Row[];
    const next = must(await admin.rpc("admin_payment_orders", { p_limit: 2, p_before: all[1]!.created_at, p_before_id: all[1]!.id })) as Row[];
    expect(next.map((o) => o.id)).toEqual(all.slice(2, 4).map((o) => o.id));
    expect(Object.keys(all[0]!)).not.toContain("stripe_session_id");
  });

  it("#8 #14 el motivo no llega a la bitácora compartida y queda claro quién hizo cada cosa", async () => {
    const owner = await account("bitacora");
    const a = await start(owner.client, "Org ficticia bitácora");
    pay(sessionOf(a.order!));
    expect(await review(admin, a.order!)).toEqual({ status: "paid", refund: null });
    await voidOrder(admin, a.order!, "paid", "Dato interno que no debe salir");
    const superadmin = sql("select id from auth.users where email = 'superadmin@demo.silkka.test'");
    expect(sql(`select string_agg(action || '|' || actor_is_platform_admin || '|' || (actor_id = '${superadmin}') || '|' || (data ? 'reason'), ',' order by id)
      from public.audit_log where entity_id = '${a.order}'`)).toBe("payment.paid|true|true|false,payment.void|true|true|false");
    const b = await start(owner.client, "Org ficticia bitácora B");
    pay(sessionOf(b.order!));
    await hook(completed(b.order!));
    expect(sql(`select (actor_id is null) || '|' || actor_is_platform_admin from public.audit_log where entity_id = '${b.order}'`)).toBe("true|false");
    // Un error interno se resume también para el superadmin.
    sql(`update public.payment_orders set last_error = '23505: duplicate key value violates unique constraint "x"' where id = '${b.order}'`);
    const list = must(await admin.rpc("admin_payment_orders", { p_status: "paid" })) as { id: string; last_error: string }[];
    expect(list.find((o) => o.id === b.order)?.last_error).toBe("No se pudo aplicar la compra.");
  });

  it("#9 dos revisiones seguidas no repiten la consulta a Stripe", async () => {
    const owner = await account("seguidas");
    const a = await start(owner.client, "Org ficticia seguidas");
    await review(admin, a.order!);
    calls = [];
    expect((await admin.rpc("admin_check_payment_order", { p_order: a.order! })).error?.hint).toBe("rate_limited");
    expect(must(await owner.client.rpc("apply_paid_order", { p_order: a.order! }))).toMatchObject({ status: "pending" });
    expect(calls).toEqual([]);
    expect((await owner.client.rpc("admin_check_payment_order", { p_order: a.order! })).error?.code).toBe("42501");
  });

  it("#12 rechaza una liga de otra sesión y una sesión que no diga que es de prueba", async () => {
    const owner = await account("discordante");
    nextUrl = "https://checkout.stripe.com/c/pay/cs_test_ajena?x=1";
    expect((await start(owner.client, "Org ficticia discordante")).status).toBe("unavailable");
    const a = await start(owner.client, "Org ficticia discordante");
    pay(sessionOf(a.order!), { livemode: true });
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "pending" });
    expect(statusOf(a.order!)).toBe("pending|-");
  });

  it("carreras: webhook, regreso y anulación a la vez dejan un solo resultado coherente", async () => {
    for (let round = 0; round < 6; round += 1) {
      const owner = await account(`carrera${round}`);
      const a = await start(owner.client, `Org ficticia carrera ${round}`);
      pay(sessionOf(a.order!));
      const jobs = [() => hook(completed(a.order!)), () => owner.client.rpc("apply_paid_order", { p_order: a.order! }), () => voidOrder(admin, a.order!, "pending")];
      await Promise.all([...jobs.slice(round % 3), ...jobs.slice(0, round % 3)].map((job) => job()));
      const final = await apply(owner.client, a.order!);
      // El pago ya estaba hecho: «anular pendiente» nunca debe ganar; se entrega una sola vez.
      expect(final.status).toBe("applied");
      expect(sql(`select count(*) from public.category_licenses where organization_id = '${final.result!.id}'`)).toBe("1");
      expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id = '${a.order}'`)).toBe("1");
    }
  });

  it("carrera: anular una pagada contra aplicarla deja una u otra, nunca las dos", async () => {
    for (let round = 0; round < 6; round += 1) {
      const owner = await account(`anular${round}`);
      const a = await start(owner.client, `Org ficticia anular ${round}`);
      pay(sessionOf(a.order!));
      await hook(completed(a.order!));
      const jobs = [() => owner.client.rpc("apply_paid_order", { p_order: a.order! }), () => voidOrder(admin, a.order!, "paid")];
      await Promise.all((round % 2 ? jobs.reverse() : jobs).map((job) => job()));
      const licenses = sql(`select count(*) from public.category_licenses l join app.organizer_signup s on s.organization_id = l.organization_id where s.creator = '${owner.id}'`);
      expect(["applied|1", "void|pending|0"]).toContain(`${row(a.order!, "status, refund_status")}|${licenses}`);
    }
  });

  it("firma: acepta varias v1 si una coincide; rechaza fecha futura y cuerpos grandes en bytes", async () => {
    const payload = event("customer.created", { id: "cus_ficticio" });
    const now = Math.floor(Date.now() / 1000);
    expect((await hook(payload, sign(payload, now + 600))).error?.hint).toBe("bad_signature");
    expect((await hook(payload, sign(payload, now, WHSEC).replace(",v1=", `,v1=${"0".repeat(64)},v1=`))).data).toEqual({ ok: true });
    const big = event("customer.created", { id: "ñ".repeat(140_000) });
    expect(big.length).toBeLessThan(262144);
    expect((await hook(big)).error?.hint).toBe("bad_signature");
  });
});

describe("Ruta HTTP del Worker", () => {
  const post = (body: BodyInit | null, signature?: string, url = API_URL) => stripeWebhook(new Request("https://demo.test/api/stripe/webhook", {
    method: "POST", body, headers: signature ? { "stripe-signature": signature } : {} }), { url, key: ANON_KEY, headers: { "x-demo": "1" }, timeout: 3000 });
  beforeEach(() => setVault("stripe_webhook_secret", WHSEC));

  it("200 solo con acuse; 400 con firma o evento inválidos; 503 si la BD no está lista o no responde", async () => {
    const payload = event("customer.created", { id: "cus_ficticio", texto: "áé  \n" });
    const ok = await post(payload, sign(payload));
    expect([ok.status, ok.headers.get("x-demo")]).toEqual([200, "1"]);
    expect((await post(payload, sign(payload))).status).toBe(200);
    expect((await post(payload)).status).toBe(400);
    expect((await post(null, sign(""))).status).toBe(400);
    expect((await post(payload, sign(`${payload} `))).status).toBe(400);
    const live = event("customer.created", {}, { livemode: true });
    expect((await post(live, sign(live))).status).toBe(400);
    expect((await post("x".repeat(262145), sign("x"))).status).toBe(400);
    const unknown = event("checkout.session.completed", { client_reference_id: randomUUID() });
    expect((await post(unknown, sign(unknown))).status).toBe(503);
    sql("delete from vault.secrets where name = 'stripe_webhook_secret'");
    const later = event("customer.created", {});
    expect((await post(later, sign(later))).status).toBe(503);
    expect((await post(later, sign(later), "http://127.0.0.1:9")).status).toBe(503);
  });

  it("503 con respuestas inesperadas: 2xx vacío, 401, 404, 429 y tiempo agotado", async () => {
    let reply: { status: number; body: string } | null = { status: 200, body: "" };
    const fake = createServer((_, res) => { if (reply) { res.statusCode = reply.status; res.end(reply.body); } });
    await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    try {
      for (reply of [{ status: 200, body: "" }, { status: 200, body: "{}" }, { status: 401, body: "{}" }, { status: 404, body: "{}" }, { status: 429, body: "x" }]) {
        expect((await post("{}", "t=1,v1=0", url)).status).toBe(503);
      }
      reply = null;
      expect((await post("{}", "t=1,v1=0", url)).status).toBe(503);
    } finally {
      fake.closeAllConnections();
      await new Promise((resolve) => fake.close(resolve));
    }
  });
});
