import { useRef, useState } from "react";
import { formatMXN } from "@silkka/shared";
import type { AdminPaymentOrder, PaymentOrderStatus } from "@silkka/types";
import { Alert, Badge, Button, Card, Field, Skeleton } from "@silkka/ui";
import { KIND_LABEL } from "../lib/billing.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

/** T-11b · Pagos con Stripe (modo de prueba): revisar pagos y reembolsos, o anular lo que no debe aplicarse. */
const FILTERS = [
  { key: "attention", label: "Requieren atención" },
  { key: "all", label: "Todas" },
  { key: "applied", label: "Aplicadas" },
  { key: "pending", label: "Pendientes" },
  { key: "void", label: "Anuladas" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];
const PAGE = 50;

export const STATUS: Record<PaymentOrderStatus, { label: string; tone: "success" | "warning" | "danger" | "pending" | "completed" | "info" }> = {
  pending: { label: "Pendiente de pago", tone: "pending" },
  paid: { label: "Pagada, sin aplicar", tone: "warning" },
  applied: { label: "Aplicada", tone: "success" },
  expired: { label: "Vencida sin pago", tone: "completed" },
  error: { label: "No se abrió el pago", tone: "danger" },
  void: { label: "Anulada", tone: "danger" },
};
const VIA = { return: "al regresar de Stripe", webhook: "por aviso de Stripe", admin: "revisada por Silkka", system: "al abrir otro pago" } as const;
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "";
const short = (id: string) => id.slice(0, 8);

export function reviewResult({ status, refund }: { status: PaymentOrderStatus; refund: "pending" | "done" | null }) {
  if (refund === "done") return "Stripe confirmó el reembolso completo.";
  if (refund === "pending") return "Falta reembolsar: Stripe aún no confirma la devolución completa.";
  return `Estado de la orden: ${STATUS[status].label.toLowerCase()}.`;
}

async function page(filter: Filter, last?: AdminPaymentOrder) {
  return must(await supabase.rpc("admin_payment_orders", {
    p_limit: PAGE, ...(filter === "all" ? {} : { p_status: filter }), ...(last ? { p_before: last.created_at, p_before_id: last.id } : {}),
  }));
}

export function AdminPayments() {
  const [filter, setFilter] = useState<Filter>("attention");
  const [message, setMessage] = useState("");
  const [older, setOlder] = useState<{ orders: AdminPaymentOrder[]; more: boolean } | null>(null);
  const [olderError, setOlderError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const result = useRef<HTMLParagraphElement>(null);
  // Lo cargado recuerda su filtro: al cambiarlo no quedan en pantalla tarjetas del filtro anterior.
  const state = useAsync(async () => ({ filter, orders: await page(filter) }), [filter]);
  const unmatched = useAsync(async () => must(await supabase.rpc("admin_unmatched_payments")), []);
  const first = state.data?.filter === filter ? state.data.orders : undefined;
  const orders = first && [...first, ...(older?.orders ?? [])];
  const more = older ? older.more : first?.length === PAGE;

  function reload(text: string) {
    setMessage(text);
    setOlder(null);
    state.reload();
    // La tarjeta puede salir del filtro: el foco pasa al resultado.
    requestAnimationFrame(() => result.current?.focus());
  }

  async function loadOlder() {
    setLoadingOlder(true);
    setOlderError("");
    try {
      const next = await page(filter, orders?.at(-1));
      setOlder((current) => ({ orders: [...(current?.orders ?? []), ...next], more: next.length === PAGE }));
    } catch (e) {
      setOlderError(e instanceof Error ? e.message : String(e));
    }
    setLoadingOlder(false);
  }

  return <section className="sk-stack" aria-labelledby="pagos-titulo">
    <header>
      <h1 id="pagos-titulo">Pagos</h1>
      <p className="sk-help">Pagos con tarjeta en Stripe (modo de prueba). Una orden pagada se aplica cuando su comprador vuelve a Silkka.</p>
    </header>
    {!!unmatched.data?.length && <Alert tone="warning">
      Stripe avisó de {unmatched.data.length === 1 ? "un pago" : `${unmatched.data.length} pagos`} sin orden en Silkka. Búscalo en el panel de Stripe por su sesión:{" "}
      <span className="admin-payments__ref">{unmatched.data.map((e) => e.session_id ?? e.event_id).join(", ")}</span>
    </Alert>}
    <div className="sk-row" role="group" aria-label="Filtrar pagos">
      {FILTERS.map((f) => <Button key={f.key} variant={filter === f.key ? "primary" : "secondary"} aria-pressed={filter === f.key}
        disabled={loadingOlder} onClick={() => { setFilter(f.key); setMessage(""); setOlder(null); setOlderError(""); }}>{f.label}</Button>)}
    </div>
    <p ref={result} role="status" tabIndex={-1} className="admin-payments__result">{message}</p>
    {state.error ? <Alert tone="danger">{state.error}</Alert> : !orders ? <Skeleton lines={4} />
      : !orders.length ? <p className="sk-help">{filter === "attention" ? "Sin pagos que requieran atención en este filtro." : "No hay pagos con este filtro."}</p>
      : <ul className="sk-stack admin-payments" aria-label="Órdenes de pago">
        {orders.map((order) => <li key={order.id} aria-labelledby={`orden-${order.id}`}>
          <PaymentCard order={order} stale={state.loading} onDone={reload} />
        </li>)}
      </ul>}
    {olderError && <Alert tone="danger">{olderError}</Alert>}
    {more && <Button variant="secondary" disabled={loadingOlder || state.loading} onClick={() => void loadOlder()}>Ver más antiguas</Button>}
  </section>;
}

export function PaymentCard({ order, stale = false, onDone }: { order: AdminPaymentOrder; stale?: boolean; onDone: (message: string) => void }) {
  const confirm = useStepUp();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = STATUS[order.status];
  const title = `orden-${order.id}`;
  const disabled = busy || stale;

  async function check() {
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_check_payment_order", { p_order: order.id });
    setBusy(false);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone(`Orden ${short(order.id)} · ${reviewResult(data)}`);
  }

  async function voidOrder() {
    const what = `${KIND_LABEL[order.kind]}, ${formatMXN(order.amount_cents)}, ${order.organization_name ?? "organización nueva"}`;
    if (!(await confirm(`¿Seguro que quieres anular la orden ${short(order.id)} (${what})? Ya no se podrá aplicar.`))) return;
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_void_payment_order",
      { p_order: order.id, p_reason: reason.trim(), p_expected: order.status });
    setBusy(false);
    if (rpcError?.hint === "order_changed") return onDone(`Orden ${short(order.id)} · ${rpcError.message}`);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone(`Orden ${short(order.id)} · ${data === "paid" ? "El pago acaba de entrar: quedó pagada y no se anuló. Decide otra vez."
      : order.status === "paid" ? "Anulada. Haz el reembolso en el panel de Stripe y luego toca «Revisar con Stripe»."
      : "Anulada. El enlace de pago quedó cerrado en Stripe."}`);
  }

  function cancel() {
    setVoiding(false);
    requestAnimationFrame(() => document.getElementById(`anular-${order.id}`)?.focus());
  }

  return <Card className="sk-stack">
    <div className="sk-row admin-payments__head">
      <h2 id={title} className="admin-payments__title">{KIND_LABEL[order.kind]} · {formatMXN(order.amount_cents)}</h2>
      <span className="sk-row">
        <Badge tone={status.tone}>{status.label}</Badge>
        {order.refund_status && <Badge tone={order.refund_status === "done" ? "completed" : "warning"}>{order.refund_status === "done" ? "Reembolsada" : "Por reembolsar"}</Badge>}
      </span>
    </div>
    <p className="sk-help admin-payments__detail">
      {order.organization_name ?? "Organización nueva"} · {order.buyer_email ?? "sin correo"}<br />
      Orden {short(order.id)} · creada {when(order.created_at)}
      {order.paid_at && <> · pagada {when(order.paid_at)}{order.paid_via && ` ${VIA[order.paid_via]}`}</>}
      {order.applied_at && <> · aplicada {when(order.applied_at)}</>}
      {order.voided_at && <> · anulada {when(order.voided_at)}</>}
      {order.refunded_at && <> · reembolsada {when(order.refunded_at)}</>}
      {order.payment_ref && <><br />Pago en Stripe: <span className="admin-payments__ref">{order.payment_ref}</span></>}
    </p>
    {order.paid_cents != null && order.paid_cents !== order.amount_cents && <Alert tone="warning">Stripe cobró {formatMXN(order.paid_cents)}, no {formatMXN(order.amount_cents)}.</Alert>}
    {order.refund_status === "pending" && !!order.refunded_cents && <p>Devuelto hasta ahora: {formatMXN(order.refunded_cents)}</p>}
    {order.last_error && <Alert tone="warning">{order.last_error}</Alert>}
    {order.overdue && !order.last_error && <Alert tone="warning">Ya debió vencer y Stripe no avisó. Revísala.</Alert>}
    {order.void_reason && <p>Motivo: {order.void_reason}</p>}
    {error && <Alert tone="danger">{error}</Alert>}
    {voiding ? <form className="sk-stack" onSubmit={(e) => { e.preventDefault(); void voidOrder(); }}>
      <Field label="Motivo de la anulación" htmlFor={`motivo-${order.id}`} help="Anular no devuelve el dinero: el reembolso se hace en el panel de Stripe.">
        <input className="sk-input" id={`motivo-${order.id}`} autoFocus required minLength={3} maxLength={300} value={reason}
          onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="sk-row">
        <Button type="submit" variant="danger" aria-describedby={title} disabled={disabled || reason.trim().length < 3}>Anular orden</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Cancelar</Button>
      </div>
    </form> : (order.can_check || order.status === "pending" || order.status === "paid") && <div className="sk-row">
      {order.can_check && <Button variant="secondary" aria-describedby={title} disabled={disabled} onClick={() => void check()}>Revisar con Stripe</Button>}
      {(order.status === "pending" || order.status === "paid") &&
        <Button id={`anular-${order.id}`} variant="ghost" aria-describedby={title} disabled={disabled} onClick={() => setVoiding(true)}>Anular</Button>}
    </div>}
  </Card>;
}
