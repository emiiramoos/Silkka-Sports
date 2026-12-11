import type { CSSProperties, ReactNode } from "react";

export type CrestTeam = { name: string; short_name?: string | null; primary_color?: string | null };

export function crestInitials(team: CrestTeam) {
  return (team.short_name || team.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("")).slice(0, 3).toUpperCase();
}

/**
 * Escudo con el color del equipo. Las iniciales se pintan con CSS (`data-initials`) para que no
 * se mezclen con el texto del marcador (lectores de pantalla y búsquedas por texto).
 */
export function Crest({ team, size = "md" }: { team: CrestTeam; size?: "sm" | "md" | "lg" }) {
  return <span className={`crest crest--${size}`} aria-hidden="true" data-initials={crestInitials(team)}
    style={{ "--crest": team.primary_color || "#8f9a93" } as CSSProperties} />;
}

export type BoardStatus = "scheduled" | "in_progress" | "submitted" | "approved" | "suspended" | "cancelled" | "forfeit";

/** Marcador tipo "estadio": sede y jornada arriba, escudos a los lados, marcador o "vs" al centro y estado abajo. */
export function Scoreboard({ home, away, homeScore, awayScore, extra, top, sub, chip, status, tone = "light", children }: {
  home: CrestTeam; away: CrestTeam; homeScore?: number | null; awayScore?: number | null; extra?: string;
  top?: ReactNode; sub?: ReactNode; chip?: ReactNode; status: BoardStatus; tone?: "light" | "dark"; children?: ReactNode;
}) {
  const scored = homeScore != null && awayScore != null;
  return <div className={`board board--${tone} board--${status}`}>
    {(top || sub) && <div className="board__top">{top && <strong>{top}</strong>}{sub && <span>{sub}</span>}</div>}
    <div className="board__main">
      <span className="board__team board__team--home"><Crest team={home} size="lg" /><span className="board__name">{home.name}</span></span>
      {" "}
      <span className="board__score">{scored ? <>{homeScore} – {awayScore}{extra}</> : "vs"}</span>
      {" "}
      <span className="board__team board__team--away"><Crest team={away} size="lg" /><span className="board__name">{away.name}</span></span>
    </div>
    {chip && <div className="board__chip">{chip}</div>}
    {children}
  </div>;
}

/** Fila compacta: estado a la izquierda, escudos apilados y marcador a la derecha. */
export function ScoreRow({ home, away, homeScore, awayScore, side, status }: {
  home: CrestTeam; away: CrestTeam; homeScore?: number | null; awayScore?: number | null; side: ReactNode; status: BoardStatus;
}) {
  const scored = homeScore != null && awayScore != null;
  const winner = scored ? (Number(homeScore) > Number(awayScore) ? "home" : Number(awayScore) > Number(homeScore) ? "away" : null) : null;
  return <div className={`score-row score-row--${status}`}>
    <span className="score-row__side">{side}</span>
    <span className="score-row__teams">
      <span className={`score-row__team${winner === "home" ? " is-winner" : ""}`}><Crest team={home} size="sm" /><span className="score-row__name">{home.name}</span>
        <span className="score-row__goals">{scored ? homeScore : "–"}</span></span>
      {" "}
      <span className={`score-row__team${winner === "away" ? " is-winner" : ""}`}><Crest team={away} size="sm" /><span className="score-row__name">{away.name}</span>
        <span className="score-row__goals">{scored ? awayScore : "–"}</span></span>
    </span>
  </div>;
}
