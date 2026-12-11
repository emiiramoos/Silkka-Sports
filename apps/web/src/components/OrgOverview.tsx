import { Link } from "react-router";
import {
  ArrowRight, CalendarDays, CalendarPlus, Check, ClipboardCheck, IdCard, MapPin, Shield, ShieldPlus, Trophy, UserPlus, UserRound, Users, Zap,
  type LucideIcon,
} from "lucide-react";
import { Badge, BrandMark, Skeleton } from "@silkka/ui";
import { CredentialQr, PlayerPhoto } from "./CredentialCard.tsx";
import { Crest, Scoreboard, type BoardStatus } from "./Scoreboard.tsx";
import { credentialDate } from "../lib/credentials.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const POSITION_LABEL: Record<string, string> = { POR: "Portero", DEF: "Defensa", MED: "Medio", DEL: "Delantero" };
type TeamRef = { name: string; short_name: string | null; primary_color: string | null } | null;
type CredentialPlayer = { id: string; first_name: string; last_name: string; jersey_number: number | null; position: string | null; photo_path: string | null; credential_token: string; team: { name: string } | null };
type Competition = { id: string; name: string; season: string; phase: string };

const nowIso = () => new Date().toISOString();
const MATCH_COLUMNS = "id, round, playoff_round, status, scheduled_at, field_number, home_score, away_score, venue:venues!matches_organization_id_venue_id_fkey(name), home:teams!matches_organization_id_home_team_id_fkey(name, short_name, primary_color), away:teams!matches_organization_id_away_team_id_fkey(name, short_name, primary_color)";
export const BOARD = [
  { key: "upcoming", label: "Programados", statuses: ["scheduled"] },
  { key: "live", label: "En juego", statuses: ["in_progress"] },
  { key: "review", label: "Por aprobar", statuses: ["submitted"] },
  { key: "played", label: "Terminados", statuses: ["approved", "forfeit"] },
] as const satisfies readonly { key: string; label: string; statuses: readonly BoardStatus[] }[];
type BoardKey = (typeof BOARD)[number]["key"];
type BoardMatch = { id: string; round: number | null; playoff_round: number | null; status: BoardStatus; scheduled_at: string | null; field_number: number | null;
  home_score: number | null; away_score: number | null; venue: string | null; home: TeamRef; away: TeamRef };
