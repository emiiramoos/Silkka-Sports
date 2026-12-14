import { BrandMark } from "@silkka/ui";
import type { StandingRow } from "@silkka/shared";
import { Crest } from "./Scoreboard.tsx";
import type { LeagueBundle, PublicCompetition, Scorer } from "../lib/league-data.ts";
import "./rankings.css";

/**
 * D-12f · Rankings de la liga en formato póster: pensado para que la gente le tome captura
 * y lo comparta (cada captura lleva la marca Silkka). Solo usa datos públicos del portal.
 */
export function RankingsPoster({ d, competition, standings, scorers }: {
  d: LeagueBundle; competition: PublicCompetition | null; standings: StandingRow[]; scorers: Scorer[];
}) {
  const team = (id: string) => d.teams.find((t) => t.id === id);
  const table = standings.filter((r) => !r.withdrawn && r.played > 0);
  const leader = table[0];
  const top = table.slice(0, 5);
  const podium = scorers.filter((s) => s.goals > 0).slice(0, 3);
  const assists = [...scorers].filter((s) => s.assists > 0).sort((a, b) => b.assists - a.assists)[0];
  const attack = [...table].sort((a, b) => b.goalsFor - a.goalsFor)[0];
  const defense = [...table].sort((a, b) => a.goalsAgainst - b.goalsAgainst)[0];
  if (!leader && !podium.length) return <p className="sk-muted">Los rankings aparecen cuando se aprueba el primer partido.</p>;
  const records = [
    attack && { label: "Mejor ofensiva", value: attack.goalsFor, unit: "goles", who: attack.teamName, id: attack.teamId },
    defense && { label: "Mejor defensa", value: defense.goalsAgainst, unit: "recibidos", who: defense.teamName, id: defense.teamId },
    assists && { label: "Más asistencias", value: assists.assists, unit: "asist.", who: assists.name, id: null },
  ].filter(Boolean) as { label: string; value: number; unit: string; who: string; id: string | null }[];

  return <article className="rank-poster" aria-labelledby="rank-title">
    <header className="rank-poster__head">
      <div>
        <p className="rank-poster__kicker">{d.org.name}</p>
        <h2 id="rank-title" className="rank-poster__title">Rankings</h2>
        <p className="rank-poster__sub">{d.league.name}{competition ? ` · ${competition.name} ${competition.season}` : ""}</p>
      </div>
      <span className="rank-poster__mark" aria-hidden="true" />
    </header>

    {leader && <section className="rank-leader" aria-label="Líder de la tabla">
      <span className="rank-tag">Líder</span>
      <div className="rank-leader__team">
        {team(leader.teamId) && <Crest team={team(leader.teamId)!} size="lg" />}
        <strong>{leader.teamName}</strong>
      </div>
      <div className="rank-leader__pts"><b>{leader.points}</b><span>pts</span></div>
      <p className="rank-leader__line">{leader.won}G · {leader.drawn}E · {leader.lost}P · DG {leader.goalDifference > 0 ? "+" : ""}{leader.goalDifference}</p>
    </section>}

    <div className="rank-grid">
      {top.length > 1 && <section className="rank-block" aria-label="Top 5 de la tabla">
        <h3>Top 5</h3>
        <ol className="rank-list">{top.map((r) => <li key={r.teamId}>
          <span className="rank-pos">{r.position}</span>
          {team(r.teamId) && <Crest team={team(r.teamId)!} size="sm" />}
          <span className="rank-name">{r.teamName}</span>
          <b className="rank-val">{r.points}</b>
        </li>)}</ol>
      </section>}

      {podium.length > 0 && <section className="rank-block" aria-label="Goleadores">
        <h3>Goleo</h3>
        <ol className="rank-podium">{podium.map((s, i) => <li key={s.playerId} className={`rank-podium__item rank-podium__item--${i + 1}`}>
          <span className="rank-podium__goals">{s.goals}</span>
          <span className="rank-podium__name">{s.name}</span>
          <span className="rank-podium__team">{s.team}</span>
          <span className="rank-podium__place">{i + 1}.º</span>
        </li>)}</ol>
      </section>}
    </div>

    {records.length > 0 && <ul className="rank-records">{records.map((r) => <li key={r.label}>
      <span className="rank-tag">{r.label}</span>
      <b>{r.value}<small>{r.unit}</small></b>
      <span className="rank-records__who">{r.id && team(r.id) && <Crest team={team(r.id)!} size="sm" />}{r.who}</span>
    </li>)}</ul>}

    <footer className="rank-poster__foot">
      <span>Estadísticas oficiales</span>
      <BrandMark className="rank-poster__brand" />
    </footer>
  </article>;
}
