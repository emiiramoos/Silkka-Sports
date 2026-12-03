/**
 * Carga de datos de una liga (portal público y panel). Las clasificaciones y
 * goleadores se calculan con el motor compartido (@silkka/shared) sobre datos
 * reales de la BD; así la lógica es idéntica en servidor (futuro) y cliente.
 */
import {
  DEFAULT_STANDINGS_CONFIG,
  computeStandings,
  topScorers,
  type MatchEvent,
  type MatchResult,
  type StandingsConfig,
} from "@silkka/shared";
import { supabase, type Tables, type Views } from "./supabase.ts";
import { maybe, must } from "./useAsync.ts";

export interface LeagueBundle {
  org: Views<"public_organizations">;
  league: Tables<"leagues">;
  teams: Tables<"teams">[];
  matches: Tables<"matches">[];
  venues: Map<string, string>;
  standings: ReturnType<typeof computeStandings>;
  scorers: { playerId: string; name: string; team: string; goals: number; assists: number }[];
  announcements: Tables<"announcements">[];
  sponsors: Views<"public_sponsors">[];
}

export async function loadLeague(orgSlug: string, leagueSlug: string): Promise<LeagueBundle> {
  const org = maybe(await supabase.from("public_organizations").select("*").eq("slug", orgSlug).maybeSingle());
  if (!org) throw new Error("Organización no encontrada o sin ligas públicas");
  const league = maybe(await supabase.from("leagues").select("*").eq("organization_id", org.id as string).eq("slug", leagueSlug).maybeSingle());
  if (!league) throw new Error("Liga no encontrada");

  const [teams, seasons, announcements, sponsors] = await Promise.all([
    supabase.from("teams").select("*").eq("league_id", league.id).order("name"),
    supabase.from("seasons").select("id, competitions(id)").eq("league_id", league.id),
    supabase.from("announcements").select("*").eq("league_id", league.id).order("published_at", { ascending: false }).limit(5),
    supabase.from("public_sponsors").select("*").eq("league_id", league.id),
  ]);
  const competitionIds = (must(seasons) ?? []).flatMap((s) => (s.competitions as { id: string }[]).map((c) => c.id));
  const matches = competitionIds.length
    ? must(await supabase.from("matches").select("*").in("competition_id", competitionIds).order("scheduled_at").limit(1000))
    : [];
  const matchIds = matches.filter((m) => m.status === "approved").map((m) => m.id);

  // Eventos de goles (públicos) en lotes para no exceder límites de URL.
  const events: MatchEvent[] = [];
  for (let i = 0; i < matchIds.length; i += 100) {
    const rows = must(
      await supabase.from("match_events").select("client_event_id, match_id, type, team_id, player_id, related_player_id").in("match_id", matchIds.slice(i, i + 100)).in("type", ["goal", "penalty_goal", "own_goal"]),
    );
    for (const r of rows) {
      events.push({ clientEventId: r.client_event_id, matchId: r.match_id, type: r.type, teamId: r.team_id, playerId: r.player_id, relatedPlayerId: r.related_player_id });
    }
  }

  const settings = league.settings as Partial<StandingsConfig> | null;
  const cfg: StandingsConfig = { ...DEFAULT_STANDINGS_CONFIG, ...(settings ?? {}) };
  const teamList = must(teams);
  const standings = computeStandings(
    teamList.map((t) => ({ id: t.id, name: t.name, withdrawn: t.status === "withdrawn" })),
    matches.map<MatchResult>((m) => ({ id: m.id, homeTeamId: m.home_team_id, awayTeamId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score, status: m.status })),
    cfg,
  );

  const top = topScorers(events, 15);
  const players = top.length
    ? must(await supabase.from("public_players").select("id, display_name, team_id").in("id", top.map((t) => t.playerId)))
    : [];
  const pName = new Map(players.map((p) => [p.id as string, p]));
  const tName = new Map(teamList.map((t) => [t.id, t.name]));

  const venueIds = [...new Set(matches.map((m) => m.venue_id).filter(Boolean))] as string[];
  const venues = venueIds.length ? must(await supabase.from("venues").select("id, name").in("id", venueIds)) : [];

  return {
    org,
    league,
    teams: teamList,
    matches,
    venues: new Map(venues.map((v) => [v.id, v.name])),
    standings,
    scorers: top.map((t) => ({
      playerId: t.playerId,
      name: pName.get(t.playerId)?.display_name ?? "Jugador",
      team: tName.get(pName.get(t.playerId)?.team_id ?? "") ?? "",
      goals: t.goals,
      assists: t.assists,
    })),
    announcements: must(announcements),
    sponsors: must(sponsors),
  };
}

export const fmtDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "Por definir";
