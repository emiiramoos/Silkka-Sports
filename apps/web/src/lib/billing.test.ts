import { afterEach, expect, it, vi } from "vitest";
import { paymentDestination, payOrRun, savedReturn, unavailable, watchOrder } from "./billing.ts";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./supabase.ts", () => ({ supabase: { rpc } }));

// Órdenes y organizaciones ficticias. Ninguna prueba sale a Stripe.
const org = "00000000-0000-4000-8000-000000000001";
const order = "00000000-0000-4000-8000-000000000002";
const params = { p_org: org, p_quantity: 10 };
const stripe = { data: { mode: "stripe_test", ready: true }, error: null };
const applied = { status: "applied", kind: "credentials", result: { id: order, org } } as const;
const pending = { data: { status: "pending", kind: "credentials" }, error: null };

afterEach(() => {
  rpc.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("en simulación ejecuta la compra original sin crear una orden", async () => {
  rpc.mockResolvedValueOnce({ data: { mode: "simulated", ready: true }, error: null });
  const run = vi.fn(async () => order);
  expect(await payOrRun("credentials", params, run)).toBe(order);
  expect(run).toHaveBeenCalledOnce();
  expect(rpc.mock.calls).toEqual([["billing_info"]]);
});

it("confirma un alta sin categorías adicionales solo si la BD responde free", async () => {
  const signup = { p_org: org, p_quantity: 1, p_total_cents: 0 };
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "free" }, error: null });
  const run = vi.fn(async () => org);
  expect(await payOrRun("finish_signup", signup, run)).toBe(org);
  expect(rpc).toHaveBeenLastCalledWith("create_checkout", { p_kind: "finish_signup", p_params: signup });
  expect(run).toHaveBeenCalledOnce();
});

it("bloquea una compra sin llave y conserva los errores de validación sin ejecutar la RPC original", async () => {
  const run = vi.fn();
  rpc.mockResolvedValueOnce({ data: { mode: "stripe_test", ready: false }, error: null });
  await expect(payOrRun("credentials", params, run)).rejects.toThrow(unavailable);
  expect(rpc).toHaveBeenCalledOnce();
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: null, error: { message: "El precio cambió." } });
  await expect(payOrRun("credentials", params, run)).rejects.toThrow("El precio cambió.");
  expect(run).not.toHaveBeenCalled();
});

it("guarda la ruta por orden antes de salir y recupera la categoría solo en su organización", async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { setItem: (k: string, v: string) => store.set(k, v), getItem: (k: string) => store.get(k) });
  const pathname = `/panel/${org}/torneos/ficticio/configurar`;
  const search = "?categoria=demo";
  const assign = vi.fn(() => expect(savedReturn(order)).toBe(pathname + search));
  vi.stubGlobal("window", { location: { origin: "https://demo.test", pathname, search, hash: "", assign } });
  const url = "https://checkout.stripe.com/c/pay/cs_test_ficticio";
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "checkout", order, url }, error: null });
  const run = vi.fn();
  const category = { p_org: org, p_category: "demo", p_competition: "ficticio", p_expected_cents: 250000 };
  expect(await payOrRun("license_category", category, run)).toBeUndefined();
  expect(rpc).toHaveBeenLastCalledWith("create_checkout", { p_kind: "license_category", p_params: category });
  expect(assign).toHaveBeenCalledWith(url);
  expect(run).not.toHaveBeenCalled();
  const payment = { ...applied, kind: "license_category" } as const;
  expect(paymentDestination(order, payment)).toBe(pathname + search);
  expect(paymentDestination("otra", payment)).toBe(`/panel/${org}/torneos`);
  expect(paymentDestination(order, { ...payment, result: { id: order, org: "otra" } })).toBe("/panel/otra/torneos");
  vi.stubGlobal("sessionStorage", { getItem: () => "//externo.test/panel/otra" });
  expect(savedReturn(order)).toBeUndefined();
});

it("retoma el alta correcta y usa la organización del resultado para los destinos del panel", () => {
  expect(paymentDestination(order, { ...applied, kind: "start_license" })).toBe(`/onboarding?org=${org}`);
  expect(paymentDestination(order, { ...applied, kind: "finish_signup" })).toBe(`/panel/${org}`);
  expect(paymentDestination(order, applied)).toBe(`/panel/${org}/credenciales`);
  expect(paymentDestination(order, { ...applied, kind: "extra_competition" })).toBe(`/panel/${org}/torneos`);
});

