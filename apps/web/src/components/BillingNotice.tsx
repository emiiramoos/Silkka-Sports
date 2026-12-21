import type { ReactNode } from "react";
import { Alert, Button } from "@silkka/ui";
import { unavailable, type useBillingInfo } from "../lib/billing.ts";

export function BillingNotice({ billing, free, children }: {
  billing: ReturnType<typeof useBillingInfo>; free?: boolean; children?: ReactNode;
}) {
  if (billing.loading) return null;
  if (!billing.ready) return <Alert tone="warning">{unavailable}{" "}
    <Button type="button" variant="ghost" onClick={billing.reload}>Reintentar</Button></Alert>;
  if (billing.mode === "simulated") return children;
  return free ? null : <p className="sk-help">Pagarás con tarjeta en Stripe (modo de prueba: no se cobra dinero real)</p>;
}
