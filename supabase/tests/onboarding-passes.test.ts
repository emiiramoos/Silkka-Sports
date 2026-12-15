/** D-14d y D-14e. Pago de la licencia antes del cuestionario, sin CURP del creador, descuento por volumen,
 *  correo confirmado, cupo de 20 equipos y pases de Coach Pro. Cuentas y ligas ficticias, solo en Supabase local. */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { confirmedFixture, service } from "./env.ts";

const svc = service();
const PRICE = 250000;
function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data;
}

function ok(result: { error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
}

function psql(sql: string) {
  return execFileSync("docker", [
    "exec", "-i", "supabase_db_silkka-sports", "psql", "-U", "postgres", "-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql,
  ], { encoding: "utf8" }).trim();
}

async function account(label: string) {
  const address = `alta.${label}.${randomUUID().slice(0, 8)}@demo.silkka.test`;
  const { id, client } = await confirmedFixture(address);
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  return { id, client, address };
}

/** Paga la licencia y recorre el cuestionario hasta el paso de compra de categorías extra. */
async function questionnaire(client: SupabaseClient, quantity = 2) {
  const org = must(await client.rpc("start_license", { p_organization: "Organización ficticia D14e", p_total_cents: PRICE })) as string;
  ok(await client.rpc("save_signup", { p_step: 1, p_org: org, p_data: { fullName: "Persona ficticia", phone: "55 1234 5678" } }));
  ok(await client.rpc("save_signup", { p_step: 2, p_org: org, p_data: { name: "Liga ficticia D14e", city: "Ciudad ficticia", country: "México" } }));
  ok(await client.rpc("save_signup", { p_step: 3, p_org: org, p_data: {
    modality: "rapido", gender: "mixto", days: ["Dom", "Sáb"], grounds: "Cancha ficticia", social: "" } }));
  ok(await client.rpc("save_signup", { p_step: 4, p_org: org, p_data: { quantity } }));
  return org;
}

let owner: Awaited<ReturnType<typeof account>>;
let other: typeof owner;
let friend: typeof owner;
let org: string;

beforeAll(async () => {
  [owner, other, friend] = await Promise.all([account("dueno"), account("otra"), account("amigo")]);
  org = await questionnaire(owner.client, 3);
});

describe("alta guiada: primero la licencia, después el cuestionario", () => {
  it("exige correo confirmado y el precio vigente para pagar la licencia", async () => {
    const late = await account("sin-confirmar");
    psql(`update auth.users set email_confirmed_at = null where id = '${late.id}'`);
    try {
      const denied = await late.client.rpc("start_license", { p_organization: "Org ficticia", p_total_cents: PRICE });
      expect(denied.error?.code).toBe("42501");
      expect(denied.error?.hint).toBe("email_not_confirmed");
    } finally {
      psql(`update auth.users set email_confirmed_at = now() where id = '${late.id}'`);
    }
    expect((await late.client.rpc("start_license", { p_organization: "Org ficticia", p_total_cents: 100 })).error?.code).toBe("22023");
  });

  it("con la licencia pagada el panel sigue cerrado hasta terminar el cuestionario, sin pedir CURP", async () => {
    expect(must(await owner.client.rpc("panel_access", { p_org: org }))).toBe("setup");
    expect(must(await other.client.rpc("panel_access", { p_org: org }))).toBe("denied");
    const progress = must(await owner.client.rpc("signup_progress", { p_org: org })) as Record<string, unknown>;
    expect(progress).toMatchObject({ step: 5, quantity: 3, phone: "5512345678", city: "Ciudad ficticia", days: ["Sáb", "Dom"] });
    expect(Object.keys(progress)).not.toContain("mask");
    expect(must(await other.client.rpc("signup_progress", { p_org: org }))).toEqual({});
    // La primera licencia ya existe: liga, torneo y una categoría.
    const paid = must(await owner.client.from("category_licenses").select("price_cents,category_id").eq("organization_id", org));
    expect(paid).toEqual([{ price_cents: PRICE, category_id: null }]);
    expect(psql(`select count(*) from app.organizer_signup where curp_hash is not null or curp_masked is not null`)).toBe("0");
    // Una segunda licencia inicial en paralelo no procede.
    expect((await owner.client.rpc("start_license", { p_organization: "Otra", p_total_cents: PRICE })).error).not.toBeNull();
  });

  it("aplica el descuento por volumen solo a las categorías extra y rechaza otro total o persona", async () => {
    // 3 categorías en total (1 pagada + 2 extra) = 10 %: 2 × $2,250.
    expect((await owner.client.rpc("finish_signup", { p_org: org, p_quantity: 3, p_total_cents: 2 * PRICE })).error?.code).toBe("22023");
    expect((await owner.client.rpc("finish_signup", { p_org: org, p_quantity: 2, p_total_cents: 225000 })).error?.code).toBe("22023");
    expect((await other.client.rpc("finish_signup", { p_org: org, p_quantity: 3, p_total_cents: 450000 })).error?.code).toBe("42501");
    const plan = must(await owner.client.from("plans").select("volume_discounts").eq("id", "silkka_pro").single());
    expect(plan.volume_discounts).toEqual([{ min_categories: 3, percent: 10 }, { min_categories: 11, percent: 20 }]);
  });

  it("al terminar emite un código de 12 números por categoría y abre el panel", async () => {
    ok(await owner.client.rpc("finish_signup", { p_org: org, p_quantity: 3, p_total_cents: 450000 }));
    expect(must(await owner.client.rpc("panel_access", { p_org: org }))).toBe("ready");
    const codes = must(await owner.client.from("category_licenses").select("code,category_id,price_cents")
      .eq("organization_id", org).order("price_cents"));
    expect(codes.map((c) => c.price_cents)).toEqual([225000, 225000, PRICE]);
    for (const item of codes) {
      expect(item.code).toMatch(/^\d{12}$/);
      expect(item.category_id).toBeNull();
    }
    const league = must(await owner.client.from("leagues").select("name,modality,city,play_days").eq("organization_id", org).single());
    expect(league).toEqual({ name: "Liga ficticia D14e", modality: "rapido", city: "Ciudad ficticia", play_days: ["Sáb", "Dom"] });
    // Otra organización no ve los códigos, ni siquiera por conteo.
    expect(must(await other.client.from("category_licenses").select("id").eq("organization_id", org))).toHaveLength(0);
    expect((await owner.client.rpc("finish_signup", { p_org: org, p_quantity: 3, p_total_cents: 450000 })).error).not.toBeNull();
  });

  it("11 categorías o más llevan 20 % y sin extras se termina sin cobrar", async () => {
    const big = await account("volumen");
    const many = await questionnaire(big.client, 11);
    ok(await big.client.rpc("finish_signup", { p_org: many, p_quantity: 11, p_total_cents: 10 * 200000 }));
    expect(must(await big.client.from("category_licenses").select("id").eq("organization_id", many))).toHaveLength(11);
    const solo = await account("una");
    const one = await questionnaire(solo.client, 1);
    ok(await solo.client.rpc("finish_signup", { p_org: one, p_quantity: 1, p_total_cents: 0 }));
    expect(must(await solo.client.rpc("panel_access", { p_org: one }))).toBe("ready");
  });

  it("una licencia comprada se usa al abrir la categoría y cada categoría admite hasta 20 equipos", async () => {
    const league = must(await owner.client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
    const competition = must(await owner.client.rpc("create_tournament", { p_org: org, p_league: league,
      p_name: "Torneo ficticio D14e", p_starts_on: "2027-01-09", p_ends_on: "2027-06-26" })) as string;
    const terms = () => owner.client.rpc("tournament_terms", { p_org: org }).then(must) as Promise<{ available_credits: number; max_category_teams: number }[]>;
    expect((await terms())[0]).toMatchObject({ available_credits: 3, max_category_teams: 20 });
    const category = must(await owner.client.rpc("open_category", { p_org: org, p_competition: competition, p_name: "Libre ficticia", p_use_credit: true })) as string;
    expect((await terms())[0]!.available_credits).toBe(2);
    const teams = must(await owner.client.from("teams").insert(Array.from({ length: 21 }, (_, i) => ({
      organization_id: org, league_id: league, name: `Club ficticio ${i + 1}`,
    }))).select("id")).map((t) => t.id as string);
    const base = { p_org: org, p_competition: competition, p_category: category };
    expect((await owner.client.rpc("enroll_category_teams", { ...base, p_teams: teams })).error?.hint).toBe("category_capacity");
    ok(await owner.client.rpc("enroll_category_teams", { ...base, p_teams: teams.slice(0, 20) }));
    expect((await owner.client.rpc("enroll_category_teams", { ...base, p_teams: teams.slice(20) })).error?.hint).toBe("category_capacity");
  });
});

describe("pases de Coach Pro", () => {
  let codes: string[];
  beforeAll(async () => {
    codes = must(await owner.client.from("category_licenses").select("code").eq("organization_id", org).order("purchased_at")).map((r) => r.code as string);
  });

  it("se canjea una sola vez con el correo confirmado de quien entra", async () => {
    const code = codes[0]!;
    expect(must(await friend.client.rpc("redeem_coach_pass", { p_code: code, p_email: "otro@demo.silkka.test" }))).toBe("email");
    expect(must(await friend.client.rpc("redeem_coach_pass", { p_code: code, p_email: friend.address.toUpperCase() }))).toBe("saved");
    expect(must(await friend.client.rpc("has_coach_pass"))).toBe(true);
    expect(must(await other.client.rpc("redeem_coach_pass", { p_code: code, p_email: other.address }))).toBe("invalid");
    const row = must(await owner.client.from("category_licenses").select("redeemed_at").eq("code", code).single());
    expect(row.redeemed_at).not.toBeNull();
    // Quien recibe no ve la licencia de la organización.
    expect(must(await friend.client.from("category_licenses").select("id").eq("code", code))).toHaveLength(0);
  });

  it("limita los intentos por hora contra fuerza bruta", async () => {
    const guesser = await account("intentos");
    const answers: string[] = [];
    for (let i = 0; i < 6; i++) {
      answers.push(must(await guesser.client.rpc("redeem_coach_pass", { p_code: String(100000000000 + i), p_email: guesser.address })) as string);
    }
    expect(answers.slice(0, 5).every((a) => a === "invalid" || a === "email")).toBe(true);
    expect(answers[5]).toBe("limited");
    // Aun con el código correcto sigue bloqueado durante la hora.
    expect(must(await guesser.client.rpc("redeem_coach_pass", { p_code: codes[1]!, p_email: guesser.address }))).toBe("limited");
  });

  it("al cancelar la categoría se anula el código sin usar", async () => {
    const extra = await account("anula");
    const second = await questionnaire(extra.client, 1);
    ok(await extra.client.rpc("finish_signup", { p_org: second, p_quantity: 1, p_total_cents: 0 }));
    const league = must(await extra.client.from("leagues").select("id").eq("organization_id", second).single()).id as string;
    const competition = must(await extra.client.rpc("create_tournament", { p_org: second, p_league: league,
      p_name: "Torneo ficticio", p_starts_on: "2027-01-09", p_ends_on: "2027-06-26" })) as string;
    const category = must(await extra.client.rpc("open_category", { p_org: second, p_competition: competition, p_name: "Libre", p_use_credit: true })) as string;
    // Reembolso simulado por Silkka.
    must(await svc.from("tournament_categories").update({ paid_at: null }).eq("id", category).select("id"));
    const license = must(await extra.client.from("category_licenses").select("code,voided_at").eq("organization_id", second).single());
    expect(license.voided_at).not.toBeNull();
    expect(must(await friend.client.rpc("redeem_coach_pass", { p_code: license.code, p_email: friend.address }))).toBe("invalid");
  });
});
