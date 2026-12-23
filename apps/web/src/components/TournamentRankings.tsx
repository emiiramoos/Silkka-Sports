import { Alert } from "@silkka/ui";
import type { MatchEvent, StandingRow } from "@silkka/shared";
import { readAll } from "../lib/league-data.ts";
import { nameRankings, rankingStats } from "../lib/rankings.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { PlayerAvatar } from "./CredentialCard.tsx";
import { RankingsPoster } from "./RankingsPoster.tsx";
import type { CrestTeam } from "./Scoreboard.tsx";
import { BrandLoader } from "./BrandLoader.tsx";

type Props = {
  org: string; organization: string; competition: string; title: string; standings: StandingRow[];
  teams: (CrestTeam & { id: string })[];
  matches: { id: string; status: string; playoff_round: number | null }[];
};

/** Se monta solo al abrir el ranking privado. Las fotos siguen pasando por Storage. */
export function TournamentRankings({ org, organization, competition, title, standings, teams, matches }: Props) {
  const state = useAsync(async () => {
    const official = matches.filter((m) => m.status === "approved" || m.status === "forfeit");
    const events: MatchEvent[] = [];
    for (let i = 0; i < official.length; i += 100) {
      const rows = await readAll((a, b) => supabase.from("match_events")
        .select("id,match_id,type,team_id,player_id,related_player_id").eq("organization_id", org).eq("voided", false)
        .in("match_id", official.slice(i, i + 100).map((m) => m.id)).in("type", ["goal", "penalty_goal"]).order("id").range(a, b));
      for (const r of rows) events.push({ clientEventId: r.id, matchId: r.match_id, type: r.type,
        teamId: r.team_id, playerId: r.player_id, relatedPlayerId: r.related_player_id });
    }
    const stats = rankingStats(events, new Set(official.filter((m) => m.playoff_round == null).map((m) => m.id)));
    const ids = stats.scorers.slice(0, 3).map((s) => s.playerId);
    if (stats.assists) ids.push(stats.assists.playerId);
    const players = ids.length ? must(await supabase.from("players").select("id,first_name,last_name,sport_name,team_id,photo_path")
      .eq("organization_id", org).in("id", ids)) : [];
    const named = nameRankings(stats, (id) => {
      const p = players.find((item) => item.id === id);
      return { name: p ? p.sport_name || `${p.first_name} ${p.last_name}` : "Jugador", team: teams.find((t) => t.id === p?.team_id)?.name ?? "" };
    });
    return { named, players };
  }, [org, competition, matches, teams]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data || state.loading) return <BrandLoader />;
  const { named, players } = state.data;
  return <RankingsPoster org={organization} title={title} teams={teams} standings={standings} {...named}
    portrait={(s) => <PlayerAvatar path={players.find((p) => p.id === s.playerId)?.photo_path} name={s.name} />} />;
}
