/**
 * Carga de datos de una liga (portal público y panel). Las clasificaciones y
 * goleadores se calculan con el motor compartido (@silkka/shared) sobre datos
 * reales de la BD; así la lógica es idéntica en servidor (futuro) y cliente.
 */
import {
  DEFAULT_STANDINGS_CONFIG,
  computeStandings,
  type MatchEvent,
  type MatchResult,
  type StandingsConfig,
} from "@silkka/shared";
import { nameRankings, rankingStats } from "./rankings.ts";
export type { Scorer } from "./rankings.ts";
import { supabase, type Tables, type Views } from "./supabase.ts";
import { maybe, must } from "./useAsync.ts";

/** Proyección pública de un partido (vista `public_matches`, columnas no nulas). */
export interface PublicMatch {
  id: string;
  competition_id: string;
  playoff_round: number | null;
  playoff_slot: number | null;
  shootout_home: number | null;
  shootout_away: number | null;
  round: number | null;
  stage: string | null;
  home_team_id: string;
  away_team_id: string;
  venue_id: string | null;
  field_number: number | null;
  scheduled_at: string | null;
  status: Tables<"matches">["status"];
  home_score: number | null;
  away_score: number | null;
  is_administrative_result: boolean;
}

const PAGE = 1000;
/** Lee todas las filas paginando (PostgREST limita cada respuesta). */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = must(await page(from, from + PAGE - 1)) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

interface PublicCategory {
  id: string;
  name: string;
  seeds: string[] | null;
  champion: string | null;
  matchIds: Set<string>;
}

export interface PublicCompetition {
  categories: PublicCategory[];
  rules: Tables<"competitions">["rules"];
  id: string;
  name: string;
  season: string;
  qualifiers: number;
  seeds: string[] | null;
  champion: string | null;
}

export interface LeagueBundle {
  org: Views<"public_organizations">;
  league: Tables<"leagues">;
  teams: Tables<"teams">[];
  /** Torneos de la liga, del más reciente al más antiguo. */
  competitions: PublicCompetition[];
  matches: PublicMatch[];
  venues: Map<string, string>;
  config: StandingsConfig;
  events: MatchEvent[];
  players: Map<string, { display_name: string; team_id: string | null }>;
  announcements: Pick<Tables<"announcements">, "id" | "title" | "body" | "published_at">[];
  sponsors: Views<"public_sponsors">[];
}

/** La tabla, las imágenes y el cuadro deben usar la misma selección del portal. */
export function portalSelection(data: LeagueBundle, tournamentId: string | null, categoryId: string | null) {
  const tournament = data.competitions.find((c) => c.id === tournamentId) ?? data.competitions[0] ?? null;
  const category = tournament?.categories.find((c) => c.id === categoryId) ?? tournament?.categories[0];
  const competition = tournament && category ? { ...tournament, seeds: category.seeds, champion: category.champion } : tournament;
  const scoped = category ? { ...data, matches: data.matches.filter((m) => category.matchIds.has(m.id)) } : data;
  return { scoped, competition, category, view: competitionView(scoped, competition?.id ?? null) };
}

/** Tabla de la fase regular (sin liguilla) y goleadores de un torneo. */
export function competitionView(d: LeagueBundle, competitionId: string | null) {
  const matches = competitionId ? d.matches.filter((m) => m.competition_id === competitionId) : d.matches;
  const regular = matches.filter((m) => m.playoff_round == null);
  const playing = new Set(regular.flatMap((m) => [m.home_team_id, m.away_team_id]));
  const standings = computeStandings(
    d.teams.filter((t) => !competitionId || playing.has(t.id)).map((t) => ({ id: t.id, name: t.name, withdrawn: t.status === "withdrawn" })),
    regular.map<MatchResult>((m) => ({ id: m.id, homeTeamId: m.home_team_id, awayTeamId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score, status: m.status })),
    d.config,
  );
  const ids = new Set(matches.map((m) => m.id));
  const tName = new Map(d.teams.map((t) => [t.id, t.name]));
  const stats = rankingStats(d.events.filter((e) => ids.has(e.matchId)), new Set(regular.map((m) => m.id)));
  return { matches, standings, ...nameRankings(stats, (id) => ({
    name: d.players.get(id)?.display_name ?? "Jugador",
    team: tName.get(d.players.get(id)?.team_id ?? "") ?? "",
  })) };
}