it("consulta cada dos segundos y se detiene al aplicar la orden", async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  rpc.mockResolvedValueOnce(pending).mockResolvedValueOnce({ data: applied, error: null });
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(1999);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("apply_paid_order", { p_order: order });
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledExactlyOnceWith(applied);
  expect(vi.getTimerCount()).toBe(0);
});

it("devuelve el control a los 30 s y permite revisar la misma orden sin comprar otra vez", async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  rpc.mockResolvedValue(pending);
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(done).toHaveBeenCalledExactlyOnceWith(pending.data);
  expect(vi.getTimerCount()).toBe(0);
  const failed = { status: "failed", kind: "credentials", error: "Error ficticio" };
  rpc.mockResolvedValueOnce({ data: failed, error: null });
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenLastCalledWith(failed);
  expect(rpc).toHaveBeenLastCalledWith("apply_paid_order", { p_order: order });
  expect(vi.getTimerCount()).toBe(0);
});

it("al salir del regreso descarta la respuesta en vuelo y no programa más consultas", async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  let resolve!: (value: typeof pending) => void;
  rpc.mockReturnValueOnce(new Promise<typeof pending>((done) => { resolve = done; }));
  const stop = watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(0);
  stop();
  resolve(pending);
  await vi.runAllTimersAsync();
  expect(done).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledOnce();
});

it.each(["canceled", "expired"])("deja de consultar sin aplicar una orden %s", async (status) => {
  vi.useFakeTimers();
  const done = vi.fn();
  const data = { status, kind: "extra_competition" };
  rpc.mockResolvedValueOnce({ data, error: null });
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledExactlyOnceWith(data);
  expect(vi.getTimerCount()).toBe(0);
});

it("con una consulta que no responde, a los 30 s devuelve el control; en cancelar consulta una sola vez", async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  rpc.mockReturnValueOnce(new Promise(() => {}));
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(done).toHaveBeenCalledExactlyOnceWith(null);
  expect(vi.getTimerCount()).toBe(0);
  rpc.mockResolvedValueOnce(pending);
  watchOrder(order, done, { once: true });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(done).toHaveBeenLastCalledWith(pending.data);
  expect(rpc).toHaveBeenCalledTimes(2);
  // Si la consulta única no responde, a los 15 s también hay salida.
  rpc.mockReturnValueOnce(new Promise(() => {}));
  watchOrder(order, done, { once: true });
  await vi.advanceTimersByTimeAsync(15_000);
  expect(done).toHaveBeenLastCalledWith(null);
  expect(vi.getTimerCount()).toBe(0);
});

it("muestra el motivo si Stripe no pudo abrir el pago y rechaza ligas que no son de una sesión de prueba", async () => {
  vi.stubGlobal("window", { location: { origin: "https://demo.test", pathname: "/", search: "", hash: "", assign: vi.fn() } });
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "unavailable", error: "Stripe está ocupado. Intenta en un momento." }, error: null });
  await expect(payOrRun("credentials", params, vi.fn())).rejects.toThrow("Stripe está ocupado. Intenta en un momento.");
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "checkout", order, url: "https://checkout.stripe.com/c/pay/cs_live_ficticio" }, error: null });
  await expect(payOrRun("credentials", params, vi.fn())).rejects.toThrow(unavailable);
});

it("un error de consulta no se interpreta como pago fallido ni como cancelación", async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  rpc.mockResolvedValueOnce({ data: null, error: { message: "Error de prueba" } });
  watchOrder(order, done);
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledExactlyOnceWith(null);
});

it("una compra ya pagada va a aplicarse sin abrir otro pago; el ID de prueba debe ir en la ruta", async () => {
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { origin: "https://demo.test", pathname: "/", search: "", hash: "", assign } });
  rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "paid", order }, error: null });
  await payOrRun("credentials", params, vi.fn());
  expect(assign).toHaveBeenCalledExactlyOnceWith(`/pago/listo?orden=${order}`);
  for (const url of ["https://checkout.stripe.com/c/pay/cs_live_x#cs_test_y", "https://checkout.stripe.com.externo.test/c/pay/cs_test_y", "https://checkout.stripe.com/?x=/pay/cs_test_y"]) {
    rpc.mockResolvedValueOnce(stripe).mockResolvedValueOnce({ data: { status: "checkout", order, url }, error: null });
    await expect(payOrRun("credentials", params, vi.fn())).rejects.toThrow(unavailable);
  }
  expect(assign).toHaveBeenCalledOnce();
});
