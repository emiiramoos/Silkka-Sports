/**
 * T-37 · Editor de reglas (migración 6800). Solo datos ficticios.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { resolveRulebook, RULEBOOK_DEFAULTS, type RuleModality } from "../../packages/shared/src/rulebook.ts";
import { anon, confirmedFixture, legacyOrganization, ORG, email, playClock, service, signIn, tournamentDates } from "./env.ts";

const svc = service();
type Row = Record<string, any>;
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();

const base = { play_minutes: 60, red_card_matches: 1, double_yellow_matches: 1, yellow_cards_for_suspension: 5, yellow_suspension_matches: 1 };
let org: string, owner: SupabaseClient, referee: SupabaseClient, outsider: SupabaseClient;
let league: string, season: string, competition: string, teams: string[], refereeId: string, round = 0;

const save = (rules: Row, forCompetition = false, client = owner) =>
  client.rpc("save_rulebook", { p_league: league, p_competition: forCompetition ? competition : null, p_rules: rules });
const stored = async (table: "leagues" | "competitions", id: string) => must(await svc.from(table).select("*").eq("id", id).single()) as Row;
const newMatch = async () => must(await svc.from("matches").insert({
  organization_id: org, competition_id: competition, round: ++round, home_team_id: teams[0], away_team_id: teams[1],
  referee_id: refereeId, scheduled_at: new Date(Date.now() - 7_200_000).toISOString(),
}).select("id").single()).id as string;

beforeAll(async () => {
  const host = await confirmedFixture(`reglas.${randomUUID()}@demo.silkka.test`);
  owner = host.client;
  const legal = must(await owner.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await owner.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  org = must(await legacyOrganization(owner, { p_name: "Liga ficticia de reglas", p_slug: `reglas-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador" })) as string;
  league = must(await svc.from("leagues").insert({
    organization_id: org, name: "Liga ficticia", slug: "liga-reglas", is_public: true, modality: "f7", settings: { require_checkin: false, points: { win: 3 } },
  }).select("id").single()).id as string;
  season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada" }).select("id").single()).id as string;
  competition = must(await svc.from("competitions").insert({
    ...tournamentDates, organization_id: org, season_id: season, name: "Torneo", rules: { match_duration_minutes: 60 },
  }).select("id").single()).id as string;
  teams = (must(await svc.from("teams").insert(["Club Cima", "Club Brisa"].map((name) => ({ organization_id: org, league_id: league, name }))).select("id")) as Row[]).map((t) => t.id);
  const ref = await confirmedFixture(`arbitro.reglas.${randomUUID()}@demo.silkka.test`);
  referee = ref.client;
  must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
  refereeId = must(await svc.from("referees").insert({ organization_id: org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
  outsider = await signIn(email("owner", ORG.valle));
});

describe("reglamento", () => {
  it("la base y la pantalla parten de los mismos valores", () => {
    for (const modality of ["f11", "f7", "rapido"] as RuleModality[]) {
      expect({ ...JSON.parse(sql(`select app.rulebook_defaults('${modality}')`)), ...base, play_minutes: RULEBOOK_DEFAULTS[modality].play_minutes })
        .toEqual(RULEBOOK_DEFAULTS[modality]);
    }
  });

  it("guarda solo lo que cambia, sin tocar los demás ajustes", async () => {
    expect((await save({ ...base, play_minutes: 50, offside: true, players: 7, notes: ["Sin barridas"] })).error).toBeNull();
    const { settings } = await stored("leagues", league);
    expect(settings).toMatchObject({ require_checkin: false, points: { win: 3 }, play_minutes: 50, rulebook: { offside: true, notes: ["Sin barridas"] } });
    expect(settings.rulebook).not.toHaveProperty("players");
  });

  it("el torneo tiene sus excepciones y al quitarlas vuelve a heredar", async () => {
    expect((await save({ substitutions: 9, unlimited_substitutions: false, play_minutes: 80 }, true)).error).toBeNull();
    let { rules } = await stored("competitions", competition);
    // La cancha se aparta para el partido y el descanso.
    expect(rules).toMatchObject({ play_minutes: 80, match_duration_minutes: 90, rulebook: { substitutions: 9, unlimited_substitutions: false } });
    const match = await newMatch();
    const { settings } = await stored("leagues", league);
    expect(must(await referee.rpc("match_rulebook", { p_match: match }))).toEqual({ ...resolveRulebook("f7", settings, rules).rules, modality: "f7" });
    expect((await save({}, true)).error).toBeNull();
    rules = (await stored("competitions", competition)).rules;
    expect(rules.rulebook).toEqual({});
    expect(rules).not.toHaveProperty("play_minutes");
    expect(must(await referee.rpc("match_rulebook", { p_match: match }))).toMatchObject({ play_minutes: 50, offside: true, unlimited_substitutions: true });
  });

  it("el acta conserva las reglas con las que empezó el partido", async () => {
    const match = await newMatch();
    await playClock(referee, match, "first_half");
    expect((await save({ ...base, offside: false })).error).toBeNull();
    expect(must(await referee.rpc("match_rulebook", { p_match: match }))).toMatchObject({ play_minutes: 50, offside: true, notes: ["Sin barridas"] });
    // Nadie las escribe a mano, tampoco el backend.
    await svc.from("matches").update({ rulebook: { offside: false } }).eq("id", match);
    expect((must(await svc.from("matches").select("rulebook").eq("id", match).single()) as Row).rulebook.offside).toBe(true);
    // Un partido que aún no empieza sí toma las nuevas.
    expect(must(await referee.rpc("match_rulebook", { p_match: await newMatch() }))).toMatchObject({ play_minutes: 60, offside: false });
  });

  it("las sanciones usan las reglas del partido y un acta vieja no recibe las de hoy", async () => {
    const player = must(await svc.from("players").insert({ organization_id: org, team_id: teams[0], first_name: "Persona", last_name: "Ficticia" }).select("id").single()).id as string;
    const card = async (match: string) => must(await svc.from("match_events").insert({ organization_id: org, match_id: match, team_id: teams[0], player_id: player, client_event_id: randomUUID(), type: "red_card", minute: 5 }).select("id"));
    const move = (match: string, status: string) => sql(`update public.matches set status = '${status}'${status === "approved" ? ", home_score = 0, away_score = 0, approved_at = now()" : ""} where id = '${match}'`);
    expect((await save({ ...base, red_card_matches: 1 })).error).toBeNull();
    const match = await newMatch();
    move(match, "in_progress");
    expect((await save({ ...base, red_card_matches: 3 })).error).toBeNull();
    await card(match);
    move(match, "approved");
    expect(sql(`select matches_suspended from public.sanctions where match_id = '${match}' and source = 'red_card'`)).toBe("1");
    // Se suspende tras una tarjeta y se reprograma: al reanudarlo conserva las reglas con las que empezó.
    const again = await newMatch();
    expect((await save({ ...base, red_card_matches: 1 })).error).toBeNull();
    move(again, "in_progress"); await card(again);
    expect((await save({ ...base, red_card_matches: 3 })).error).toBeNull();
    move(again, "suspended"); move(again, "scheduled"); move(again, "in_progress");
    expect(sql(`select rulebook ->> 'red_card_matches' from public.matches where id = '${again}'`)).toBe("1");
    // Un partido que se jugó antes de existir el reglamento: ni al aprobarlo ni al reanudarlo se le atribuye uno.
    const old = await newMatch();
    sql(`alter table public.matches disable trigger matches_keep_rulebook; update public.matches set status = 'submitted', home_score = 0, away_score = 0, rulebook = null where id = '${old}'; alter table public.matches enable trigger matches_keep_rulebook;`);
    await card(old);
    move(old, "suspended"); move(old, "in_progress"); move(old, "approved");
    expect(sql(`select rulebook is null from public.matches where id = '${old}'`)).toBe("t");
    expect((await save(base)).error).toBeNull();
  });

  it("un cambio de la liga no deja imposible un torneo, y la cancha se aparta con el descanso real", async () => {
    expect((await save({ min_players: 6 }, true)).error).toBeNull();
    expect((await save({ ...base, players: 5, min_players: 5 })).error?.message).toContain("Un torneo de esta liga");
    // Un torneo ya vencido no se puede editar, así que no frena el cambio de la liga.
    const ends = sql(`select ends_on from public.competitions where id = '${competition}'`);
    sql(`set session_replication_role = replica; update public.competitions set ends_on = current_date - 5 where id = '${competition}'`);
    expect((await save({ ...base, players: 5, min_players: 5 })).error).toBeNull();
    sql(`set session_replication_role = replica; update public.competitions set ends_on = '${ends}' where id = '${competition}'`);
    expect((await save(base)).error).toBeNull();
    expect((await save({ play_minutes: 90, half_time_minutes: 20 }, true)).error).toBeNull();
    expect((await stored("competitions", competition)).rules.match_duration_minutes).toBe(110);
    expect((await save({}, true)).error).toBeNull();
  });

  it("otra pantalla abierta desde antes no pisa el reglamento", async () => {
    expect((await save({ ...base, ball_size: 4 })).error).toBeNull();
    const { settings } = await stored("leagues", league);
    const stale = { ...settings, points: { win: 2 }, rulebook: { offside: "hackeado" } };
    expect((await owner.from("leagues").update({ settings: stale }).eq("id", league)).error).toBeNull();
    expect((await stored("leagues", league)).settings).toMatchObject({ points: { win: 2 }, rulebook: { ball_size: 4 } });
    const { rulebook: _, ...without } = settings;
    expect((await owner.from("leagues").update({ settings: without }).eq("id", league)).error).toBeNull();
    expect((await stored("leagues", league)).settings.rulebook).toEqual({ ball_size: 4 });
  });

  it("rechaza valores fuera de rango y claves desconocidas", async () => {
    for (const bad of [
      { players: 12 }, { players: "7" }, { players: 7.5 }, { offside: 1 }, { ball_size: 6 }, { min_players: 9 }, { play_minutes: 10 }, { play_minutes: 121 },
      { red_card_matches: 21 }, { red_card_matches: null }, { require_checkin: false }, { notes: "x" }, { notes: ["ab"] }, { notes: ["x".repeat(201)] },
      { notes: ["línea\nnueva"] }, { notes: Array(13).fill("Regla propia") },
    ] as Row[]) {
      const { error } = await save({ ...base, ...bad });
      expect(error?.code, JSON.stringify(bad)).toBe("22023");
    }
    expect((await save({ offside: true })).error?.code).toBe("22023");
    expect((await save([] as unknown as Row, true)).error?.code).toBe("22023");
  });

  it("solo la cambia quien administra esa liga", async () => {
    expect((await save(base, false, referee)).error?.code).toBe("42501");
    expect((await save(base, false, outsider)).error?.code).toBe("42501");
    expect((await save(base, false, anon())).error).not.toBeNull();
    // Torneo de otra liga: ni con permiso en la propia.
    const other = must(await svc.from("competitions").select("id").neq("organization_id", org).limit(1).single()).id;
    expect((await owner.rpc("save_rulebook", { p_league: league, p_competition: other, p_rules: {} })).error?.code).toBe("42501");
    const match = await newMatch();
    expect((await outsider.rpc("match_rulebook", { p_match: match })).error?.code).toBe("42501");
    expect((await anon().rpc("match_rulebook", { p_match: match })).error).not.toBeNull();
    must(await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", org).select("organization_id"));
    expect((await save(base)).error?.hint).toBe("subscription_not_writable");
    must(await svc.from("subscriptions").update({ status: "active" }).eq("organization_id", org).select("organization_id"));
  });

  it("una liga nueva de Fútbol 11 empieza en 90 minutos; una que ya los tenía no cambia", async () => {
    const insert = (slug: string, settings: Row) => svc.from("leagues").insert({ organization_id: org, name: slug, slug, modality: "f11", settings }).select("settings").single();
    expect((must(await insert("once-nueva", {})) as Row).settings.play_minutes).toBe(90);
    expect((must(await insert("once-propia", { play_minutes: 70 })) as Row).settings.play_minutes).toBe(70);
  });
});
