import { useEffect, useEffectEvent, useRef, useState } from "react";
import { formatMXN } from "@silkka/shared";
import type { AdminPaymentOrder, PaymentOrderStatus } from "@silkka/types";
import { Alert, Badge, Button, Card, Field } from "@silkka/ui";
import { KIND_LABEL } from "../lib/billing.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { BrandLoader } from "../components/BrandLoader.tsx";

/** T-11b · Pagos con Stripe (modo de prueba): revisar pagos y reembolsos, anular lo que no debe aplicarse y
 *  decidir qué pasa con una compra ya entregada que se reembolsó. */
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
const VIA = { return: "al regresar de Stripe", webhook: "por aviso de Stripe", admin: "revisada por Silkka", system: "en una revisión automática" } as const;
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "";
const short = (id: string) => id.slice(0, 8);

/** Estado del cobro y de la entrega: «Aplicada» solo si la organización de verdad conserva lo que compró. */
export function orderBadge(order: AdminPaymentOrder): (typeof STATUS)[PaymentOrderStatus] {
  if (order.delivery_decision === "removed") return { label: "Compra retirada", tone: "completed" };
  if (order.paid_cents != null && (order.status === "expired" || order.status === "error")) return { label: "Cobro tardío, sin entregar", tone: "danger" };
  return STATUS[order.status];
}

function refundBadge({ status, refund_status, refunded_cents }: AdminPaymentOrder) {
  if (refund_status === "done") return <Badge tone="completed">Reembolsada</Badge>;
  if (refund_status !== "pending") return null;
  return <Badge tone="warning">{status !== "applied" ? "Por reembolsar" : refunded_cents ? "Reembolso parcial" : "Reembolso en proceso"}</Badge>;
}

export function reviewResult({ status, refund, error }: { status: PaymentOrderStatus; refund: "pending" | "done" | null; error?: string }) {
  if (error) return `No se pudo revisar: ${error}`;
  if (refund === "done") return "Stripe confirmó el reembolso completo.";
  if (status === "applied") return refund ? "Stripe reporta un reembolso que aún no es por el total." : "Stripe no reporta reembolsos.";
  if (refund === "pending") return "Falta reembolsar: Stripe aún no confirma la devolución completa.";
  return `Estado de la orden: ${STATUS[status].label.toLowerCase()}.`;
}

async function page(filter: Filter, last?: AdminPaymentOrder) {
  return must(await supabase.rpc("admin_payment_orders", {
    p_limit: PAGE, ...(filter === "all" ? {} : { p_status: filter }), ...(last ? { p_before: last.created_at, p_before_id: last.id } : {}),
  }));
}

export function appendOrders(current: AdminPaymentOrder[], next: AdminPaymentOrder[]) {
  const seen = new Set(current.map((order) => order.id));
  const orders = [...current];
  for (const order of next) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    orders.push(order);
  }
  return orders;
}

export function unmatchedCount(count: number) {
  if (count === 1) return "un pago";
  return count === 200 ? "200 o más pagos" : `${count} pagos`;
}

const PROBLEM = {
  key: "Falta la llave de Stripe: no se pueden revisar pagos.",
  stopped: "La revisión automática de pagos está detenida.",
  stripe: "La revisión automática no logra consultar a Stripe.",
  late: "La revisión automática de pagos está atrasada.",
} as const;

