import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORG, anon, email, service, signIn } from "./env.ts";

const svc = service();
const publicClient = anon();
const slugs = [ORG.valle, ORG.cumbres, ORG.alameda] as const;
type Slug = typeof slugs[number];
type Product = { id: string; category_id: string; public_price_cents: number };
const organizations = new Map<Slug, { id: string; owner: SupabaseClient }>();
const products = new Map<string, Product>();
let admin: SupabaseClient;

function must<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || result.data === null) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data;
}

// D-17c apagó Pro y Elite. Aquí se prenden solo durante la prueba para seguir cubriendo el motor de descuentos.
const LEGACY = ["profesional", "empresarial"];

beforeAll(async () => {
  admin = await signIn("superadmin@demo.silkka.test");
  must(await svc.from("benefit_programs").update({ is_active: true }).in("id", LEGACY).select("id"));
  for (const slug of slugs) {
    const { id } = must<{ id: string }>(await svc.from("organizations").select("id").eq("slug", slug).single());
    // Comprueba los descuentos de contratos previos sin volver a ofrecerlos.
    const plan = slug === ORG.valle ? "organizador" : slug === ORG.cumbres ? "profesional" : "empresarial";
    must(await svc.from("subscriptions").update({ plan_id: plan }).eq("organization_id", id).select("id").single());
    organizations.set(slug, { id, owner: await signIn(email("owner", slug)) });
  }
  const rows = must(await publicClient.from("store_products").select("id, category_id, public_price_cents, sku"));
  for (const row of rows) products.set(row.sku, row);
});

afterAll(async () => {
  must(await svc.from("benefit_programs").update({ is_active: false }).in("id", LEGACY).select("id"));
  for (const { id } of organizations.values()) {
    must(await svc.from("subscriptions").update({ plan_id: "silkka_pro" }).eq("organization_id", id).select("id").single());
  }
});

function org(slug: Slug) {
  const value = organizations.get(slug);
  if (!value) throw new Error(`Falta la organización ficticia ${slug}`);
  return value;
}

function product(sku: string) {
  const value = products.get(`DEMO-${sku}`);
  if (!value) throw new Error(`Falta el producto ficticio ${sku}`);
  return value;
}

function price(client: SupabaseClient, sku: string, quantity: number, organization?: string) {
  return client.rpc("store_price_quote", { p_product: product(sku).id, p_quantity: quantity, p_org: organization }).single();
}

function request(client: SupabaseClient, organization: string, sku = "TERMO", quantity = 2) {
  const p = product(sku);
  return client.rpc("create_quote_request", {
    p_org: organization, p_category: p.category_id, p_product: p.id, p_quantity: quantity, p_notes: "Prueba ficticia",
  });
}

describe("catálogo y datos privados", () => {
  it("anon no lee costos, tablas privadas ni internal_notes", async () => {
    expect((await publicClient.from("store_product_costs").select("*")).error?.code).toBe("42501");
    expect((await publicClient.from("partner_agreements").select("internal_notes")).error?.code).toBe("42501");
    expect((await publicClient.from("public_partner_agreements").select("internal_notes")).error).not.toBeNull();
    expect((await publicClient.from("store_quote_requests").select("id")).error?.code).toBe("42501");
    const owner = org(ORG.valle).owner;
    expect(must(await owner.from("store_product_costs").select("*"))).toEqual([]);
    expect(must(await owner.from("partner_agreements").select("internal_notes"))).toEqual([]);
  });

  it("publica solo convenios activos, públicos y vigentes", async () => {
    const name = "Convenio ficticio REQUEST-003";
    const base = { kind: "merchant", partner_name: name, benefit_text: "Texto ficticio", status: "active", is_public: true };
    const inserted = must(await admin.from("partner_agreements").insert([
      base,
      { ...base, status: "negotiating" },
      { ...base, is_public: false },
      { ...base, valid_until: "2000-01-01" },
      { ...base, valid_from: "2999-01-01" },
    ]).select("id"));
    try {
      const visible = must(await publicClient.from("public_partner_agreements").select("id, partner_name"));
      expect(visible).toEqual([{ id: inserted[0]?.id, partner_name: name }]);
    } finally {
      expect((await admin.from("partner_agreements").delete().in("id", inserted.map((r) => r.id))).error).toBeNull();
    }
  });
});

