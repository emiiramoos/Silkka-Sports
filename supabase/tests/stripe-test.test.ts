/**
 * T-11 · Stripe Checkout en modo de prueba (migración 5900).
 * Un servidor simulado sustituye a la API de Stripe; la BD lo alcanza por la red de Docker.
 * Llaves, cuentas, organizaciones e importes ficticios. Nunca se llama a Stripe real.
 */
import { execFile, execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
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
type Refund = { id?: string; payment_intent: string; amount: number; status: string };
type Call = { method: string; path: string; auth?: string; idempotency?: string; form?: URLSearchParams };
let server: Server;
let mockUrl = "";
let calls: Call[] = [];
const sessions = new Map<string, Session>();
let nextId = "";
let nextUrl = "";
let refunds: Refund[] = [];
let refundPage: ((page: { data: unknown[]; has_more?: unknown }) => unknown) | undefined; // altera la respuesta de reembolsos
let hold: { arrived: () => void; release: Promise<void> } | undefined; // detiene la apertura de una compra
let rejected = ""; // referencia que Stripe rechaza con HTTP 400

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
        if (hold) {
          const { arrived, release } = hold;
          hold = undefined;
          arrived();
          void release.then(() => res.end(JSON.stringify({ ...sessions.get(id), url: `https://checkout.stripe.com/c/pay/${id}` })));
          return;
        }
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
      if (rejected && req.url?.includes(rejected)) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: "Rechazada" } })); return; }
      const refund = /^\/v1\/refunds\?limit=100&payment_intent=(\w+?)(?:&starting_after=re_(\d+))?$/.exec(req.url ?? "");
      if (refund) {
        const from = refund[2] ? Number(refund[2]) + 1 : 0;
        const all = refunds.filter((x) => x.payment_intent === refund[1]).map((x, i) => ({ ...x, id: `re_${i}` }));
        const page = { data: all.slice(from, from + 100), has_more: all.length > from + 100 };
        res.end(JSON.stringify(refundPage ? refundPage(page) : page));
        return;
      }
      if (req.method === "GET" && match && sessions.has(match[1]!)) { res.end(JSON.stringify(sessions.get(match[1]!))); return; }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: `No such session ${raw}` } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
  mockUrl = `http://${sql("select host(inet_client_addr())")}:${(server.address() as AddressInfo).port}`;
  // La revisión automática se llama a mano para que el resultado no dependa del reloj.
  sql("select cron.alter_job(jobid, active := false) from cron.job where jobname = 'silkka-pagos'");
});

