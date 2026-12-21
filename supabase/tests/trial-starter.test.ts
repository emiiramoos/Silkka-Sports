/**
 * Prueba gratis solo en Starter (migración 0900, decisión del propietario 2026-12-04).
 */
import { describe, expect, it } from "vitest";
import { legacyOrganization, confirmedFixture, service } from "./env.ts";

const svc = service();

async function newOwner(tag: string) {
  const mail = `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@demo.silkka.test`;
  const { client: c } = await confirmedFixture(mail);
  expect((await c.rpc("accept_current_legal", { p_organizer: true })).error).toBeNull();
  return c;
}

describe("[0900] periodo de prueba por plan", () => {
  it("los planes guardan 30 días para Starter y 0 para Pro y Elite", async () => {
    const { data } = await svc.from("plans").select("id, trial_days").in("id", ["organizador","profesional","empresarial"]).order("sort_order");
    expect(data).toEqual([
      { id: "organizador", trial_days: 30 },
      { id: "profesional", trial_days: 0 },
      { id: "empresarial", trial_days: 0 },
    ]);
  });

  it("Starter histórico en prueba de 30 días y puede escribir", async () => {
    const c = await newOwner("starter");
    const { data: org, error } = await legacyOrganization(c, { p_name: "Starter Ficticia", p_slug: `starter-${Date.now()}`, p_plan_id: "organizador" });
    expect(error).toBeNull();
    const { data: sub } = await svc.from("subscriptions").select("status, trial_ends_at").eq("organization_id", org).single();
    expect(sub?.status).toBe("trialing");
    const days = (new Date(sub?.trial_ends_at as string).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    expect((await c.from("venues").insert({ organization_id: org, name: "Cancha" })).error).toBeNull();
  });

  it.each(["profesional", "empresarial"])("%s histórico pendiente de pago y no escribe hasta pagar", async (plan) => {
    const c = await newOwner(plan);
    const { data: org, error } = await legacyOrganization(c, { p_name: "Sin Prueba Ficticia", p_slug: `${plan}-${Date.now()}`, p_plan_id: plan });
    expect(error).toBeNull();
    const { data: sub } = await svc.from("subscriptions").select("status, trial_ends_at").eq("organization_id", org).single();
    expect(sub).toEqual({ status: "incomplete", trial_ends_at: null });
    expect((await c.from("venues").insert({ organization_id: org, name: "Cancha" })).error?.message).toMatch(/no permite cambios/);

    expect((await c.rpc("simulate_first_payment", { p_org: org })).error).toBeNull();
    const { data: paid } = await svc.from("subscriptions").select("status").eq("organization_id", org).single();
    expect(paid?.status).toBe("active");
    expect((await c.from("venues").insert({ organization_id: org, name: "Cancha" })).error).toBeNull();
    // No se paga dos veces.
    expect((await c.rpc("simulate_first_payment", { p_org: org })).error?.code).toBe("P0001");
  });

  it("solo el propietario activa, y nunca fuera del modo simulado", async () => {
    const owner = await newOwner("dueno");
    const { data: org } = await legacyOrganization(owner, { p_name: "Ajena Ficticia", p_slug: `ajena-${Date.now()}`, p_plan_id: "profesional" });
    const stranger = await newOwner("ajeno");
    expect((await stranger.rpc("simulate_first_payment", { p_org: org })).error?.code).toBe("42501");

    expect((await svc.from("platform_settings").update({ value: "stripe_test" }).eq("key", "billing.mode")).error).toBeNull();
    try {
      expect((await owner.rpc("simulate_first_payment", { p_org: org })).error?.code).toBe("42501");
    } finally {
      await svc.from("platform_settings").update({ value: "simulated" }).eq("key", "billing.mode");
    }
    const { data: sub } = await svc.from("subscriptions").select("status").eq("organization_id", org).single();
    expect(sub?.status).toBe("incomplete");
  });
});