const fullName = (p: { first_name: string; last_name: string }) => `${p.first_name} ${p.last_name}`.trim();
/** Identificador visible de la credencial: derivado del id único del jugador. */
export const playerCode = (id: string) => `ID ${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

export function useOrgOverview(orgId: string, competition: (Competition & { league?: string }) | undefined, credentials: boolean, ready: boolean) {
  return useAsync(async () => {
    if (import.meta.env.VITE_PREVIEW === "1" || !ready) return null;
    const [teams, upcoming, matches, players, progress, active, latest] = await Promise.all([
      supabase.from("teams").select("id, name, short_name, primary_color").eq("organization_id", orgId).eq("status", "active").order("name").limit(4),
      Promise.all(BOARD.map((b) => {
        const q = supabase.from("matches").select(MATCH_COLUMNS, { count: "exact" }).eq("organization_id", orgId).in("status", b.statuses);
        return (b.key === "upcoming" ? q.gte("scheduled_at", nowIso()).order("scheduled_at") : q.order("scheduled_at", { ascending: b.key !== "played" })).limit(8);
      })),
      supabase.from("matches").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("players").select("id, first_name, last_name, jersey_number, position, photo_path, credential_token, team:teams!players_organization_id_team_id_fkey(name)")
        .eq("organization_id", orgId).eq("status", "active").order("created_at", { ascending: false }).limit(3),
      competition ? supabase.from("matches").select("round, status").eq("competition_id", competition.id).is("playoff_round", null) : Promise.resolve(null),
      credentials ? supabase.from("player_credentials").select("id", { count: "exact", head: true }).eq("organization_id", orgId).gt("expires_at", nowIso()) : Promise.resolve(null),
      credentials ? supabase.from("player_credentials")
        .select("expires_at, player:players!player_credentials_organization_id_player_id_fkey(id, first_name, last_name, jersey_number, position, photo_path, credential_token, team:teams!players_organization_id_team_id_fkey(name))")
        .eq("organization_id", orgId).gt("expires_at", nowIso()).order("activated_at", { ascending: false }).limit(1) : Promise.resolve(null),
    ]);
    const rounds = (progress ? must(progress) : []) as { round: number | null; status: string }[];
    const done = (status: string) => ["approved", "forfeit", "cancelled"].includes(status);
    const total = Math.max(0, ...rounds.map((m) => m.round ?? 0));
    const open = rounds.filter((m) => !done(m.status)).map((m) => m.round ?? 0);
    const credential = latest ? (must(latest)[0] ?? null) : null;
    return {
      teams: must(teams),
      board: Object.fromEntries(BOARD.map((b, i) => [b.key, {
        count: upcoming[i]!.count ?? 0,
        rows: must(upcoming[i]!).map((m) => ({ ...m, home: m.home as TeamRef, away: m.away as TeamRef, venue: (m.venue as { name: string } | null)?.name ?? null })),
      }])) as Record<BoardKey, { count: number; rows: BoardMatch[] }>,
      matches: matches.count ?? 0,
      players: must(players).map((p) => ({ ...p, team: (p.team as { name: string } | null)?.name ?? null })),
      progress: rounds.length ? { total, current: open.length ? Math.min(...open) : total, done: rounds.filter((m) => done(m.status)).length, matches: rounds.length } : null,
      credentials: active?.count ?? null,
      credential: credential && credential.player ? {
        expires: credential.expires_at as string | null,
        player: credential.player as unknown as CredentialPlayer,
      } : credentials && must(players)[0] ? { expires: null, player: must(players)[0] as unknown as CredentialPlayer } : null,
    };
  }, [orgId, competition?.id, credentials, ready]);
}

export type OrgOverviewData = NonNullable<ReturnType<typeof useOrgOverview>["data"]>;

/** Escudo con el color del equipo y sus iniciales (no se inventan logotipos). */
export function TeamCrest({ team, size = 40 }: { team: TeamRef; size?: number }) {
  const name = team?.name ?? "Por definir";
  const label = (team?.short_name || name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("")).slice(0, 3).toUpperCase();
  return <svg className="team-crest" width={size} height={size * 1.12} viewBox="0 0 40 45" aria-hidden="true">
    <path d="M20 1.5 37 7v15.5C37 33 29.6 40.4 20 43.5 10.4 40.4 3 33 3 22.5V7z" fill={team?.primary_color ?? "#9aa59e"} />
    <path d="M20 1.5 37 7v15.5C37 33 29.6 40.4 20 43.5z" fill="#000" opacity=".12" />
    <path d="M20 4.6 34 9.2v13.1c0 8.6-5.9 14.8-14 17.8-8.1-3-14-9.2-14-17.8V9.2z" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.2" />
    <text x="20" y="27" textAnchor="middle" fontSize={label.length > 2 ? 10 : 12} fontWeight="800" fill="#fff" fontFamily="var(--sk-font-data)">{label}</text>
  </svg>;
}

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

function Initials({ name, label }: { name: string; label?: string }) {
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span className="initials-avatar" role="img" aria-label={label ?? `Sin foto de ${name}`}><span aria-hidden>{text}</span></span>;
}

function TrophyArt() {
  return <svg className="trophy-art" viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <linearGradient id="tr-cup" x1="0" x2="1"><stop offset="0" stopColor="#8d968f" /><stop offset=".35" stopColor="#f4f6f3" /><stop offset=".55" stopColor="#c9cfca" /><stop offset="1" stopColor="#7c857e" /></linearGradient>
      <linearGradient id="tr-swoosh" x1="0" x2="1" y1="1" y2="0"><stop offset="0" stopColor="#8bfb1b" stopOpacity="0" /><stop offset=".5" stopColor="#8bfb1b" stopOpacity=".85" /><stop offset="1" stopColor="#d9ffb0" stopOpacity=".2" /></linearGradient>
    </defs>
    <path d="M-10 170C60 150 120 110 210 20v40C140 120 80 165 0 200z" fill="url(#tr-swoosh)" />
    <path d="M30 196C90 170 150 130 210 70" stroke="#8bfb1b" strokeWidth="5" fill="none" opacity=".7" />
    <path d="M58 46c-26 0-30 40 8 52M142 46c26 0 30 40-8 52" stroke="url(#tr-cup)" strokeWidth="9" fill="none" strokeLinecap="round" />
    <path d="M56 30h88v28c0 34-20 56-44 56S56 92 56 58z" fill="url(#tr-cup)" />
    <path d="M90 112h20l4 26H86z" fill="url(#tr-cup)" />
    <rect x="70" y="138" width="60" height="12" rx="3" fill="url(#tr-cup)" />
    <rect x="62" y="150" width="76" height="20" rx="4" fill="#3d4440" />
    <path d="M100 52l7 12h-14z" fill="#3d4440" opacity=".55" />
  </svg>;
}

export function LeagueOverviewCard({ competition, data, league }: { competition?: Competition; data: OrgOverviewData | null; league?: string }) {
  const p = data?.progress;
  const pct = p ? Math.round(p.done / Math.max(1, p.matches) * 100) : 0;
  return <section className="bento bento--overview" aria-labelledby="bento-overview">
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
    <TrophyArt />
  </section>;
}

export function TeamsCard({ data, total, to }: { data: OrgOverviewData | null; total: number; to: string }) {
  return <section className="bento" aria-labelledby="bento-teams">
    <CardHead id="bento-teams" icon={Shield} title="Equipos" sub={`${total.toLocaleString("es-MX")} equipos registrados`} action={{ to, label: "Ver equipos" }} />
    {!data ? <Skeleton lines={2} /> : data.teams.length ? <ul className="team-tiles">{data.teams.map((t) => <li key={t.id}>
      <TeamCrest team={t} size={44} /><span>{t.name}</span>
    </li>)}</ul> : <p className="sk-muted">Aún no hay equipos.</p>}
  </section>;
}

export function UpcomingCard({ data, to, timezone }: { data: OrgOverviewData | null; to: string; timezone?: string }) {
  const opts = timezone ? { timeZone: timezone } : {};
  return <section className="bento bento--wide" aria-labelledby="bento-upcoming">
    <div className="bento__head">
      <span className="bento__icon"><CalendarDays size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-upcoming">Próximos partidos</h2></span>
      <Link className="bento__more" to={to}>Ver calendario<ArrowRight size={14} aria-hidden /></Link>
    </div>
    {!data ? <Skeleton lines={3} /> : data.board.upcoming.rows.length ? <ul className="upcoming">{data.board.upcoming.rows.slice(0, 3).map((m, i) => {
      const date = m.scheduled_at ? new Date(m.scheduled_at) : null;
      return <li key={m.id} className={i === 0 ? "is-next" : undefined}>
        <span className="upcoming__date">{date ? <><span>{date.toLocaleDateString("es-MX", { weekday: "short", ...opts }).replace(".", "")}</span>
          <strong>{date.toLocaleDateString("es-MX", { day: "numeric", month: "short", ...opts }).replace(".", "")}</strong></> : "Por definir"}</span>
        <span className="upcoming__team"><TeamCrest team={m.home} size={24} /><span>{m.home?.name ?? "Local"}</span></span>
        <span className="upcoming__vs" aria-label="contra">VS</span>
        <span className="upcoming__team"><TeamCrest team={m.away} size={24} /><span>{m.away?.name ?? "Visitante"}</span></span>
        <span className="upcoming__when"><strong>{date ? date.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", ...opts }) : "—"}</strong>
          <span><MapPin size={12} aria-hidden />{m.venue ? `${m.venue}${m.field_number ? ` · C${m.field_number}` : ""}` : "Sede por definir"}</span></span>
      </li>;
    })}</ul> : <p className="sk-muted">No hay partidos programados.</p>}
  </section>;
}

export function PlayersCard({ data, total, to }: { data: OrgOverviewData | null; total: number; to?: string }) {
  return <section className="bento" aria-labelledby="bento-players">
    <div className="bento__head">
      <span className="bento__icon"><Users size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-players">Jugadores</h2><span>{total.toLocaleString("es-MX")} jugadores registrados</span></span>
      {to && <Link className="bento__more" to={to}>Ver plantillas<ArrowRight size={14} aria-hidden /></Link>}
    </div>
    {!data ? <Skeleton lines={2} /> : data.players.length ? <ul className="player-tiles">{data.players.map((p) => <li key={p.id}>
      <span className="player-tiles__photo">{p.photo_path ? <PlayerPhoto path={p.photo_path} name={fullName(p)} /> : <Initials name={fullName(p)} />}</span>
      <strong>{fullName(p)}</strong>
      <span>{[p.jersey_number != null && `#${p.jersey_number}`, p.position && (POSITION_LABEL[p.position] ?? p.position)].filter(Boolean).join(" · ") || p.team || "Sin equipo"}</span>
    </li>)}</ul> : <p className="sk-muted">Aún no hay jugadores.</p>}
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

