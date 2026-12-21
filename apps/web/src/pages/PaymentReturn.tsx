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
      {uuid.test(order) ? <Confirmation key={order} order={order} canceled={canceled} /> : canceled ? <>
        <h1>Saliste de la página de pago</h1>
        <p>No pudimos identificar tu orden, así que no sabemos si se pagó. Si pagaste, no vuelvas a pagar y escríbenos.</p>
        <div className="sk-row"><Back order={order} /><Link to="/contacto">Contactar a Silkka</Link></div>
      </> : <>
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

function Back({ order, secondary = false }: { order: string; secondary?: boolean }) {
  return <Link className={`sk-btn sk-btn--${secondary ? "secondary" : "primary"}`} to={savedReturn(order) ?? "/inicio"} replace>Volver</Link>;
}

// «Sin cargo» solo cuando Stripe confirmó que la sesión venció sin pago.
function NoCharge({ order }: { order: string }) {
  return <>
    <h1>El enlace de pago venció</h1>
    <p>No se hizo ningún cargo</p>
    <Back order={order} />
  </>;
}

function Left({ order, checked, onCheck }: { order: string; checked: boolean; onCheck: () => void }) {
  return <>
    <h1>Saliste de la página de pago</h1>
    <p>{checked ? "Esta orden no aparece pagada. Si pagaste en otra pestaña, revisa otra vez antes de volver a comprar."
      : "Todavía no pudimos comprobar tu orden con Stripe. Revisa otra vez antes de volver a comprar."}</p>
    <div className="sk-row">
      <Button onClick={onCheck}>Revisar otra vez</Button>
      <Back order={order} secondary />
    </div>
  </>;
}

function Confirmation({ order, canceled }: { order: string; canceled: boolean }) {
  const [payment, setPayment] = useState<PaidOrder | null>();
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const { refresh } = useSession();
  const refreshProfile = useEffectEvent(refresh);

  useEffect(() => watchOrder(order, setPayment, { once: canceled }), [order, attempt, canceled]);
  const check = () => { setPayment(undefined); setAttempt((n) => n + 1); };

  const destination = payment?.status === "applied" ? paymentDestination(order, payment) : undefined;
  useEffect(() => {
    if (!destination) return;
    if (payment?.kind === "start_license" || payment?.kind === "finish_signup") void refreshProfile();
    const timer = setTimeout(() => void navigate(destination, { replace: true }), 2_000);
    return () => clearTimeout(timer);
  }, [destination, navigate, payment?.kind]);

  if (payment === undefined) return <>
    <div role="status"><h1>{canceled ? "Revisando tu orden…" : "Confirmando tu pago…"}</h1></div>
    <Skeleton lines={2} />
  </>;
  if (destination) return <>
    <div role="status"><h1 className="sk-row"><BadgeCheck aria-hidden />¡Pago aplicado!</h1></div>
    <Link className="sk-btn sk-btn--primary" to={destination} replace>Continuar</Link>
  </>;
  if (payment?.status === "void") return <>
    <h1>Esta orden fue anulada</h1>
    <Alert tone="warning">No vuelvas a pagar. Si tienes dudas sobre un reembolso, escríbenos.</Alert>
    <ContactSupport />
  </>;
  if (payment?.status === "canceled" || payment?.status === "expired") return <NoCharge order={order} />;
  if (canceled && payment?.status === "pending") return <Left order={order} checked={payment.checked !== false} onCheck={check} />;
  if (payment?.status === "failed") return <>
    <h1>No pudimos aplicar tu pago</h1>
    <Alert tone="danger">Stripe confirmó el pago de prueba. Silkka lo revisará. No vuelvas a pagar.</Alert>
    {payment.error && <p>{payment.error}</p>}
    <ContactSupport />
  </>;
  return <>
    <h1>{payment?.status === "pending" ? "Tu pago sigue pendiente" : "No pudimos confirmar tu pago"}</h1>
    <Alert tone="warning">No vuelvas a pagar. Puedes revisar el estado de esta orden otra vez.</Alert>
    <Button onClick={check}>Revisar otra vez</Button>
    <Link to="/contacto">Contactar a Silkka</Link>
  </>;
}
