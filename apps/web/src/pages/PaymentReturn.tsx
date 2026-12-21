import { useEffect, useEffectEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { BadgeCheck } from "lucide-react";
import type { PaidOrder } from "@silkka/types";
import { Alert, Button, Card, Skeleton } from "@silkka/ui";
import { paymentDestination, savedReturn, watchOrder } from "../lib/billing.ts";
import { useSession } from "../lib/session.tsx";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default function PaymentReturn({ canceled = false }: { canceled?: boolean }) {
  const [params] = useSearchParams();
  const order = params.get("orden") ?? "";
  return <div className="sk-container auth">
    <Card className="sk-stack">
      {canceled ? <NoCharge order={order} /> : uuid.test(order) ? <Confirmation key={order} order={order} /> : <>
        <h1>No encontramos la orden</h1>
        <Alert tone="warning">Revisa el enlace de tu pago. Si ya pagaste, no vuelvas a pagar.</Alert>
        <ContactSupport />
      </>}
    </Card>
  </div>;
}

function ContactSupport() {
  return <Link className="sk-btn sk-btn--primary" to="/contacto">Contactar a Silkka</Link>;
}

function NoCharge({ order, expired }: { order: string; expired?: boolean }) {
  return <>
    <h1>{expired ? "El enlace de pago venció" : "Pago cancelado"}</h1>
    <p>No se hizo ningún cargo</p>
    <Link className="sk-btn sk-btn--primary" to={savedReturn(order) ?? "/inicio"} replace>Volver</Link>
  </>;
}

function Confirmation({ order }: { order: string }) {
  const [payment, setPayment] = useState<PaidOrder | null>();
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const { refresh } = useSession();
  const refreshProfile = useEffectEvent(refresh);

  useEffect(() => watchOrder(order, setPayment), [order, attempt]);

  const destination = payment?.status === "applied" ? paymentDestination(order, payment) : undefined;
  useEffect(() => {
    if (!destination) return;
    if (payment?.kind === "start_license" || payment?.kind === "finish_signup") void refreshProfile();
    const timer = setTimeout(() => void navigate(destination, { replace: true }), 2_000);
    return () => clearTimeout(timer);
  }, [destination, navigate, payment?.kind]);

  if (payment === undefined) return <>
    <div role="status"><h1>Confirmando tu pago…</h1></div>
    <Skeleton lines={2} />
  </>;
  if (destination) return <>
    <div role="status"><h1 className="sk-row"><BadgeCheck aria-hidden />¡Pago aplicado!</h1></div>
    <Link className="sk-btn sk-btn--primary" to={destination} replace>Continuar</Link>
  </>;
  if (payment?.status === "canceled" || payment?.status === "expired") {
    return <NoCharge order={order} expired={payment.status === "expired"} />;
  }
  if (payment?.status === "failed") return <>
    <h1>No pudimos aplicar tu pago</h1>
    <Alert tone="danger">Stripe confirmó el pago de prueba. Silkka lo revisará. No vuelvas a pagar.</Alert>
    {payment.error && <p>{payment.error}</p>}
    <ContactSupport />
  </>;
  return <>
    <h1>{payment?.status === "pending" ? "Tu pago sigue pendiente" : "No pudimos confirmar tu pago"}</h1>
    <Alert tone="warning">No vuelvas a pagar. Puedes revisar el estado de esta orden otra vez.</Alert>
    <Button onClick={() => { setPayment(undefined); setAttempt((n) => n + 1); }}>Revisar otra vez</Button>
    <Link to="/contacto">Contactar a Silkka</Link>
  </>;
}
