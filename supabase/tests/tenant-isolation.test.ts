/**
 * Pruebas de aislamiento multi-tenant y permisos contra la API REAL local
 * (GoTrue + PostgREST + RLS). Requiere `supabase start` y `supabase db reset`.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORG, anon, confirmedFixture, email, playClock, service, signIn } from "./env.ts";

const svc = service();
const orgId: Record<string, string> = {};

beforeAll(async () => {
  const { data, error } = await svc.from("organizations").select("id, slug");
  if (error) throw error;
  for (const o of data) orgId[o.slug as string] = o.id as string;
  for (const slug of Object.values(ORG)) expect(orgId[slug], slug).toBeDefined();
});

describe("visitante anónimo", () => {
  const c = anon();
  it("NO puede leer datos privados de jugadores", async () => {
    const { data } = await c.from("players").select("id, birthdate, email");
    expect(data ?? []).toHaveLength(0);
  });
  it("NO puede leer finanzas, membresías, árbitros, suscripciones ni auditoría", async () => {
    for (const t of ["finance_entries", "memberships", "referees", "subscriptions", "audit_log", "athletes"]) {
      const { data } = await c.from(t).select("*").limit(1);
      expect(data ?? [], t).toHaveLength(0);
    }
  });
  it("SÍ puede ver portales públicos: ligas, equipos, partidos y vista pública de jugadores", async () => {
    // Solo las organizaciones del seed: otras pruebas publican ligas propias en paralelo.
    const seedOrgs = Object.values(ORG).map((slug) => orgId[slug]!);
    const leagues = await c.from("leagues").select("id, name").in("organization_id", seedOrgs);
    expect(leagues.data).toHaveLength(3);
    const teams = await c.from("teams").select("id", { count: "exact", head: true }).in("organization_id", seedOrgs);
    expect(teams.count).toBe(60);
    const players = await c.from("public_players").select("*").limit(5);
    expect(players.data?.length).toBe(5);
    expect(Object.keys(players.data?.[0] ?? {})).not.toContain("birthdate");
    expect(Object.keys(players.data?.[0] ?? {})).not.toContain("credential_token");
  });
  it("NO puede escribir", async () => {
    const { error } = await c.from("teams").insert({ organization_id: orgId[ORG.valle], league_id: randomUUID(), name: "Hack FC" });
    expect(error).not.toBeNull();
  });
  it("NO puede crear organizaciones ni llamar RPC privadas", async () => {
    const r1 = await c.rpc("create_organization", { p_name: "X", p_slug: "x-org", p_plan_id: "organizador" });
    expect(r1.error).not.toBeNull();
    const r2 = await c.rpc("platform_metrics");
    expect(r2.error).not.toBeNull();
  });
});

describe("propietario de la organización A (Liga del Valle)", () => {
  let c: SupabaseClient;
  beforeAll(async () => (c = await signIn(email("owner", ORG.valle))));

  it("solo ve SUS jugadores (360) y nunca los de otras organizaciones", async () => {
    const { data, error } = await c.from("players").select("organization_id");
    expect(error).toBeNull();
    expect(data).toHaveLength(360);
    expect(new Set(data?.map((p) => p.organization_id))).toEqual(new Set([orgId[ORG.valle]]));
  });

  it("no puede leer finanzas, árbitros ni membresías de otra organización", async () => {
    for (const t of ["finance_entries", "referees", "memberships", "sponsors"]) {
      const { data } = await c.from(t).select("organization_id").eq("organization_id", orgId[ORG.cumbres] as string);
      expect(data ?? [], t).toHaveLength(0);
    }
  });

  it("no puede insertar equipos ni jugadores en otra organización", async () => {
    const { data: lg } = await svc.from("leagues").select("id").eq("organization_id", orgId[ORG.cumbres] as string).single();
    const t = await c.from("teams").insert({ organization_id: orgId[ORG.cumbres], league_id: lg?.id, name: "Intruso FC" });
    expect(t.error?.code).toBe("42501");
    const p = await c.from("players").insert({ organization_id: orgId[ORG.cumbres], first_name: "X", last_name: "Y" });
    expect(p.error?.code).toBe("42501");
  });

  it("no puede modificar otra organización (update sin filas afectadas)", async () => {
    const { data } = await c.from("organizations").update({ name: "Hackeada" }).eq("id", orgId[ORG.cumbres] as string).select();
    expect(data ?? []).toHaveLength(0);
    const { data: check } = await svc.from("organizations").select("name").eq("id", orgId[ORG.cumbres] as string).single();
    expect(check?.name).not.toBe("Hackeada");
  });

  it("no puede auto-asignarse un rol en otra organización", async () => {
    const { data: me } = await c.auth.getUser();
    const { error } = await c.from("memberships").insert({ organization_id: orgId[ORG.cumbres], user_id: me.user?.id, role: "owner" });
    expect(error).not.toBeNull();
  });

  it("no puede cambiar su propia suscripción (solo superadmin/backend)", async () => {
    const { data } = await c.from("subscriptions").update({ plan_id: "empresarial", status: "active" }).eq("organization_id", orgId[ORG.valle] as string).select();
    expect(data ?? []).toHaveLength(0);
  });

  it("ve la auditoría de su organización y no la de otras", async () => {
    const own = await c.from("audit_log").select("id", { count: "exact", head: true }).eq("organization_id", orgId[ORG.valle] as string);
    expect(own.count).toBeGreaterThan(0);
    const other = await c.from("audit_log").select("id", { count: "exact", head: true }).eq("organization_id", orgId[ORG.cumbres] as string);
    expect(other.count).toBe(0);
  });

  it("plan Starter: ligas ilimitadas, pero un solo torneo en curso", async () => {
    const svc = service();
    const league = await c.from("leagues").insert({ organization_id: orgId[ORG.valle], slug: `extra-${Date.now()}`, name: "Liga extra" })
      .select("id").single();
    expect(league.error).toBeNull();
    const season = await c.from("seasons").insert({ organization_id: orgId[ORG.valle], league_id: league.data!.id, name: "Temporada extra" })
      .select("id").single();
    expect(season.error).toBeNull();
    const competition = await c.from("competitions").insert({ organization_id: orgId[ORG.valle], season_id: season.data!.id, name: "Torneo extra" });
    expect(competition.error).toMatchObject({ hint: "plan_limit_competitions" });
    expect((await svc.from("leagues").delete().eq("id", league.data!.id)).error).toBeNull();
  });

  it("no puede llamar métricas de plataforma", async () => {
    const { error } = await c.rpc("platform_metrics");
    expect(error?.code).toBe("42501");
  });
});

describe("roles dentro de la organización", () => {
  it("coordinador: gestiona datos deportivos pero NO ve finanzas", async () => {
    const c = await signIn(email("coordinador", ORG.valle));
    const fin = await c.from("finance_entries").select("id");
    expect(fin.data ?? []).toHaveLength(0);
    const players = await c.from("players").select("id", { count: "exact", head: true });
    expect(players.count).toBe(360);
  });

  it("entrenador: solo ve los jugadores de SU equipo", async () => {
    const c = await signIn(email("entrenador", ORG.valle));
    const { data } = await c.from("players").select("team_id");
    expect(data).toHaveLength(18);
    expect(new Set(data?.map((p) => p.team_id)).size).toBe(1);
  });
});

describe("árbitro", () => {
  let c: SupabaseClient;
  let assigned: { id: string; home_team_id: string } | undefined;
  let notAssigned: { id: string } | undefined;

  beforeAll(async () => {
    c = await signIn(email("arbitro", ORG.valle));
    const { data: ref } = await svc.from("referees").select("id").eq("organization_id", orgId[ORG.valle] as string).not("user_id", "is", null).single();
    const { data: ms } = await svc.from("matches").select("id, home_team_id, referee_id").eq("organization_id", orgId[ORG.valle] as string).eq("status", "scheduled").order("round").limit(40);
    assigned = ms?.find((m) => m.referee_id === ref?.id);
    notAssigned = ms?.find((m) => m.referee_id !== ref?.id);
    expect(assigned && notAssigned).toBeTruthy();
    await playClock(c, assigned?.id as string, "finished");
  });

  it("no puede leer datos privados de jugadores directamente", async () => {
    const { data } = await c.from("players").select("id");
    expect(data ?? []).toHaveLength(0);
  });

  it("registra eventos de forma idempotente (reenvío offline no duplica goles)", async () => {
    const { data: player } = await svc.from("players").select("id").eq("team_id", assigned?.home_team_id as string).limit(1).single();
    const event = { organization_id: orgId[ORG.valle], match_id: assigned?.id, client_event_id: randomUUID(), type: "goal", team_id: assigned?.home_team_id, player_id: player?.id, minute: 12 };
    const first = await c.from("match_events").upsert(event, { onConflict: "match_id,client_event_id", ignoreDuplicates: true });
    expect(first.error).toBeNull();
    const second = await c.from("match_events").upsert(event, { onConflict: "match_id,client_event_id", ignoreDuplicates: true });
    expect(second.error).toBeNull();
    const raw = await c.from("match_events").insert(event);
    expect(raw.error?.code).toBe("23505");
    const { count } = await svc.from("match_events").select("id", { count: "exact", head: true }).eq("client_event_id", event.client_event_id);
    expect(count).toBe(1);
  });

  it("no puede registrar eventos en partidos que no tiene asignados", async () => {
    const { error } = await c.from("match_events").insert({ organization_id: orgId[ORG.valle], match_id: notAssigned?.id, client_event_id: randomUUID(), type: "goal", team_id: assigned?.home_team_id });
    expect(error).not.toBeNull();
  });

  it("captura resultado del partido asignado → queda 'submitted' (aprobación requerida)", async () => {
    const { data, error } = await c.rpc("submit_match_result", { p_match: assigned?.id, p_home: 2, p_away: 1 });
    expect(error).toBeNull();
    expect(data).toBe("submitted");
  });

  it("no puede capturar resultado de un partido no asignado ni aprobar", async () => {
    const r1 = await c.rpc("submit_match_result", { p_match: notAssigned?.id, p_home: 9, p_away: 0 });
    expect(r1.error?.code).toBe("42501");
    const r2 = await c.rpc("approve_match_result", { p_match: assigned?.id });
    expect(r2.error?.code).toBe("42501");
  });

  it("el coordinador aprueba el resultado", async () => {
    const coord = await signIn(email("coordinador", ORG.valle));
    const { error } = await coord.rpc("approve_match_result", { p_match: assigned?.id });
    expect(error).toBeNull();
    const { data } = await svc.from("matches").select("status, approved_by").eq("id", assigned?.id as string).single();
    expect(data?.status).toBe("approved");
    expect(data?.approved_by).not.toBeNull();
  });

  it("valida credenciales QR solo de su organización", async () => {
    const { data: own } = await svc.from("players").select("credential_token").eq("organization_id", orgId[ORG.valle] as string).limit(1).single();
    const ok = await c.rpc("verify_credential", { p_token: own?.credential_token });
    expect(ok.error).toBeNull();
    expect(ok.data).toHaveLength(1);
    const { data: foreign } = await svc.from("players").select("credential_token").eq("organization_id", orgId[ORG.cumbres] as string).limit(1).single();
    const bad = await c.rpc("verify_credential", { p_token: foreign?.credential_token });
    // [M10] Ajena e inexistente responden igual: sin filas, sin error distinguible.
    expect(bad.error).toBeNull();
    expect(bad.data).toHaveLength(0);
    const none = await c.rpc("verify_credential", { p_token: "no-existe" });
    expect(none.data).toEqual(bad.data);
  });
});

describe("protección de menores en la vista pública", () => {
  it("menores sin consentimiento del tutor se muestran solo con iniciales y sin foto", async () => {
    const { data: minors } = await svc.from("players").select("id, first_name").gt("birthdate", "2009-01-01").is("guardian_consent_at", null).limit(3);
    expect(minors?.length).toBeGreaterThan(0);
    const { data } = await anon().from("public_players").select("id, display_name, photo_path").in("id", minors?.map((m) => m.id) ?? []);
    for (const p of data ?? []) {
      expect(p.display_name).toMatch(/^.\. .\.$/u);
      expect(p.photo_path).toBeNull();
    }
  });
});

describe("suscripción suspendida (impago)", () => {
  it("bloquea escrituras pero conserva lectura; nunca borra datos", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const owner = await signIn(email("owner", ORG.alameda));
    const org = orgId[ORG.alameda] as string;
    const s1 = await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "suspended", p_reason: "Prueba automatizada de impago" });
    expect(s1.error).toBeNull();
    try {
      const { data: lg } = await owner.from("leagues").select("id").eq("organization_id", org).single();
      const w = await owner.from("teams").insert({ organization_id: org, league_id: lg?.id, name: `Bloqueado ${Date.now()}` });
      expect(w.error?.message).toMatch(/no permite cambios/);
      const r = await owner.from("players").select("id", { count: "exact", head: true });
      expect(r.count).toBe(360);
    } finally {
      await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "active", p_reason: "Restaurar tras prueba" });
    }
    const audit = await svc.from("audit_log").select("action").eq("organization_id", org).eq("action", "admin_set_subscription_status");
    expect(audit.data?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("superadministración", () => {
  it("métricas de plataforma disponibles para superadmin", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const { data, error } = await admin.rpc("platform_metrics");
    expect(error).toBeNull();
    expect(data).toMatchObject({ organizations_total: expect.any(Number), players_total: expect.any(Number), mrr_cents: expect.any(Number) });
    expect(data.arr_cents).toBe(data.mrr_cents * 12);
  });
});

describe("autoservicio: registro y creación de organización", () => {
  it("un usuario nuevo crea su organización y queda como propietario en periodo de prueba", async () => {
    const mail = `nuevo.${Date.now()}@demo.silkka.test`;
    const { client: c } = await confirmedFixture(mail, "Nuevo organizador ficticio");
    expect((await c.rpc("accept_current_legal", { p_organizer: true })).error).toBeNull();
    const slug = `org-${Date.now()}`;
    const { data: newOrg, error } = await c.rpc("create_organization", { p_name: "Organización Nueva", p_slug: slug, p_plan_id: "organizador" });
    expect(error).toBeNull();
    const sub = await c.from("subscriptions").select("status, plan_id").eq("organization_id", newOrg).single();
    expect(sub.data).toMatchObject({ status: "trialing", plan_id: "organizador" });
    // Y no ve nada de las demás organizaciones.
    const { data: orgs } = await c.from("organizations").select("id");
    expect(orgs).toHaveLength(1);
    const { data: pl } = await c.from("players").select("id");
    expect(pl ?? []).toHaveLength(0);
  });
});