afterAll(async () => {
  setMode("simulated");
  sql("delete from vault.secrets where name in ('stripe_secret_key', 'stripe_api_url', 'stripe_webhook_secret', 'stripe_worker_token')");
  sql("select cron.alter_job(jobid, active := true) from cron.job where jobname = 'silkka-pagos'");
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  calls = [];
  refunds = [];
  rejected = "";
  refundPage = undefined;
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
/** Abre una compra y la detiene mientras Stripe «responde»: su orden aún no se confirma en la BD. */
async function openingCheckout(client: SupabaseClient, kind: string, params: Record<string, unknown>) {
  let release = () => {};
  const arrived = new Promise<void>((resolve) => { hold = { arrived: resolve, release: new Promise((r) => { release = r; }) }; });
  const result = checkout(client, kind, params);
  await Promise.race([arrived, result]);
  return { result, release };
}
/** Hasta que otra sesión esté esperando de verdad un candado de aviso. */
async function someoneWaits() {
  for (let i = 0; i < 60; i += 1) {
    if (sql("select count(*) from pg_locks where locktype = 'advisory' and not granted") !== "0") return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("Nadie esperó el candado");
}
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

// ── T-11c · Pendientes de pagos (migración 6300) ─────────────────────────────────────────
const intentOf = (order: string) => sessions.get(sessionOf(order))!.payment_intent!;
const giveBack = (order: string, amount = PRICE, status = "succeeded") => refunds.push({ payment_intent: intentOf(order), amount, status });
const refundEvent = (order: string, type = "charge.refunded") => event(type, { payment_intent: intentOf(order) });
// Asíncrona: el Stripe simulado vive en este mismo proceso y tiene que poder responder.
const reconcile = () => promisify(execFile)("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-c", "call app.reconcile_payments(50)"]);
const due = (order: string) => sql(`update public.payment_orders set next_check_at = now() - interval '1 minute' where id = '${order}'`);
/** Stripe avisa del reembolso y la revisión automática lo registra. */
const refunded = async (order: string, amount = PRICE) => {
  giveBack(order, amount);
  expect((await hook(refundEvent(order))).data).toEqual({ ok: true });
  await reconcile();
};
type AdminRow = { id: string; status: string; needs_decision: boolean; remove_block: string | null; delivery_decision: string | null; buyer_deleted: boolean; buyer_email: string | null; refund_open: number; last_error: string | null; refund_due: number | null; unverified: boolean; outside_cents: number };

describe("Pendientes de pagos (6300)", () => {
  let admin: SupabaseClient;
  beforeAll(async () => { admin = await signIn("superadmin@demo.silkka.test"); });
  beforeEach(() => setVault("stripe_webhook_secret", WHSEC));
  const listed = async (order: string, status: string | undefined = "attention") =>
    (must(await admin.rpc("admin_payment_orders", { ...(status ? { p_status: status } : {}), p_limit: 200 })) as AdminRow[]).find((o) => o.id === order);
  const resolve = (order: string, action: "remove" | "keep" | "settle", cents: number, client = admin) =>
    client.rpc("admin_resolve_refund", { p_order: order, p_action: action, p_note: "Motivo ficticio", p_refunded: cents,
      ...(action === "settle" ? { p_outside_seen: Number(row(order, "outside_cents")) } : {}) });
  const buy = async (owner: { client: SupabaseClient; org: string }, kind: string, params: Record<string, unknown> = {}) => {
    const started = await checkout(owner.client, kind, { p_org: owner.org, ...params });
    pay(sessionOf(started.order!));
    const applied = await apply(owner.client, started.order!);
    expect(applied.status).toBe("applied");
    return { order: started.order!, id: applied.result!.id };
  };

  it("1 · Stripe avisa del reembolso: el aviso no llama a Stripe y la revisión automática lo cierra", async () => {
    const owner = await account("avisoreembolso");
    const a = await start(owner.client, "Org ficticia aviso");
    pay(sessionOf(a.order!));
    await hook(completed(a.order!));
    await voidOrder(admin, a.order!, "paid");
    expect(row(a.order!, "refund_status, next_check_at > now() + interval '50 minutes'")).toBe("pending|t");
    giveBack(a.order!);
    calls = [];
    for (const type of ["refund.created", "charge.refunded", "refund.updated"]) expect((await hook(refundEvent(a.order!, type))).data).toEqual({ ok: true });
    expect(calls).toEqual([]);
    await reconcile();
    // Tres avisos, una sola consulta.
    expect(calls.filter((c) => c.path.endsWith(intentOf(a.order!)))).toHaveLength(1);
    expect(row(a.order!, "status, refund_status, refunded_cents, next_check_at is null")).toBe(`void|done|${PRICE}|f`);
    expect(sql(`select (actor_id is null) || '|' || (data ->> 'via') from public.audit_log where action = 'payment.refunded' and entity_id = '${a.order}'`)).toBe("true|system");
    // El banco lo devuelve días después: vuelve a quedar por reembolsar.
    refunds = [];
    giveBack(a.order!, PRICE, "failed");
    await hook(refundEvent(a.order!, "refund.failed"));
    await reconcile();
    expect(row(a.order!, "status, refund_status, refunded_cents, refunded_at is null, last_error is not null")).toBe("void|pending|0|t|t");
    expect(sql(`select count(*) from public.audit_log where action = 'payment.refund_failed' and entity_id = '${a.order}'`)).toBe("1");
    // Un reembolso ajeno a Silkka se anota y no pide reintentos.
    expect((await hook(event("charge.refunded", { payment_intent: "pi_test_ajeno" }))).data).toEqual({ ok: true });
    expect((await hook(event("charge.refunded", { payment_intent: { raro: 1 } }))).data).toEqual({ ok: true });
    expect(sql("select count(*) from app.stripe_events where result = 'unknown_refund'")).toBe("2");
  });

  it("1 · una pagada sin aplicar que se reembolsa se anula sola", async () => {
    const owner = await account("reembolsosolo");
    const a = await start(owner.client, "Org ficticia reembolso solo");
    pay(sessionOf(a.order!));
    await hook(completed(a.order!));
    await refunded(a.order!);
    expect(row(a.order!, "status, refund_status")).toBe("void|done");
    expect(must(await owner.client.rpc("my_paid_orders"))).toEqual([]);
  });

  it("1 · un pago ya reembolsado no se entrega, ni al volver enseguida; sin respuesta de Stripe queda por aplicar", async () => {
    const owner = await account("tardereembolso");
    const a = await start(owner.client, "Org ficticia tarde");
    pay(sessionOf(a.order!));
    giveBack(a.order!);
    // El aviso del reembolso llegó antes de conocer el pago.
    expect((await hook(refundEvent(a.order!))).data).toEqual({ ok: true });
    rejected = "/v1/refunds";
    expect(await apply(owner.client, a.order!)).toEqual({ status: "pending", kind: "start_license", checked: false });
    expect(statusOf(a.order!)).toBe("paid|return");
    rejected = "";
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "void" });
    expect(must(await owner.client.rpc("signup_progress"))).toEqual({});
  });

  it("2 · credenciales sin usar: se retiran solo si el superadmin lo decide, y una sola vez", async () => {
    const owner = await licensed("retirar");
    const first = await buy(owner, "credentials", { p_quantity: 25 });
    expect(await listed(first.order)).toBeUndefined();
    await refunded(first.order, 125000);
    const total = () => sql(`select purchased_total from app.credential_counts('${owner.org}')`);
    // Nada se quita solo.
    expect([row(first.order, "status, refund_status"), total()]).toEqual(["applied|done", "25"]);
    expect(await listed(first.order)).toMatchObject({ status: "applied", needs_decision: true, remove_block: null });
    expect(await apply(owner.client, first.order)).toMatchObject({ status: "applied" });

    expect((await resolve(first.order, "remove", 125000, owner.client)).error?.code).toBe("42501");
    expect((await resolve(first.order, "remove", 100)).error?.hint).toBe("order_changed");
    expect((await resolve(first.order, "borrar" as "keep", 125000)).error?.code).toBe("22023");
    expect((await admin.rpc("admin_resolve_refund", { p_order: first.order, p_action: "keep", p_note: " ", p_refunded: 125000 })).error?.code).toBe("22023");
    const both = await Promise.all([resolve(first.order, "remove", 125000), resolve(first.order, "keep", 125000)]);
    expect(both.filter((x) => x.error?.hint === "order_changed")).toHaveLength(1);
    if (row(first.order, "delivery_decision") === "removed") {
      expect(total()).toBe("0");
      expect(await apply(owner.client, first.order)).toEqual({ status: "void", kind: "credentials", result: null });
    } else expect(total()).toBe("25");
    expect(await listed(first.order)).toBeUndefined();
    // El motivo se queda en Silkka.
    expect(sql(`select count(*) from public.audit_log where entity_id = '${first.order}' and action like 'payment.delivery%' and data::text not like '%Motivo%'`)).toBe("1");
  });

  it("2 · retirada y luego el reembolso falla: sigue en atención hasta que se devuelva el dinero", async () => {
    const owner = await licensed("retiradafalla");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 125000);
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
    expect(sql(`select status from public.credential_purchases where id = '${pack.id}'`)).toBe("cancelled");
    refunds = [];
    await hook(refundEvent(pack.order, "refund.failed"));
    await reconcile();
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, delivery_decision: "removed" });
    // Ya no hay nada que conservar ni que retirar: solo falta el dinero.
    for (const action of ["keep", "remove"] as const) expect((await resolve(pack.order, action, 0)).error?.hint).toBe("order_changed");
    expect(row(pack.order, "next_check_at is not null")).toBe("t");
    await refunded(pack.order, 125000);
    expect(await listed(pack.order)).toBeUndefined();
    // Falla otra vez y se devuelve por otro medio: se registra aparte y la decisión original se conserva.
    refunds = [];
    await hook(refundEvent(pack.order, "refund.failed"));
    await reconcile();
    expect((await resolve(pack.order, "settle", 0, owner.client)).error?.code).toBe("42501");
    expect((await resolve(pack.order, "settle", 0)).data).toBe("settled");
    expect(await listed(pack.order)).toBeUndefined();
    expect(row(pack.order, "delivery_decision, decided_cents, settled_note")).toBe("removed|125000|Motivo ficticio");
    expect(sql(`select string_agg(action, ',' order by id) from public.audit_log where entity_id = '${pack.order}' and (action like '%delivery%' or action like '%settled')`)).toBe("payment.delivery_removed,payment.debt_settled");
  });

  it("2 · usadas o reembolso parcial: no se retiran; al dejarla se cierra y otro reembolso la reabre", async () => {
    const owner = await licensed("usadas");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 25000);
    expect(row(pack.order, "status, refund_status, refunded_cents")).toBe("applied|pending|25000");
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, remove_block: "El reembolso no es por el total." });
    expect((await resolve(pack.order, "remove", 25000)).error?.hint).toBe("delivery_in_use");
    expect((await resolve(pack.order, "keep", 25000)).data).toBe("kept");
    expect(await listed(pack.order)).toBeUndefined();
    // Una credencial usada (dato mínimo ficticio, directo en la BD).
    sql(`set session_replication_role = replica; insert into public.player_credentials (organization_id, player_id, source, expires_at)
      values ('${owner.org}', gen_random_uuid(), 'purchased', now() + interval '1 year');`);
    await refunded(pack.order, 100000);
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, delivery_decision: "kept",
      remove_block: "El paquete es de 25 credenciales y solo quedan 24 sin asignar." });
    expect((await resolve(pack.order, "remove", 125000)).error?.hint).toBe("delivery_in_use");
    expect(sql(`select purchased_total from app.credential_counts('${owner.org}')`)).toBe("25");
    expect((await resolve(pack.order, "keep", 125000)).data).toBe("kept");
  });

  it("2 · torneo extra: se retira sin usar; usado, no", async () => {
    const owner = await licensed("extra");
    sql(`update public.subscriptions set plan_id = (select id from public.plans where max_active_competitions is not null and extra_competition_price_cents > 0 limit 1) where organization_id = '${owner.org}'`);
    const price = Number(sql(`select p.extra_competition_price_cents from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = '${owner.org}'`));
    const extra = await buy(owner, "extra_competition");
    await refunded(extra.order, price);
    const used = (set: string) => sql(`set session_replication_role = replica; update public.competition_extras set ${set} where id = '${extra.id}'`);
    used("used_at = now(), competition_id = gen_random_uuid()");
    expect(await listed(extra.order)).toMatchObject({ remove_block: "El torneo extra ya se usó." });
    used("used_at = null, competition_id = null");
    expect((await resolve(extra.order, "remove", price)).data).toBe("removed");
    expect(sql(`select extras_available from app.competition_slot_usage('${owner.org}')`)).toBe("0");
  });

  it("2 · licencia de categoría: con equipos no se retira; vacía vuelve a quedar sin pagar y se puede comprar otra vez", async () => {
    const owner = await licensed("categoria");
    const competition = must(await owner.client.rpc("create_tournament", { p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
      p_org: owner.org, p_name: "Apertura ficticia", p_league_name: "Liga ficticia" })) as string;
    const draft = async (name: string) => must(await owner.client.rpc("draft_category", { p_org: owner.org, p_competition: competition, p_name: name })) as string;
    // La licencia inicial se usa en la primera; la segunda se paga aparte.
    const [free, paid] = [await draft("Libre ficticia"), await draft("Veteranos ficticia")];
    expect((await owner.client.rpc("license_category", { p_org: owner.org, p_competition: competition, p_category: free, p_expected_cents: 0 })).error).toBeNull();
    const params = { p_competition: competition, p_category: paid, p_expected_cents: PRICE };
    const bought = await buy(owner, "license_category", params);
    await refunded(bought.order);
    const team = randomUUID();
    sql(`set session_replication_role = replica; insert into public.tournament_category_teams (organization_id, competition_id, category_id, team_id) values ('${owner.org}', '${competition}', '${paid}', '${team}')`);
    expect((await listed(bought.order))?.remove_block).toContain("ya tiene equipos o partidos");
    sql(`set session_replication_role = replica; delete from public.tournament_category_teams where team_id = '${team}'`);
    expect((await resolve(bought.order, "remove", PRICE)).data).toBe("removed");
    expect(sql(`select string_agg(name || ':' || (paid_at is not null), ',' order by name) from public.tournament_categories where competition_id = '${competition}'`))
      .toBe("Libre ficticia:true,Veteranos ficticia:false");
    expect(sql(`select count(*) filter (where voided_at is null) || '|' || count(*) from public.category_licenses where organization_id = '${owner.org}'`)).toBe("1|2");
    expect(sql(`select count(*) from public.category_licenses where order_id = '${bought.order}'`)).toBe("1");
    const again = await buy(owner, "license_category", params);
    expect(again.order).not.toBe(bought.order);
  });

  it("2 · categorías del alta y licencia inicial: primero las adicionales; la organización queda lista para volver a comprar", async () => {
    const owner = await licensed("alta");
    const initial = sql(`select id from public.payment_orders where organization_id = '${owner.org}' and kind = 'start_license'`);
    for (const [step, data] of [[1, { fullName: "Persona ficticia", phone: "55 1234 5678" }],
      [2, { name: "Liga ficticia alta", city: "Ciudad ficticia", country: "México" }],
      [3, { modality: "rapido", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" }], [4, { quantity: 3 }]] as const) {
      expect((await owner.client.rpc("save_signup", { p_step: step, p_org: owner.org, p_data: data })).error).toBeNull();
    }
    const cents = Number(sql(`select 2 * (category_price_cents::bigint * (100 - app.volume_discount(id, 3)) / 100) from public.plans where id = 'silkka_pro'`));
    const extras = await buy(owner, "finish_signup", { p_quantity: 3, p_total_cents: cents });
    await refunded(initial);
    expect((await listed(initial))?.remove_block).toContain("tiene otras categorías activas");
    await refunded(extras.order, cents);
    sql(`update public.category_licenses set redeemed_at = now() where id = (select id from public.category_licenses where organization_id = '${owner.org}' and price_cents <> ${PRICE} or organization_id = '${owner.org}' order by purchased_at desc, id limit 1)`);
    expect((await listed(extras.order))?.remove_block).toContain("código para regalar");
    sql(`update public.category_licenses set redeemed_at = null where organization_id = '${owner.org}'`);
    expect((await resolve(extras.order, "remove", cents)).data).toBe("removed");
    expect(must(await owner.client.rpc("panel_access", { p_org: owner.org }))).toBe("ready");
    expect((await resolve(initial, "remove", PRICE)).data).toBe("removed");
    expect(sql(`select status from public.subscriptions where organization_id = '${owner.org}'`)).toBe("incomplete");
    expect(must(await owner.client.rpc("panel_access", { p_org: owner.org }))).toBe("setup");
    // Las licencias retiradas quedan como historial.
    expect(sql(`select count(*) || '|' || count(voided_at) from public.category_licenses where organization_id = '${owner.org}'`)).toBe("3|3");
    const again = await checkout(owner.client, "start_license", { p_organization: "Org ficticia alta", p_total_cents: PRICE, p_org: owner.org });
    pay(sessionOf(again.order!));
    expect(await apply(owner.client, again.order!)).toMatchObject({ status: "applied", result: { id: owner.org } });
  });

  it("3 · la revisión automática cierra lo atorado, espacia los intentos y se detiene si Stripe no responde", async () => {
    const owner = await account("atorada");
    const a = await start(owner.client, "Org ficticia atorada");
    expect(row(a.order!, "checks, next_check_at between now() + interval '9 minutes' and now() + interval '10 minutes'")).toBe("0|t");
    calls = [];
    await reconcile();
    expect(calls).toEqual([]);
    due(a.order!);
    await reconcile();
    expect(row(a.order!, "status, checks, next_check_at > now() + interval '20 minutes'")).toBe("pending|1|t");
    // Stripe caído: no gasta el intento, no molesta con un error y no sigue con las demás.
    const b = await checkout((await account("atoradab")).client, "start_license", { p_organization: "Org ficticia atorada B", p_total_cents: PRICE });
    due(a.order!);
    due(b.order!);
    setVault("stripe_api_url", "http://127.0.0.1:9");
    await reconcile();
    expect(sql(`select count(*) filter (where next_check_at > now()) || '|' || max(checks) || '|' || count(last_error) from public.payment_orders where id in ('${a.order}', '${b.order}')`)).toBe("1|1|0");
    setVault("stripe_api_url", mockUrl);
    // Pagó, cerró la pestaña y el aviso se perdió: queda pagada y le aparece por aplicar.
    pay(sessionOf(a.order!));
    due(a.order!);
    // Otra venció y nadie avisó; una más ya no existe en Stripe.
    sessions.set(sessionOf(b.order!), { ...sessions.get(sessionOf(b.order!))!, status: "expired" });
    due(b.order!);
    const c = await start((await account("atoradac")).client, "Org ficticia atorada C");
    sessions.delete(sessionOf(c.order!));
    sql(`update public.payment_orders set expires_at = now() - interval '1 minute' where id = '${c.order}'`);
    due(c.order!);
    await reconcile();
    expect([statusOf(a.order!), statusOf(b.order!), statusOf(c.order!)]).toEqual(["paid|system", "expired|-", "expired|-"]);
    expect(must(await owner.client.rpc("my_paid_orders"))).toMatchObject([{ id: a.order }]);
    // Tope de intentos: deja de preguntar.
    const d = await start((await account("atoradad")).client, "Org ficticia atorada D");
    sql(`update public.payment_orders set checks = 11, next_check_at = now() - interval '1 minute' where id = '${d.order}'`);
    await reconcile();
    expect(row(d.order!, "status, checks, next_check_at is null")).toBe("pending|12|t");
  });

  it("3 · corre a la vez que el regreso y el webhook sin duplicar nada", async () => {
    for (let round = 0; round < 4; round += 1) {
      const owner = await account(`cron${round}`);
      const a = await start(owner.client, `Org ficticia cron ${round}`);
      pay(sessionOf(a.order!));
      due(a.order!);
      await Promise.all([reconcile(),
        owner.client.rpc("apply_paid_order", { p_order: a.order! }), hook(completed(a.order!))]);
      const final = await apply(owner.client, a.order!);
      expect(final.status).toBe("applied");
      expect(sql(`select count(*) from public.category_licenses where organization_id = '${final.result!.id}'`)).toBe("1");
      expect(sql(`select count(*) from public.audit_log where action = 'payment.paid' and entity_id = '${a.order}'`)).toBe("1");
    }
  });

  it("3 · está programada, nadie la llama desde la API y el superadmin ve si se detiene", async () => {
    expect(sql("select string_agg(jobname || ' ' || schedule, ',' order by jobname) from cron.job where jobname like 'silkka-%'")).toBe("silkka-limpieza 17 9 * * *,silkka-pagos */2 * * * *,silkka-vigilancia */10 * * * *");
    expect(sql(`select bool_or(has_function_privilege(r, p.oid, 'execute')) from unnest(array['anon', 'authenticated', 'service_role']) r, pg_proc p
      where p.pronamespace = 'app'::regnamespace and p.proname in ('reconcile_payments', 'reconcile_order', 'sync_refund', 'remove_delivery', 'delivery_block', 'stripe_worker_ok')`)).toBe("f");
    expect(sql("select bool_or(has_schema_privilege(r, 'cron', 'usage')) from unnest(array['anon', 'authenticated']) r")).toBe("f");
    expect((await anon().rpc("admin_payment_monitor")).error).not.toBeNull();
    expect((await (await account("monitor")).client.rpc("admin_payment_monitor")).error?.code).toBe("42501");
    const job = sql("select jobid from cron.job where jobname = 'silkka-pagos'");
    // La revisión se apaga durante la suite: aquí se enciende un momento para probar el monitor.
    const active = (on: boolean) => sql(`select cron.alter_job(${job}, active := ${on})`);
    const failing = (since: string) => sql(`update app.payment_runs set failing_since = ${since}`);
    const problem = async () => (must(await admin.rpc("admin_payment_monitor")) as { problem: string | null }).problem;
    failing("null");
    const ran = (ago: string) => sql(`delete from cron.job_run_details where jobid = ${job};
      insert into cron.job_run_details (jobid, runid, status, start_time, end_time) values (${job}, 900000001, 'succeeded', now() - interval '${ago}', now() - interval '${ago}')`);
    sql("update public.payment_orders set next_check_at = null where next_check_at < now()");
    ran("1 minute");
    expect(await problem()).toBe("stopped");
    active(true);
    try {
    expect(must(await admin.rpc("admin_payment_monitor"))).toMatchObject({ ok: true });
    ran("20 minutes");
    expect(must(await admin.rpc("admin_payment_monitor"))).toMatchObject({ ok: false });
    ran("1 minute");
    const late = await start((await account("monitorb")).client, "Org ficticia monitor");
    failing("now() - interval '20 minutes'");
    expect(await problem()).toBe("stripe");
    failing("null");
    sql("delete from vault.secrets where name = 'stripe_secret_key'");
    expect(await problem()).toBe("key");
    setVault("stripe_secret_key", KEY);
    sql(`update public.payment_orders set next_check_at = now() - interval '2 hours' where id = '${late.order}'`);
    expect(must(await admin.rpc("admin_payment_monitor"))).toMatchObject({ ok: false, problem: "late" });
    } finally { active(false); }
  });

  it("6400 · si el aviso se pierde, la compra entregada se revisa sola y encuentra el reembolso", async () => {
    const owner = await licensed("perdido");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    expect(row(pack.order, "next_check_at between now() + interval '59 minutes' and now() + interval '1 hour'")).toBe("t");
    // Más de una página de reembolsos: el más antiguo está en la segunda.
    refunds = Array.from({ length: 124 }, () => ({ payment_intent: intentOf(pack.order), amount: 1000, status: "succeeded" }));
    giveBack(pack.order, 1000);
    due(pack.order);
    calls = [];
    await reconcile();
    expect(calls.filter((c) => c.path.includes(intentOf(pack.order)))).toHaveLength(2);
    expect(row(pack.order, "refund_status, refunded_cents")).toBe("done|125000");
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, remove_block: null });
  });

  it("6400 · un parcial confirmado no esconde otro reembolso en proceso", async () => {
    const owner = await licensed("parcial");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    giveBack(pack.order, 100000, "pending");
    await refunded(pack.order, 25000);
    expect((await resolve(pack.order, "keep", 25000)).data).toBe("kept");
    expect(await listed(pack.order)).toBeUndefined();
    expect(row(pack.order, "refund_open, next_check_at is not null")).toBe("1|t");
    refunds[0]!.status = "succeeded";
    due(pack.order);
    await reconcile();
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, delivery_decision: "kept" });
    // Agotadas las revisiones con algo en proceso, queda a la vista.
    refunds[0]!.status = "pending";
    due(pack.order);
    await reconcile();
    sql(`update public.payment_orders set next_check_at = null, decided_cents = 125000 where id = '${pack.order}'`);
    expect(await listed(pack.order)).toMatchObject({ needs_decision: false, refund_open: 1 });
  });

  it("6400 · retirar le pregunta a Stripe en ese momento: si el reembolso ya no está completo, no se retira", async () => {
    const owner = await licensed("enduda");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 125000);
    refunds[0]!.status = "failed";
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("changed");
    expect(row(pack.order, "status, refunded_cents, delivery_decision is null")).toBe("applied|0|t");
    expect(sql(`select status from public.credential_purchases where id = '${pack.id}'`)).toBe("paid");
    refunds[0]!.status = "succeeded";
    due(pack.order);
    await reconcile();
    rejected = "/v1/refunds";
    expect((await resolve(pack.order, "remove", 125000)).error?.hint).toBe("stripe_error");
    rejected = "";
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
  });

  it("6400 · la licencia inicial no se retira con la suscripción suspendida ni con otras compras por resolver", async () => {
    const owner = await licensed("inicial");
    const initial = sql(`select id from public.payment_orders where organization_id = '${owner.org}' and kind = 'start_license'`);
    await refunded(initial);
    const status = (value: string) => sql(`update public.subscriptions set status = '${value}' where organization_id = '${owner.org}'`);
    status("suspended");
    expect((await resolve(initial, "remove", PRICE)).error?.message).toContain("no está activa");
    expect(sql(`select status from public.subscriptions where organization_id = '${owner.org}'`)).toBe("suspended");
    status("active");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    expect((await resolve(initial, "remove", PRICE)).error?.message).toContain("tiene otras compras");
    await refunded(pack.order, 125000);
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
    expect((await resolve(initial, "remove", PRICE)).data).toBe("removed");
  });

  it("6400 · retirar la inicial y terminar el alta a la vez: nunca se pierde una licencia de otra orden", async () => {
    for (let round = 0; round < 4; round += 1) {
      const owner = await licensed(`carrera${round}`);
      const initial = sql(`select id from public.payment_orders where organization_id = '${owner.org}' and kind = 'start_license'`);
      for (const [step, data] of [[1, { fullName: "Persona ficticia", phone: "55 1234 5678" }],
        [2, { name: `Liga ficticia carrera ${round}`, city: "Ciudad ficticia", country: "México" }],
        [3, { modality: "rapido", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" }], [4, { quantity: 3 }]] as const) {
        expect((await owner.client.rpc("save_signup", { p_step: step, p_org: owner.org, p_data: data })).error).toBeNull();
      }
      const cents = Number(sql(`select 2 * (category_price_cents::bigint * (100 - app.volume_discount(id, 3)) / 100) from public.plans where id = 'silkka_pro'`));
      const extras = await checkout(owner.client, "finish_signup", { p_org: owner.org, p_quantity: 3, p_total_cents: cents });
      pay(sessionOf(extras.order!));
      await refunded(initial);
      // La orden de las adicionales todavía no está pagada para Silkka cuando empieza el retiro.
      sql(`update public.payment_orders set checked_at = null where id = '${extras.order}'`);
      const [removed] = await Promise.all([resolve(initial, "remove", PRICE), owner.client.rpc("apply_paid_order", { p_order: extras.order! })]);
      const applied = row(extras.order!, "status") === "applied";
      const live = Number(sql(`select count(*) from public.category_licenses where order_id = '${extras.order}' and voided_at is null`));
      expect([applied, live]).toEqual(applied ? [true, 2] : [false, 0]);
      if (applied) expect(removed.error?.hint).toBe("delivery_in_use");
    }
  });

  it("6400 · un error de una sola orden no detiene a las demás y queda a la vista", async () => {
    sql("update public.payment_orders set next_check_at = null where next_check_at < now()");
    const [bad, good] = [await start((await account("mala")).client, "Org ficticia mala"), await start((await account("buena")).client, "Org ficticia buena")];
    pay(sessionOf(good.order!));
    due(bad.order!);
    sql(`update public.payment_orders set next_check_at = now() - interval '30 seconds' where id = '${good.order}'`);
    rejected = sessionOf(bad.order!);
    await reconcile();
    expect([row(bad.order!, "status, checks"), statusOf(good.order!)]).toEqual(["pending|1", "paid|system"]);
    expect(await listed(bad.order!)).toBeDefined();
    expect(sql("select failing_since is null from app.payment_runs")).toBe("t");
    // Llave rechazada o sin conexión: es general y el monitor lo sabe.
    due(bad.order!);
    setVault("stripe_api_url", "http://127.0.0.1:9");
    await reconcile();
    expect(sql("select failing_since is not null from app.payment_runs")).toBe("t");
    // La revisión a mano devuelve el error y cuenta para el intervalo.
    sql(`update public.payment_orders set checked_at = null where id = '${bad.order}'`);
    expect((await admin.rpc("admin_check_payment_order", { p_order: bad.order! })).data).toMatchObject({ status: "pending", error: "No hubo conexión con Stripe. Intenta de nuevo." });
    expect((await admin.rpc("admin_check_payment_order", { p_order: bad.order! })).error?.hint).toBe("rate_limited");
    setVault("stripe_api_url", mockUrl);
    due(bad.order!);
    await reconcile();
    expect(sql("select failing_since is null from app.payment_runs")).toBe("t");
  });

  it("6400 · solo tarjeta; un pago en proceso no se anula, uno rechazado libera la compra y sin referencia no se entrega", async () => {
    const owner = await account("proceso");
    const a = await start(owner.client, "Org ficticia proceso");
    expect(calls.find((c) => c.form)!.form!.get("payment_method_types[0]")).toBe("card");
    sessions.set(sessionOf(a.order!), { ...sessions.get(sessionOf(a.order!))!, status: "complete" });
    expect((await voidOrder(admin, a.order!, "pending")).error?.hint).toBe("stripe_processing");
    expect(row(a.order!, "status")).toBe("pending");
    await hook(event("checkout.session.async_payment_failed", { ...sessions.get(sessionOf(a.order!)) }));
    expect(row(a.order!, "status")).toBe("expired");
    const b = await start(owner.client, "Org ficticia proceso");
    expect(b.order).not.toBe(a.order);
    pay(sessionOf(b.order!), { payment_intent: null });
    expect(await apply(owner.client, b.order!)).toMatchObject({ status: "pending" });
    expect(await listed(b.order!)).toMatchObject({ last_error: "Stripe confirmó el pago sin su referencia: revisar." });
  });

  it("6400 · el torneo extra se reserva por organización, no por persona", async () => {
    const owner = await licensed("extradoble");
    sql(`update public.subscriptions set plan_id = (select id from public.plans where max_active_competitions is not null and extra_competition_price_cents > 0 limit 1) where organization_id = '${owner.org}'`);
    const partner = await account("extrasocio");
    sql(`insert into public.memberships (organization_id, user_id, role) values ('${owner.org}', '${partner.id}', 'owner')`);
    const first = await checkout(owner.client, "extra_competition", { p_org: owner.org });
    expect(first.status).toBe("checkout");
    expect(await checkout(partner.client, "extra_competition", { p_org: owner.org })).toMatchObject({ status: "unavailable" });
  });

  it("6600 · una lista de reembolsos dudosa no entrega ni retira nada", async () => {
    const owner = await licensed("listas");
    const started = await checkout(owner.client, "credentials", { p_org: owner.org, p_quantity: 25 });
    pay(sessionOf(started.order!));
    // Sin fin explícito no se entrega.
    refundPage = (page) => ({ data: page.data });
    expect(await apply(owner.client, started.order!)).toMatchObject({ status: "pending", checked: false });
    refundPage = undefined;
    expect((await apply(owner.client, started.order!)).status).toBe("applied");
    // La mitad devuelta, repetida: sumaría el total.
    giveBack(started.order!, 62500);
    await hook(refundEvent(started.order!));
    const bad = [
      (page: { data: unknown[] }) => ({ data: [...page.data, ...page.data], has_more: false }),
      (page: { data: unknown[] }) => ({ data: page.data.map((r) => ({ ...(r as object), amount: "62500.5" })), has_more: false }),
      (page: { data: unknown[] }) => ({ data: page.data.map((r) => ({ ...(r as object), status: "otro" })), has_more: false }),
      (page: { data: unknown[] }) => ({ data: page.data.map((r) => ({ ...(r as object), amount: 999999 })), has_more: false }),
    ];
    for (const alter of bad) {
      refundPage = alter;
      due(started.order!);
      await reconcile();
      expect(row(started.order!, "coalesce(refunded_cents, 0), last_error is not null")).toBe("0|t");
    }
    refundPage = undefined;
    due(started.order!);
    await reconcile();
    expect(row(started.order!, "refunded_cents, last_error is null")).toBe("62500|t");
  });

  it("6700 · una pendiente solo se anula con un cierre claro o con un cobro ya visto", async () => {
    const owner = await account("ambigua");
    const a = await start(owner.client, "Org ficticia ambigua");
    const real = { ...sessions.get(sessionOf(a.order!))! };
    // Otra sesión o una respuesta sin el estado del pago: no se sabe si se cobró.
    sessions.set(real.id, { ...real, id: "cs_test_otra", status: "complete" });
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("review");
    sql(`update public.payment_orders set last_error = null where id = '${a.order}'`);
    sessions.set(real.id, { ...real, status: "complete", payment_status: undefined as unknown as string });
    expect((await voidOrder(admin, a.order!, "pending")).error?.hint).toBe("stripe_error");
    expect(row(a.order!, "status, paid_cents is null")).toBe("pending|t");
    // Cobrada sin referencia: se cierra sin entregar, y un 404 posterior no borra la evidencia.
    sessions.set(real.id, { ...real, status: "complete", payment_status: "paid" });
    due(a.order!);
    await reconcile();
    sessions.delete(real.id);
    sql(`update public.payment_orders set expires_at = now() - interval '1 minute' where id = '${a.order}'`);
    due(a.order!);
    await reconcile();
    expect(row(a.order!, "status, paid_cents")).toBe(`pending|${PRICE}`);
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("void_charged");
    expect(row(a.order!, "status, refund_status")).toBe("void|pending");
    expect(await listed(a.order!)).toBeDefined();
  });

  it("6700 · un cobro por otro importe se puede cerrar y seguir hasta su reembolso", async () => {
    const owner = await account("otroimporte");
    const a = await start(owner.client, "Org ficticia otro importe");
    pay(sessionOf(a.order!), { amount_total: 1000 });
    expect(await apply(owner.client, a.order!)).toMatchObject({ status: "pending" });
    expect((await voidOrder(admin, a.order!, "pending")).data).toBe("void_charged");
    await refunded(a.order!, 1000);
    expect(row(a.order!, "status, refund_status, refunded_cents")).toBe("void|done|1000");
    // Ya no aparta la compra.
    expect((await start(owner.client, "Org ficticia otro importe")).order).not.toBe(a.order);
  });

  it("6700 · se registra lo que de verdad se devolvió por fuera, y nada si Stripe cambió", async () => {
    const owner = await licensed("parcialfuera");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 125000);
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
    refunds = [];
    await hook(refundEvent(pack.order, "refund.failed"));
    await reconcile();
    const settle = (outside: number, seen = 0, before = Number(row(pack.order, "outside_cents"))) => admin.rpc("admin_resolve_refund",
      { p_order: pack.order, p_action: "settle", p_note: "Motivo ficticio", p_refunded: seen, p_outside: outside, p_outside_seen: before });
    expect((await settle(0)).error?.code).toBe("22023");
    expect((await settle(125001)).error?.code).toBe("22023");
    expect((await settle(50000)).data).toBe("settled");
    // 7400: repetir la misma devolución porque se perdió la respuesta no la suma otra vez.
    expect((await settle(50000, 0, 0)).error?.hint).toBe("order_changed");
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, refund_due: 75000, outside_cents: 50000 });
    // Stripe ya devolvió algo y Silkka no lo sabía: primero se actualiza.
    giveBack(pack.order, 25000);
    expect((await settle(75000)).data).toBe("changed");
    expect(await listed(pack.order)).toMatchObject({ refund_due: 50000, outside_cents: 50000 });
    expect((await settle(50000, 25000)).data).toBe("settled");
    expect(await listed(pack.order)).toBeUndefined();
    expect(row(pack.order, "outside_cents")).toBe("100000");
  });

  it("6700 · los reembolsos en proceso también cuentan contra lo cobrado, y uno completo sin comprobar sale en atención", async () => {
    const owner = await licensed("completo");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 125000);
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
    expect(await listed(pack.order)).toBeUndefined();
    giveBack(pack.order, 1000, "pending");
    sql(`update public.payment_orders set checks = 4, next_check_at = now() - interval '1 minute' where id = '${pack.order}'`);
    await reconcile();
    expect(row(pack.order, "refund_status, refund_open, next_check_at is null")).toBe("done|0|t");
    expect(await listed(pack.order)).toMatchObject({ unverified: true });
  });

  it("6600 · lo devuelto por otro medio cuenta: se pide solo la diferencia y se avisa si sobra", async () => {
    const owner = await licensed("externo");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    giveBack(pack.order, 25000);
    giveBack(pack.order, 50000);
    await refunded(pack.order, 50000);
    expect((await resolve(pack.order, "remove", 125000)).data).toBe("removed");
    // Falla uno de 50000: quedan 75000 en Stripe y se devuelven 50000 por fuera.
    refunds[2]!.status = "failed";
    await hook(refundEvent(pack.order, "refund.failed"));
    await reconcile();
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, refund_due: 50000 });
    // Con otro reembolso en proceso no se registra: se pagaría dos veces.
    refunds.push({ payment_intent: intentOf(pack.order), amount: 50000, status: "pending" });
    due(pack.order);
    await reconcile();
    expect((await resolve(pack.order, "settle", 75000)).error?.hint).toBe("refund_open");
    refunds[3]!.status = "canceled";
    due(pack.order);
    await reconcile();
    expect((await resolve(pack.order, "settle", 75000)).data).toBe("settled");
    expect(await listed(pack.order)).toBeUndefined();
    // Falla otro de 50000: se debe eso, no los 100000 que Stripe no tiene.
    refunds[1]!.status = "failed";
    await hook(refundEvent(pack.order, "refund.failed"));
    await reconcile();
    expect(await listed(pack.order)).toMatchObject({ needs_decision: true, refund_due: 50000 });
    // Al final Stripe completa los dos: se devolvió de más.
    refunds[1]!.status = refunds[2]!.status = "succeeded";
    await hook(refundEvent(pack.order, "refund.updated"));
    await reconcile();
    expect(await listed(pack.order)).toMatchObject({ needs_decision: false, refund_due: -50000 });
  });

  it("6700 · retirar la licencia inicial espera a la compra que se está abriendo", async () => {
    const owner = await licensed("abriendo");
    const initial = sql(`select id from public.payment_orders where organization_id = '${owner.org}' and kind = 'start_license'`);
    await refunded(initial);
    const opening = await openingCheckout(owner.client, "credentials", { p_org: owner.org, p_quantity: 25 });
    const removing = resolve(initial, "remove", PRICE).then((r) => r);
    await someoneWaits();
    opening.release();
    expect((await opening.result).status).toBe("checkout");
    expect((await removing).error?.message).toContain("tiene otras compras");
    expect(sql(`select status from public.subscriptions where organization_id = '${owner.org}'`)).toBe("active");
  });

  it("6600 · terminar gratis el alta cierra antes el pago abierto, y sin cerrarlo no se termina", async () => {
    const owner = await licensed("gratiscierra");
    const save = async (quantity: number) => {
      for (const [step, data] of [[1, { fullName: "Persona ficticia", phone: "55 1234 5678" }],
        [2, { name: "Liga ficticia cierre", city: "Ciudad ficticia", country: "México" }],
        [3, { modality: "rapido", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" }], [4, { quantity }]] as const) {
        expect((await owner.client.rpc("save_signup", { p_step: step, p_org: owner.org, p_data: data })).error).toBeNull();
      }
    };
    await save(3);
    const cents = Number(sql(`select 2 * (category_price_cents::bigint * (100 - app.volume_discount(id, 3)) / 100) from public.plans where id = 'silkka_pro'`));
    const extras = await checkout(owner.client, "finish_signup", { p_org: owner.org, p_quantity: 3, p_total_cents: cents });
    expect(extras.status).toBe("checkout");
    sql(`update app.organizer_signup set quantity = 1 where organization_id = '${owner.org}'`);
    const free = { p_org: owner.org, p_quantity: 1, p_total_cents: 0 };
    expect((await owner.client.rpc("finish_signup", free)).error?.hint).toBe("checkout_open");
    expect(await checkout(owner.client, "finish_signup", free)).toEqual({ status: "free" });
    expect(sessions.get(sessionOf(extras.order!))!.status).toBe("expired");
    expect((await owner.client.rpc("finish_signup", free)).error).toBeNull();
  });

  const signup = async (owner: { client: SupabaseClient; org: string }, quantity: number) => {
    for (const [step, data] of [[1, { fullName: "Persona ficticia", phone: "55 1234 5678" }],
      [2, { name: "Liga ficticia alta", city: "Ciudad ficticia", country: "México" }],
      [3, { modality: "rapido", gender: "mixto", days: ["Dom"], grounds: "Cancha ficticia", social: "" }], [4, { quantity }]] as const) {
      expect((await owner.client.rpc("save_signup", { p_step: step, p_org: owner.org, p_data: data })).error).toBeNull();
    }
  };
  const threeCents = () => Number(sql(`select 2 * (category_price_cents::bigint * (100 - app.volume_discount(id, 3)) / 100) from public.plans where id = 'silkka_pro'`));

  it("6700 · terminar gratis espera a la compra de la misma alta que se está abriendo", async () => {
    const owner = await licensed("altacarrera");
    await signup(owner, 3);
    const opening = await openingCheckout(owner.client, "finish_signup", { p_org: owner.org, p_quantity: 3, p_total_cents: threeCents() });
    expect((await owner.client.rpc("save_signup", { p_step: 4, p_org: owner.org, p_data: { quantity: 1 } })).error).toBeNull();
    const finishing = owner.client.rpc("finish_signup", { p_org: owner.org, p_quantity: 1, p_total_cents: 0 }).then((r) => r);
    await someoneWaits();
    opening.release();
    expect((await opening.result).status).toBe("checkout");
    expect((await finishing).error?.hint).toBe("checkout_open");
    expect(sql(`select step from app.organizer_signup where organization_id = '${owner.org}'`)).toBe("5");
  });

  it("6700 · si se pagaron tres categorías y luego se guardó una, se entregan las tres", async () => {
    const owner = await licensed("altacantidad");
    await signup(owner, 3);
    const extras = await checkout(owner.client, "finish_signup", { p_org: owner.org, p_quantity: 3, p_total_cents: threeCents() });
    pay(sessionOf(extras.order!));
    await signup(owner, 1);
    expect(await checkout(owner.client, "finish_signup", { p_org: owner.org, p_quantity: 1, p_total_cents: 0 })).toMatchObject({ status: "paid", order: extras.order });
    expect((await apply(owner.client, extras.order!)).status).toBe("applied");
    expect(sql(`select step, quantity from app.organizer_signup where organization_id = '${owner.org}'`)).toBe("6|3");
    expect(sql(`select count(*) from public.category_licenses where order_id = '${extras.order}' and voided_at is null`)).toBe("2");
  });

  it("6600 · una entregada que no se pudo comprobar sale en atención, y una tardía completa su referencia", async () => {
    const owner = await licensed("agotada");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    rejected = intentOf(pack.order);
    sql(`update public.payment_orders set checks = 4, next_check_at = now() - interval '1 minute' where id = '${pack.order}'`);
    await reconcile();
    expect(row(pack.order, "checks, next_check_at is null")).toBe("5|t");
    expect(await listed(pack.order)).toMatchObject({ unverified: true, needs_decision: false });
    rejected = "";

    const late = await start((await account("tardia")).client, "Org ficticia tardía");
    sql(`update public.payment_orders set status = 'expired' where id = '${late.order}'`);
    pay(sessionOf(late.order!), { payment_intent: null });
    await hook(event("checkout.session.completed", { ...sessions.get(sessionOf(late.order!)) }));
    expect(row(late.order!, "paid_cents, stripe_payment_intent is null")).toBe(`${PRICE}|t`);
    pay(sessionOf(late.order!));
    due(late.order!);
    await reconcile();
    expect(row(late.order!, "stripe_payment_intent, status")).toBe(`${intentOf(late.order!)}|expired`);
    expect(sql(`select count(*) from public.audit_log where entity_id = '${late.order}' and action = 'payment.late'`)).toBe("1");
  });

  it("6600 · el monitor no da por buena una vuelta sin respuesta de Stripe", async () => {
    sql("update public.payment_orders set next_check_at = null where next_check_at < now()");
    const local = await start((await account("local")).client, "Org ficticia local");
    sql(`update public.payment_orders set stripe_session_id = null where id = '${local.order}'`);
    sql("update app.payment_runs set failing_since = now() - interval '1 hour', last_ok = null");
    due(local.order!);
    await reconcile();
    expect(row(local.order!, "status")).toBe("expired");
    expect(sql("select failing_since is not null and last_ok is null from app.payment_runs")).toBe("t");
    sql("update app.payment_runs set failing_since = null");
  });

  it("6600 · quien ya no pertenece a la organización ve su pago, no el nombre actual", async () => {
    const owner = await licensed("exsocio");
    const started = await checkout(owner.client, "credentials", { p_org: owner.org, p_quantity: 25 });
    pay(sessionOf(started.order!));
    await hook(event("checkout.session.completed", { ...sessions.get(sessionOf(started.order!)) }));
    const mine = async () => (must(await owner.client.rpc("my_paid_orders")) as { id: string; organization_name: string | null }[]).find((o) => o.id === started.order);
    expect((await mine())?.organization_name).toBeTruthy();
    sql(`update public.memberships set user_id = (select user_id from public.platform_admins limit 1) where organization_id = '${owner.org}' and user_id = '${owner.id}'`);
    expect(await mine()).toMatchObject({ id: started.order, organization_name: null });
  });

  it("4 · el aviso solo entra por el Worker: con contraseña puesta, llamar directo a la BD no sirve ni con firma válida", async () => {
    const token = "ficticia".repeat(8);
    const payload = event("customer.created", { id: "cus_ficticio" });
    const post = (options: { token?: string }) => stripeWebhook(new Request("https://demo.test/api/stripe/webhook", { method: "POST", body: payload,
      headers: { "stripe-signature": sign(payload) } }), { url: API_URL, key: ANON_KEY, ...options });
    setVault("stripe_worker_token", token);
    try {
      expect((await hook(payload)).error?.hint).toBe("bad_origin");
      // 503 y no 400: si la contraseña se descompone, Stripe reintenta y no se pierde el aviso.
      expect((await post({})).status).toBe(503);
      expect((await post({ token: `${token}x` })).status).toBe(503);
      expect(sql(`select count(*) from app.stripe_events where id = '${JSON.parse(payload).id}'`)).toBe("0");
      expect((await post({ token })).status).toBe(200);
      // Al renovarla, la anterior sirve hasta que el Worker tenga la nueva.
      setVault("stripe_worker_token_anterior", token);
      setVault("stripe_worker_token", "nuevafic".repeat(8));
      expect((await post({ token })).status).toBe(200);
      expect((await post({ token: "nuevafic".repeat(8) })).status).toBe(200);
      expect((await post({ token: "otraficc".repeat(8) })).status).toBe(503);
      sql("delete from vault.secrets where name = 'stripe_worker_token_anterior'");
      expect((await post({ token })).status).toBe(503);
      // En el sitio alojado (security_enforced) faltar la contraseña cierra la puerta.
      sql("delete from vault.secrets where name = 'stripe_worker_token'");
      setVault("security_enforced", "true");
      expect((await post({ token })).status).toBe(503);
    } finally { sql("delete from vault.secrets where name in ('stripe_worker_token', 'security_enforced')"); }
  });

  it("5 · al borrar la cuenta, sus órdenes se conservan y nadie más puede aplicarlas", async () => {
    const [owner, buyer] = [await licensed("conserva"), await account("seva")];
    sql(`insert into public.memberships (organization_id, user_id, role) values ('${owner.org}', '${buyer.id}', 'owner')`);
    const pack = await buy({ client: buyer.client, org: owner.org }, "credentials", { p_quantity: 25 });
    const open = await checkout(buyer.client, "credentials", { p_org: owner.org, p_quantity: 50 });
    const competition = must(await owner.client.rpc("create_tournament", { p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
      p_org: owner.org, p_name: "Apertura ficticia", p_league_name: "Liga ficticia" })) as string;
    const category = must(await owner.client.rpc("draft_category", { p_org: owner.org, p_competition: competition, p_name: "Libre ficticia" })) as string;
    sql(`update public.category_licenses set voided_at = now() where organization_id = '${owner.org}'`);
    const params = { p_org: owner.org, p_competition: competition, p_category: category, p_expected_cents: PRICE };
    const shared = await checkout(buyer.client, "license_category", params);
    pay(sessionOf(shared.order!));
    await hook(completed(shared.order!));
    sql(`delete from public.memberships where user_id = '${buyer.id}'; set session_replication_role = replica; delete from public.legal_acceptances where user_id = '${buyer.id}';
      set session_replication_role = origin; delete from auth.users where id = '${buyer.id}'`);
    expect(row(pack.order, "status, user_id is null, amount_cents, stripe_payment_intent is not null")).toBe("applied|t|125000|t");
    expect(await listed(shared.order!)).toMatchObject({ status: "paid", buyer_deleted: true, buyer_email: null });
    expect((await checkout(owner.client, "license_category", params)).error).toContain("cuenta que se eliminó");
    expect((await owner.client.rpc("apply_paid_order", { p_order: shared.order! })).error?.code).toBe("P0002");
    expect(must(await owner.client.rpc("my_paid_orders"))).toEqual([]);
    // El superadmin puede anularla y entonces la organización vuelve a poder pagar.
    expect((await voidOrder(admin, shared.order!, "paid")).data).toBe("void");
    expect((await checkout(owner.client, "license_category", params)).status).toBe("checkout");
    expect((await voidOrder(admin, open.order!, "pending")).data).toBe("void");
    expect(closed(open.order!)).toBe("expired");
  });

  it("la decisión sobre una compra entregada pide el código por correo", async () => {
    const owner = await licensed("codigo");
    const pack = await buy(owner, "credentials", { p_quantity: 25 });
    await refunded(pack.order, 125000);
    setVault("security_enforced", "true");
    try {
      expect((await resolve(pack.order, "remove", 125000)).error?.hint).toBe("verificacion_requerida");
    } finally { sql("delete from vault.secrets where name = 'security_enforced'"); }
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

  it("429 si una dirección manda demasiados avisos; si el límite falla, deja pasar", async () => {
    const payload = event("customer.created", { id: "cus_ficticio" });
    const send = (limit: (options: { key: string }) => Promise<{ success: boolean }>) => stripeWebhook(new Request("https://demo.test/api/stripe/webhook", { method: "POST", body: payload,
      headers: { "stripe-signature": sign(payload), "cf-connecting-ip": "203.0.113.9" } }), { url: API_URL, key: ANON_KEY, limiter: { limit } });
    const keys: string[] = [];
    expect((await send(async ({ key }) => { keys.push(key); return { success: false }; })).status).toBe(429);
    expect(keys).toEqual(["203.0.113.9"]);
    expect((await send(async () => { throw new Error("sin servicio"); })).status).toBe(200);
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
