import { useState, type ReactNode } from "react";
import { House, Play, Trophy } from "lucide-react";
import { teamLogoUrl } from "../lib/team-logos.ts";
import "./match-stage.css";

export type CrestTeam = { name: string; short_name?: string | null; primary_color?: string | null; logo_path?: string | null };

export function crestInitials(team: CrestTeam) {
  return (team.short_name || team.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("")).slice(0, 3).toUpperCase();
}

export function Crest({ team, size = "md" }: { team: CrestTeam; size?: "sm" | "md" | "lg" }) {
  const [failed, setFailed] = useState<string>();
  const src = teamLogoUrl(team.logo_path);
  const showImage = src && src !== failed;
  return <span className={`crest crest--${size}${showImage ? " crest--image" : ""}`} aria-hidden="true"
    data-initials={showImage ? undefined : crestInitials(team)}>
    {showImage && <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />}
  </span>;
}

export function TeamLabel({ team }: { team?: CrestTeam | null }) {
  return team && <span className="team-label"><Crest team={team} size="sm" /><span>{team.name}</span></span>;
}

export type BoardStatus = "scheduled" | "in_progress" | "submitted" | "approved" | "suspended" | "cancelled" | "forfeit";

const RIBBON: Record<BoardStatus, string> = {
  scheduled: "Sin hora", in_progress: "En juego", submitted: "Acta", approved: "Fin",
  forfeit: "Fin", suspended: "Susp", cancelled: "Canc",
};

export function matchRibbon(status: BoardStatus, scheduled: string | null, timeZone?: string) {
  return status === "scheduled" && scheduled
    ? new Date(scheduled).toLocaleTimeString("es-MX", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    : RIBBON[status];
}

interface Teams {
  home: CrestTeam; away: CrestTeam; homeScore?: number | null; awayScore?: number | null;
}

function matchup({ home, away, homeScore, awayScore }: Teams) {
  return homeScore != null && awayScore != null
    ? `${home.name} ${homeScore} – ${awayScore} ${away.name}` : `${home.name} vs ${away.name}`;
}

export function Scoreboard({ home, away, homeScore, awayScore, competition, venue, subtitle, status, stateLabel, foot, extra }: Teams & {
  competition: string; venue: string; subtitle: string; status: BoardStatus; stateLabel: string; foot: string; extra?: string;
}) {
  const scored = homeScore != null && awayScore != null;
  return <div className="stadium-board">
    <span className="sk-visually-hidden">{matchup({ home, away, homeScore, awayScore })}</span>
    <div className="stadium-board__head">
      <svg className="stadium-board__notch" viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-1 -1H601V59H469C441 59 444 94 415 94H185C156 94 159 59 131 59H-1Z" />
      </svg>
      <span className="stadium-board__competition">{competition && <Trophy size={13} aria-hidden />}{competition}</span>
      <div className="stadium-board__venue"><strong>{venue}</strong><small>{subtitle}</small></div>
      <span className="stadium-board__status">{stateLabel}</span>
    </div>
    <div className="stadium-board__main" aria-hidden="true">
      <div className="stadium-board__team"><Crest team={home} size="lg" /><strong>{home.name}</strong><small><House size={12} /> Local</small></div>
      <div className="stadium-board__score">
        <span>{scored ? homeScore : "–"}<i>:</i>{scored ? awayScore : "–"}</span>
      </div>
      <div className="stadium-board__team"><Crest team={away} size="lg" /><strong>{away.name}</strong><small>Visitante</small></div>
    </div>
    {extra && <span className="stadium-board__extra">{extra}</span>}
    <div className="stadium-board__foot">
      <svg className="stadium-board__notch" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 41C24 41 17 2 45 2H195C223 2 216 41 240 41Z" />
      </svg>
      <span>{status === "in_progress" && <Play size={12} fill="currentColor" aria-hidden />}{foot}</span>
    </div>
  </div>;
}

export function ScoreRow({ home, away, homeScore, awayScore, side, status, action }: Teams & {
  side: string; status: BoardStatus; action?: ReactNode;
}) {
  const scored = homeScore != null && awayScore != null;
  return <div className={`score-row score-row--${status}`}>
    <span className="sk-visually-hidden">{matchup({ home, away, homeScore, awayScore })}</span>
    <span className="score-row__side">{side}</span>
    <div className="score-row__teams" aria-hidden="true">
      {([home, away] as const).map((team, i) => {
        const goals = i === 0 ? homeScore : awayScore;
        const opponent = i === 0 ? awayScore : homeScore;
        return <div key={i} className={`score-row__team${goals != null && opponent != null && goals < opponent ? " is-loser" : ""}`}>
          <Crest team={team} size="sm" /><span>{team.name}</span><strong>{scored ? goals : "–"}</strong>
        </div>;
      })}
    </div>
    {action}
  </div>;
}
