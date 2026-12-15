/**
 * Casos de la re-revisión 002 (ChatGPT/Codex). Ver docs/reviews/RESPONSE-002.md.
 * Usa la organización "academia-cumbres" para no interferir con review-001.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { legacyOrganization, ORG, confirmedFixture, email, service, signIn } from "./env.ts";

const svc = service();
let org: string;
let coord: SupabaseClient;

beforeAll(async () => {
  const { data, error } = await svc.from("organizations").select("id").eq("slug", ORG.cumbres).single();
  if (error) throw error;
  org = data.id as string;
  coord = await signIn(email("coordinador", ORG.cumbres));
});

async function matchIn(status: string, offset = 0) {
  const { data, error } = await svc.from("matches").select("id, home_team_id, away_team_id, competition_id")
    .eq("organization_id", org).eq("status", status).order("id").range(offset, offset).single();
  if (error) throw error;
  return data as { id: string; home_team_id: string; away_team_id: string; competition_id: string };
}

describe("[002-A2] un resultado oficial no cambia por escritura directa", () => {
  it("no se reasignan equipos ni se reescribe la nota de un partido aprobado", async () => {
    const m = await matchIn("approved");
    const r1 = await coord.from("matches").update({ home_team_id: m.away_team_id, away_team_id: m.home_team_id }).eq("id", m.id);
    // Lo rechaza el primer trigger que aplica: protección del resultado (42501) o equipos con eventos (23514).
    expect(["42501", "23514"]).toContain(r1.error?.code);
    const r2 = await coord.from("matches").update({ result_note: "reescrita" }).eq("id", m.id);
    expect(r2.error?.code).toBe("42501");
  });
  it("no se borra un partido aprobado ni sus eventos", async () => {
    const m = await matchIn("approved");
    const del = await coord.from("matches").delete().eq("id", m.id);
    expect(del.error?.code).toBe("42501");
    const { data: ev } = await svc.from("match_events").select("id").eq("match_id", m.id).limit(1);
    if (ev?.length) {
      const d2 = await coord.from("match_events").delete().eq("id", ev[0]?.id as string);
      expect(d2.error?.code).toBe("42501");
    }
    const still = await svc.from("matches").select("status").eq("id", m.id).single();
    expect(still.data?.status).toBe("approved");
  });
  it("tampoco en cascada al borrar la competición", async () => {
    const m = await matchIn("approved");
    const owner = await signIn(email("owner", ORG.cumbres));
    const del = await owner.from("competitions").delete().eq("id", m.competition_id);
    expect(del.error).not.toBeNull();
    expect((await svc.from("matches").select("id").eq("id", m.id)).data).toHaveLength(1);
  });
  it("la anulación explícita exige motivo y deja el partido cancelado sin marcador", async () => {
    const m = await matchIn("approved", 1);
    expect((await coord.rpc("void_match_result", { p_match: m.id, p_reason: "" })).error?.code).toBe("22023");
    expect((await coord.rpc("void_match_result", { p_match: m.id, p_reason: "Partido no válido (ficticio)" })).error).toBeNull();
    const { data } = await svc.from("matches").select("status, home_score, approved_by").eq("id", m.id).single();
    expect(data).toEqual({ status: "cancelled", home_score: null, approved_by: null });
  });
});

describe("[002-A3] matriz de transiciones de resultados", () => {
  it("una corrección deportiva no oficializa un partido sin captura", async () => {
    const m = await matchIn("scheduled");
    const r = await coord.rpc("correct_match_result", { p_match: m.id, p_home: 1, p_away: 0, p_administrative: false, p_reason: "x" });
    expect(r.error?.code).toBe("P0001");
  });
  it("un cambio operativo no borra un resultado oficial", async () => {
    const m = await matchIn("approved");
    const r = await coord.rpc("set_match_status", { p_match: m.id, p_status: "suspended", p_reason: "lluvia" });
    expect(r.error?.code).toBe("P0001");
  });
  it("no se anula un partido sin resultado", async () => {
    const m = await matchIn("scheduled");
    expect((await coord.rpc("void_match_result", { p_match: m.id, p_reason: "x" })).error?.code).toBe("P0001");
  });
});

describe("[002-M8] los registros padre no invalidan partidos existentes", () => {
  it("un equipo con partidos no cambia de liga", async () => {
    const owner = await signIn(email("owner", ORG.cumbres));
    const { data: lg } = await svc.from("leagues").insert({ organization_id: org, name: "Liga B ficticia", slug: `liga-b-${Date.now()}`, status: "archived", is_public: false }).select("id").single();
    const m = await matchIn("approved");
    const r = await owner.from("teams").update({ league_id: lg?.id }).eq("id", m.home_team_id);
    expect(r.error?.code).toBe("23514");
  });
});

describe("[002-M4, M9] solo lectura por suscripción", () => {
  it("el propietario de una organización suspendida no edita su identidad", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const owner = await signIn(email("owner", ORG.cumbres));
    await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "suspended", p_reason: "Prueba 002-M4" });
    try {
      const r = await owner.from("organizations").update({ city: "Otra ciudad" }).eq("id", org).select("id");
      expect(r.data ?? []).toHaveLength(0);
    } finally {
      await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "active", p_reason: "Restaurar tras 002-M4" });
    }
  });
  it("fechas ausentes o past_due vencido bloquean la escritura", async () => {
    const { client: c } = await confirmedFixture(`fechas.${Date.now()}@demo.silkka.test`);
    expect((await c.rpc("accept_current_legal", { p_organizer: true })).error).toBeNull();
    const { data: newOrg, error } = await legacyOrganization(c, { p_name: "Fechas Ficticias", p_slug: `fechas-${Date.now()}`, p_plan_id: "organizador" });
    expect(error).toBeNull();
    const ok = await c.from("leagues").insert({ organization_id: newOrg, name: "Liga en prueba", slug: "liga-en-prueba", is_public: false });
    expect(ok.error).toBeNull();
    await svc.from("subscriptions").update({ trial_ends_at: null }).eq("organization_id", newOrg);
    expect((await c.from("venues").insert({ organization_id: newOrg, name: "Cancha" })).error?.message).toMatch(/no permite cambios/);
    const old = new Date(Date.now() - 60 * 86_400_000).toISOString();
    await svc.from("subscriptions").update({ status: "past_due", current_period_end: old }).eq("organization_id", newOrg);
    expect((await c.from("venues").insert({ organization_id: newOrg, name: "Cancha" })).error?.message).toMatch(/no permite cambios/);
  });
});
