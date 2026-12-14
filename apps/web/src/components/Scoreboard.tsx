import { useState, type ReactNode } from "react";
import { MapPin, Trophy } from "lucide-react";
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

interface Teams {
  home: CrestTeam; away: CrestTeam; homeScore?: number | null; awayScore?: number | null;
}

export function Scoreboard({ home, away, homeScore, awayScore, competition, venue, subtitle, status, stateLabel, foot, extra }: Teams & {
  competition: string; venue: string; subtitle: string; status: BoardStatus; stateLabel: string; foot: string; extra?: string;
}) {
  const scored = homeScore != null && awayScore != null;
  return <div className="stadium-board" data-live={status === "in_progress" || undefined}>
    <div className="stadium-board__head">
      <span><Trophy size={14} aria-hidden />{competition}</span>
      <span>{subtitle}</span>
    </div>
    <div className="stadium-board__main">
      <div className="stadium-board__team"><Crest team={home} size="lg" /><strong>{home.name}</strong><small>Local</small></div>
      <div className="stadium-board__middle">
        <strong className="stadium-board__score">{scored ? homeScore : "–"}<i>:</i>{scored ? awayScore : "–"}</strong>
        <span className="stadium-board__status">{stateLabel}</span>
        {extra && <small>{extra}</small>}
      </div>
      <div className="stadium-board__team"><Crest team={away} size="lg" /><strong>{away.name}</strong><small>Visitante</small></div>
    </div>
    <div className="stadium-board__foot">
      {foot !== stateLabel && <span>{foot}</span>}
      <span><MapPin size={12} aria-hidden />{venue}</span>
    </div>
  </div>;
}

/**
 * Partido como tarjeta (D-12): escudo y nombre a cada lado, marcador al centro.
 * El texto de `.score-row__teams` se lee "Local 2 – 1 Visitante" (o "Local vs Visitante").
 * `variant="line"` conserva la fila angosta para las llaves de liguilla.
 */
export function ScoreRow({ home, away, homeScore, awayScore, side, meta, extra, winner, status, variant = "card" }: Teams & {
  side?: ReactNode; meta?: ReactNode; extra?: string; winner?: "home" | "away"; status: BoardStatus; variant?: "card" | "line";
}) {
  const scored = homeScore != null && awayScore != null;
  const score = <strong className={scored ? "score-row__score" : "score-row__vs"}>{scored ? `${homeScore} – ${awayScore}${extra ?? ""}` : "vs"}</strong>;
  if (variant === "line") return <div className={`score-row score-row--line score-row--${status}`}>
    <Crest team={home} size="sm" />
    <div className="score-row__body">
      {side && <div className="score-row__meta">{side}</div>}
      <div className="score-row__teams">
        <span className={winner === "home" ? "is-winner" : undefined}>{home.name}</span>{" "}{score}{" "}
        <span className={winner === "away" ? "is-winner" : undefined}>{away.name}</span>
      </div>
      {meta && <div className="score-row__meta">{meta}</div>}
    </div>
    <Crest team={away} size="sm" />
  </div>;
  return <div className={`score-row score-row--${status}`}>
    {side && <div className="score-row__meta score-row__when">{side}</div>}
    <div className="score-row__teams">
      <span className={`score-row__team${winner === "home" ? " is-winner" : ""}`}><Crest team={home} /><span className="score-row__name">{home.name}</span></span>{" "}
      {score}{" "}
      <span className={`score-row__team${winner === "away" ? " is-winner" : ""}`}><Crest team={away} /><span className="score-row__name">{away.name}</span></span>
    </div>
    {meta && <div className="score-row__meta">{meta}</div>}
  </div>;
}
