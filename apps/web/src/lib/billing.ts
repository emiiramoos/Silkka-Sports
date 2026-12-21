import type { CheckoutKind, Database, PaidOrder } from "@silkka/types";
import { supabase } from "./supabase.ts";
import { must, useAsync } from "./useAsync.ts";

type Functions = Database["public"]["Functions"];
type Params<K extends CheckoutKind> = Functions[K extends "credentials" | "extra_competition" ? `purchase_${K}` : K]["Args"];
export const unavailable = "Los pagos con tarjeta no están disponibles por ahora";
const returnKey = (order: string) => `silkka.checkout.${order}`;

async function billingInfo(): Promise<Functions["billing_info"]["Returns"]> {
  if (import.meta.env.VITE_PREVIEW === "1") return { mode: "simulated", ready: true };
  const info = must(await supabase.rpc("billing_info"));
  if (info.mode !== "simulated" && info.mode !== "stripe_test") throw new Error(unavailable);
  return info;
}

export function useBillingInfo() {
  const { data, loading, error, reload } = useAsync(billingInfo, []);
  return { mode: data?.mode, ready: !loading && !error && !!data?.ready, loading, reload };
}

// Se consulta de nuevo al confirmar por si cambió el modo mientras el formulario estaba abierto.
export async function payOrRun<K extends CheckoutKind, T>(kind: K, params: Params<K>, run: () => PromiseLike<T>): Promise<T | undefined> {
  const info = await billingInfo();
  if (!info.ready) throw new Error(unavailable);
  if (info.mode === "simulated") return run();

  const args: Functions["create_checkout"]["Args"] = { p_kind: kind, p_params: params };
  const checkout = must(await supabase.rpc("create_checkout", args));
  if (checkout.status === "free") return run();
  if (checkout.status !== "checkout" || !checkout.order || !checkout.url?.startsWith("https://checkout.stripe.com/")) {
    throw new Error(unavailable);
  }
  const { pathname, search, hash } = window.location;
  try {
    sessionStorage.setItem(returnKey(checkout.order), pathname + search + hash);
  } catch {
    // Si el navegador bloquea el almacenamiento, el regreso usa el destino de la compra.
  }
  window.location.assign(checkout.url);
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

// Una consulta a la vez. Al salir de la página se descartan también las respuestas en vuelo.
export function watchOrder(order: string, done: (payment: PaidOrder | null) => void) {
  let active = true;
  const deadline = Date.now() + 30_000;
  let timer = setTimeout(check, 0);
  async function check() {
    try {
      const payment = must(await supabase.rpc("apply_paid_order", { p_order: order }));
      if (!active) return;
      if (payment.status === "pending" && Date.now() < deadline) {
        timer = setTimeout(check, 2_000);
      } else {
        done(payment);
      }
    } catch {
      if (active) done(null);
    }
  }
  return () => { active = false; clearTimeout(timer); };
}
