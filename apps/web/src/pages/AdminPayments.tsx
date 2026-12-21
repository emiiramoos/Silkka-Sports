import { useState } from "react";
import { formatMXN } from "@silkka/shared";
import type { AdminPaymentOrder, PaymentOrderStatus } from "@silkka/types";
import { Alert, Badge, Button, Card, Field, Skeleton } from "@silkka/ui";
import { KIND_LABEL } from "../lib/billing.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

/** T-11b · Pagos con Stripe (modo de prueba): revisar, aplicar al volver el comprador o anular. */
const FILTERS = [
  { key: "attention", label: "Requieren atención" },
  { key: "all", label: "Todas" },
  { key: "applied", label: "Aplicadas" },
  { key: "pending", label: "Pendientes" },
  { key: "void", label: "Anuladas" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

export const STATUS: Record<PaymentOrderStatus, { label: string; tone: "success" | "warning" | "danger" | "pending" | "completed" | "info" }> = {
  pending: { label: "Pendiente de pago", tone: "pending" },
  paid: { label: "Pagada, sin aplicar", tone: "warning" },
  applied: { label: "Aplicada", tone: "success" },
  expired: { label: "Vencida sin pago", tone: "completed" },
  error: { label: "No se abrió el pago", tone: "danger" },
  void: { label: "Anulada", tone: "danger" },
};
const VIA = { return: "al regresar de Stripe", webhook: "por aviso de Stripe", admin: "revisada por Silkka" } as const;
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "";

export function AdminPayments() {
  const [filter, setFilter] = useState<Filter>("attention");
  const [message, setMessage] = useState("");
  const state = useAsync(async () => must(await supabase.rpc("admin_payment_orders",
    filter === "all" ? {} : { p_status: filter })) as AdminPaymentOrder[], [filter]);

  return <section className="sk-stack" aria-labelledby="pagos-titulo">
    <header className="sk-stack">
      <h1 id="pagos-titulo">Pagos</h1>
      <p className="sk-help">Pagos con tarjeta en Stripe (modo de prueba). Una orden pagada se aplica cuando su comprador vuelve a Silkka.</p>
    </header>
    <div className="sk-row" role="group" aria-label="Filtrar pagos">
      {FILTERS.map((f) => <Button key={f.key} variant={filter === f.key ? "primary" : "secondary"} aria-pressed={filter === f.key}
        onClick={() => { setFilter(f.key); setMessage(""); }}>{f.label}</Button>)}
    </div>
    {message && <p role="status">{message}</p>}
    {state.loading && !state.data ? <Skeleton lines={4} /> : state.error ? <Alert tone="danger">{state.error}</Alert>
      : !state.data?.length ? <p className="sk-help">{filter === "attention" ? "Nada pendiente: todos los pagos están en orden." : "No hay pagos con este filtro."}</p>
      : <ul className="sk-stack admin-payments" aria-label="Órdenes de pago">
        {state.data.map((order) => <li key={order.id}>
          <PaymentCard order={order} onDone={(text) => { setMessage(text); state.reload(); }} />
        </li>)}
      </ul>}
  </section>;
}

function PaymentCard({ order, onDone }: { order: AdminPaymentOrder; onDone: (message: string) => void }) {
  const confirm = useStepUp();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = STATUS[order.status];

  async function check() {
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_check_payment_order", { p_order: order.id });
    setBusy(false);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone(`Stripe dice: ${STATUS[data as PaymentOrderStatus]?.label.toLowerCase() ?? data}.`);
  }

  async function voidOrder() {
    if (!(await confirm("¿Seguro que quieres anular esta orden? Ya no se podrá aplicar."))) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("admin_void_payment_order", { p_order: order.id, p_reason: reason.trim() });
    setBusy(false);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone("Orden anulada. Si ya se cobró, haz el reembolso en el panel de Stripe.");
  }

  return <Card className="sk-stack">
    <div className="sk-row admin-payments__head">
      <strong>{KIND_LABEL[order.kind]} · {formatMXN(order.amount_cents)}</strong>
      <Badge tone={status.tone}>{status.label}</Badge>
    </div>
    <p className="sk-help">
      {order.organization_name ?? "Organización nueva"} · {order.buyer_email ?? "sin correo"}<br />
      Creada {when(order.created_at)}
      {order.paid_at && <> · pagada {when(order.paid_at)}{order.paid_via && ` ${VIA[order.paid_via]}`}</>}
      {order.applied_at && <> · aplicada {when(order.applied_at)}</>}
      {order.voided_at && <> · anulada {when(order.voided_at)}</>}
    </p>
    {order.last_error && <Alert tone="warning">{order.last_error}</Alert>}
    {order.void_reason && <p>Motivo: {order.void_reason}</p>}
    {error && <Alert tone="danger">{error}</Alert>}
    {(order.status === "pending" || order.status === "paid") && (voiding ? <form className="sk-stack" onSubmit={(e) => { e.preventDefault(); void voidOrder(); }}>
      <Field label="Motivo de la anulación" htmlFor={`motivo-${order.id}`} help="Anular no devuelve el dinero: el reembolso se hace en el panel de Stripe.">
        <input className="sk-input" id={`motivo-${order.id}`} required minLength={3} maxLength={300} value={reason}
          onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="sk-row">
        <Button type="submit" variant="danger" disabled={busy || reason.trim().length < 3}>Anular orden</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setVoiding(false)}>Cancelar</Button>
      </div>
    </form> : <div className="sk-row">
      {order.status === "pending" && order.stripe_session_id && <Button variant="secondary" disabled={busy} onClick={() => void check()}>Revisar con Stripe</Button>}
      <Button variant="ghost" disabled={busy} onClick={() => setVoiding(true)}>Anular</Button>
    </div>)}
  </Card>;
}
