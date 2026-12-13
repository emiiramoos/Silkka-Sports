import { Crest } from "./Scoreboard.tsx";
import { Badge, Card, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const preview = import.meta.env.VITE_PREVIEW === "1";

interface Row {
  organization_name: string; league_name: string; competition_id: string; competition_name: string; season_name: string;
  team_name: string; is_current: boolean; goals: number; played?: number; yellow_cards?: number; red_cards?: number;
}

const DEMO: Row[] = [
  { organization_name: "Liga Ficticia", league_name: "Libre Ficticia", competition_id: "a", competition_name: "Apertura Ficticio", season_name: "Temporada ficticia", team_name: "Club Cima Ficticio", is_current: true, goals: 4, played: 6, yellow_cards: 1, red_cards: 0 },
  { organization_name: "Liga Ficticia", league_name: "Veteranos Ficticia", competition_id: "b", competition_name: "Copa Veteranos Ficticia", season_name: "Temporada ficticia", team_name: "Club Olmo Ficticio", is_current: false, goals: 2, played: 3, yellow_cards: 0, red_cards: 0 },
];

/**
 * Historial del jugador con cuenta: goles por torneo (todos). Partidos, tarjetas y
 * promedios solo con Player Plus (la base de datos lo exige en my_player_metrics).
 */
export function MyHistory() {
  const state = useAsync(async (): Promise<{ rows: Row[]; plus: boolean }> => {
    if (preview) return { rows: DEMO, plus: false };
    const metrics = await supabase.rpc("my_player_metrics");
    if (!metrics.error) return { rows: metrics.data ?? [], plus: true };
    if (metrics.error.hint !== "player_plus_required") throw new Error(metrics.error.message);
    return { rows: must(await supabase.rpc("my_player_history")), plus: false };
  }, []);
  if (state.loading) return <Card title="Mi historial"><Skeleton lines={3} /></Card>;
  if (state.error || !state.data) return null;
  const { rows, plus } = state.data;
  if (!rows.length) return null;
  const goals = rows.reduce((sum, row) => sum + row.goals, 0);
  const played = rows.reduce((sum, row) => sum + (row.played ?? 0), 0);
  return <Card title="Mi historial">
    <p className="sk-muted" style={{ marginTop: 0 }}>
      {goals} {goals === 1 ? "gol" : "goles"} en {rows.length} {rows.length === 1 ? "torneo" : "torneos"}
      {plus && played > 0 ? ` · ${played} partidos · ${(goals / played).toFixed(2)} goles por partido` : ""}
    </p>
    <ul className="plain-list history-list" aria-label="Mis goles por torneo">
      {rows.map((row) => <li key={`${row.competition_id}-${row.team_name}`}>
        <Crest team={{ name: row.team_name }} size="sm" />
        <span className="history-list__title">{row.competition_name} <span className="sk-muted">· {row.league_name}</span>
          {row.is_current && <> <Badge tone="success">Actual</Badge></>}</span>
        <span className="history-list__stats">{row.team_name} · <strong>{row.goals} {row.goals === 1 ? "gol" : "goles"}</strong>
          {plus && <> · {row.played} PJ · {row.played ? (row.goals / row.played).toFixed(2) : "–"} por partido · {row.yellow_cards} <abbr title="tarjetas amarillas">TA</abbr> · {row.red_cards} <abbr title="tarjetas rojas">TR</abbr></>}</span>
      </li>)}
    </ul>
    {!plus && <p className="sk-help">Con Player Plus ves también tus partidos jugados, tarjetas y promedio de goles en cada torneo.</p>}
  </Card>;
}
