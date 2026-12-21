import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import type { AdminPaymentOrder } from "@silkka/types";
import { PaidOrders } from "../components/PaidOrdersBanner.tsx";
import { PaymentCard, reviewResult } from "./AdminPayments.tsx";

vi.mock("../lib/step-up.tsx", () => ({ useStepUp: () => vi.fn() }));

// Órdenes, personas y referencias ficticias.
const id = "1a2b3c4d-0000-4000-8000-000000000001";
const base: AdminPaymentOrder = {
  id, kind: "credentials", status: "pending", amount_cents: 125000, organization_id: null, organization_name: "Organización ficticia",
  buyer_email: "persona@demo.silkka.test", created_at: "2026-12-21T18:00:00Z", paid_at: null, applied_at: null, voided_at: null,
  paid_via: null, last_error: null, void_reason: null, paid_cents: null, refund_status: null, refunded_cents: null, refunded_at: null,
  payment_ref: null, overdue: false, can_check: true,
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

it("el resultado de revisar distingue el pago del reembolso", () => {
  expect(reviewResult({ status: "paid", refund: null })).toBe("Estado de la orden: pagada, sin aplicar.");
  expect(reviewResult({ status: "void", refund: "pending" })).toContain("Falta reembolsar");
  expect(reviewResult({ status: "void", refund: "done" })).toContain("reembolso completo");
});

it("los pagos por aplicar dicen importe, compra y organización de cada uno", () => {
  const order = { id, kind: "credentials" as const, amount_cents: 125000, organization_id: null, organization_name: "Liga ficticia A", paid_at: "2026-12-21T18:00:00Z" };
  const html = renderToStaticMarkup(<MemoryRouter><PaidOrders orders={[order, { ...order, id: "2", organization_name: "Liga ficticia B" }]} /></MemoryRouter>);
  expect(html).toContain('aria-label="2 pagos por aplicar"');
  expect(html).toContain("Paquete de credenciales · Liga ficticia A · 21");
  expect(html).toContain("Liga ficticia B");
  expect(html).toContain(`href="/pago/listo?orden=${id}"`);
});
