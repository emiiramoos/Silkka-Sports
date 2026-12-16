/** D-16 · 4300. Organizaciones, cuentas, partidos y licencias ficticios. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { activatePro, confirmedFixture, email, legacyOrganization, licenseTeams, ORG, service, signIn, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

let outsider: ReturnType<typeof service>;
beforeAll(async () => {
  outsider = await signIn(email("owner", ORG.cumbres));
});

async function fixture(legacy = false) {
  const { client } = await confirmedFixture(`partidos.${randomUUID()}@demo.silkka.test`);
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: docs.map((d) => d.id) })).error).toBeNull();
  const args = { p_name: "Organización ficticia 4300", p_slug: `partidos-${randomUUID().slice(0, 12)}` };
  const org = legacy
    ? must(await legacyOrganization(client, { ...args, p_plan_id: "organizador" })) as string
    : await activatePro(must(await client.rpc("create_organization", { ...args, p_plan_id: "silkka_pro" })) as string);
  const competition = must(await client.rpc("create_tournament", {
    p_org: org, p_name: "Torneo ficticio 4300", p_league_name: "Liga ficticia 4300",
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  })) as string;
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  const teams = must(await svc.from("teams").insert([1, 2, 3].map((n) => ({
    organization_id: org, league_id: league, name: `Club ficticio 4300-${n}`,
  }))).select("id,name").order("name")).map((t) => t.id as string) as [string, string, string];
  const match = { organization_id: org, competition_id: competition, round: 1, home_team_id: teams[0], away_team_id: teams[1] };
  const license = async (ids: string[] = teams) => (await licenseTeams(org, ids, competition)).id;
  async function extraCategory(name: string, ids: string[]) {
    const category = must(await svc.from("tournament_categories").insert({
      organization_id: org, competition_id: competition, name, price_cents: 0, paid_at: new Date().toISOString(),
    }).select("id").single()).id as string;
    expect(must(await client.rpc("enroll_category_teams", {
      p_org: org, p_competition: competition, p_category: category, p_teams: ids,
    }))).toBe(ids.length);
    return category;
  }
  return { client, org, competition, teams, match, license, extraCategory };
}

describe("partidos y aislamiento de categorías", () => {
  it("5 · una cuenta ajena no distingue equipos inscritos, sin inscripción o inexistentes", async () => {
    const t = await fixture();
    const category_id = await t.license(t.teams.slice(0, 2));
    const attempt = async (client: typeof outsider, away_team_id: string) => {
      const { error } = await client.from("matches").insert({ ...t.match, category_id, away_team_id });
      if (!error) throw new Error("Se guardó un partido no autorizado");
      return { code: error.code, message: error.message, hint: error.hint };
    };
    const denied = await attempt(outsider, t.teams[1]);
    expect(denied.code).toBe("42501");
    expect(await attempt(outsider, t.teams[2])).toEqual(denied);
    expect(await attempt(outsider, randomUUID())).toEqual(denied);

    const foreignOrg = must(await svc.from("organizations").select("id").eq("slug", ORG.cumbres).single()).id;
    const foreign = must(await svc.from("tournament_category_teams").select("team_id")
      .eq("organization_id", foreignOrg).limit(1).single()).team_id;
    const missing = await attempt(t.client, randomUUID());
    expect(missing.code).toBe("23503");
    expect(await attempt(t.client, foreign)).toEqual(missing);
    expect(must(await svc.from("matches").select("id").eq("competition_id", t.competition))).toEqual([]);
  });

  it("7 · exige elegir entre dos categorías al crear, cambiar equipos o quitar la categoría", async () => {
    const t = await fixture();
    const category = await t.license();
    await t.extraCategory("Segunda ficticia", t.teams.slice(0, 2));
    const required = { code: "P0001", hint: "category_required" };
    expect((await t.client.from("matches").insert(t.match)).error).toMatchObject(required);
    const { id } = must(await t.client.from("matches").insert({ ...t.match, category_id: category }).select("id").single());
    expect((await t.client.from("matches").update({ category_id: null }).eq("id", id)).error).toMatchObject(required);
    const unique = must(await t.client.from("matches").insert({ ...t.match, away_team_id: t.teams[2] })
      .select("id,category_id").single());
    expect(unique.category_id).toBe(category);
    expect((await t.client.from("matches").update({ category_id: null }).eq("id", unique.id)).error).toMatchObject(required);
    expect((await t.client.from("matches").update({ away_team_id: t.teams[1], category_id: null })
      .eq("id", unique.id)).error).toMatchObject(required);
    expect(must(await t.client.from("matches").select("category_id,away_team_id").eq("id", unique.id).single()))
      .toEqual({ category_id: category, away_team_id: t.teams[2] });
  });

  it("7 y 8 · al cambiar el rival de un histórico infiere solo si hay una categoría común", async () => {
    const t = await fixture(true);
    const { id } = must(await t.client.from("matches").insert(t.match).select("id").single());
    const category = await t.license();
    await t.extraCategory("Otra ficticia", [t.teams[0], t.teams[2]]);
    expect((await t.client.from("matches").update({ away_team_id: t.teams[2] }).eq("id", id)).error?.hint)
      .toBe("category_required");
    expect(must(await t.client.from("matches").update({ home_team_id: t.teams[2] }).eq("id", id)
      .select("category_id").single())).toEqual({ category_id: category });
  });

  it("7 · un histórico nulo requiere una categoría común habilitada aunque cada club tenga otra", async () => {
    const t = await fixture(true);
    const { id } = must(await t.client.from("matches").insert(t.match).select("id").single());
    const common = await t.license();
    await t.extraCategory("Solo local ficticia", [t.teams[0]]);
    await t.extraCategory("Solo visitante ficticia", [t.teams[1]]);
    const [author, approver] = await Promise.all([signIn("superadmin@demo.silkka.test"), signIn("aprobacion@demo.silkka.test")]);
    const act = must(await author.rpc("file_tournament_act", {
      p_org: t.org, p_competition: t.competition, p_category: common, p_reasons: ["Otro motivo"],
      p_explanation: "Deshabilitación ficticia", p_evidence: "Evidencia ficticia",
    }));
    must(await approver.rpc("approve_tournament_act", { p_org: t.org, p_act: act }));
    expect(must(await t.client.rpc("readonly_matches", { p_org: t.org }))).toEqual([{ match_id: id }]);
    expect((await t.client.from("matches").update({ round: 2 }).eq("id", id)).error?.hint).toBe("tournament_readonly");
    await t.extraCategory("Común habilitada ficticia", t.teams);
    expect(must(await t.client.from("matches").update({ round: 2 }).eq("id", id).select("category_id").single()))
      .toEqual({ category_id: null });
  });

  it("8 · la jornada no reclasifica un aprobado y la inferencia respeta el estado y los eventos", async () => {
    const t = await fixture(true);
    const approved = must(await t.client.from("matches").insert(t.match).select("id,category_id").single());
    expect(approved.category_id).toBeNull();
    const result = must(await t.client.rpc("submit_match_result", { p_match: approved.id, p_home: 1, p_away: 0 }));
    if (result === "submitted") expect((await t.client.rpc("approve_match_result", { p_match: approved.id })).error).toBeNull();
    const pending = must(await t.client.from("matches").insert({ ...t.match, round: 2 }).select("id").single());
    expect((await t.client.from("match_events").insert({
      organization_id: t.org, match_id: pending.id, team_id: t.teams[0], type: "incident",
      client_event_id: randomUUID(), note: "Incidente ficticio",
    })).error).toBeNull();
    const category = await t.license();
    expect(must(await t.client.from("matches").update({ round: 3 }).eq("id", approved.id)
      .select("round,status,category_id").single())).toEqual({ round: 3, status: "approved", category_id: null });
    const denied = { code: "42501", message: "No puedes cambiar la categoría de este partido." };
    expect((await t.client.from("matches").update({ category_id: category }).eq("id", approved.id)).error).toMatchObject(denied);
    for (const id of [approved.id, pending.id]) {
      expect((await t.client.from("matches").update({ away_team_id: t.teams[2] }).eq("id", id)).error).toMatchObject(denied);
    }
  });

  it("8 · Resultados puede reprogramar pero no reclasificar un partido programado", async () => {
    const t = await fixture();
    await t.license();
    const { id } = must(await t.client.from("matches").insert(t.match).select("id").single());
    const category = await t.extraCategory("Otra ficticia", t.teams);
    const user = await confirmedFixture(`resultados.${randomUUID()}@demo.silkka.test`);
    expect((await svc.from("memberships").insert({
      organization_id: t.org, user_id: user.id, role: "league_admin", permissions: ["results.manage"],
    })).error).toBeNull();
    expect(must(await user.client.from("matches").update({ scheduled_at: new Date().toISOString() })
      .eq("id", id).select("id").single())).toEqual({ id });
    expect((await user.client.from("matches").update({ category_id: category }).eq("id", id)).error?.code).toBe("42501");
  });
});

describe("regeneración del calendario", () => {
  it.each(["asistencia", "reprogramación"])("10 · conserva el partido programado con %s", async (kind) => {
    const t = await fixture();
    const category = await t.license();
    const args = { p_competition: t.competition, p_category: category };
    const venue = must(await t.client.rpc("save_league_venue", {
      p_org: t.org, p_venue: { name: "Sede ficticia 4300", fields_count: 1 },
      p_availability: Array.from({ length: 7 }, (_, weekday) => ({ weekday, starts_at: "08:00", ends_at: "18:00" })),
    }));
    const at = new Date(Date.now() + 7 * 86_400_000);
    at.setUTCHours(16, 0, 0, 0);
    const schedule = { ...args, p_fixtures: [{ round: 2, home_team_id: t.teams[1], away_team_id: t.teams[0],
      venue_id: venue, field_number: 1, scheduled_at: at.toISOString() }] };
    const ref = await confirmedFixture(`arbitro.${randomUUID()}@demo.silkka.test`);
    const referee_id = must(await svc.from("referees").insert({
      organization_id: t.org, user_id: ref.id, display_name: "Árbitro ficticio 4300",
    }).select("id").single()).id;
    const { id } = must(await t.client.from("matches").insert({
      ...t.match, referee_id, scheduled_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    }).select("id").single());
    expect(must(await t.client.rpc("league_can_regenerate", args))).toBe(true);
    if (kind === "asistencia") {
      const player = must(await t.client.from("players").insert({
        organization_id: t.org, team_id: t.teams[0], first_name: "Jugador", last_name: "Ficticio",
      }).select("id").single()).id;
      expect((await svc.from("player_credentials").insert({
        organization_id: t.org, player_id: player, source: "included",
        starts_at: tournamentDates.starts_on, expires_at: tournamentDates.ends_on,
      })).error).toBeNull();
      expect(must(await ref.client.rpc("sync_match_checkins", { p_match: id, p_items: [{
        client_checkin_id: randomUUID(), player_id: player, method: "qr", checked_in_at: new Date().toISOString(),
      }] }))).toMatchObject([{ outcome: "accepted" }]);
      expect((await t.client.from("matches").delete().eq("id", id)).error?.message).toContain("asistencias");
    } else {
      expect((await t.client.rpc("reschedule_match", {
        p_match: id, p_scheduled_at: at.toISOString(), p_venue: venue, p_field: 1, p_reason: "Lluvia ficticia",
      })).error).toBeNull();
    }
    expect(must(await t.client.rpc("league_can_regenerate", args))).toBe(false);
    expect((await t.client.rpc("save_schedule", { ...schedule, p_replace: true })).error?.message).toContain("reprogramaciones");
    expect((await t.client.rpc("regenerate_league_schedule", { ...schedule, p_bracket: null })).error?.message).toContain("reprogramaciones");
    expect(must(await t.client.from("matches").select("id,status").eq("competition_id", t.competition)))
      .toEqual([{ id, status: "scheduled" }]);
    const table = kind === "asistencia" ? "match_checkins" : "match_schedule_changes";
    expect(must(await svc.from(table).select("id").eq("match_id", id))).toHaveLength(1);
  });
});
