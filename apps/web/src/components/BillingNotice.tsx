import type { ReactNode } from "react";
import { Alert, Button } from "@silkka/ui";
import { Link } from "react-router";
import { unavailable, type useBillingInfo } from "../lib/billing.ts";

export function BillingNotice({ billing, free, children }: {
  billing: ReturnType<typeof useBillingInfo>; free?: boolean; children?: ReactNode;
}) {
  if (billing.loading) return null;
  if (!billing.ready) return <Alert tone="warning">{unavailable}{" "}
    <Button type="button" variant="ghost" onClick={billing.reload}>Reintentar</Button></Alert>;
  if (billing.closed) return free ? null : <Alert>Las compras en línea todavía no están abiertas. <Link to="/contacto">Escríbenos</Link> y lo agregamos a tu liga.</Alert>;
  if (billing.mode === "simulated") return children;
  return free ? null : <p className="sk-help">Pagarás con tarjeta en Stripe (modo de prueba: no se cobra dinero real)</p>;
}
