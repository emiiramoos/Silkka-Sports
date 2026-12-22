import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import type { AdminPaymentOrder } from "@silkka/types";
import { PaidOrders } from "../components/PaidOrdersBanner.tsx";
import { appendOrders, outsideCents, PaymentCard, reviewResult, settleResult, unmatchedCount } from "./AdminPayments.tsx";

vi.mock("../lib/step-up.tsx", () => ({ useStepUp: () => vi.fn() }));

// Órdenes, personas y referencias ficticias.
const id = "1a2b3c4d-0000-4000-8000-000000000001";
const base: AdminPaymentOrder = {
  id, kind: "credentials", status: "pending", amount_cents: 125000, organization_id: null, organization_name: "Organización ficticia",
  buyer_email: "persona@demo.silkka.test", created_at: "2026-12-21T18:00:00Z", paid_at: null, applied_at: null, voided_at: null,
  paid_via: null, last_error: null, void_reason: null, paid_cents: null, refund_status: null, refunded_cents: null, refunded_at: null,
  payment_ref: null, overdue: false, can_check: true, buyer_deleted: false, needs_decision: false, remove_block: null,
  delivery_decision: null, decision_note: null, decided_at: null, refund_open: 0, outside_cents: 0, settled_at: null, settled_note: null, refund_due: null, unverified: false,
};
const card = (patch: Partial<AdminPaymentOrder>, stale = false) =>
  renderToStaticMarkup(<PaymentCard order={{ ...base, ...patch }} stale={stale} onDone={vi.fn()} />);

it("cada acción se asocia a su orden y se bloquea mientras la lista está desactualizada", () => {
  const html = card({});
  expect(html).toContain(`id="orden-${id}"`);
  expect(html.match(new RegExp(`aria-describedby="orden-${id}"`, "g"))).toHaveLength(2);
  expect(html).toContain("Orden 1a2b3c4d");
  expect(html).not.toContain("disabled");
  expect(card({}, true).match(/disabled=""/g)).toHaveLength(2);
});

it("una anulada con cobro muestra qué falta reembolsar y la referencia para encontrarlo", () => {
  const owed = card({ status: "void", refund_status: "pending", payment_ref: "pi_test_ficticio", paid_cents: 125000, refunded_cents: 100 });
  expect(owed).toContain("Por reembolsar");
  expect(owed).toContain("pi_test_ficticio");
  expect(owed).toContain("Devuelto hasta ahora");
  expect(owed).toContain("Revisar con Stripe");
  expect(owed).not.toContain(">Anular<");
  const done = card({ status: "void", refund_status: "done", can_check: false });
  expect(done).toContain("Reembolsada");
  expect(done).not.toContain("<button");
  expect(card({ overdue: true })).toContain("Ya debió vencer");
});

it("una compra entregada y reembolsada pide decidir; si ya se usó explica por qué no se retira", () => {
  const refunded = { status: "applied" as const, refund_status: "done" as const, refunded_cents: 125000, needs_decision: true };
  const free = card(refunded);
  expect(free).toContain("Reembolsada");
  expect(free).toContain("Retirar lo comprado");
  expect(free).toContain("Conservar la compra");
  expect(free).not.toContain(">Anular<");
  const used = card({ ...refunded, remove_block: "El torneo extra ya se usó." });
  expect(used).toContain("No se puede retirar: El torneo extra ya se usó.");
  expect(used).not.toContain("Retirar lo comprado");
  const decided = card({ ...refunded, needs_decision: false, delivery_decision: "removed", decided_at: "2026-12-21T18:00:00Z", decision_note: "Motivo ficticio" });
  expect(decided).toContain("Compra retirada");
  expect(decided).not.toContain("Conservar la compra");
  expect(decided).not.toContain(">Aplicada<");
  const failed = card({ ...refunded, refunded_cents: 0, refund_status: null, delivery_decision: "removed", refund_due: 125000 });
  expect(failed).toContain("faltan $1,250");
  expect(failed).toContain("Ya se devolvió por otro medio");
  expect(failed).not.toContain("Conservar la compra");
  expect(card({ status: "expired", paid_cents: 125000 })).toContain("Cobro tardío, sin entregar");
  expect(card({ status: "applied", refund_open: 2 })).toContain("Hay 2 reembolsos en proceso");
  // Lo devuelto por otro medio ya no se vuelve a pedir, y si sobra se avisa.
  expect(card({ status: "applied", delivery_decision: "removed", needs_decision: true, refund_due: 5000000, refunded_cents: 0 })).toContain("faltan $50,000");
  expect(card({ status: "applied", delivery_decision: "removed", refund_due: -5000 })).toContain("$50.00 de más");
  expect(card({ status: "applied", unverified: true })).toContain("sin poder comprobar este pago");
  expect(card({ status: "applied", refund_status: "pending", refunded_cents: 100 })).toContain("Reembolso parcial");
  expect(card({ status: "applied", refund_status: "pending", refunded_cents: 0 })).toContain("Reembolso en proceso");
});

