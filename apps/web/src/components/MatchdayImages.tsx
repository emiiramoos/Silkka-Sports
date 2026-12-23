import { useEffect, useMemo, useState } from "react";
import { Alert, EmptyState, Skeleton } from "@silkka/ui";
import type { LeagueBundle, PublicCompetition } from "../lib/league-data.ts";
import { matchdayRounds, matchdaySummary, type MatchdaySummary } from "../lib/matchday.ts";
import { CARD_LABEL, cardFileName, renderMatchdayCard, type MatchdayCard } from "../lib/matchday-image.ts";
import { supabase } from "../lib/supabase.ts";
import { useAsync } from "../lib/useAsync.ts";
import { BrandLoader } from "./BrandLoader.tsx";

const CARDS: MatchdayCard[] = ["resultados", "tabla", "goleo"];

/** Imágenes de jornada listas para descargar o compartir desde el portal (T-33). */
export function MatchdayImages({ d, competition }: { d: LeagueBundle; competition: PublicCompetition }) {
  const rounds = useMemo(() => matchdayRounds(d.matches.filter((m) => m.competition_id === competition.id)), [d, competition.id]);
  const [picked, setPicked] = useState<number | null>(null);
  const round = picked != null && rounds.includes(picked) ? picked : rounds[0] ?? null;
  const summary = useMemo(() => (round == null ? null : matchdaySummary(d, competition.id, round)), [d, competition.id, round]);

  // Los nombres del goleo acumulado pueden no estar entre los 15 que ya cargó el portal.
  const names = useAsync(async () => {
    const known = new Map([...d.players].map(([id, p]) => [id, p.display_name]));
    const missing = (summary?.scorers ?? []).map((s) => s.playerId).filter((id) => !known.has(id));
    if (missing.length) {
      const { data } = await supabase.from("public_players").select("id, display_name").in("id", missing);
      for (const p of data ?? []) known.set(p.id as string, p.display_name as string);
    }
    return known;
  }, [d, summary]);

  if (round == null || !summary) return <EmptyState title="Aún no hay jornadas jugadas">Las imágenes aparecen solas con el primer resultado aprobado.</EmptyState>;

  return (
    <div className="sk-stack">
      <div className="matchday-head">
        <label className="portal-competition">
          <span className="sk-label">Jornada</span>
          <select className="sk-select" value={round} onChange={(e) => setPicked(Number(e.target.value))}>
            {rounds.map((r) => <option key={r} value={r}>Jornada {r}</option>)}
          </select>
        </label>
        <p className="sk-help" style={{ margin: 0 }}>
          {summary.complete ? "Jornada completa." : "Jornada parcial: faltan resultados por aprobar."} Tabla y goleo hasta la jornada {round}. Descárgalas o compártelas en tus redes.
        </p>
      </div>
      {names.loading || !names.data ? <BrandLoader /> : (
        <div className="matchday-grid">
          {CARDS.map((kind) => <MatchdayFigure key={kind} kind={kind} d={d} competition={competition} summary={summary} names={names.data!} />)}
        </div>
      )}
    </div>
  );
}

function describe(kind: MatchdayCard, s: MatchdaySummary, names: Map<string, string>): string {
  if (kind === "resultados") {
    return `Resultados de la jornada ${s.round}: ${s.results.map((r) => r.homeScore != null && (r.state === "final" || r.state === "forfeit") ? `${r.home} ${r.homeScore}-${r.awayScore} ${r.away}` : `${r.home} contra ${r.away}, ${r.state === "cancelled" ? "cancelado" : r.state === "suspended" ? "suspendido" : "pendiente"}`).join("; ")}.`;
  }
  if (kind === "tabla") return `Tabla general tras la jornada ${s.round}: ${s.standings.slice(0, 5).map((r) => `${r.position}. ${r.teamName}, ${r.points} puntos`).join("; ")}.`;
  return s.scorers.length
    ? `Goleo individual tras la jornada ${s.round}: ${s.scorers.slice(0, 5).map((p) => `${names.get(p.playerId) ?? "Jugador"} (${p.team}), ${p.goals}`).join("; ")}.`
    : `Goleo individual tras la jornada ${s.round}: sin goles registrados.`;
}

function MatchdayFigure({ kind, d, competition, summary, names }: { kind: MatchdayCard; d: LeagueBundle; competition: PublicCompetition; summary: MatchdaySummary; names: Map<string, string> }) {
  const [image, setImage] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = cardFileName(kind, d.league.name, summary.round);

  useEffect(() => {
    let url = "";
    let live = true;
    setImage(null);
    renderMatchdayCard(kind, summary, {
      league: d.league.name, organization: d.org.name, competition: `${competition.name} · ${competition.season}`,
      primary: d.org.primary_color, accent: d.org.secondary_color, names,
    }).then((blob) => {
      if (!live) return;
      url = URL.createObjectURL(blob);
      setImage({ url, blob });
    }, (e: Error) => live && setError(e.message));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [kind, summary, d, competition, names]);

  async function share() {
    if (!image) return;
    const f = new File([image.blob], file, { type: "image/png" });
    if (navigator.canShare?.({ files: [f] })) {
      await navigator.share({ files: [f], title: `${d.league.name} · Jornada ${summary.round}` }).catch(() => undefined);
    }
  }
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

  return (
    <figure className="sk-card matchday-card">
      <figcaption className="matchday-card__title">{CARD_LABEL[kind]}</figcaption>
      {error ? <Alert tone="danger">{error}</Alert> : image
        ? <img src={image.url} alt={describe(kind, summary, names)} width={1080} height={1350} />
        : <div className="matchday-card__placeholder"><Skeleton lines={4} /></div>}
      <div className="sk-row">
        <a className={`sk-btn sk-btn--primary${image ? "" : " is-disabled"}`} href={image?.url} download={file} aria-disabled={!image}>Descargar</a>
        {canShareFiles && <button type="button" className="sk-btn sk-btn--ghost" onClick={share} disabled={!image}>Compartir</button>}
      </div>
    </figure>
  );
}
