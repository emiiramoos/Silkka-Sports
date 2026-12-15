import { Link } from "react-router";
import {
  ArrowRight, CalendarDays, Check, ClipboardCheck, Shield, Trophy, type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@silkka/ui";
import { Crest, ScoreRow, type CrestTeam, type BoardStatus } from "./Scoreboard.tsx";
import { fmtDate, readAll } from "../lib/league-data.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

type TeamRef = CrestTeam | null;
type Competition = { id: string; name: string; season: string; phase: string };

const nowIso = () => new Date().toISOString();
const MATCH_COLUMNS = "id, round, playoff_round, status, scheduled_at, field_number, home_score, away_score, shootout_home, shootout_away, venue:venues!matches_organization_id_venue_id_fkey(name), home:teams!matches_organization_id_home_team_id_fkey(name, short_name, primary_color, logo_path), away:teams!matches_organization_id_away_team_id_fkey(name, short_name, primary_color, logo_path)";
export const BOARD = [
  { key: "upcoming", label: "Programados", statuses: ["scheduled"] },
  { key: "played", label: "Terminados", statuses: ["approved", "forfeit"] },
] as const satisfies readonly { key: string; label: string; statuses: readonly BoardStatus[] }[];
type BoardKey = (typeof BOARD)[number]["key"];
type BoardMatch = { id: string; round: number | null; playoff_round: number | null; status: BoardStatus; scheduled_at: string | null; field_number: number | null;
  home_score: number | null; away_score: number | null; shootout_home?: number | null; shootout_away?: number | null; venue: string | null; home: TeamRef; away: TeamRef };
export function useOrgOverview(orgId: string, competition: (Competition & { league?: string }) | undefined, credentials: boolean, ready: boolean) {
  return useAsync(async () => {
    if (!ready) return null;
    if (import.meta.env.VITE_PREVIEW === "1") return (await import("../preview/matches.ts")).demoOverview();
    const [teams, upcoming, matches, rounds, active] = await Promise.all([
      supabase.from("teams").select("id, name, short_name, primary_color, logo_path").eq("organization_id", orgId).eq("status", "active").order("name").limit(4),
      Promise.all(BOARD.map((b) => {
        const q = supabase.from("matches").select(MATCH_COLUMNS).eq("organization_id", orgId).in("status", b.statuses);
        return (b.key === "upcoming" ? q.gte("scheduled_at", nowIso()).order("scheduled_at") : q.order("scheduled_at", { ascending: false })).limit(3);
      })),
      supabase.from("matches").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      competition ? readAll((a, b) => supabase.from("matches").select("round, status").eq("organization_id", orgId)
        .eq("competition_id", competition.id).is("playoff_round", null).order("id").range(a, b)) : [],
      credentials ? supabase.from("player_credentials").select("id", { count: "exact", head: true }).eq("organization_id", orgId).gt("expires_at", nowIso()) : Promise.resolve(null),
    ]);
    const done = (status: string) => ["approved", "forfeit", "cancelled"].includes(status);
    const total = Math.max(0, ...rounds.map((m) => m.round ?? 0));
    const open = rounds.filter((m) => !done(m.status)).map((m) => m.round ?? 0);
    return {
      teams: must(teams),
      board: Object.fromEntries(BOARD.map((b, i) => [b.key, {
        rows: must(upcoming[i]!).map((m) => ({ ...m, home: m.home as TeamRef, away: m.away as TeamRef, venue: (m.venue as { name: string } | null)?.name ?? null })),
      }])) as Record<BoardKey, { rows: BoardMatch[] }>,
      matches: matches.count ?? 0,
      progress: rounds.length ? { total, current: open.length ? Math.min(...open) : total, done: rounds.filter((m) => done(m.status)).length, matches: rounds.length } : null,
      credentials: active?.count ?? null,
    };
  }, [orgId, competition?.id, credentials, ready]);
}

export type OrgOverviewData = NonNullable<ReturnType<typeof useOrgOverview>["data"]>;


export function StatPills({ items }: { items: { icon: LucideIcon; value: number | null; label: string; badge?: string; tone?: string; hint?: string }[] }) {
  return <ul className="stat-pills" aria-label="Resumen de la organización">
    {items.map(({ icon: Icon, value, label, badge, tone, hint }) => <li key={label} className="stat-pill">
      <span className="stat-pill__icon"><Icon size={22} aria-hidden /></span>
      <span className="stat-pill__text"><strong>{value == null ? "—" : value.toLocaleString("es-MX")}</strong><span>{label}</span>
        {hint && <small className="stat-pill__hint">{hint}</small>}</span>
      {badge && <span className={`stat-pill__badge${tone ? ` is-${tone}` : ""}`}>{badge}</span>}
    </li>)}
  </ul>;
}

function CardHead({ icon: Icon, title, sub, action, id }: { icon: LucideIcon; title: string; sub?: string; action?: { to: string; label: string }; id: string }) {
  return <div className="bento__head">
    <span className="bento__icon"><Icon size={20} aria-hidden /></span>
    <span className="bento__titles"><h2 id={id}>{title}</h2>{sub && <span>{sub}</span>}</span>
    {action && <Link className="bento__more" to={action.to}>{action.label}<ArrowRight size={14} aria-hidden /></Link>}
  </div>;
}

export function LeagueOverviewCard({ competition, data, league }: { competition?: Competition; data: OrgOverviewData | null; league?: string }) {
  const p = data?.progress;
  const pct = p ? Math.round(p.done / Math.max(1, p.matches) * 100) : 0;
  return <section className="bento bento--overview silkka-watermark" aria-labelledby="bento-overview">
    <div className="bento__overview-text">
      <h2 id="bento-overview">Resumen de la liga</h2>
      {competition ? <>
        <span className="bento__sub">{[competition.name, league, competition.season].filter(Boolean).join(" · ")}</span>
        <span className="status-pill"><span aria-hidden className="status-pill__dot" />{competition.phase === "Liguilla" ? "Liguilla en curso" : "En curso"}</span>
        {p && <>
          <span className="bento__week">Jornada {p.current} de {p.total}</span>
          <span className="thin-progress" role="progressbar" aria-label="Avance del torneo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct} % de partidos jugados`}>
            <span className="thin-progress__track"><span style={{ width: `${pct}%` }} /></span><strong>{pct}%</strong>
          </span>
        </>}
      </> : <span className="bento__sub">Aún no hay torneos en curso.</span>}
    </div>

  </section>;
}

export function TeamsCard({ data, total, to }: { data: OrgOverviewData | null; total: number; to: string }) {
  return <section className="bento" aria-labelledby="bento-teams">
    <CardHead id="bento-teams" icon={Shield} title="Equipos" sub={`${total.toLocaleString("es-MX")} equipos registrados`} action={{ to, label: "Ver equipos" }} />
    {!data ? <Skeleton lines={2} /> : data.teams.length ? <ul className="team-tiles">{data.teams.map((t) => <li key={t.id}>
      <Crest team={t} /><span>{t.name}</span>
    </li>)}</ul> : <p className="sk-muted">Aún no hay equipos.</p>}
  </section>;
}

function fixtureMeta(m: BoardMatch) {
  return m.venue ? `${m.venue}${m.field_number ? ` · Cancha ${m.field_number}` : ""}` : "Sede por definir";
}

/** D-12: cada partido en su tarjeta; los próximos y los resultados viven en tarjetas separadas. */
export function UpcomingCard({ data, to, timezone }: { data: OrgOverviewData | null; to: string; timezone?: string }) {
  return <section className="bento bento--fixtures" aria-labelledby="bento-upcoming">
    <div className="bento__head">
      <span className="bento__icon"><CalendarDays size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-upcoming">Próximos partidos</h2></span>
      <Link className="bento__more" to={to}>Ver calendario<ArrowRight size={14} aria-hidden /></Link>
    </div>
    {!data ? <Skeleton lines={3} /> : data.board.upcoming.rows.length ? <ul className="fixture-list">{data.board.upcoming.rows.slice(0, 3).map((m) => <li key={m.id} className="fixture match-glass">
      <ScoreRow home={m.home ?? { name: "Local" }} away={m.away ?? { name: "Visitante" }} status={m.status}
        side={fmtDate(m.scheduled_at, timezone)} meta={fixtureMeta(m)} />
    </li>)}</ul> : <p className="sk-muted">No hay partidos programados.</p>}
  </section>;
}

export function ResultsCard({ data, to, timezone }: { data: OrgOverviewData | null; to: string; timezone?: string }) {
  return <section className="bento bento--fixtures" aria-labelledby="bento-results">
    <div className="bento__head">
      <span className="bento__icon"><Trophy size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-results">Resultados</h2></span>
      <Link className="bento__more" to={to}>Ver todos<ArrowRight size={14} aria-hidden /></Link>
    </div>
    {!data ? <Skeleton lines={3} /> : data.board.played.rows.length ? <ul className="fixture-list">{data.board.played.rows.slice(0, 3).map((m) => <li key={m.id}>
      <Link className="fixture match-glass" to={`/partido/${m.id}/resumen`} state={{ homeLogo: (m.home as TeamRef)?.logo_path, awayLogo: (m.away as TeamRef)?.logo_path }}
        aria-label={`Ver resumen de ${m.home?.name ?? "Local"} ${m.home_score} – ${m.away_score} ${m.away?.name ?? "Visitante"}`}>
        <ScoreRow home={m.home ?? { name: "Local" }} away={m.away ?? { name: "Visitante" }} status={m.status}
          homeScore={m.home_score} awayScore={m.away_score} side={fmtDate(m.scheduled_at, timezone)} meta={fixtureMeta(m)}
          shootoutHome={m.shootout_home} shootoutAway={m.shootout_away} />
        <span className="fixture__cta" aria-hidden>Ver resumen →</span>
      </Link>
    </li>)}</ul> : <p className="sk-muted">Todavía no hay resultados aprobados.</p>}
  </section>;
}

export function TasksCard({ tasks }: { tasks: { label: string; count: number; to: string }[] }) {
  const open = tasks.filter((t) => t.count > 0).length;
  return <section className="bento" aria-labelledby="bento-tasks">
    <div className="bento__head">
      <span className="bento__icon"><ClipboardCheck size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-tasks">Pendientes</h2><span>{open ? `${open} por atender` : "Todo al día"}</span></span>
    </div>
    <ul className="task-list">{tasks.map((t) => <li key={t.label} className={t.count ? undefined : "is-done"}>
      <Link to={t.to} aria-label={`${t.label}: ${t.count ? `${t.count} pendientes` : "al día"}`}>
        <span className="task-list__box" aria-hidden>{!t.count && <Check size={13} strokeWidth={3} />}</span>
        <span className="task-list__label">{t.label}{t.count > 0 && ` (${t.count})`}</span>
        <ArrowRight size={15} aria-hidden />
      </Link>
    </li>)}</ul>
  </section>;
}
