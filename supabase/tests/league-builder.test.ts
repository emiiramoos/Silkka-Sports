import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../packages/types/src/database.ts";
import { legacyOrganization, anon, confirmedFixture, service, tournamentDates, licenseTeams } from "./env.ts";

type Client = SupabaseClient<Database>;
const svc = service() as Client;
const fictitious = () => confirmedFixture(`armador.ficticio.${randomUUID()}@demo.silkka.test`);
const hour = "2030-01-05T15:00:00Z"; // Sábado a las 09:00 en CDMX.
const availability = [{ weekday: 6, starts_at: "09:00", ends_at: "13:00" }];

function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error || data == null) throw new Error(error?.message ?? "Faltan datos ficticios");
  return data;
}

async function createOrg(owner: Client, unlimited = true) {
  const id = must(await legacyOrganization(owner, {
    p_name: "Organización ficticia del armador", p_slug: `armador-${randomUUID()}`, p_plan_id: "organizador",
  }));
  // Estas pruebas publican muchos torneos: plan oculto de pruebas sin límite de torneos en curso.
  if (unlimited) {
    must(await svc.from("subscriptions").update({ plan_id: "pruebas_sin_limite" }).eq("organization_id", id).select("organization_id"));
  }
  return id;
}

describe("Armador de ligas", () => {
  let owner: Client;
  let coordinator: Client;
  let outsider: Client;
  let delegate: Client;
  let org: string;
  let league: string;
  let season: string;
  let venue: string;
  let otherVenue: string;
  let otherTeam: string;
  let teams: string[];

  beforeAll(async () => {
    const base = must(await svc.from("plans").select("*").eq("id", "organizador").single());
    must(await svc.from("plans").upsert({
      ...base, id: "pruebas_sin_limite", name: "Pruebas sin límite", is_public: false, max_active_competitions: null,
    }).select("id"));
    const [organizer, sports, external, admin] = await Promise.all([fictitious(), fictitious(), fictitious(), fictitious()]);
    owner = organizer.client as Client;
    coordinator = sports.client as Client;
    outsider = external.client as Client;
    delegate = admin.client as Client;
    const pending = must(await owner.rpc("my_pending_legal", { p_organizer: true }));
    expect((await owner.rpc("accept_current_legal", { p_organizer: true, p_document_ids: pending.map((doc) => doc.id) })).error).toBeNull();
    org = await createOrg(owner);
    expect((await svc.from("memberships").insert([
      { organization_id: org, user_id: sports.id, role: "coordinator" },
      { organization_id: org, user_id: admin.id, role: "league_admin", permissions: ["sports.manage"] },
    ])).error).toBeNull();
    league = must(await owner.from("leagues").insert({
      organization_id: org, name: "Liga privada ficticia", slug: "liga-armador", is_public: false,
    }).select("id").single()).id;
    season = must(await owner.from("seasons").insert({
      organization_id: org, league_id: league, name: "Temporada ficticia", starts_on: "2030-01-01", ends_on: "2030-12-31",
    }).select("id").single()).id;
    await licenseTeams(org, [], undefined, false, league); // D-16b/4400: la liga ya pagó una categoría.
    teams = must(await owner.from("teams").insert(Array.from({ length: 4 }, (_, i) => ({
      organization_id: org, league_id: league, name: `Equipo ficticio ${i + 1}`,
    }))).select("id")).map((team) => team.id);
    const spare = must(await owner.from("leagues").insert({
      organization_id: org, name: "Otra liga ficticia", slug: "otra-liga", status: "archived", is_public: false,
    }).select("id").single()).id;
    otherTeam = must(await owner.from("teams").insert({
      organization_id: org, league_id: spare, name: "Equipo de otra liga ficticia",
    }).select("id").single()).id;
    otherVenue = must(await svc.from("venues").select("id").neq("organization_id", org).limit(1).single()).id;
    venue = must(await owner.rpc("save_league_venue", {
      p_org: org, p_venue: { name: "Sede ficticia", fields_count: 2 }, p_availability: availability,
    }));
  }, 30_000);

  async function competition() {
    return must(await owner.from("competitions").insert({ starts_on: tournamentDates.starts_on, ends_on: "2030-12-31",
      organization_id: org, season_id: season, name: "Competición ficticia",
      rules: { match_duration_minutes: 60, blackout_dates: ["2030-01-19"] },
    }).select("id").single()).id;
  }

  function fixture(overrides: Partial<{
    home_team_id: string; away_team_id: string; venue_id: string; field_number: number; scheduled_at: string;
  }> = {}) {
    return { round: 1, home_team_id: teams[0]!, away_team_id: teams[1]!, venue_id: venue, field_number: 1, scheduled_at: hour, ...overrides };
  }

  it("comparte el cupo con el administrador deportivo y protege la configuración de sedes", async () => {
    expect(must(await delegate.rpc("league_builder_team_limit", { p_org: org })))
      .toBe(must(await owner.rpc("league_builder_team_limit", { p_org: org })));
    expect(must(await delegate.from("subscriptions").select("organization_id").eq("organization_id", org))).toEqual([]);
    expect((await outsider.rpc("league_builder_team_limit", { p_org: org })).error?.code).toBe("42501");
    expect((await owner.rpc("set_league_timezone", { p_org: org, p_timezone: "Zona/ficticia" })).error?.message)
      .toContain("zona horaria IANA válida");
    expect(must(await owner.from("organizations").select("timezone").eq("id", org).single()).timezone).toBe("America/Mexico_City");
  });

  it("rechaza equipos, sede, cancha, disponibilidad y fechas inválidas sin insertar partidos", async () => {
    const p_competition = await competition();
    const cases = [
      [fixture({ home_team_id: otherTeam }), "se requieren dos equipos activos de la liga"],
      [fixture({ venue_id: otherVenue }), "la sede no pertenece a la organización"],
      [fixture({ field_number: 3 }), "la cancha no existe en esa sede"],
      [fixture({ scheduled_at: "2030-01-05T18:30:00Z" }), "horario fuera de la disponibilidad"],
      [fixture({ scheduled_at: "2030-01-19T15:00:00Z" }), "fecha bloqueada"],
    ] as const;
    for (const [match, message] of cases) {
      expect((await owner.rpc("save_schedule", { p_competition, p_fixtures: [match] })).error?.message)
        .toContain(`Partido 1: ${message}`);
    }
    expect(must(await owner.from("matches").select("id").eq("competition_id", p_competition))).toEqual([]);
  });

  it("rechaza traslapes por cancha y por equipo e identifica el partido", async () => {
    const p_competition = await competition();
    for (const [match, reason] of [
      [fixture({ home_team_id: teams[2], away_team_id: teams[3], scheduled_at: "2030-01-05T15:30:00Z" }), "la cancha ya está ocupada"],
      [fixture({ field_number: 2, away_team_id: teams[3] }), "un equipo ya juega"],
    ] as const) {
      expect((await owner.rpc("save_schedule", { p_competition, p_fixtures: [fixture(), match] })).error?.message)
        .toContain(`Partido 2: ${reason}`);
    }
  });

  it("reemplaza válidamente, protege un calendario contra rollback parcial y cruza competiciones", async () => {
    const p_competition = await competition();
    const other = await competition();
    const original = fixture({ scheduled_at: "2030-01-12T15:00:00Z" });
    const replacement = fixture({ ...original, field_number: 2 });
    expect(must(await delegate.rpc("save_schedule", { p_competition, p_fixtures: [original] }))).toBe(1);
    expect((await owner.rpc("save_schedule", { p_competition, p_fixtures: [replacement] })).error?.message).toContain("ya tiene calendario");
    expect((await owner.rpc("save_schedule", {
      p_competition, p_fixtures: [{ ...original, field_number: 3 }], p_replace: true,
    })).error?.message).toContain("cancha no existe");
    expect(must(await owner.from("matches").select("field_number").eq("competition_id", p_competition))).toEqual([{ field_number: 1 }]);
    expect(must(await owner.rpc("save_schedule", { p_competition, p_fixtures: [replacement], p_replace: true }))).toBe(1);
    expect((await owner.rpc("save_schedule", { p_competition: other, p_fixtures: [replacement] })).error?.message).toContain("cancha ya está ocupada");
  });

  it.each([
    ["evento", 15], ["iniciado", 16], ["capturado", 17], ["aprobado", 18],
  ] as const)("impide reemplazar el calendario con un partido con estado o registro %s", async (kind, kickoff) => {
    const p_competition = await competition();
    const match = fixture({ scheduled_at: `2030-01-05T${kickoff}:00:00Z` });
    must(await owner.rpc("save_schedule", { p_competition, p_fixtures: [match] }));
    const id = must(await owner.from("matches").select("id").eq("competition_id", p_competition).single()).id;
    if (kind === "evento") {
      expect((await owner.from("match_events").insert({
        organization_id: org, match_id: id, team_id: teams[0]!, type: "incident", client_event_id: randomUUID(), note: "Incidente ficticio",
      })).error).toBeNull();
    } else if (kind === "iniciado") {
      // Ni el organizador puede iniciarlo antes de su hora; ya en su hora, sí.
      const start = () => owner.rpc("set_match_status", { p_match: id, p_status: "in_progress", p_reason: "Inicio ficticio" });
      expect((await start()).error?.hint).toBe("match_too_early");
      must(await service().from("matches").update({ scheduled_at: new Date(Date.now() - 3_600_000).toISOString() }).eq("id", id).select("id"));
      expect((await start()).error).toBeNull();
    } else {
      expect(must(await owner.rpc("submit_match_result", { p_match: id, p_home: 0, p_away: 0 }))).toBe("submitted");
      if (kind === "aprobado") expect((await owner.rpc("approve_match_result", { p_match: id })).error).toBeNull();
    }
    expect(must(await owner.rpc("league_can_regenerate", { p_competition }))).toBe(false);
    expect((await owner.rpc("save_schedule", { p_competition, p_fixtures: [match], p_replace: true })).error?.message)
      .toContain("partidos iniciados, con resultado o con eventos");
    expect(must(await owner.from("matches").select("id").eq("competition_id", p_competition))).toEqual([{ id }]);
  });

  it("preserva el partido suspendido al reemplazar los programados", async () => {
    const p_competition = await competition();
    const first = fixture({ scheduled_at: "2030-02-02T15:00:00Z" });
    const second = fixture({ scheduled_at: "2030-02-02T16:00:00Z" });
    expect(must(await owner.rpc("save_schedule", { p_competition, p_fixtures: [first, second] }))).toBe(2);
    const id = must(await owner.from("matches").select("id").eq("competition_id", p_competition)
      .eq("scheduled_at", first.scheduled_at).single()).id;
    expect((await owner.rpc("set_match_status", { p_match: id, p_status: "suspended", p_reason: "Lluvia ficticia" })).error).toBeNull();
    expect(must(await owner.rpc("save_schedule", { p_competition, p_fixtures: [second], p_replace: true }))).toBe(1);
    const rows = must(await owner.from("matches").select("id, status").eq("competition_id", p_competition));
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ id, status: "suspended" });
  });

  it("serializa dos escrituras concurrentes sobre la misma cancha", async () => {
    const competitions = await Promise.all([competition(), competition()]);
    const results = await Promise.all(competitions.map((p_competition) => owner.rpc("save_schedule", {
      p_competition, p_fixtures: [fixture({ scheduled_at: "2030-01-26T15:00:00Z" })],
    })));
    expect(results.filter((result) => result.data === 1)).toHaveLength(1);
    expect(results.find((result) => result.error)?.error?.message).toContain("la cancha ya está ocupada");
  });

  it("impide guardar a coordinadores y externos, y a propietarios en solo lectura", async () => {
    const p_competition = await competition();
    for (const client of [coordinator, outsider]) {
      expect((await client.rpc("save_schedule", { p_competition, p_fixtures: [fixture()] })).error?.code).toBe("42501");
      expect((await client.rpc("publish_league", { p_org: org, p_draft: {}, p_fixtures: [] })).error?.code).toBe("42501");
    }
    expect(must(await outsider.from("venue_availability").select("id").eq("organization_id", org))).toEqual([]);
    expect(must(await anon().from("leagues").select("id").eq("id", league))).toEqual([]);
    expect((await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", org)).error).toBeNull();
    try {
      expect((await owner.rpc("save_schedule", { p_competition, p_fixtures: [fixture()] })).error?.hint).toBe("subscription_not_writable");
    } finally {
      expect((await svc.from("subscriptions").update({ status: "trialing" }).eq("organization_id", org)).error).toBeNull();
    }
  });

  it("respeta el cupo y publica todas las entidades o ninguna", async () => {
    const sandbox = await createOrg(owner, false);
    const max = must(await svc.from("plans").select("max_teams").eq("id", "organizador").single()).max_teams;
    const id = randomUUID();
    const localVenue = randomUUID();
    const participants = Array.from({ length: max + 1 }, (_, i) => ({ id: randomUUID(), name: `Equipo ficticio ${i + 1}` }));
    const draft = {
      id, name: "Publicación ficticia", modality: "f7", gender: "mixto", settings: {}, is_public: true,
      season: { name: "Temporada ficticia", starts_on: "2030-01-01", ends_on: "2030-12-31" },
      competition: { name: "Competición ficticia", format: "round_robin", rules: {} },
      venues: [{ id: localVenue, name: "Cancha ficticia", fields_count: 2, availability }],
      teams: participants,
    };
    const fixtures = [{
      round: 1, home_team_id: participants[0]!.id, away_team_id: participants[1]!.id,
      venue_id: localVenue, scheduled_at: hour, field_number: 2,
    }];
    expect((await owner.rpc("publish_league", { p_org: sandbox, p_draft: draft, p_fixtures: fixtures })).error?.hint).toBe("plan_limit_teams");
    expect(must(await owner.from("leagues").select("id").eq("organization_id", sandbox))).toEqual([]);
    const small = { ...draft, teams: participants.slice(0, 2) };
    expect((await owner.rpc("publish_league", {
      p_org: sandbox, p_draft: small, p_fixtures: [{ ...fixtures[0]!, field_number: 3 }],
    })).error?.message).toContain("cancha no existe");
    for (const table of ["leagues", "seasons", "competitions", "venues", "teams", "matches"] as const) {
      expect(must(await owner.from(table).select("id").eq("organization_id", sandbox))).toEqual([]);
    }
    // D-16b: sin una categoría pagada no se crean equipos; esta organización ficticia ya pagó una.
    await licenseTeams(sandbox, [], undefined, true); // torneo ya terminado: no ocupa el cupo de torneos en curso
    const slug = must(await owner.rpc("publish_league", { p_org: sandbox, p_draft: small, p_fixtures: fixtures }));
    expect(must(await owner.rpc("publish_league", { p_org: sandbox, p_draft: small, p_fixtures: fixtures }))).toBe(slug);
    expect(must(await anon().from("leagues").select("id").eq("slug", slug))).toEqual([{ id }]);
    expect(must(await anon().from("public_matches").select("field_number").eq("organization_id", sandbox))).toEqual([{ field_number: 2 }]);
  }, 15_000);
});
