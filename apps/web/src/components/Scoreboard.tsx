import { playoffWinner } from "@silkka/shared";
import { LedBoard } from "./site/LedBoard.tsx";
import { ScoreFlip } from "./Stadium.tsx";
import { Avatar } from "./Avatar.tsx";
import type { ReactNode } from "react";
import { MapPin, Trophy } from "lucide-react";
import { teamLogoUrl } from "../lib/team-logos.ts";
import "./match-stage.css";

export type CrestTeam = { name: string; short_name?: string | null; primary_color?: string | null; logo_path?: string | null };

export function Crest({ team, size = "md" }: { team: CrestTeam; size?: "sm" | "md" | "lg" }) {
  return <Avatar name={team.name} short={team.short_name} src={teamLogoUrl(team.logo_path)} className={`crest crest--${size}`} />;
}

export function TeamLabel({ team }: { team?: CrestTeam | null }) {
  return team && <span className="team-label"><Crest team={team} size="sm" /><span>{team.name}</span></span>;
}

export type BoardStatus = "scheduled" | "in_progress" | "submitted" | "approved" | "suspended" | "cancelled" | "forfeit";

interface Teams {
  home: CrestTeam; away: CrestTeam; homeScore?: number | null; awayScore?: number | null;
  shootoutHome?: number | null; shootoutAway?: number | null;
}

function winningSide({ homeScore, awayScore, shootoutHome, shootoutAway }: Omit<Teams, "home" | "away">) {
  return playoffWinner({ homeTeamId: "home", awayTeamId: "away", homeScore: homeScore ?? null, awayScore: awayScore ?? null, shootoutHome, shootoutAway });
}

export function Scoreboard({ home, away, homeScore, awayScore, shootoutHome, shootoutAway, competition, venue, subtitle, status, stateLabel, foot, animateGoal }: Teams & {
  competition: string; venue: string; subtitle: string; status: BoardStatus; stateLabel: string; animateGoal?: boolean; foot: string;
}) {
  const scored = homeScore != null && awayScore != null;
  const winner = winningSide({ homeScore, awayScore, shootoutHome, shootoutAway });
  return <div className="stadium-board match-glass" data-live={status === "in_progress" || undefined}>
    <div className="stadium-board__head">
      <span><Trophy size={14} aria-hidden />{competition}</span>
      <span>{subtitle}</span>
    </div>
    <div className="stadium-board__main">
      <div className="stadium-board__team" data-winner={winner === "home" || undefined}><Crest team={home} size="lg" /><strong>{home.name}</strong><small>Local</small></div>
      <div className="stadium-board__middle">
        <strong className="stadium-board__score">{animateGoal ? <ScoreFlip /> : scored ? homeScore : "–"}<i>:</i>{scored ? awayScore : "–"}</strong>
        <span className="stadium-board__status">{stateLabel}</span>
        {scored && shootoutHome != null && shootoutAway != null && <small>Penales {shootoutHome}-{shootoutAway}</small>}
      </div>
      <div className="stadium-board__team" data-winner={winner === "away" || undefined}><Crest team={away} size="lg" /><strong>{away.name}</strong><small>Visitante</small></div>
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
export function ScoreRow({ home, away, homeScore, awayScore, shootoutHome, shootoutAway, side, meta, status, led, variant = "card" }: Teams & {
  side?: ReactNode; meta?: ReactNode; status: BoardStatus; led?: boolean; variant?: "card" | "line";
}) {
  const scored = homeScore != null && awayScore != null;
  const winner = variant === "line" && status !== "approved" && status !== "forfeit"
    ? null : winningSide({ homeScore, awayScore, shootoutHome, shootoutAway });
  const pens = scored && shootoutHome != null && shootoutAway != null ? ` (${shootoutHome}-${shootoutAway} pen.)` : "";
  const score = scored
    ? <strong className="score-row__score">
        {led ? <LedBoard value={`${homeScore} – ${awayScore}`} /> : <>{homeScore} – {awayScore}</>}
        {variant === "line" && pens && <small>{pens}</small>}
      </strong>
    : <strong className="score-row__vs">vs</strong>;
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
    {(side || pens) && <div className="score-row__meta score-row__when">{side}{pens}</div>}
    <div className="score-row__teams">
      <span className={`score-row__team${winner === "home" ? " is-winner" : ""}`}><Crest team={home} /><span className="score-row__name">{home.name}</span></span>{" "}
      {score}{" "}
      <span className={`score-row__team${winner === "away" ? " is-winner" : ""}`}><Crest team={away} /><span className="score-row__name">{away.name}</span></span>
    </div>
    {meta && <div className="score-row__meta">{meta}</div>}
  </div>;
}
