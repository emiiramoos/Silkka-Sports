import { Link } from "react-router";
import { ArrowRight, CreditCard } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { KIND_LABEL } from "../lib/billing.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./org-notices.css";

/**
 * Pagos que Stripe ya confirmó (por webhook) pero que la persona no aplicó porque no regresó a Silkka.
 * El enlace abre /pago/listo, que aplica la compra con los permisos de quien pagó.
 */
export function PaidOrdersBanner() {
  const orders = useAsync(async () => import.meta.env.VITE_PREVIEW === "1" ? [] : must(await supabase.rpc("my_paid_orders")), []);
  if (!orders.data?.length) return null;
  return <div className="sk-stack">
    {orders.data.map((order) => <Link key={order.id} className="org-notice-banner paid-order-banner" to={`/pago/listo?orden=${order.id}`}>
      <span className="org-notice-banner__icon" aria-hidden><CreditCard size={18} /></span>
      <span>Tu pago de {KIND_LABEL[order.kind].toLowerCase()} ({formatMXN(order.amount_cents)}) ya está confirmado.</span>
      <span className="paid-order-banner__cta">Aplicar mi pago <ArrowRight size={17} aria-hidden /></span>
    </Link>)}
  </div>;
}
