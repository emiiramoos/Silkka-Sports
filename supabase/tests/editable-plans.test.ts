/**
 * D-17c · Planes y programas editables desde superadmin (migración 5300). Datos del seed ficticio.
 * Cada prueba deja los valores como estaban.
 */
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { anon, email, ORG, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();

describe("planes editables", () => {
  it("el superadmin cambia precio y escalones; la página pública lo lee al instante", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const before = sql(`select category_price_cents || '|' || volume_discounts::text from public.plans where id = 'silkka_pro'`);
    const [price, tiers] = before.split("|");
    try {
      const { error } = await admin.from("plans").update({
        category_price_cents: 260000, volume_discounts: [{ min_categories: 4, percent: 12 }],
      }).eq("id", "silkka_pro");
      expect(error).toBeNull();
      const { data } = await anon().from("plans").select("category_price_cents, volume_discounts").eq("id", "silkka_pro").single();
      expect(data?.category_price_cents).toBe(260000);
      expect(data?.volume_discounts).toEqual([{ min_categories: 4, percent: 12 }]);
      expect(sql(`select count(*) from public.audit_log where entity = 'plans' and actor_is_platform_admin and created_at > now() - interval '1 minute'`)).not.toBe("0");
    } finally {
      sql(`update public.plans set category_price_cents = ${price}, volume_discounts = '${tiers}' where id = 'silkka_pro'`);
    }
  });

  it("la BD rechaza escalones mal formados", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    for (const bad of [
      [{ min_categories: 5, percent: 10 }, { min_categories: 3, percent: 20 }],
      [{ min_categories: 1, percent: 10 }],
      [{ min_categories: 3, percent: 95 }],
      [{ min_categories: 3, percent: 10.5 }],
      [{ min_categories: "3", percent: 10 }],
    ]) {
      const { error } = await admin.from("plans").update({ volume_discounts: bad }).eq("id", "silkka_pro");
      expect(error?.code, JSON.stringify(bad)).toBe("23514");
    }
  });

  it("no deja ocultar ni apagar un plan con clientes activos", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const hide = await admin.from("plans").update({ is_public: false }).eq("id", "silkka_pro");
    expect(hide.error?.code).toBe("22023");
    const off = await admin.from("plans").update({ is_active: false }).eq("id", "silkka_pro");
    expect(off.error?.code).toBe("22023");
    expect(sql(`select is_public and is_active from public.plans where id = 'silkka_pro'`)).toBe("t");
  });

  it("un dueño de liga no puede tocar planes ni programas", async () => {
    const owner = await signIn(email("owner", ORG.valle));
    const plan = await owner.from("plans").update({ category_price_cents: 1 }).eq("id", "silkka_pro").select("id");
    expect(plan.data ?? []).toHaveLength(0);
    const program = await owner.from("benefit_programs").update({ discount_pct: 60 }).eq("id", "silkka_pro").select("id");
    expect(program.data ?? []).toHaveLength(0);
    const rpc = await owner.rpc("admin_set_program_categories", { p_program: "silkka_pro", p_categories: [] });
    expect(rpc.error?.code).toBe("42501");
    expect(sql(`select category_price_cents > 1 from public.plans where id = 'silkka_pro'`)).toBe("t");
    expect(sql(`select count(*) > 0 from public.benefit_program_categories where program_id = 'silkka_pro'`)).toBe("t");
  });
});

describe("programas vigentes", () => {
  it("el público ve Silkka Pro, Player Plus y Coach Pro próximamente; Pro y Elite ya no", async () => {
    const { data, error } = await anon().from("benefit_programs").select("id, coming_soon, highlights").order("sort_order");
    expect(error).toBeNull();
    expect(data?.map((p) => p.id).sort()).toEqual(["coach_pro", "player_plus", "silkka_pro"]);
    const coach = data?.find((p) => p.id === "coach_pro");
    expect(coach?.coming_soon).toBe(true);
    expect(coach?.highlights.length).toBeGreaterThan(0);
    // Las filas viejas siguen ahí para el historial.
    expect(sql(`select count(*) from public.benefit_programs where id in ('profesional', 'empresarial') and not is_active`)).toBe("2");
  });

  it("asigna de una vez las categorías de la tienda de un programa", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const before = sql(`select coalesce(string_agg(category_id::text, ','), '') from public.benefit_program_categories where program_id = 'player_plus'`);
    const two = sql(`select string_agg(id::text, ',') from (select id from public.benefit_categories order by sort_order limit 2) c`).split(",");
    try {
      const { data, error } = await admin.rpc("admin_set_program_categories", { p_program: "player_plus", p_categories: two });
      expect(error).toBeNull();
      expect(data).toBe(2);
      expect(sql(`select string_agg(category_id::text, ',' order by category_id) from public.benefit_program_categories where program_id = 'player_plus'`))
        .toBe([...two].sort().join(","));
      const missing = await admin.rpc("admin_set_program_categories", { p_program: "player_plus", p_categories: ["00000000-0000-0000-0000-000000000000"] });
      expect(missing.error?.code).toBe("P0002");
    } finally {
      const ids = before ? before.split(",") : [];
      await admin.rpc("admin_set_program_categories", { p_program: "player_plus", p_categories: ids });
    }
  });

  it("las viñetas tienen límite", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const { error } = await admin.from("benefit_programs").update({ highlights: Array.from({ length: 7 }, (_, i) => `Viñeta ${i}`) }).eq("id", "coach_pro");
    expect(error?.code).toBe("23514");
  });
});