export function QuickActions({ actions }: { actions: { to: string; label: string; icon: LucideIcon }[] }) {
  if (!actions.length) return null;
  return <section className="bento" aria-labelledby="bento-quick">
    <div className="bento__head">
      <span className="bento__icon"><Zap size={20} aria-hidden /></span>
      <span className="bento__titles"><h2 id="bento-quick">Acciones rápidas</h2></span>
    </div>
    <ul className="quick-actions">{actions.map(({ to, label, icon: Icon }, i) => <li key={label}>
      <Link to={to} className={i === 0 ? "is-primary" : undefined}><Icon size={24} aria-hidden /><span>{label}</span></Link>
    </li>)}</ul>
  </section>;
}

export const QUICK_ICONS = { player: UserPlus, team: ShieldPlus, match: CalendarPlus, credential: IdCard, trophy: Trophy };

/** Vista de la credencial activada más reciente: cara clara con logo, foto, nombre, ID y QR real. */
export function CredentialPreview({ data, orgName, to }: { data: OrgOverviewData | null; orgName: string; to: string }) {
  const c = data?.credential;
  return <aside className="cred-panel" aria-labelledby="cred-panel-title">
    <div className="cred-panel__top">
      <span className="cred-panel__badge"><IdCard size={18} aria-hidden /></span>
      <h2 id="cred-panel-title">{c && !c.expires ? "Credencial de jugador" : "Última credencial activada"}</h2>
    </div>
    {!data ? <Skeleton lines={6} /> : !c ? <p className="sk-muted">Aún no hay credenciales activas.</p> : <>
      <div className="cred-face">
        <div className="cred-face__head">
          <BrandMark className="cred-face__logo" />
          <span className="cred-face__kind">Credencial de jugador</span>
        </div>
        <div className="cred-face__photo">{c.player.photo_path ? <PlayerPhoto path={c.player.photo_path} name={fullName(c.player)} /> : <Initials name={fullName(c.player)} label="Sin foto" />}</div>
        <strong className="cred-face__name">{fullName(c.player)}</strong>
        <div className="cred-face__foot">
          <span className="cred-face__id"><span>ID de jugador</span><strong>{playerCode(c.player.id)}</strong></span>
          <span className="cred-face__qr" data-inactive={!c.expires || undefined}><CredentialQr token={c.player.credential_token} /></span>
        </div>
      </div>
      <p className="cred-panel__org">{orgName}</p>
      <dl className="cred-panel__facts">
        <div><dt><UserRound size={14} aria-hidden />Equipo</dt><dd>{c.player.team?.name ?? "Sin equipo"}</dd></div>
        <div><dt>Posición</dt><dd>{c.player.position ? POSITION_LABEL[c.player.position] ?? c.player.position : "—"}</dd></div>
        <div><dt>Número</dt><dd>{c.player.jersey_number != null ? `#${c.player.jersey_number}` : "—"}</dd></div>
        <div><dt>Estado</dt><dd>{c.expires ? <Badge tone="success">Credencial activa</Badge> : <Badge tone="pending">Sin activar</Badge>}</dd></div>
        {c.expires && <div><dt><CalendarDays size={14} aria-hidden />Vigente hasta</dt><dd>{credentialDate(c.expires)}</dd></div>}
      </dl>
      <Link className="sk-btn sk-btn--secondary cred-panel__go" to={to}>Ir a credenciales</Link>
    </>}
  </aside>;
}
