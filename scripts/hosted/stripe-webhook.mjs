// Webhook de Stripe en el Worker: reenvía el cuerpo tal cual y la firma a la BD, que la verifica con el
// secreto del Vault. No guarda llaves ni registra el cuerpo o la firma.
//
// 200: la BD confirmó la recepción (`ok: true`). 400: firma o evento no válidos.
// 503: todo lo demás (configuración, saturación, red, respuesta rara): Stripe vuelve a intentar.
const MAX_BYTES = 262144;

async function readLimited(request) {
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
}

export async function stripeWebhook(request, { url, key, headers = {}, timeout = 8000 }) {
  const reply = (status) => new Response(status === 200 ? "ok" : status === 400 ? "rechazado" : "intenta de nuevo", { status, headers });
  try {
    const signature = request.headers.get("stripe-signature");
    if (!signature || signature.length > 2000) return reply(400);
    const payload = await readLimited(request);
    if (!payload) return reply(400);
    const response = await fetch(`${url}/rest/v1/rpc/stripe_webhook`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ p_payload: payload, p_signature: signature }),
      signal: AbortSignal.timeout(timeout),
    });
    const body = await response.json().catch(() => null);
    if (response.ok) return reply(body?.ok === true && body.retry !== true ? 200 : 503);
    return reply(body?.hint === "bad_signature" || body?.hint === "bad_event" ? 400 : 503);
  } catch {
    return reply(503);
  }
}
