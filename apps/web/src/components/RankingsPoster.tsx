import { BrandMark } from "@silkka/ui";
import type { StandingRow } from "@silkka/shared";
import type { ReactNode } from "react";
import { Crest, type CrestTeam } from "./Scoreboard.tsx";
import { PlayerAvatar } from "./CredentialCard.tsx";
import type { Scorer } from "../lib/rankings.ts";
import "./rankings.css";

type Props = {
  org: string; title: string; teams: (CrestTeam & { id: string })[]; standings: StandingRow[];
  scorers: Scorer[]; assists?: Scorer; teamAssists: Map<string, number>;
  /** Solo el panel proporciona esta función. El portal nunca recibe rutas de fotos. */
  portrait?: (player: Scorer) => ReactNode;
};

const metals = ["Oro", "Plata", "Bronce"];

export function RankingsPoster({ org, title, teams, standings, scorers, assists, teamAssists, portrait }: Props) {
  const table = standings.filter((r) => !r.withdrawn && r.played > 0);
  const leader = table[0];
  const podium = scorers.filter((s) => s.goals > 0).slice(0, 3);
  const attack = [...table].sort((a, b) => b.goalsFor - a.goalsFor)[0];
  const defense = [...table].sort((a, b) => a.goalsAgainst - b.goalsAgainst)[0];
  const crest = (row: StandingRow) => <Crest team={teams.find((t) => t.id === row.teamId) ?? { name: row.teamName }} size="sm" />;
  if (!leader && !podium.length) return <p className="sk-muted">Los rankings aparecen cuando se aprueba el primer partido.</p>;
  return <article className="rank-poster silkka-watermark" aria-labelledby="rank-title">
    <header className="rank-poster__head">
      <div><p>{org}</p><h2 id="rank-title">Rankings</h2><span>{title}</span></div>
      <span className="rank-trophy" aria-hidden="true" />
    </header>
    {leader && <section className="rank-leader silkka-watermark" aria-label="Líder de la fase regular">
      <div><span className="rank-tag">Líder · Fase regular</span>
        <h3>{crest(leader)}{leader.teamName}</h3></div>
      <dl>{[
        ["Puntos", leader.points], ["Goles", leader.goalsFor], ["Partidos", leader.played],
        ["Asistencias", teamAssists.get(leader.teamId) ?? 0],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>}
    <div className="rank-grid">
      {podium.length > 0 && <section className="rank-block" aria-label="Goleadores">
        <h3>Goleo</h3>
        <ol className="rank-podium">{podium.map((s, i) => <li key={s.playerId} data-metal={i + 1}>
          <div className="rank-portrait">{portrait ? portrait(s) : <PlayerAvatar name={s.name} />}
            <span className="rank-medal" role="img" aria-label={`${metals[i]}, lugar ${i + 1}`} /></div>
          <strong>{s.name}</strong><small>{s.team}</small>
          <b>{s.goals}</b><small>{s.goals === 1 ? "gol" : "goles"}</small>
        </li>)}</ol>
      </section>}
      {leader && <section className="rank-block" aria-label="Top 5 de la tabla">
        <h3>Top 5 <small>Puntos</small></h3>
        <ol className="rank-list">{table.slice(0, 5).map((r, i) => <li key={r.teamId} data-metal={i < 3 ? i + 1 : undefined}>
          <span>{r.position}</span>{crest(r)}<strong>{r.teamName}</strong><b>{r.points}</b>
        </li>)}</ol>
      </section>}
    </div>
    <ul className="rank-records">
      {attack && <li><span>Mejor ofensiva</span><b>{attack.goalsFor} <small>goles</small></b><strong>{attack.teamName}</strong></li>}
      {defense && <li><span>Mejor defensa</span><b>{defense.goalsAgainst} <small>recibidos</small></b><strong>{defense.teamName}</strong></li>}
      {assists && <li><span>Más asistencias</span><b>{assists.assists} <small>asist.</small></b><strong>{assists.name}</strong></li>}
    </ul>
    <footer><BrandMark className="rank-poster__brand" /></footer>
  </article>;
}
