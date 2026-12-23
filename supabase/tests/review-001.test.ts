/**
 * Casos propuestos por la revisión independiente 001 (ChatGPT/Codex).
 * Ver docs/reviews/RESPONSE-001.md. Cada bloque cita su hallazgo.
 */
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { legacyOrganization, ORG, PASSWORD, anon, confirmedFixture, email, playClock, service, signIn } from "./env.ts";

const svc = service();
const orgId: Record<string, string> = {};

beforeAll(async () => {
  const { data, error } = await svc.from("organizations").select("id, slug");
  if (error) throw error;
  for (const o of data) orgId[o.slug as string] = o.id as string;
});

function psql(sql: string): string {
  return execSync(`docker exec -i supabase_db_silkka-sports psql -U postgres -At -c "${sql.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();
}

describe("[H1] lectura pública solo por proyecciones", () => {
  const c = anon();
  it("las tablas base de partidos, eventos y sedes no son legibles para anónimos", async () => {
    for (const t of ["matches", "match_events", "venues"]) {
      const { data, error } = await c.from(t).select("*").limit(1);
      // Sin grant: PostgREST responde 42501; nunca filas.
      expect(error?.code, t).toBe("42501");
      expect(data, t).toBeNull();
    }
  });
  it("public_matches expone columnas exactas y oculta marcadores no aprobados", async () => {
    const { data, error } = await c.from("public_matches").select("*").limit(1);
    expect(error).toBeNull();
    expect(Object.keys(data?.[0] ?? {}).sort()).toEqual(
      ["away_score", "away_team_id", "competition_id", "field_number", "home_score", "home_team_id", "id", "is_administrative_result",
       "organization_id", "playoff_round", "playoff_slot", "round", "scheduled_at", "shootout_away", "shootout_home", "stage",
       "status", "venue_id"].sort());
    const { data: pending } = await svc.from("matches").select("id").eq("status", "submitted").limit(5);
    expect(pending?.length).toBeGreaterThan(0);
    const { data: pub } = await c.from("public_matches").select("status, home_score, away_score").in("id", pending?.map((m) => m.id) ?? []);
    expect(pub?.length).toBe(pending?.length);
    for (const m of pub ?? []) expect(m).toEqual({ status: "scheduled", home_score: null, away_score: null });
    const { data: pubShootout } = await c.from("public_matches").select("shootout_home, shootout_away").in("id", pending?.map((m) => m.id) ?? []);
    for (const m of pubShootout ?? []) expect(m).toEqual({ shootout_home: null, shootout_away: null });
  });
  it("public_match_events no expone notas ni autor", async () => {
    const { data } = await c.from("public_match_events").select("*").limit(1);
    expect(data?.length).toBe(1);
    expect(Object.keys(data?.[0] ?? {})).not.toContain("note");
    expect(Object.keys(data?.[0] ?? {})).not.toContain("created_by");
  });
});

describe("[H5] vista pública de jugadores", () => {
  let target: { id: string; athlete_id: string; photo_path: string | null; birthdate: string | null; guardian_consent_at: string | null };
  let originalProfile: boolean;
  beforeAll(async () => {
    const { data } = await svc.from("players").select("id, athlete_id, photo_path, birthdate, guardian_consent_at")
      .eq("organization_id", orgId[ORG.valle] as string).lt("birthdate", "2000-01-01").limit(1).single();
    target = data as typeof target;
    const { data: a, error } = await svc.from("athletes").select("public_profile").eq("id", target.athlete_id).single();
    if (error) throw error;
    originalProfile = a.public_profile as boolean;
  });
  afterAll(async () => {
    const r1 = await svc.from("players").update({ birthdate: target.birthdate, photo_path: target.photo_path, guardian_consent_at: target.guardian_consent_at }).eq("id", target.id);
    const r2 = await svc.from("athletes").update({ public_profile: originalProfile }).eq("id", target.athlete_id);
    expect(r1.error ?? r2.error).toBeNull();
  });

  it("ya no publica el identificador deportivo global", async () => {
    const { data } = await anon().from("public_players").select("*").limit(1);
    expect(data?.length).toBe(1);
    expect(Object.keys(data?.[0] ?? {})).not.toContain("sport_code");
  });
  it("edad desconocida se trata como menor (solo iniciales, sin foto)", async () => {
    await svc.from("players").update({ birthdate: null, guardian_consent_at: null }).eq("id", target.id);
    const { data } = await anon().from("public_players").select("display_name, photo_path").eq("id", target.id).single();
    expect(data?.display_name).toMatch(/^.\. .\.$/u);
    expect(data?.photo_path).toBeNull();
  });
  it("menor con consentimiento pero perfil NO público: solo iniciales", async () => {
    await svc.from("players").update({ birthdate: "2014-05-05", guardian_consent_at: new Date().toISOString() }).eq("id", target.id);
    await svc.from("athletes").update({ public_profile: false }).eq("id", target.athlete_id);
    const { data } = await anon().from("public_players").select("display_name, photo_path").eq("id", target.id).single();
    expect(data?.display_name).toMatch(/^.\. .\.$/u);
    expect(data?.photo_path).toBeNull();
  });
  it("mantiene iniciales y oculta la foto aun con permiso del tutor y perfil público", async () => {
    const minor = await svc.from("players").update({ birthdate: "2014-05-05", photo_path: "/foto-ficticia.jpg", guardian_consent_at: new Date().toISOString() }).eq("id", target.id);
    const profile = await svc.from("athletes").update({ public_profile: true }).eq("id", target.athlete_id);
    expect(minor.error ?? profile.error).toBeNull();
    const { data } = await anon().from("public_players").select("display_name, photo_path").eq("id", target.id).single();
    expect(data?.display_name).toMatch(/^.\. .\.$/u);
    expect(data?.photo_path).toBeNull();
  });
});

describe("[H2] alcance por liga y coherencia de eventos", () => {
  let scoped: SupabaseClient;
  let scopedId: string;
  beforeAll(async () => {
    const mail = `liga.acotada.${Date.now()}@demo.silkka.test`;
    const { data: u, error } = await svc.auth.admin.createUser({ email: mail, password: PASSWORD, email_confirm: true });
    if (error) throw error;
    const { data: lg } = await svc.from("leagues").select("id").eq("organization_id", orgId[ORG.valle] as string).limit(1).single();
    const m = await svc.from("memberships").insert({ organization_id: orgId[ORG.valle], user_id: u.user.id, role: "league_admin", league_id: lg?.id });
    if (m.error) throw m.error;
    scoped = anon();
    const login = await scoped.auth.signInWithPassword({ email: mail, password: PASSWORD });
    if (login.error) throw login.error;
    expect(login.data.user?.id).toBe(u.user.id);
    scopedId = u.user.id;
  });
  afterAll(async () => { expect((await svc.from("memberships").delete().eq("user_id", scopedId)).error).toBeNull(); });

  it("un rol acotado a una liga no obtiene poderes de toda la organización", async () => {
    const { data: players } = await scoped.from("players").select("id").limit(1);
    expect(players ?? []).toHaveLength(0);
    const { data: fin } = await scoped.from("finance_entries").select("id").limit(1);
    expect(fin ?? []).toHaveLength(0);
  });
  it("[002-A1] tampoco lee partidos, eventos ni sanciones internos de la organización", async () => {
    for (const t of ["matches", "match_events", "sanctions", "player_team_history"]) {
      const { data, error } = await scoped.from(t).select("id").limit(1);
      expect(error, t).toBeNull();
      expect(data, t).toEqual([]);
    }
  });
  it("la BD rechaza membresías con alcance inválido (propietario acotado)", async () => {
    const { data: lg } = await svc.from("leagues").select("id").eq("organization_id", orgId[ORG.valle] as string).limit(1).single();
    const { data: u } = await svc.auth.admin.createUser({ email: `owner.acotado.${Date.now()}@demo.silkka.test`, password: PASSWORD, email_confirm: true });
    const r = await svc.from("memberships").insert({ organization_id: orgId[ORG.valle], user_id: u.user?.id, role: "owner", league_id: lg?.id });
    expect(r.error?.code).toBe("23514");
  });
  it("un evento con un equipo ajeno al partido es rechazado", async () => {
    const coord = await signIn(email("coordinador", ORG.valle));
    const { data: m } = await svc.from("matches").select("id, home_team_id, away_team_id").eq("organization_id", orgId[ORG.valle] as string).eq("status", "scheduled").limit(1).single();
    const { data: other } = await svc.from("teams").select("id").eq("organization_id", orgId[ORG.valle] as string)
      .not("id", "in", `(${m?.home_team_id},${m?.away_team_id})`).limit(1).single();
    const r = await coord.from("match_events").insert({ organization_id: orgId[ORG.valle], match_id: m?.id, team_id: other?.id, type: "goal", minute: 10, client_event_id: randomUUID() });
    expect(r.error?.code).toBe("23514");
  });
  it("un evento con un jugador que no es del equipo indicado es rechazado", async () => {
    const coord = await signIn(email("coordinador", ORG.valle));
    const { data: m } = await svc.from("matches").select("id, home_team_id, away_team_id").eq("organization_id", orgId[ORG.valle] as string).eq("status", "scheduled").limit(1).single();
    const { data: awayPlayer } = await svc.from("players").select("id").eq("team_id", m?.away_team_id as string).limit(1).single();
    const r = await coord.from("match_events").insert({ organization_id: orgId[ORG.valle], match_id: m?.id, team_id: m?.home_team_id, player_id: awayPlayer?.id, type: "goal", minute: 11, client_event_id: randomUUID() });
    expect(r.error?.code).toBe("23514");
  });
  it("organization_id es inmutable (ni siquiera el backend mueve filas entre tenants)", async () => {
    const { data: v } = await svc.from("venues").select("id").eq("organization_id", orgId[ORG.valle] as string).limit(1).single();
    const r = await svc.from("venues").update({ organization_id: orgId[ORG.cumbres] }).eq("id", v?.id as string);
    expect(r.error?.code).toBe("42501");
  });
});

describe("[H3] suspensión: ninguna escritura del cliente", () => {
  it("bloquea UPDATE y DELETE en ligas, equipos y jugadores, y bajas de membresías", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const owner = await signIn(email("owner", ORG.alameda));
    const org = orgId[ORG.alameda] as string;
    await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "suspended", p_reason: "Prueba H3" });
    try {
      const { data: lg } = await owner.from("leagues").select("id").eq("organization_id", org).limit(1).single();
      const { data: tm } = await owner.from("teams").select("id").eq("organization_id", org).limit(1).single();
      const { data: pl } = await owner.from("players").select("id").eq("organization_id", org).limit(1).single();
      expect((await owner.from("leagues").update({ name: "Renombrada" }).eq("id", lg?.id as string)).error?.message).toMatch(/no permite cambios/);
      expect((await owner.from("teams").update({ name: "Renombrado" }).eq("id", tm?.id as string)).error?.message).toMatch(/no permite cambios/);
      expect((await owner.from("players").update({ phone: "5500000000" }).eq("id", pl?.id as string)).error?.message).toMatch(/no permite cambios/);
      expect((await owner.from("players").delete().eq("id", pl?.id as string)).error?.message).toMatch(/no permite cambios/);
      const { data: ms } = await owner.from("memberships").select("id").eq("organization_id", org).neq("role", "owner").limit(1).single();
      expect((await owner.from("memberships").delete().eq("id", ms?.id as string)).error?.message).toMatch(/no permite cambios/);
    } finally {
      await admin.rpc("admin_set_subscription_status", { p_org: org, p_status: "active", p_reason: "Restaurar tras H3" });
    }
  });
});

describe("[H4] cupos por reactivación", () => {
  it("reactivar un jugador archivado respeta el límite del plan", async () => {
    const owner = await signIn(email("owner", ORG.valle));
    const org = orgId[ORG.valle] as string;
    const { data: pl } = await svc.from("players").select("id").eq("organization_id", org).eq("status", "active").limit(1).single();
    const { count } = await svc.from("players").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("status", "active");
    const { data: plan } = await svc.from("plans").select("max_players").eq("id", "silkka_pro").single();
    await svc.from("players").update({ status: "archived" }).eq("id", pl?.id as string);
    // Deja el cupo exactamente lleno sin el jugador archivado.
    await svc.from("plans").update({ max_players: (count as number) - 1 }).eq("id", "silkka_pro");
    try {
      const r = await owner.from("players").update({ status: "active" }).eq("id", pl?.id as string);
      expect(r.error?.message).toMatch(/Límite de jugadores/);
    } finally {
      await svc.from("plans").update({ max_players: plan?.max_players }).eq("id", "silkka_pro");
      await svc.from("players").update({ status: "active" }).eq("id", pl?.id as string);
    }
  });
});

describe("[H6] flujo de resultados", () => {
  let referee: SupabaseClient;
  let coord: SupabaseClient;
  let matchId: string;
  beforeAll(async () => {
    referee = await signIn(email("arbitro", ORG.valle));
    coord = await signIn(email("coordinador", ORG.valle));
    const { data: me } = await svc.from("referees").select("id").eq("organization_id", orgId[ORG.valle] as string).not("user_id", "is", null).limit(1).single();
    const { data: m } = await svc.from("matches").select("id").eq("referee_id", me?.id as string).eq("status", "scheduled").order("round", { ascending: false }).limit(1).single();
    matchId = m?.id as string;
    await playClock(referee, matchId, "finished");
  });

  it("rechaza marcadores nulos", async () => {
    const r = await referee.rpc("submit_match_result", { p_match: matchId, p_home: null, p_away: 1 });
    expect(r.error?.code).toBe("22023");
  });
  it("el árbitro no puede recapturar un partido ya enviado; el staff sí", async () => {
    expect((await referee.rpc("submit_match_result", { p_match: matchId, p_home: 2, p_away: 1 })).error).toBeNull();
    const again = await referee.rpc("submit_match_result", { p_match: matchId, p_home: 5, p_away: 0 });
    expect(again.error?.code).toBe("P0001");
    expect((await coord.rpc("submit_match_result", { p_match: matchId, p_home: 2, p_away: 2 })).error).toBeNull();
  });
  it("el staff no puede aprobar ni cambiar el marcador por escritura directa", async () => {
    const r1 = await coord.from("matches").update({ status: "approved" }).eq("id", matchId);
    expect(r1.error?.code).toBe("42501");
    const r2 = await coord.from("matches").update({ home_score: 9 }).eq("id", matchId);
    expect(r2.error?.code).toBe("42501");
    const { data } = await svc.from("matches").select("status, home_score").eq("id", matchId).single();
    expect(data).toEqual({ status: "submitted", home_score: 2 });
  });
  it("la corrección exige motivo y queda registrada", async () => {
    const noReason = await coord.rpc("correct_match_result", { p_match: matchId, p_home: 3, p_away: 0, p_administrative: true, p_reason: " " });
    expect(noReason.error?.code).toBe("22023");
    const ok = await coord.rpc("correct_match_result", { p_match: matchId, p_home: 3, p_away: 0, p_administrative: true, p_reason: "Alineación indebida (ficticio)" });
    expect(ok.error).toBeNull();
    const { data } = await svc.from("matches").select("status, is_administrative_result, approved_by").eq("id", matchId).single();
    expect(data?.status).toBe("forfeit");
    expect(data?.is_administrative_result).toBe(true);
    expect(data?.approved_by).not.toBeNull();
    const audited = psql(`select count(*) from public.audit_log where entity = 'matches' and entity_id = '${matchId}' and data->'new'->>'status' = 'forfeit'`);
    expect(Number(audited)).toBeGreaterThan(0);
  });
});

describe("[M7–M10] grants, auditoría y respuestas indistinguibles", () => {
  it("el propietario no puede cambiar created_by ni el estado de su organización", async () => {
    const owner = await signIn(email("owner", ORG.valle));
    const r1 = await owner.from("organizations").update({ created_by: randomUUID() }).eq("id", orgId[ORG.valle] as string);
    expect(r1.error?.code).toBe("42501");
    const r0 = await owner.from("organizations").update({ status: "active" }).eq("id", orgId[ORG.valle] as string);
    expect(r0.error?.code).toBe("42501");
    const r2 = await owner.from("organizations").update({ city: "Ciudad Ficticia" }).eq("id", orgId[ORG.valle] as string);
    expect(r2.error).toBeNull();
  });
  it("el superadmin no actualiza suscripciones directamente; la RPC exige motivo", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const direct = await admin.from("subscriptions").update({ status: "active" }).eq("organization_id", orgId[ORG.valle] as string);
    expect(direct.error?.code).toBe("42501");
    const noReason = await admin.rpc("admin_set_subscription_status", { p_org: orgId[ORG.valle], p_status: "active", p_reason: "" });
    expect(noReason.error?.code).toBe("22023");
  });
  it("una prueba vencida (más allá de la gracia del plan) queda en solo lectura", async () => {
    const { client: c } = await confirmedFixture(`vencido.${Date.now()}@demo.silkka.test`);
    expect((await c.rpc("accept_current_legal", { p_organizer: true })).error).toBeNull();
    const { data: org } = await legacyOrganization(c, { p_name: "Prueba Vencida", p_slug: `vencida-${Date.now()}`, p_plan_id: "organizador" });
    const past = new Date(Date.now() - 30 * 86_400_000).toISOString();
    await svc.from("subscriptions").update({ trial_ends_at: past }).eq("organization_id", org);
    const r = await c.from("leagues").insert({ organization_id: org, name: "Liga tardía", slug: "liga-tardia" });
    expect(r.error?.message).toMatch(/no permite cambios/);
  });
  it("los importes de patrocinio solo los ve finanzas", async () => {
    const coord = await signIn(email("coordinador", ORG.valle));
    const r = await coord.from("sponsors").select("amount_cents").limit(1);
    expect(r.error?.code).toBe("42501");
    expect((await coord.from("sponsors").select("name").limit(1)).data?.length).toBe(1);
    expect((await coord.from("sponsor_contracts").select("amount_cents")).data ?? []).toHaveLength(0);
    const owner = await signIn(email("owner", ORG.valle));
    expect((await owner.from("sponsor_contracts").select("amount_cents")).data?.length).toBe(1);
  });
  it("la auditoría no guarda tokens de credencial ni datos de contacto (estructura exacta)", async () => {
    const sensitive = "array['credential_token','email','phone','birthdate','guardian_name','first_name','last_name','photo_path','athlete_id']";
    const leaks = psql(`select count(*) from public.audit_log where data ?| ${sensitive} or coalesce(data->'old', '{}') ?| ${sensitive} or coalesce(data->'new', '{}') ?| ${sensitive}`);
    expect(leaks).toBe("0");
    // Debe haber filas de jugadores auditadas (la prueba no pasa vacía).
    expect(Number(psql("select count(*) from public.audit_log where entity = 'players'"))).toBeGreaterThan(0);
  });
  it("captura y aprobación responden igual para partidos inexistentes y ajenos", async () => {
    const referee = await signIn(email("arbitro", ORG.valle));
    const { data: foreign } = await svc.from("matches").select("id").eq("organization_id", orgId[ORG.cumbres] as string).limit(1).single();
    const a = await referee.rpc("submit_match_result", { p_match: foreign?.id, p_home: 1, p_away: 0 });
    const b = await referee.rpc("submit_match_result", { p_match: randomUUID(), p_home: 1, p_away: 0 });
    expect(a.error?.code).toBe("42501");
    expect([a.error?.code, a.error?.message]).toEqual([b.error?.code, b.error?.message]);
    const coord = await signIn(email("coordinador", ORG.valle));
    const c1 = await coord.rpc("approve_match_result", { p_match: foreign?.id });
    const c2 = await coord.rpc("approve_match_result", { p_match: randomUUID() });
    expect(c1.error?.code).toBe("42501");
    expect([c1.error?.code, c1.error?.message]).toEqual([c2.error?.code, c2.error?.message]);
  });
});

describe("[L15] comprobación de catálogo", () => {
  it("todas las tablas de public tienen RLS habilitado y forzado", () => {
    const missing = psql("select string_agg(relname, ',') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not (relrowsecurity and relforcerowsecurity)");
    expect(missing).toBe("");
  });
  it("anon no tiene privilegios de escritura sobre ninguna tabla de public", () => {
    const writes = psql("select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')");
    expect(writes).toBe("0");
  });
  it("[002-M6] ninguna vista de public es escribible por roles de API", () => {
    const w = psql("select count(*) from pg_class c cross join (values ('anon'),('authenticated')) r(role) cross join (values ('INSERT'),('UPDATE'),('DELETE')) p(priv) where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and has_table_privilege(r.role, c.oid, p.priv)");
    expect(w).toBe("0");
  });
  it("las funciones SECURITY DEFINER fijan search_path", () => {
    const bad = psql("select string_agg(p.proname, ',') from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) and p.prosecdef and not coalesce(p.proconfig::text like '%search_path%', false)");
    expect(bad).toBe("");
  });
});
