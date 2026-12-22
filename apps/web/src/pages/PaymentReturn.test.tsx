import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import { BillingNotice } from "../components/BillingNotice.tsx";
import PaymentReturn from "./PaymentReturn.tsx";

vi.mock("../lib/session.tsx", () => ({ useSession: () => ({ refresh: vi.fn() }) }));

it("muestra la confirmación solo si la orden tiene un identificador válido", () => {
  const render = (order: string) => renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/pago/listo?orden=${order}`]}><PaymentReturn /></MemoryRouter>,
  );
  expect(render("00000000-0000-4000-8000-000000000001")).toContain("Confirmando tu pago…");
  expect(render("orden-ficticia")).toContain('href="/contacto"');
  const left = renderToStaticMarkup(<MemoryRouter initialEntries={["/pago/cancelado?orden=00000000-0000-4000-8000-000000000001"]}>
    <PaymentReturn canceled /></MemoryRouter>);
  expect(left).toContain("Revisando tu orden…");
});

it("al cancelar ofrece una salida aun sin almacenamiento de sesión, sin afirmar que no hubo cargo", () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/pago/cancelado"]}><PaymentReturn canceled /></MemoryRouter>);
  expect(html).toContain("Saliste de la página de pago");
  expect(html).not.toContain("No se hizo ningún cargo");
  expect(html).not.toContain("no aparece pagada");
  expect(html).toContain('href="/contacto"');
  expect(html).toContain('href="/inicio"');
  expect(html).toContain("Volver");
});

it("conserva el aviso simulado y distingue Stripe de prueba, operaciones gratuitas y falta de disponibilidad", () => {
  const render = (mode: "simulated" | "stripe_test" | "invite", ready: boolean, free = false) => renderToStaticMarkup(
    <MemoryRouter><BillingNotice billing={{ mode, ready, closed: mode === "invite", invite: null, loading: false, reload: vi.fn() }} free={free}>Pago simulado.</BillingNotice></MemoryRouter>,
  );
  expect(render("simulated", true)).toBe("Pago simulado.");
  expect(render("stripe_test", true)).toContain("Pagarás con tarjeta en Stripe (modo de prueba: no se cobra dinero real)");
  expect(render("stripe_test", true, true)).toBe("");
  expect(render("stripe_test", false)).toContain("Los pagos con tarjeta no están disponibles por ahora");
  expect(render("invite", true)).toContain("Las compras en línea todavía no están abiertas");
  expect(render("invite", true)).not.toContain("simulado");
  expect(render("invite", true, true)).toBe("");
});