it("convierte el importe en pesos a centavos exactos y rechaza importes inválidos", () => {
  expect(outsideCents("0.01")).toBe(1);
  expect(outsideCents("0.29")).toBe(29);
  expect(outsideCents(".5")).toBe(50);
  expect(outsideCents("19.9")).toBe(1990);
  expect(outsideCents("500")).toBe(50000);
  for (const value of ["", "0", "0.00", "-1", "1.001", "0.000", "1e2", "abc", "9007199254740992"]) {
    expect(outsideCents(value)).toBeNull();
  }
});

it("distingue el abono por otro medio del saldo que ya descontó la base", () => {
  const html = card({ status: "applied", delivery_decision: "removed", needs_decision: true,
    refunded_cents: 25000, outside_cents: 50001, refund_due: 49999 });
  expect(html).toContain("Devuelto por otro medio: $500.01");
  expect(html).toContain("faltan $499.99");
  expect(card({})).not.toContain("Devuelto por otro medio");
  expect(settleResult(100000, 50001)).toContain("Faltan $499.99 por devolver.");
  expect(settleResult(50001, 50001)).not.toContain("Faltan");
  expect(settleResult(50000, 50001)).toContain("$0.01 de más");
});

it("avisa cuando se alcanza el límite de pagos sin orden", () => {
  expect(unmatchedCount(1)).toBe("un pago");
  expect(unmatchedCount(199)).toBe("199 pagos");
  expect(unmatchedCount(200)).toBe("200 o más pagos");
});

it("al ver órdenes más antiguas conserva la tarjeta vigente y no repite IDs", () => {
  const older = { ...base, id: "orden-ficticia-2" };
  const stale = { ...base, status: "void" as const };
  expect(appendOrders([base], [stale, older, older])).toEqual([base, older]);
  expect(appendOrders([base, older], [stale])).toEqual([base, older]);
});

it("sin la cuenta del comprador la orden sigue a la vista", () => {
  expect(card({ buyer_email: null, buyer_deleted: true })).toContain("cuenta eliminada");
});

it("el resultado de revisar distingue el pago del reembolso", () => {
  expect(reviewResult({ status: "paid", refund: null })).toBe("Estado de la orden: pagada, sin aplicar.");
  expect(reviewResult({ status: "applied", refund: null })).toBe("Stripe no reporta reembolsos.");
  expect(reviewResult({ status: "void", refund: "pending" })).toContain("Falta reembolsar");
  expect(reviewResult({ status: "void", refund: "done" })).toContain("reembolso completo");
  expect(reviewResult({ status: "paid", refund: null, error: "No hubo conexión con Stripe." })).toBe("No se pudo revisar: No hubo conexión con Stripe.");
});

it("los pagos por aplicar dicen importe, compra y organización de cada uno", () => {
  const order = { id, kind: "credentials" as const, amount_cents: 125000, organization_id: null, organization_name: "Liga ficticia A", paid_at: "2026-12-21T18:00:00Z" };
  const html = renderToStaticMarkup(<MemoryRouter><PaidOrders orders={[order, { ...order, id: "2", organization_name: "Liga ficticia B" }]} /></MemoryRouter>);
  expect(html).toContain('aria-label="2 pagos por aplicar"');
  expect(html).toContain("Paquete de credenciales · Liga ficticia A · 21");
  expect(html).toContain("Liga ficticia B");
  expect(html).toContain(`href="/pago/listo?orden=${id}"`);
});
