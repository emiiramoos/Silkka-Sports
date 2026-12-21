import { useEffect, useEffectEvent } from "react";
import { Link } from "react-router";
import { ArrowRight, CreditCard } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import type { Database } from "@silkka/types";
import { KIND_LABEL } from "../lib/billing.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./org-notices.css";

type Order = Database["public"]["Functions"]["my_paid_orders"]["Returns"][number];

/**
 * Pagos que Stripe ya confirmó (por webhook) pero que la persona no aplicó porque no regresó a Silkka.
 * El enlace abre /pago/listo, que aplica la compra con los permisos de quien pagó.
 * Se vuelve a consultar al regresar a la pestaña: el aviso de Stripe puede llegar después.
 */
export function PaidOrdersBanner() {
  const orders = useAsync(async () => import.meta.env.VITE_PREVIEW === "1" ? [] : must(await supabase.rpc("my_paid_orders")), []);
  const refresh = useEffectEvent(() => { if (document.visibilityState === "visible") orders.reload(); });
  useEffect(() => {
    const onVisible = () => refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return orders.data?.length ? <PaidOrders orders={orders.data} /> : null;
}

export function PaidOrders({ orders }: { orders: Order[] }) {
  return <section className="sk-stack" aria-label={orders.length === 1 ? "Pago por aplicar" : `${orders.length} pagos por aplicar`}>
    {orders.map((order) => <Link key={order.id} className="org-notice-banner paid-order-banner" to={`/pago/listo?orden=${order.id}`}>
      <span className="org-notice-banner__icon" aria-hidden><CreditCard size={18} /></span>
      <span>
        Pago confirmado · {formatMXN(order.amount_cents)}
        <small>{[KIND_LABEL[order.kind], order.organization_name,
          new Date(order.paid_at).toLocaleDateString("es-MX", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="paid-order-banner__cta">Aplicar mi pago <ArrowRight size={17} aria-hidden /></span>
    </Link>)}
  </section>;
}
