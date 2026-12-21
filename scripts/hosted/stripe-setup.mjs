#!/usr/bin/env node
// T-11c · Deja listo el webhook de Stripe (modo de prueba) del sitio alojado:
//  1. Contraseña entre el Worker y la BD: la BD la genera en el Vault y se copia a los secretos del Worker.
//     Nunca se imprime. Con --renovar se cambia por una nueva; la anterior sigue valiendo hasta que el Worker
//     tenga la nueva, y si algo falla a la mitad basta con volver a correrlo.
//  2. Avisos que Stripe manda: los que atiende `public.stripe_webhook`. Usa la llave de prueba del Vault desde la BD.
// Uso: SUPABASE_PROJECT_REF=... CLOUDFLARE_ACCOUNT_ID=... SITE_URL=https://... node scripts/hosted/stripe-setup.mjs [--renovar]
const { SUPABASE_PROJECT_REF: ref, CLOUDFLARE_ACCOUNT_ID: account, SITE_URL: site } = process.env;
if (!ref || !account || !site?.startsWith("https://")) throw new Error("Falta SUPABASE_PROJECT_REF, CLOUDFLARE_ACCOUNT_ID o SITE_URL");
const worker = process.env.WORKER_NAME ?? "silkka-pruebas";
const EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
  "checkout.session.expired", "charge.refunded", "refund.created", "refund.updated", "refund.failed"];

async function query(sql) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN ?? "proxy-injected"}` },
    body: JSON.stringify({ query: sql }),
  });
  if (!response.ok) throw new Error(`BD: HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return response.json();
}

const renew = process.argv.includes("--renovar");
await query(`${renew ? `select vault.update_secret(id, new_name := 'stripe_worker_token_anterior') from vault.secrets
    where name = 'stripe_worker_token' and not exists (select from vault.secrets where name = 'stripe_worker_token_anterior');` : ""}
  select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'stripe_worker_token')
  where not exists (select from vault.secrets where name = 'stripe_worker_token');`);
const [{ token }] = await query("select decrypted_secret as token from vault.decrypted_secrets where name = 'stripe_worker_token'");
if (!/^[0-9a-f]{64}$/.test(token ?? "")) throw new Error("La contraseña del Worker en el Vault no es válida");
const saved = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}/secrets`, {
  method: "PUT",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? "proxy-injected"}` },
  body: JSON.stringify({ name: "STRIPE_WORKER_TOKEN", text: token, type: "secret_text" }),
});
const result = await saved.json();
if (!result.success) throw new Error(`Cloudflare: ${JSON.stringify(result.errors)}`);
const [{ previous }] = await query("select exists (select from vault.secrets where name = 'stripe_worker_token_anterior') as previous");
if (previous) {
  // El cambio tarda unos segundos en llegar a todo Cloudflare.
  await new Promise((resolve) => setTimeout(resolve, 45_000));
  await query("delete from vault.secrets where name = 'stripe_worker_token_anterior'");
}
console.log("Contraseña Worker ↔ BD: lista");

const endpoint = `${site.replace(/\/$/, "")}/api/stripe/webhook`;
const literal = (value) => `'${value.replaceAll("'", "''")}'`;
const [found] = await query(`select e ->> 'id' as id from jsonb_array_elements(app.stripe_request('GET', '/v1/webhook_endpoints?limit=100') -> 'data') e
  where e ->> 'url' = ${literal(endpoint)} and e -> 'livemode' = 'false'::jsonb`);
if (!/^we_[A-Za-z0-9]+$/.test(found?.id ?? "")) throw new Error(`Stripe no tiene un destino de prueba para ${endpoint}`);
const form = EVENTS.map((type, i) => `enabled_events[${i}]=${type}`).join("&");
const [updated] = await query(`select app.stripe_request('POST', '/v1/webhook_endpoints/${found.id}', ${literal(form)}) -> 'enabled_events' as events`);
console.log(`Avisos de Stripe (${found.id}): ${updated.events.join(", ")}`);