export function AdminPayments() {
  const [filter, setFilter] = useState<Filter>("attention");
  const [message, setMessage] = useState("");
  const [older, setOlder] = useState<{ orders: AdminPaymentOrder[]; cursor?: AdminPaymentOrder } | null>(null);
  const [olderError, setOlderError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const generation = useRef(0);
  const result = useRef<HTMLParagraphElement>(null);
  // Lo cargado recuerda su filtro: al cambiarlo no quedan en pantalla tarjetas del filtro anterior.
  const state = useAsync(async () => ({ filter, orders: await page(filter) }), [filter]);
  const unmatched = useAsync(async () => must(await supabase.rpc("admin_unmatched_payments")), []);
  const monitor = useAsync(async () => must(await supabase.rpc("admin_payment_monitor")), []);
  const refresh = useEffectEvent(() => { if (document.visibilityState === "visible") monitor.reload(); });
  useEffect(() => {
    const onVisible = () => refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const first = state.data?.filter === filter ? state.data.orders : undefined;
  const orders = older?.orders ?? first;
  const cursor = older ? older.cursor : first?.length === PAGE ? first.at(-1) : undefined;

  function resetOlder() {
    generation.current++;
    setOlder(null);
    setOlderError("");
    setLoadingOlder(false);
  }

  function reload(text: string) {
    setMessage(text);
    resetOlder();
    state.reload();
    unmatched.reload();
    monitor.reload();
    // La tarjeta puede salir del filtro: el foco pasa al resultado.
    requestAnimationFrame(() => result.current?.focus());
  }

  async function loadOlder() {
    if (!orders || !cursor) return;
    const request = generation.current;
    setLoadingOlder(true);
    setOlderError("");
    try {
      const next = await page(filter, cursor);
      if (request !== generation.current) return;
      setOlder({ orders: appendOrders(orders, next), cursor: next.length === PAGE ? next.at(-1) : undefined });
    } catch (e) {
      if (request === generation.current) setOlderError(e instanceof Error ? e.message : String(e));
    } finally {
      if (request === generation.current) setLoadingOlder(false);
    }
  }

  return <section className="sk-stack" aria-labelledby="pagos-titulo">
    <header>
      <h1 id="pagos-titulo">Pagos</h1>
      <p className="sk-help">Pagos con tarjeta en Stripe (modo de prueba). Una orden pagada se aplica cuando su comprador vuelve a Silkka.</p>
      {monitor.data?.ok && !monitor.error && <p className="sk-help">Revisión automática al día · última: {when(monitor.data.last_run)}</p>}
    </header>
    {monitor.data?.problem && <Alert tone="warning">
      {PROBLEM[monitor.data.problem]}{monitor.data.last_run && ` Última vuelta: ${when(monitor.data.last_run)}.`} Mientras tanto, usa «Revisar con Stripe».
    </Alert>}
    {(monitor.error || unmatched.error) && <Alert tone="warning">No se pudo verificar {monitor.error ? "la revisión automática" : "si hay pagos sin orden"}. Recarga la página.</Alert>}
    {!!unmatched.data?.length && <Alert tone="warning">
      Stripe avisó de {unmatchedCount(unmatched.data.length)} sin orden en Silkka. Revisa estas referencias en el panel de Stripe:{" "}
      <span className="admin-payments__ref">{unmatched.data.map((e) => e.session_id ?? e.event_id).join(", ")}</span>
    </Alert>}
    <div className="sk-row" role="group" aria-label="Filtrar pagos">
      {FILTERS.map((f) => <Button key={f.key} variant={filter === f.key ? "primary" : "secondary"} aria-pressed={filter === f.key}
        onClick={() => { setFilter(f.key); setMessage(""); resetOlder(); }}>{f.label}</Button>)}
    </div>
    <p ref={result} role="status" tabIndex={-1} className="admin-payments__result">{message}</p>
    {state.error ? <Alert tone="danger">{state.error}</Alert> : !orders ? <BrandLoader />
      : !orders.length ? <p className="sk-help">{filter === "attention" ? "Sin pagos que requieran atención en este filtro." : "No hay pagos con este filtro."}</p>
      : <ul className="sk-stack admin-payments" aria-label="Órdenes de pago">
        {orders.map((order) => <li key={order.id} aria-labelledby={`orden-${order.id}`}>
          <PaymentCard order={order} stale={state.loading} onDone={reload} />
        </li>)}
      </ul>}
    {olderError && <Alert tone="danger">{olderError}</Alert>}
    {cursor && !state.error && <Button variant="secondary" disabled={loadingOlder || state.loading} onClick={() => void loadOlder()}>Ver más antiguas</Button>}
  </section>;
}

type Action = "void" | "remove" | "keep" | "settle";
const FORM: Record<Action, { label: string; help: string; submit: string }> = {
  void: { label: "Motivo de la anulación", help: "Anular no devuelve el dinero: el reembolso se hace en el panel de Stripe.", submit: "Anular orden" },
  remove: { label: "Motivo para retirar la compra", help: "La organización deja de tener lo que compró. Solo Silkka ve este motivo.", submit: "Retirar compra" },
  keep: { label: "Motivo para conservarla", help: "La organización conserva lo que compró. Solo Silkka ve este motivo.", submit: "Conservar compra" },
  settle: { label: "Cómo se devolvió el dinero", help: "Úsalo solo si ya le devolviste el dinero por otro medio. Solo Silkka ve esta nota.", submit: "Registrar devolución" },
};

export function outsideCents(value: string) {
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(value)) return null;
  const [pesos, fraction = ""] = value.split(".");
  const cents = Number(pesos + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function settleResult(due: number, outside: number) {
  const balance = due - outside;
  const message = `Se registró una devolución de ${formatMXN(outside)} por otro medio.`;
  if (balance > 0) return `${message} Faltan ${formatMXN(balance)} por devolver.`;
  if (balance < 0) return `${message} Se devolvieron ${formatMXN(-balance)} de más.`;
  return message;
}

export function PaymentCard({ order, stale = false, onDone }: { order: AdminPaymentOrder; stale?: boolean; onDone: (message: string) => void }) {
  const confirm = useStepUp();
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState("");
  const outside = outsideCents(amount);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = orderBadge(order);
  const title = `orden-${order.id}`;
  const owed = order.delivery_decision === "removed";
  const disabled = busy || stale;
  const canVoid = order.status === "pending" || order.status === "paid";

  async function check() {
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_check_payment_order", { p_order: order.id });
    setBusy(false);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone(`Orden ${short(order.id)} · ${reviewResult(data)}`);
  }

  // Retirar y dejar solo salen mientras falte decidir; así el formulario no sobrevive a la respuesta.
  const form = action === "void" ? canVoid && action : order.needs_decision && !(action === "remove" && order.remove_block) && (action === "settle") === owed && action;
  const what = `${KIND_LABEL[order.kind]}, ${formatMXN(order.amount_cents)}, ${order.organization_name ?? "organización nueva"}`;

  async function resolve(choice: "remove" | "keep" | "settle") {
    if (choice === "settle" && outside === null) return;
    const ask = {
      remove: `¿Seguro que quieres retirar la compra ${short(order.id)} (${what})? La organización dejará de tenerla.${order.kind === "start_license" ? " Es su licencia inicial: perderá el acceso hasta que vuelva a comprar." : ""}`,
      keep: `¿Seguro que la organización conserva la compra ${short(order.id)} (${what}) aunque se haya reembolsado?`,
      settle: `Compra ${short(order.id)} (${what}). ¿Confirmas que ya devolviste ${formatMXN(outside ?? 0)} por otro medio?`,
    };
    setBusy(true);
    if (!(await confirm(ask[choice]))) return setBusy(false);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_resolve_refund",
      { p_order: order.id, p_action: choice, p_note: reason.trim(), p_refunded: order.refunded_cents ?? 0,
        ...(choice === "settle" && outside !== null ? { p_outside: outside, p_outside_seen: order.outside_cents } : {}) });
    setBusy(false);
    if (rpcError) {
      if (!["order_changed", "delivery_in_use", "refund_open"].includes(rpcError.hint ?? "")) return setError(friendlyError(rpcError) ?? rpcError.message);
      setAction(null);
      return onDone(`Orden ${short(order.id)} · ${rpcError.message}`);
    }
    setAction(null);
    setReason("");
    const done = {
      removed: "Compra retirada.", kept: "La organización conserva su compra.",
      settled: settleResult(order.refund_due ?? 0, outside ?? 0),
      changed: choice === "settle"
        ? "Stripe reportó otro importe o un reembolso en proceso. No se registró la devolución por otro medio. Revisa la orden."
        : "Stripe reporta otro importe devuelto. No se retiró nada: míralo y decide otra vez.",
    };
    onDone(`Orden ${short(order.id)} · ${done[data]}`);
  }

  async function voidOrder() {
    if (!(await confirm(`¿Seguro que quieres anular la orden ${short(order.id)} (${what})? Ya no se podrá aplicar.`))) return;
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_void_payment_order",
      { p_order: order.id, p_reason: reason.trim(), p_expected: order.status });
    setBusy(false);
    if (rpcError?.hint === "order_changed") return onDone(`Orden ${short(order.id)} · ${rpcError.message}`);
    if (rpcError) return setError(friendlyError(rpcError) ?? rpcError.message);
    onDone(`Orden ${short(order.id)} · ${data === "paid" ? "El pago acaba de entrar: quedó pagada y no se anuló. Decide otra vez."
      : data === "review" ? "No se anuló: Stripe no aclaró si se cobró. Búscala en su panel antes de decidir."
      : data === "void_charged" ? "Orden anulada sin entregar la compra. Stripe sí cobró el pago. Reembólsalo en el panel de Stripe."
      : order.status === "paid" ? "Anulada. Haz el reembolso en el panel de Stripe y luego toca «Revisar con Stripe»."
      : "Anulada. El enlace de pago quedó cerrado en Stripe."}`);
  }

  function cancel() {
    const from = action;
    setAction(null);
    requestAnimationFrame(() => document.getElementById(`${from}-${order.id}`)?.focus());
  }

  return <Card className="sk-stack">
    <div className="sk-row admin-payments__head">
      <h2 id={title} className="admin-payments__title">{KIND_LABEL[order.kind]} · {formatMXN(order.amount_cents)}
        <span className="sk-visually-hidden">, {order.organization_name ?? "organización nueva"}, orden {short(order.id)}</span></h2>
      <span className="sk-row">
        <Badge tone={status.tone}>{status.label}</Badge>
        {refundBadge(order)}
      </span>
    </div>
    <p className="sk-help admin-payments__detail">
      {order.organization_name ?? "Organización nueva"} · {order.buyer_email ?? (order.buyer_deleted ? "cuenta eliminada" : "sin correo")}<br />
      Orden {short(order.id)} · creada {when(order.created_at)}
      {order.paid_at && <> · pagada {when(order.paid_at)}{order.paid_via && ` ${VIA[order.paid_via]}`}</>}
      {order.applied_at && <> · aplicada {when(order.applied_at)}</>}
      {order.voided_at && <> · anulada {when(order.voided_at)}</>}
      {order.refunded_at && <> · reembolsada {when(order.refunded_at)}</>}
      {order.payment_ref && <><br />Pago en Stripe: <span className="admin-payments__ref">{order.payment_ref}</span></>}
    </p>
    {order.paid_cents != null && order.paid_cents !== order.amount_cents && <Alert tone="warning">Stripe cobró {formatMXN(order.paid_cents)}, no {formatMXN(order.amount_cents)}.</Alert>}
    {order.refund_status === "pending" && !!order.refunded_cents && <p>Devuelto hasta ahora por Stripe: {formatMXN(order.refunded_cents)}</p>}
    {order.outside_cents > 0 && <p>Devuelto por otro medio: {formatMXN(order.outside_cents)}</p>}
    {order.last_error && <Alert tone="warning">{order.last_error}</Alert>}
    {order.overdue && !order.last_error && <Alert tone="warning">Ya debió vencer y Stripe no avisó. Revísala.</Alert>}
    {order.void_reason && <p>Motivo: {order.void_reason}</p>}
    {order.decided_at && <p>{order.delivery_decision === "removed" ? "Compra retirada" : "Compra conservada"} {when(order.decided_at)}. Motivo: {order.decision_note}</p>}
    {order.settled_at && <p>Devolución registrada por otro medio {when(order.settled_at)}. Nota: {order.settled_note}</p>}
    {order.refund_open > 0 && <p>{order.refund_open === 1 ? "Hay un reembolso" : `Hay ${order.refund_open} reembolsos`} en proceso en Stripe.</p>}
    {order.needs_decision && <Alert tone="warning">{owed
      ? <>Lo comprado ya se retiró, pero el reembolso no está completo: faltan {formatMXN(order.refund_due ?? 0)}. {order.refund_open > 0 ? "Espera a que termine el que está en proceso en Stripe." : "Revisa el saldo en Stripe antes de hacer otra devolución."}</>
      : <>Se devolvieron {formatMXN(order.refunded_cents ?? 0)} de una compra que ya se entregó. Decide si la organización la conserva.
        {order.remove_block && <> No se puede retirar: {order.remove_block}</>}</>}</Alert>}
    {(order.refund_due ?? 0) < 0 && <Alert tone="warning">Se devolvieron {formatMXN(-order.refund_due!)} de más entre Stripe y otro medio.</Alert>}
    {order.unverified && !order.needs_decision && <Alert tone="warning">Se acabaron las revisiones automáticas sin poder comprobar este pago. Búscalo en el panel de Stripe.</Alert>}
    {error && <Alert tone="danger">{error}</Alert>}
    {form ? <form className="sk-stack" onSubmit={(e) => { e.preventDefault(); void (form === "void" ? voidOrder() : resolve(form)); }}>
      {form === "settle" && <Field label="Importe devuelto en pesos" htmlFor={`importe-${order.id}`} help="Escribe un importe mayor que cero con hasta dos decimales.">
        <input className="sk-input" id={`importe-${order.id}`} type="number" inputMode="decimal" min="0.01" step="0.01"
          required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>}
      <Field label={FORM[form].label} htmlFor={`motivo-${order.id}`} help={FORM[form].help}>
        <input className="sk-input" id={`motivo-${order.id}`} autoFocus={form !== "settle"} required minLength={3} maxLength={300} value={reason}
          onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="sk-row">
        <Button type="submit" variant={form === "keep" ? "primary" : "danger"} aria-describedby={title} disabled={disabled || reason.trim().length < 3 || (form === "settle" && outside === null)}>{FORM[form].submit}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Cancelar</Button>
      </div>
    </form> : (order.can_check || canVoid || order.needs_decision) && <div className="sk-row">
      {order.can_check && <Button variant="secondary" aria-describedby={title} disabled={disabled} onClick={() => void check()}>Revisar con Stripe</Button>}
      {order.needs_decision && !owed && !order.remove_block &&
        <Button id={`remove-${order.id}`} variant="danger" aria-describedby={title} disabled={disabled} onClick={() => setAction("remove")}>Retirar lo comprado</Button>}
      {order.needs_decision && !(owed && order.refund_open > 0) && <Button id={`${owed ? "settle" : "keep"}-${order.id}`} variant="ghost" aria-describedby={title} disabled={disabled}
        onClick={() => {
          if (owed) setAmount(((order.refund_due ?? 0) / 100).toFixed(2));
          setAction(owed ? "settle" : "keep");
        }}>{owed ? "Ya se devolvió por otro medio" : "Conservar la compra"}</Button>}
      {canVoid &&
        <Button id={`void-${order.id}`} variant="ghost" aria-describedby={title} disabled={disabled} onClick={() => setAction("void")}>Anular</Button>}
    </div>}
  </Card>;
}