describe("guardado transaccional de la tienda (SEC-5800)", () => {
  it("un costo inválido revierte el alta o el cambio de precio y solo superadmin puede guardar", async () => {
    const item = {
      name: "Producto ficticio", sku: `DEMO-${randomUUID()}`, description: "Prueba ficticia", unit: "pieza",
      category_id: product("TERMO").category_id, min_quantity: 1, benefit_eligible: true,
      requires_quote: false, is_active: false, sort_order: 0,
    };
    const save = (client: SupabaseClient, id: string | null, price: number, cost: number | null) =>
      client.rpc("admin_save_store_product", {
        p_id: id, p_product: { ...item, public_price_cents: price }, p_direct_cost_cents: cost,
      });
    const read = () => admin.from("store_products").select("id, public_price_cents").eq("sku", item.sku);
    try {
      expect((await save(admin, null, 12000, -1)).error?.code).toBe("23514");
      expect(must(await read())).toEqual([]);
      const id = must<string>(await save(admin, null, 12000, 5000));
      const costs = () => admin.from("store_product_costs").select("direct_cost_cents").eq("product_id", id);
      expect((await save(org(ORG.valle).owner, id, 20000, 6000)).error?.code).toBe("42501");
      expect((await save(admin, id, 15000, -1)).error?.code).toBe("23514");
      expect(must(await read())).toEqual([{ id, public_price_cents: 12000 }]);
      expect(must(await costs())).toEqual([{ direct_cost_cents: 5000 }]);

      expect(must(await save(admin, id, 15000, 0))).toBe(id);
      expect(must(await costs())).toEqual([{ direct_cost_cents: 0 }]);
      expect(must(await save(admin, id, 16000, null))).toBe(id);
      expect(must(await read())).toEqual([{ id, public_price_cents: 16000 }]);
      expect(must(await costs())).toEqual([]);
    } finally {
      expect((await admin.from("store_products").delete().eq("sku", item.sku)).error).toBeNull();
    }
  });

  it("una categoría inexistente revierte el descuento y solo superadmin puede guardar", async () => {
    const id = `demo-${randomUUID()}`;
    const program = {
      name: "Programa ficticio", summary: "Prueba ficticia", highlights: ["Beneficio ficticio"],
      membership_price_cents: null, coming_soon: false, is_active: false, valid_from: null, valid_until: null,
    };
    const category = product("UNIFORME").category_id;
    const save = (client: SupabaseClient, discount_pct: number, categories: string[]) =>
      client.rpc("admin_save_benefit_program", {
        p_id: id, p_program: { ...program, discount_pct }, p_categories: categories,
      });
    must(await admin.from("benefit_programs").insert({
      ...program, id, audience: "organization", discount_pct: 0,
    }).select("id").single());
    try {
      expect(must(await save(admin, 10, [category]))).toBe(id);
      expect((await save(org(ORG.valle).owner, 20, [])).error?.code).toBe("42501");
      expect((await save(admin, 25, [randomUUID()])).error?.code).toBe("P0002");
      const saved = must(await admin.from("benefit_programs").select("discount_pct").eq("id", id).single());
      expect(saved).toEqual({ discount_pct: 10 });
      const assignments = () => admin.from("benefit_program_categories").select("category_id").eq("program_id", id);
      expect(must(await assignments())).toEqual([{ category_id: category }]);
      expect(must(await save(admin, 15, []))).toBe(id);
      expect(must(await assignments())).toEqual([]);
    } finally {
      expect((await admin.from("benefit_programs").delete().eq("id", id)).error).toBeNull();
    }
  });
});

