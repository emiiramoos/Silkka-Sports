import type { CheckoutKind, Database, PaidOrder } from "@silkka/types";
import { inStoreApp } from "./install.ts";
import { supabase } from "./supabase.ts";
import { must, useAsync } from "./useAsync.ts";

type Functions = Database["public"]["Functions"];
type Params<K extends CheckoutKind> = Functions[K extends "credentials" | "extra_competition" ? `purchase_${K}` : K]["Args"];
export const unavailable = "Los pagos con tarjeta no están disponibles por ahora";
export const KIND_LABEL: Record<CheckoutKind, string> = {
  start_license: "Licencia inicial de Silkka Pro",
  finish_signup: "Categorías del alta",
  license_category: "Licencia de categoría",
  credentials: "Paquete de credenciales",
  extra_competition: "Torneo extra",
};
// El ID de la sesión de prueba va en la ruta, no en el fragmento ni en los parámetros.
const CHECKOUT_URL = /^https:\/\/checkout\.stripe\.com\/(?:[a-z]+\/)+cs_test_[A-Za-z0-9]+(?:[?#]|$)/;
const returnKey = (order: string) => `silkka.checkout.${order}`;

async function billingInfo(): Promise<Functions["billing_info"]["Returns"]> {
  if (import.meta.env.VITE_PREVIEW === "1") return { mode: "simulated", ready: true };
  const info = must(await supabase.rpc("billing_info"));
  if (!["simulated", "stripe_test", "invite"].includes(info.mode)) throw new Error(unavailable);
  return info;
}

export function useBillingInfo() {
  const { data, loading, error, reload } = useAsync(billingInfo, []);
  // «invite»: compras en línea cerradas; Silkka activa cada liga con una invitación.
  return { mode: data?.mode, closed: data?.mode === "invite" || inStoreApp(), invite: data?.invite ?? null, ready: !loading && !error && !!data?.ready, loading, reload };
}

// Se consulta de nuevo al confirmar por si cambió el modo mientras el formulario estaba abierto.
export async function payOrRun<K extends CheckoutKind, T>(kind: K, params: Params<K>, run: () => PromiseLike<T>): Promise<T | undefined> {
  const info = await billingInfo();
  if (!info.ready) throw new Error(unavailable);
  // En «invite» la BD solo acepta lo que ya está incluido; una compra se rechaza con el motivo.
  if (info.mode !== "stripe_test") return run();

  // Google y Apple no permiten cobrar licencias ni credenciales con otro medio dentro de su app.
  if (inStoreApp()) throw new Error(unavailable);
  const args: Functions["create_checkout"]["Args"] = { p_kind: kind, p_params: params };
  const checkout = must(await supabase.rpc("create_checkout", args));
  if (checkout.status === "free") return run();
  if (checkout.status === "unavailable") throw new Error(checkout.error ?? unavailable);
  const url = checkout.status === "paid" && checkout.order ? `/pago/listo?orden=${checkout.order}`
    : checkout.status === "checkout" && checkout.order && CHECKOUT_URL.test(checkout.url ?? "") ? checkout.url : undefined;
  if (!url) throw new Error(unavailable);
  const { pathname, search, hash } = window.location;
  try {
    sessionStorage.setItem(returnKey(checkout.order), pathname + search + hash);
  } catch {
    // Si el navegador bloquea el almacenamiento, el regreso usa el destino de la compra.
  }
  // `paid`: esta compra ya se pagó y faltaba aplicarla; no se abre otro pago.
  window.location.assign(url);
}

export function savedReturn(order: string) {
  try {
    const path = sessionStorage.getItem(returnKey(order));
    if (!path) return;
    const url = new URL(path, window.location.origin);
    if (url.origin === window.location.origin && (url.pathname === "/onboarding" || url.pathname.startsWith("/panel/"))) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // Sin almacenamiento de sesión o con una ruta inválida.
  }
}

export function paymentDestination(order: string, { kind, result }: Extract<PaidOrder, { status: "applied" }>) {
  const panel = `/panel/${result.org}`;
  switch (kind) {
    case "start_license": return `/onboarding?org=${result.org}`;
    case "finish_signup": return panel;
    case "credentials": return `${panel}/credenciales`;
    case "extra_competition": return `${panel}/torneos`;
    case "license_category": {
      const path = savedReturn(order);
      return path?.startsWith(`${panel}/torneos/`) ? path : `${panel}/torneos`;
    }
  }
}

// Una consulta a la vez. El plazo de 30 s corre aparte: una respuesta que nunca llega no deja
// la pantalla en «Confirmando». Al salir de la página se descartan también las respuestas en vuelo.
// `once`: una sola consulta con 15 s de plazo (regreso por cancelar).
export function watchOrder(order: string, done: (payment: PaidOrder | null) => void, { once = false } = {}) {
  let active = true;
  let last: PaidOrder | null = null;
  let timer = setTimeout(check, 0);
  const deadline = setTimeout(() => finish(last), once ? 15_000 : 30_000);
  function stop() {
    active = false;
    clearTimeout(timer);
    clearTimeout(deadline);
  }
  function finish(payment: PaidOrder | null) {
    if (!active) return;
    stop();
    done(payment);
  }
  async function check() {
    try {
      const payment = must(await supabase.rpc("apply_paid_order", { p_order: order }));
      if (!active) return;
      last = payment;
      if (payment.status === "pending" && !once) timer = setTimeout(check, 2_000);
      else finish(payment);
    } catch {
      finish(null);
    }
  }
  return stop;
}