export async function loadLeague(orgSlug: string, leagueSlug: string): Promise<LeagueBundle> {
  const org = maybe(await supabase.from("public_organizations").select("*").eq("slug", orgSlug).maybeSingle());
  if (!org) throw new Error("Organización no encontrada o sin ligas públicas");
  const league = maybe(await supabase.from("leagues").select("*").eq("organization_id", org.id as string).eq("slug", leagueSlug).maybeSingle());
  if (!league) throw new Error("Liga no encontrada");

  const [teams, seasons, announcements, sponsors] = await Promise.all([
    supabase.from("teams").select("*").eq("league_id", league.id).order("name"),
    supabase.from("seasons").select("id, name, starts_on, created_at, competitions(id, name, created_at, rules, playoff_seeds, champion_team_id)").eq("league_id", league.id),
    supabase.from("announcements").select("id, title, body, published_at").eq("league_id", league.id).order("published_at", { ascending: false }).limit(5),
    supabase.from("public_sponsors").select("*").eq("league_id", league.id),
  ]);
  type CompetitionRow = { id: string; name: string; created_at: string; rules: PublicCompetition["rules"]; playoff_seeds: string[] | null; champion_team_id: string | null };
  const competitions: PublicCompetition[] = (must(seasons) ?? [])
    .flatMap((s) => (s.competitions as CompetitionRow[]).map((c) => ({ c, s })))
    .sort((a, b) => (b.s.starts_on ?? b.s.created_at).localeCompare(a.s.starts_on ?? a.s.created_at) || b.c.created_at.localeCompare(a.c.created_at))
    .map(({ c, s }) => ({
      id: c.id, name: c.name, season: s.name, rules: c.rules, categories: [], seeds: c.playoff_seeds, champion: c.champion_team_id,
      qualifiers: Number((c.rules as { qualifiers?: number } | null)?.qualifiers ?? 0),
    }));
  const competitionIds = competitions.map((c) => c.id);
  // Solo la proyección pública: sin notas internas ni marcadores pendientes de aprobación.
  const [raw, categories] = competitionIds.length ? await Promise.all([
    readAll((from, to) => supabase.from("public_matches").select("*").in("competition_id", competitionIds)
      .order("scheduled_at").order("id").range(from, to)),
    readAll((from, to) => supabase.from("public_category_results").select("*").in("competition_id", competitionIds)
      .order("category_name").order("category_id").range(from, to)),
  ]) : [[], []];
  for (const competition of competitions) {
    // Una siembra global es el espejo de la categoría única o un cuadro histórico mixto.
    if (competition.seeds) continue;
    competition.categories = categories.filter((c) => c.competition_id === competition.id).map((c) => ({
      id: c.category_id, name: c.category_name, seeds: c.playoff_seeds, champion: c.champion_team_id, matchIds: new Set(c.match_ids),
    }));
    if (!competition.categories.length) continue;
    const assigned = new Set(competition.categories.flatMap((c) => [...c.matchIds]));
    const historical = raw.filter((m) => m.competition_id === competition.id && !assigned.has(m.id));
    if (historical.length) competition.categories.push({
      id: "historico", name: "Sin categoría", seeds: null, champion: null, matchIds: new Set(historical.map((m) => m.id)),
    });
  }
  const matches: PublicMatch[] = raw.map((m) => ({
    id: m.id as string,
    competition_id: m.competition_id as string,
    playoff_round: m.playoff_round,
    playoff_slot: m.playoff_slot,
    shootout_home: m.shootout_home,
    shootout_away: m.shootout_away,
    round: m.round,
    stage: m.stage,
    home_team_id: m.home_team_id as string,
    away_team_id: m.away_team_id as string,
    venue_id: m.venue_id,
    field_number: m.field_number,
    scheduled_at: m.scheduled_at,
    status: m.status as PublicMatch["status"],
    home_score: m.home_score,
    away_score: m.away_score,
    is_administrative_result: Boolean(m.is_administrative_result),
  }));
  const matchIds = matches.filter((m) => m.status === "approved" || m.status === "forfeit").map((m) => m.id);

  // Eventos de goles (públicos) en lotes para no exceder límites de URL.
  const events: MatchEvent[] = [];
  for (let i = 0; i < matchIds.length; i += 100) {
    const rows = await readAll((from, to) =>
      supabase.from("public_match_events").select("id, match_id, type, team_id, player_id, related_player_id").in("match_id", matchIds.slice(i, i + 100)).in("type", ["goal", "penalty_goal", "own_goal"]).order("id").range(from, to),
    );
    for (const r of rows) {
      events.push({ clientEventId: r.id as string, matchId: r.match_id as string, type: r.type as MatchEvent["type"], teamId: r.team_id as string, playerId: r.player_id, relatedPlayerId: r.related_player_id });
    }
  }

  const settings = league.settings as Partial<StandingsConfig> | null;
  const config: StandingsConfig = { ...DEFAULT_STANDINGS_CONFIG, ...(settings ?? {}) };
  const teamList = must(teams);

  // Nombres de los goleadores de cada torneo (solo la vista pública).
  const scorerIds = [...new Set(competitions.flatMap((c) => {
    const groups = c.categories.length ? c.categories.map((group) => group.matchIds)
      : [new Set(matches.filter((m) => m.competition_id === c.id).map((m) => m.id))];
    return groups.flatMap((ids) => {
      const { scorers, assists } = rankingStats(events.filter((e) => ids.has(e.matchId)), ids);
      return [...scorers.map((p) => p.playerId), ...(assists ? [assists.playerId] : [])];
    });
  }))];
  const players = [];
  for (let i = 0; i < scorerIds.length; i += 100) {
    players.push(...must(await supabase.from("public_players").select("id, display_name, team_id").in("id", scorerIds.slice(i, i + 100))));
  }

  const venueIds = [...new Set(matches.map((m) => m.venue_id).filter(Boolean))] as string[];
  const venues = venueIds.length ? must(await supabase.from("public_venues").select("id, name").in("id", venueIds)) : [];

  return {
    org,
    league,
    teams: teamList,
    competitions,
    matches,
    venues: new Map(venues.map((v) => [v.id as string, v.name as string])),
    config,
    events,
    players: new Map(players.map((p) => [p.id as string, { display_name: p.display_name as string, team_id: p.team_id }])),
    announcements: must(announcements),
    sponsors: must(sponsors),
  };
}

export const fmtDate = (iso: string | null, timeZone?: string) =>
  iso ? new Intl.DateTimeFormat("es-MX", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "Por definir";