describe("precio y elegibilidad", () => {
  it("precio público sin sesión, para una organización ajena y para una inexistente", async () => {
    const owner = org(ORG.valle).owner;
    const publicPrice = must(await price(publicClient, "UNIFORME", 5));
    expect(publicPrice).toMatchObject({
      public_unit_price_cents: 40000, final_unit_price_cents: 40000, total_cents: 200000, savings_cents: 0,
      program_id: null, eligible: false, discount_pct: 0,
    });
    expect(must(await price(owner, "UNIFORME", 5, org(ORG.cumbres).id))).toEqual(publicPrice);
    expect(must(await price(owner, "UNIFORME", 5, randomUUID()))).toEqual(publicPrice);
  });

  it("Starter no tiene Beneficios Silkka (se activan desde Pro)", async () => {
    const { id, owner } = org(ORG.valle);
    expect(must(await price(owner, "UNIFORME", 5, id))).toMatchObject({
      program_id: null, eligible: false, discount_pct: 0, final_unit_price_cents: 40000,
    });
  });

  it.each([
    [ORG.cumbres, "profesional", 10, 36000],
    [ORG.alameda, "empresarial", 15, 34000],
  ] as const)("aplica el porcentaje de %s sin acumularlo", async (slug, programId, discount, final) => {
    const { id, owner } = org(slug);
    expect(must(await price(owner, "UNIFORME", 5, id))).toMatchObject({
      program_id: programId, eligible: true, discount_pct: discount, final_unit_price_cents: final,
      total_cents: final * 5, savings_cents: (40000 - final) * 5,
    });
  });

  it("producto excluido, cantidad insuficiente o categoría fuera del programa conservan el precio público", async () => {
    const elite = org(ORG.alameda);
    const starter = org(ORG.valle);
    for (const [tenant, sku, quantity] of [[elite, "MALETA", 2], [elite, "UNIFORME", 4], [elite, "STAFF", 5], [starter, "TERMO", 2]] as const) {
      expect(must(await price(tenant.owner, sku, quantity, tenant.id))).toMatchObject({
        discount_pct: 0, eligible: false, final_unit_price_cents: product(sku).public_price_cents,
      });
    }
  });

  it("una suscripción suspendida o fuera de fecha no da descuento", async () => {
    const { id, owner } = org(ORG.alameda);
    const subscription = must<{ status: string; current_period_end: string }>(await svc.from("subscriptions").select("status, current_period_end").eq("organization_id", id).single());
    try {
      expect((await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", id)).error).toBeNull();
      expect(must(await price(owner, "UNIFORME", 5, id))).toMatchObject({ discount_pct: 0, eligible: false });
      expect((await request(owner, id)).error?.code).toBe("42501");
      expect((await svc.from("subscriptions").update({ status: "active", current_period_end: new Date(Date.now() - 3_600_000).toISOString() })
        .eq("organization_id", id)).error).toBeNull();
      expect(must(await price(owner, "UNIFORME", 5, id))).toMatchObject({ discount_pct: 0, eligible: false });
    } finally {
      expect((await svc.from("subscriptions").update(subscription).eq("organization_id", id)).error).toBeNull();
    }
  });

  it("avisa de la revisión comercial sin exponer costo ni margen", async () => {
    const { id, owner } = org(ORG.alameda);
    expect(must(await price(owner, "TERMO", 2, id))).toEqual({
      public_unit_price_cents: 25000, discount_pct: 15, final_unit_price_cents: 21250,
      total_cents: 42500, savings_cents: 7500, program_id: "empresarial", eligible: true,
      requires_quote: false, needs_commercial_review: true, reason: "Sujeto a revisión comercial",
    });
  });
});

describe("solicitudes de cotización", () => {
  it("rechaza roles no autorizados, organizaciones ajenas y altas directas", async () => {
    const { id, owner } = org(ORG.alameda);
    const coordinator = await signIn(email("coordinador", ORG.alameda));
    expect((await request(coordinator, id)).error?.code).toBe("42501");
    expect((await request(org(ORG.valle).owner, id)).error?.code).toBe("42501");
    const denied = await owner.from("store_quote_requests").insert({ organization_id: id, category_id: product("TERMO").category_id, quantity: 2 });
    expect(denied.error?.code).toBe("42501");
  });

  it("permite el rol de finanzas con alcance de su organización", async () => {
    const { id } = org(ORG.alameda);
    const client = await signIn(email("coordinador", ORG.valle));
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    const user = data.user;
    if (!user) throw new Error("Falta la cuenta ficticia");
    const membership = must<{ id: string }>(await svc.from("memberships").insert({
      organization_id: id, user_id: user.id, role: "finance",
    }).select("id").single());
    let quoteId: string | undefined;
    try {
      quoteId = must<string>(await request(client, id, "UNIFORME", 5));
      const saved = must(await client.from("store_quote_requests").select("status, discount_pct").eq("id", quoteId).single());
      expect(saved).toEqual({ status: "submitted", discount_pct: 15 });
    } finally {
      if (quoteId) expect((await svc.from("store_quote_requests").delete().eq("id", quoteId)).error).toBeNull();
      expect((await svc.from("memberships").delete().eq("id", membership.id)).error).toBeNull();
    }
  });

  it("guarda instantáneas, aísla la solicitud y exige superadmin y motivo para aprobar", async () => {
    const { id, owner } = org(ORG.alameda);
    const other = org(ORG.valle).owner;
    const quoteId = must(await request(owner, id));
    try {
      const query = (client: SupabaseClient) => client.from("store_quote_requests")
        .select("id, status, program_id, discount_pct, public_unit_price_cents, final_unit_price_cents").eq("id", quoteId);
      expect(must(await query(owner).single())).toEqual({
        id: quoteId, status: "commercial_review", program_id: "empresarial",
        discount_pct: 15, public_unit_price_cents: 25000, final_unit_price_cents: 21250,
      });
      expect(must(await query(other))).toEqual([]);
      expect((await owner.from("store_quote_requests").select("margin_ok").eq("id", quoteId)).error?.code).toBe("42501");
      expect(must(await owner.from("admin_store_quote_requests").select("margin_ok").eq("id", quoteId))).toEqual([]);
      const audit = must(await owner.from("audit_log").select("data").eq("entity", "store_quote_requests").eq("entity_id", quoteId));
      expect(audit.length).toBeGreaterThan(0);
      expect(JSON.stringify(audit)).not.toContain("margin_ok");
      expect(must(await admin.from("admin_store_quote_requests").select("margin_ok").eq("id", quoteId).single())).toEqual({ margin_ok: false });
      const approve = (client: SupabaseClient, reason: string) =>
        client.rpc("approve_quote_exception", { p_request: quoteId, p_reason: reason });
      expect((await approve(owner, "Motivo ficticio")).error?.code).toBe("42501");
      expect((await approve(admin, " ")).error?.code).toBe("22023");
      expect((await approve(admin, "Motivo ficticio")).error).toBeNull();
      const stored = must(await admin.from("admin_store_quote_requests").select("status, exception_approved_by, exception_reason").eq("id", quoteId).single());
      expect(stored).toMatchObject({ status: "quoted", exception_approved_by: expect.any(String), exception_reason: "Motivo ficticio" });
    } finally {
      expect((await svc.from("store_quote_requests").delete().eq("id", quoteId)).error).toBeNull();
    }
  });

  it("admite categorías especiales sin producto y guarda el estado de revisión", async () => {
    const { id, owner } = org(ORG.alameda);
    const quoteId = must(await owner.rpc("create_quote_request", {
      p_org: id, p_category: product("EVENTO").category_id, p_product: null, p_quantity: 20, p_notes: null,
    }));
    try {
      const saved = must(await admin.from("admin_store_quote_requests").select("status, product_id, margin_ok").eq("id", quoteId).single());
      expect(saved).toEqual({ status: "commercial_review", product_id: null, margin_ok: null });
    } finally {
      expect((await svc.from("store_quote_requests").delete().eq("id", quoteId)).error).toBeNull();
    }
  });

  it("solo superadmin modifica el porcentaje", async () => {
    const program = "empresarial";
    const owner = org(ORG.alameda).owner;
    const update = (client: SupabaseClient, discount_pct: number) =>
      client.from("benefit_programs").update({ discount_pct }).eq("id", program).select("discount_pct");
    expect(must(await update(owner, 50))).toEqual([]);
    try {
      expect(must(await update(admin, 16))).toEqual([{ discount_pct: 16 }]);
      expect(must(await price(owner, "UNIFORME", 5, org(ORG.alameda).id))).toMatchObject({ discount_pct: 16 });
    } finally {
      expect(must(await update(admin, 15))).toEqual([{ discount_pct: 15 }]);
    }
  });
});
