/** D-14d. Alta guiada, compra de la primera categoría, cupo de 20 equipos y pases de Coach Pro.
 *  Cuentas, ligas y CURP ficticias, solo en Supabase local. */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { confirmedFixture, service } from "./env.ts";

const svc = service();
const CURP = "XAXX990401HNEZZZ05";
function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data;
}

function ok(result: { error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
}

async function account(label: string) {
  const address = `alta.${label}.${randomUUID().slice(0, 8)}@demo.silkka.test`;
  const { id, client } = await confirmedFixture(address);
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  return { id, client, address };
}

/** Recorre el cuestionario hasta el paso de compra. */
async function questionnaire(client: SupabaseClient, quantity = 2) {
  const org = must(await client.rpc("save_signup", { p_step: 1, p_data: {
    organization: "Organización ficticia D14d", fullName: "Persona ficticia", phone: "5512345678", curp: CURP } })) as string;
  ok(await client.rpc("save_signup", { p_step: 2, p_org: org, p_data: { name: "Liga ficticia D14d", city: "Ciudad ficticia", country: "México" } }));
  ok(await client.rpc("save_signup", { p_step: 3, p_org: org, p_data: {
    modality: "rapido", gender: "mixto", days: ["Sáb", "Dom"], grounds: "Cancha ficticia", social: "" } }));
  ok(await client.rpc("save_signup", { p_step: 4, p_org: org, p_data: { quantity } }));
  return org;
}

let owner: Awaited<ReturnType<typeof account>>;
let other: typeof owner;
let friend: typeof owner;
let org: string;

beforeAll(async () => {
  [owner, other, friend] = await Promise.all([account("dueno"), account("otra"), account("amigo")]);
  org = await questionnaire(owner.client, 2);
});

describe("alta guiada y primera compra", () => {
  it("sin compra no hay panel; el avance se retoma sin exponer la CURP", async () => {
    expect(must(await owner.client.rpc("panel_access", { p_org: org }))).toBe("setup");
    expect(must(await other.client.rpc("panel_access", { p_org: org }))).toBe("denied");
    const progress = must(await owner.client.rpc("signup_progress", { p_org: org })) as Record<string, unknown>;
    expect(progress).toMatchObject({ step: 5, quantity: 2, mask: "XAXX************05", city: "Ciudad ficticia" });
    expect(JSON.stringify(progress)).not.toContain(CURP);
    expect(must(await other.client.rpc("signup_progress", { p_org: org }))).toEqual({});
    // Mientras no se paga, la organización no puede escribir datos deportivos.
    expect((await owner.client.from("leagues").insert({ organization_id: org, name: "Atajo", slug: "atajo" })).error).not.toBeNull();
  });

  it("rechaza otro total, otra persona o una CURP mal formada", async () => {
    expect((await owner.client.rpc("buy_first_categories", { p_org: org, p_quantity: 2, p_total_cents: 250000 })).error?.code).toBe("22023");
    expect((await owner.client.rpc("buy_first_categories", { p_org: org, p_quantity: 3, p_total_cents: 750000 })).error?.code).toBe("22023");
    expect((await other.client.rpc("buy_first_categories", { p_org: org, p_quantity: 2, p_total_cents: 500000 })).error?.code).toBe("42501");
    const bad = await account("curp");
    expect((await bad.client.rpc("save_signup", { p_step: 1, p_data: {
      organization: "Org ficticia", fullName: "Persona ficticia", phone: "5512345678", curp: "XAXX990401HNEZZZ09" } })).error).not.toBeNull();
  });

  it("la compra emite una licencia y un código de 12 números por categoría y abre el panel", async () => {
    ok(await owner.client.rpc("buy_first_categories", { p_org: org, p_quantity: 2, p_total_cents: 500000 }));
    expect(must(await owner.client.rpc("panel_access", { p_org: org }))).toBe("ready");
    const codes = must(await owner.client.from("category_licenses").select("code,category_id,price_cents").eq("organization_id", org));
    expect(codes).toHaveLength(2);
    for (const item of codes) {
      expect(item.code).toMatch(/^\d{12}$/);
      expect(item).toMatchObject({ category_id: null, price_cents: 250000 });
    }
    const league = must(await owner.client.from("leagues").select("name,modality,city,play_days").eq("organization_id", org).single());
    expect(league).toEqual({ name: "Liga ficticia D14d", modality: "rapido", city: "Ciudad ficticia", play_days: ["Sáb", "Dom"] });
    // Otra organización no ve los códigos, ni siquiera por conteo.
    expect(must(await other.client.from("category_licenses").select("id").eq("organization_id", org))).toHaveLength(0);
    // Una segunda compra inicial no procede.
    expect((await owner.client.rpc("buy_first_categories", { p_org: org, p_quantity: 2, p_total_cents: 500000 })).error).not.toBeNull();
  });

  it("una licencia comprada se usa al abrir la categoría y cada categoría admite hasta 20 equipos", async () => {
    const league = must(await owner.client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
    const competition = must(await owner.client.rpc("create_tournament", { p_org: org, p_league: league,
      p_name: "Torneo ficticio D14d", p_starts_on: "2027-01-09", p_ends_on: "2027-06-26" })) as string;
    const terms = () => owner.client.rpc("tournament_terms", { p_org: org }).then(must) as Promise<{ available_credits: number; max_category_teams: number }[]>;
    expect((await terms())[0]).toMatchObject({ available_credits: 2, max_category_teams: 20 });
    const category = must(await owner.client.rpc("open_category", { p_org: org, p_competition: competition, p_name: "Libre ficticia", p_use_credit: true })) as string;
    expect((await terms())[0]!.available_credits).toBe(1);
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
    ok(await extra.client.rpc("buy_first_categories", { p_org: second, p_quantity: 1, p_total_cents: 250000 }));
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
