import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../packages/types/src/database.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORG, anon, email, service, signIn } from "./env.ts";

type Client = SupabaseClient<Database>;
const svc = service() as Client;
let adult: Client;
let minor: Client;
let admin: Client;
let staff: Client;

async function signInPlayerPlus(address: string) {
  return await signIn(address) as Client;
}

async function accountId(client: Client) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error(error?.message ?? "Falta la cuenta ficticia");
  return data.user.id;
}

function must<R extends { data: unknown; error: { message: string } | null }>(result: R): NonNullable<R["data"]> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos de prueba");
  return result.data as NonNullable<R["data"]>;
}

beforeAll(async () => {
  [adult, minor, admin, staff] = await Promise.all([
    signInPlayerPlus("player-plus-adulto@demo.silkka.test"), signInPlayerPlus("player-plus-menor@demo.silkka.test"),
    signInPlayerPlus("superadmin@demo.silkka.test"), signInPlayerPlus(email("owner", ORG.valle)),
  ]);
});

afterAll(async () => {
  if (!adult) return;
  const id = await accountId(adult);
  expect((await adult.rpc("cancel_player_plus")).error).toBeNull();
  expect((await adult.from("wellness_readiness").delete().eq("user_id", id)).error).toBeNull();
});

describe("Player Plus", () => {
  it("impide activar para un menor o una persona con fecha desconocida", async () => {
    const denied = { code: "42501", message: "Player Plus está disponible para mayores de 18 años" };
    expect((await minor.rpc("activate_player_plus")).error).toMatchObject(denied);
    const { id, birthdate } = must(await svc.from("players").select("id, birthdate")
      .eq("email", "jugador010@demo.silkka.test").single());
    try {
      expect((await svc.from("players").update({ birthdate: null }).eq("id", id)).error).toBeNull();
      expect((await minor.rpc("activate_player_plus")).error).toMatchObject(denied);
    } finally {
      expect((await svc.from("players").update({ birthdate }).eq("id", id)).error).toBeNull();
    }
  });

  it("exige los términos vigentes incluso con una declaración de aptitud", async () => {
    const staffId = await accountId(staff);
    const { athlete_id } = must(await svc.from("players").select("athlete_id")
      .eq("email", "jugador000@demo.silkka.test").single());
    const { user_id } = must(await svc.from("athletes").select("user_id").eq("id", athlete_id).single());
    try {
      expect((await svc.from("athletes").update({ user_id: staffId }).eq("id", athlete_id)).error).toBeNull();
      expect((await staff.from("wellness_readiness").insert({ declared_fit_at: new Date().toISOString() })).error).toBeNull();
      expect((await staff.rpc("activate_player_plus")).error).toMatchObject({
        code: "42501", message: "Acepta los términos de responsabilidad vigentes",
      });
    } finally {
      expect((await staff.from("wellness_readiness").delete().eq("user_id", staffId)).error).toBeNull();
      expect((await svc.from("athletes").update({ user_id }).eq("id", athlete_id)).error).toBeNull();
    }
  });

  it("exige declaración, conserva consentimientos y aísla membresía, aptitud y partidos", async () => {
    const userId = await accountId(adult);
    expect((await adult.rpc("cancel_player_plus")).error).toBeNull();
    expect((await adult.from("wellness_readiness").delete().eq("user_id", userId)).error).toBeNull();
    expect(must(await adult.from("wellness_content").select("id"))).toEqual([]);
    expect(must(await adult.rpc("my_upcoming_matches"))).toEqual([]);
    const terms = must(await adult.from("wellness_documents").select("id, version, status").single());
    expect(terms).toMatchObject({ version: 1, status: "draft" });
    const insert = await adult.from("wellness_consents").insert({ document_id: terms.id });
    if (insert.error?.code !== "23505") expect(insert.error).toBeNull();
    const consent = must(await adult.from("wellness_consents").select("*").eq("document_id", terms.id).single());
    for (const client of [adult, admin, staff, svc]) {
      expect((await client.from("wellness_consents").update({ accepted_at: "2000-01-01" }).eq("id", consent.id)).error?.code).toBe("42501");
      expect((await client.from("wellness_consents").delete().eq("id", consent.id)).error?.code).toBe("42501");
    }
    expect(must(await adult.from("wellness_consents").select("*").single())).toEqual(consent);
    expect(must(await admin.from("wellness_consents").select("id"))).toEqual([]);
    expect((await adult.rpc("activate_player_plus")).error).toMatchObject({
      code: "42501", message: "Registra tu declaración de aptitud",
    });
    expect((await adult.from("wellness_readiness").insert({ medical_clearance_declared_at: new Date().toISOString() })).error).toBeNull();
    const membershipId = must(await adult.rpc("activate_player_plus"));
    const ownMembership = must(await adult.from("player_plus_memberships").select("*").single());
    expect(ownMembership).toMatchObject({ id: membershipId, status: "active", billing_mode: "simulated", price_cents: 29900 });
    expect(must(await adult.rpc("activate_player_plus"))).toBe(membershipId);
    expect(must(await adult.from("player_plus_memberships").select("*").single())).toEqual(ownMembership);
    expect(must(await staff.from("player_plus_memberships").select("id"))).toEqual([]);
    expect(must(await admin.from("player_plus_memberships").select("id").eq("id", membershipId))).toEqual([{ id: membershipId }]);
    for (const client of [staff, admin]) {
      expect(must(await client.from("wellness_readiness").select("user_id").eq("user_id", userId))).toEqual([]);
    }
    const pieces = must(await adult.from("wellness_content").select("audience, review_status"));
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.every((piece) => piece.audience === "adult" && piece.review_status === "draft")).toBe(true);

    const publicClient = anon() as Client;
    const product = must(await publicClient.from("store_products").select("id").eq("sku", "DEMO-TERMO").single());
    const playerQuote = must(await adult.rpc("store_price_quote", { p_product: product.id, p_quantity: 1 }).single());
    expect(playerQuote).toMatchObject({ program_id: "player_plus", discount_pct: 5, final_unit_price_cents: 23750 });
    const publicQuote = must(await publicClient.rpc("store_price_quote", { p_product: product.id, p_quantity: 1 }).single());
    expect(publicQuote).toMatchObject({ program_id: null, discount_pct: 0, final_unit_price_cents: 25000 });

    const { organization_id, team_id } = must(await svc.from("players").select("organization_id, team_id")
      .eq("email", "jugador000@demo.silkka.test").single());
    if (!team_id) throw new Error("Falta el equipo ficticio del jugador");
    const rows = must(await svc.from("matches").select("organization_id, competition_id, home_team_id, away_team_id, venue_id")
      .eq("organization_id", organization_id).or(`home_team_id.eq.${team_id},away_team_id.eq.${team_id}`).limit(1));
    const foreign = must(await svc.from("matches").select("organization_id, competition_id, home_team_id, away_team_id, venue_id")
      .neq("organization_id", organization_id).limit(1).single());
    const sameOrg = must(await svc.from("matches").select("organization_id, competition_id, home_team_id, away_team_id, venue_id")
      .eq("organization_id", organization_id).neq("home_team_id", team_id).neq("away_team_id", team_id).limit(1).single());
    const own = rows[0];
    if (!own) throw new Error("Falta un partido ficticio del jugador");
    const fixturesToInsert = [own, sameOrg, foreign].map((match) => ({ ...match, id: randomUUID() }));
    const ids = new Set<string>(fixturesToInsert.map((match) => match.id));
    const scheduledAt = new Date(Date.now() + 3_600_000).toISOString();
    try {
      expect((await svc.from("matches").insert(fixturesToInsert.map((match) => ({
        ...match, round: 99, status: "scheduled", scheduled_at: scheduledAt,
      })))).error).toBeNull();
      const fixtures = must(await adult.rpc("my_upcoming_matches")).filter((match) => ids.has(match.id));
      expect(fixtures).toMatchObject([{ id: fixturesToInsert[0]?.id, opponent: expect.any(String), position: "POR" }]);
    } finally {
      expect((await svc.from("matches").delete().in("id", [...ids])).error).toBeNull();
    }
    expect((await adult.rpc("cancel_player_plus")).error).toBeNull();
    expect(must(await adult.from("wellness_content").select("id"))).toEqual([]);
  });

  it("reserva edición a superadmin, exige revisión y rechaza referencias fuera de la lista", async () => {
    const draft = {
      slug: `ficticio-${randomUUID()}`, title: "Pieza ficticia", category: "sleep", day_from: -1, day_to: 1,
      instructions: "Instrucciones ficticias", rationale: "Fundamento ficticio", references: [7], precautions: "Precaución ficticia",
    };
    const terms = { version: 9191, title: "Versión ficticia", body: "Texto de prueba ficticio" };
    expect((await staff.from("wellness_content").insert(draft)).error?.code).toBe("42501");
    expect((await staff.from("wellness_documents").insert(terms)).error?.code).toBe("42501");
    expect((await admin.from("wellness_content").insert({ ...draft, references: [8] })).error?.code).toBe("23514");
    const piece = must(await admin.from("wellness_content").insert(draft).select("id").single());
    let documentId: string | undefined;
    try {
      documentId = must(await admin.from("wellness_documents").insert(terms).select("id").single()).id;
      expect(must(await staff.from("wellness_documents").select("id").eq("id", documentId))).toEqual([]);
      const approval = { review_status: "approved", reviewed_at: new Date().toISOString() };
      const approve = (fields: Record<string, string>) => admin.from("wellness_content").update({ ...approval, ...fields }).eq("id", piece.id).select("review_status").single();
      expect((await approve({ reviewer_license: "FICTICIA" })).error?.code).toBe("23514");
      expect((await approve({ reviewer_name: "Revisor Ficticio" })).error?.code).toBe("23514");
      expect(must(await approve({ reviewer_name: "Revisor Ficticio", reviewer_license: "FICTICIA" }))).toEqual({ review_status: "approved" });
    } finally {
      if (documentId) expect((await admin.from("wellness_documents").delete().eq("id", documentId)).error).toBeNull();
      expect((await admin.from("wellness_content").delete().eq("id", piece.id)).error).toBeNull();
    }
  });
});
