import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { CircleCheck, ClipboardPen, Flag, Football, LockKeyhole, RectangleVertical } from "lucide-react";
import {
  ADDED_TIME_OPTIONS, MemoryStorage, OfflineEventQueue, advance, formatClock, parseClock, phaseRank, playFormatLabel, readClock,
  scoreFromEvents, setAddedTime, startMatch, type MatchClock, type MatchEvent, type MatchEventType, type QueueStorage,
} from "@silkka/shared";
import { Alert, Badge, Button, Card, EmptyState } from "@silkka/ui";
import { fmtDate } from "../lib/league-data.ts";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { MatchCheckin, type CheckinResult, type Registration, type RosterPlayer } from "../components/MatchCheckin.tsx";
import { InstallNotice } from "../components/InstallNotice.tsx";
import { MatchReminders } from "../components/MatchReminders.tsx";
import { enqueueCheckin, isCurrentCredential, readLocal, writeLocal, type CheckinItem } from "../lib/credentials.ts";
import { downloadRosterPhotos } from "../lib/roster-photos.ts";
import { CHECKIN_OPENS_MINUTES, checkinReadiness, type Readiness } from "../lib/match-readiness.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { EventIcon } from "../components/EventIcon.tsx";
import { useActiveSlide } from "../components/useActiveSlide.ts";
import { ChoiceStrip } from "../components/TournamentFilters.tsx";
import { RulesList } from "../components/RulesList.tsx";
import { loadMatchRulebook, type MatchRulebook } from "../lib/match-report.ts";
import { TeamLabel, ScoreRow, type CrestTeam } from "../components/Scoreboard.tsx";
import "./referee.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

/** Persistencia local de la cola (sobrevive recargas y cortes de red). */
class LocalStorageQueue implements QueueStorage {
  constructor(private readonly key: string) {}
  load(): MatchEvent[] {
    try {
      return JSON.parse(localStorage.getItem(this.key) ?? "[]") as MatchEvent[];
    } catch {
      return [];
    }
  }
  save(events: MatchEvent[]): void {
    localStorage.setItem(this.key, JSON.stringify(events));
  }
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

const preview = import.meta.env.VITE_PREVIEW === "1";
const MATCH_STATUS: Record<Tables<"matches">["status"], string> = {
  scheduled: "Programado", in_progress: "En progreso", submitted: "Acta enviada",
  approved: "Finalizado", suspended: "Suspendido", cancelled: "Cancelado", forfeit: "Resuelto por incomparecencia",
};

function MatchStatus({ status, label }: { status: keyof typeof MATCH_STATUS; label?: string }) {
  return <Badge tone={status === "in_progress" ? "success" : status === "submitted" ? "warning" : undefined}>{label ?? MATCH_STATUS[status]}</Badge>;
}

export function RefereeHome() {
  const { session } = useSession();
  const state = useAsync(async () => {
    if (preview) return (await import("../preview/data.ts")).refereeMatches;
    const refs = must(await supabase.from("referees").select("id, organization_id").eq("user_id", session?.user.id ?? "").eq("status", "active"));
    if (!refs.length) return [];
    const columns = "id, organization_id, round, playoff_round, scheduled_at, status, home_score, away_score, shootout_home, shootout_away, home:teams!matches_organization_id_home_team_id_fkey(name, short_name, primary_color, logo_path), away:teams!matches_organization_id_away_team_id_fkey(name, short_name, primary_color, logo_path)";
    const mine = refs.map((r) => r.id);
    const around = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString();
    const [pending, finished, near] = await Promise.all([
      supabase.from("matches").select(columns).in("referee_id", mine).in("status", ["scheduled", "in_progress"]).order("scheduled_at").limit(20),
      supabase.from("matches").select(columns).in("referee_id", mine).in("status", ["submitted", "approved", "forfeit"]).order("scheduled_at", { ascending: false }).limit(20),
      // «Hoy» no tiene límite: todos los partidos del día, de cualquier torneo y categoría.
      supabase.from("matches").select(columns).in("referee_id", mine).neq("status", "cancelled")
        .gte("scheduled_at", around(-38)).lt("scheduled_at", around(38)).order("scheduled_at"),
    ]);
    const byId = new Map([...must(pending), ...must(finished), ...must(near)].map((m) => [m.id, m]));
    const rows = [...byId.values()];
    // Las horas se muestran en la zona horaria de la liga, no en la del teléfono del árbitro.
    const orgIds = [...new Set(refs.map((r) => r.organization_id))];
    const [orgs, context] = await Promise.all([
      supabase.from("organizations").select("id, timezone").in("id", orgIds),
      rows.length ? supabase.rpc("referee_match_context", { p_matches: rows.map((m) => m.id) }) : Promise.resolve({ data: [] }),
    ]);
    const zone = new Map((orgs.data ?? []).map((o) => [o.id, o.timezone]));
    const labels = new Map((context.data ?? []).map((c) => [c.match_id, c]));
    return rows.map((m) => {
      const c = labels.get(m.id);
      return { ...m, tz: zone.get(m.organization_id) ?? undefined, competitionId: c?.competition_id ?? "", competition: c?.competition_name ?? "",
        categoryId: c?.category_id ?? "", category: c?.category_name ?? "", venue: c?.venue_name ?? "" };
    });
  }, [session?.user.id]);
  const teamsOf = (m: { home: unknown; away: unknown }) =>
    `${(m.home as { name: string } | null)?.name ?? "Local"} vs ${(m.away as { name: string } | null)?.name ?? "Visitante"}`;
  const [day, setDay] = useState<string | null>(null);
  const [tournament, setTournament] = useState("");
  const [category, setCategory] = useState("");
  const strip = useActiveSlide<HTMLDivElement>('[aria-pressed="true"]');
  const all = state.data ?? [];
  const field = (m: object, key: string) => (key in m ? String((m as Record<string, unknown>)[key] ?? "") : "");
  const isToday = (m: { scheduled_at: string | null }) => !!m.scheduled_at && dayKey(new Date(m.scheduled_at), tzOf(m)) === dayKey(new Date(), tzOf(m));
  const today = all.filter(isToday).sort((a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!));
  const rest = all.filter((m) => !isToday(m));
  const tournaments = [...new Map(rest.filter((m) => field(m, "competitionId")).map((m) => [field(m, "competitionId"), field(m, "competition")])).entries()]
    .map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  const groups = [...new Map(rest.filter((m) => field(m, "competitionId") === tournament && field(m, "categoryId"))
    .map((m) => [field(m, "categoryId"), field(m, "category")])).entries()].map(([id, name]) => ({ id, name }));
  const scoped = rest.filter((m) => (!tournament || field(m, "competitionId") === tournament) && (!category || field(m, "categoryId") === category));
  const days = useMemo(() => [...new Map(scoped.filter((m) => m.scheduled_at).map((m) => {
    const date = new Date(m.scheduled_at as string);
    return [dayKey(date, tzOf(m)), { date, tz: tzOf(m) }] as const;
  })).entries()].sort(([a], [b]) => a.localeCompare(b)), [scoped]);
  const shown = day ? scoped.filter((m) => m.scheduled_at && dayKey(new Date(m.scheduled_at), tzOf(m)) === day) : scoped;
  const pending = shown.filter((m) => m.status === "scheduled" || m.status === "in_progress");
  const finished = shown.filter((m) => !pending.includes(m));
  const upcoming = all.filter((m) => m.status === "scheduled" && m.scheduled_at && Date.parse(m.scheduled_at) > Date.now())
    .map((m) => ({ id: m.id, title: teamsOf(m), when: fmtDate(m.scheduled_at, tzOf(m)), place: field(m, "venue"), at: Date.parse(m.scheduled_at!), path: `/arbitro/partido/${m.id}` }));
  const pendingTotal = all.filter((m) => m.status === "scheduled" || m.status === "in_progress").length;

  return (
    <div className="sk-container sk-stack match-stage referee-home">
      <h1 style={{ margin: 0 }}>Mis partidos</h1>
      <InstallNotice />
      {state.data && <MatchReminders matches={upcoming} />}
      {state.loading ? <BrandLoader /> : state.error ? <Alert tone="danger">{state.error}</Alert> : !all.length ? <EmptyState icon={<Flag size={28} aria-hidden />} title="No tienes partidos asignados" /> : <>
        <div className="ref-summary">
          <div className={`ref-summary__item${pendingTotal ? " is-featured" : ""}`}>
            <span className="ref-summary__icon"><ClipboardPen size={18} aria-hidden /></span>
            <strong>{pendingTotal}</strong><span>Por capturar</span>
          </div>
          <div className="ref-summary__item">
            <span className="ref-summary__icon"><CircleCheck size={18} aria-hidden /></span>
            <strong>{all.length - pendingTotal}</strong><span>Terminados</span>
          </div>
        </div>
        <section className="sk-stack referee-today-section" aria-labelledby="referee-today">
          <h2 id="referee-today" style={{ margin: 0 }}>Hoy</h2>
          {today.length ? <div className="match-tiles">{today.map((m) => {
            const done = !(m.status === "scheduled" || m.status === "in_progress");
            return <MatchTile key={m.id} to={done ? `/partido/${m.id}/resumen` : `/arbitro/partido/${m.id}`}
              label={`${done ? "Ver resumen" : "Capturar"}: ${teamsOf(m)}`} m={m} finished={done} today />;
          })}</div> : <p className="sk-muted" style={{ margin: 0 }}>Hoy no tienes partidos asignados.</p>}
        </section>
        {tournaments.length > 1 && <ChoiceStrip label="Filtrar por torneo" options={[{ id: "", name: "Todos los torneos" }, ...tournaments]}
          value={tournament} onChange={(id) => { setTournament(id); setCategory(""); setDay(null); }} />}
        {tournament && groups.length > 1 && <ChoiceStrip label="Filtrar por categoría" options={[{ id: "", name: "Todas las categorías" }, ...groups]}
          value={category} onChange={(id) => { setCategory(id); setDay(null); }} />}
        {days.length > 1 && <div ref={strip} className="date-strip" role="group" aria-label="Filtrar por fecha">
          <button type="button" aria-pressed={day === null} onClick={() => setDay(null)}><span>Todos</span><strong>{scoped.length}</strong></button>
          {days.map(([key, { date, tz }]) => <button key={key} type="button" aria-pressed={day === key} onClick={() => setDay(key)}
            aria-label={date.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: tz })}>
            <span>{date.toLocaleDateString("es-MX", { weekday: "short", timeZone: tz }).replace(".", "")}</span>
            <strong>{date.toLocaleDateString("es-MX", { day: "numeric", timeZone: tz })}</strong>
            <span>{date.toLocaleDateString("es-MX", { month: "short", timeZone: tz }).replace(".", "")}</span>
          </button>)}
        </div>}
        <h2 style={{ margin: "var(--sk-space-4) 0 0" }}>Próximos</h2>
        {pending.length ? <div className="match-tiles">{pending.map((m) => (
          <MatchTile key={m.id} to={`/arbitro/partido/${m.id}`} label={`Capturar: ${teamsOf(m)}`} m={m} />
        ))}</div> : <p className="sk-muted" style={{ margin: 0 }}>No tienes más partidos por jugar{day ? " ese día" : ""}.</p>}
        {finished.length > 0 && <>
          <h2 style={{ margin: "var(--sk-space-4) 0 0" }}>Partidos terminados</h2>
          <div className="match-tiles">{finished.map((m) => (
            <MatchTile key={m.id} to={`/partido/${m.id}/resumen`} label={`Ver resumen: ${teamsOf(m)}`} m={m} finished />
          ))}</div>
        </>}
      </>}
    </div>
  );
}

/** Día calendario (AAAA-MM-DD) en la zona horaria dada; sin zona, la del dispositivo. */
export function dayKey(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

const tzOf = (m: object) => ("tz" in m ? (m.tz as string | undefined) : undefined);

type TileMatch = { round: number | null; playoff_round?: unknown; scheduled_at: string | null; status: Tables<"matches">["status"];
  home_score: number | null; away_score: number | null; shootout_home?: number | null; shootout_away?: number | null; home: unknown; away: unknown;
  competition?: string; category?: string; venue?: string };

function MatchTile({ m, to, label, finished, today }: { m: TileMatch; to: string; label: string; finished?: boolean; today?: boolean }) {
  const home = (m.home as CrestTeam | null) ?? { name: "Local" };
  const away = (m.away as CrestTeam | null) ?? { name: "Visitante" };
  const date = m.scheduled_at ? new Date(m.scheduled_at) : null;
  const timeZone = tzOf(m);
  const time = date?.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone });
  const when = date ? today ? `Hoy · ${time}` : `${date.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone })} · ${time}` : "Fecha por definir";
  const context = [m.competition, m.category].filter(Boolean).join(" · ");
  return <Link to={to} state={finished ? { homeLogo: home.logo_path, awayLogo: away.logo_path } : undefined} className="card-link referee-tile match-glass" aria-label={label}>
    {(context || (today && m.venue)) && <span className="match-context">{context}{today && m.venue ? `${context ? " · " : ""}${m.venue}` : ""}</span>}
    <ScoreRow status={m.status} home={home} away={away} homeScore={finished ? m.home_score : null} awayScore={finished ? m.away_score : null}
      shootoutHome={m.shootout_home} shootoutAway={m.shootout_away} side={when} meta={<>{m.playoff_round ? "Liguilla" : `Jornada ${m.round}`} · {m.status === "forfeit" ? "Finalizado por incomparecencia" : MATCH_STATUS[m.status]}</>} />
    {finished && <span className="fixture__cta" aria-hidden>Ver resumen →</span>}
  </Link>;
}

const EVENT_LABEL: Partial<Record<MatchEventType, string>> = { goal: "Gol", own_goal: "Autogol", yellow_card: "Amarilla", red_card: "Roja" };
const HALF_LABEL = { 1: "1er tiempo", 2: "2º tiempo" } as const;

export function MatchCapture() {
  const { matchId = "" } = useParams();
  const { session } = useSession();
  const userId = session?.user.id;
  return userId && <MatchWorkspace key={`${userId}:${matchId}`} matchId={matchId} userId={userId} />;
}

interface CaptureSnapshot {
  match: Pick<Tables<"matches">, "id" | "organization_id" | "status" | "home_team_id" | "away_team_id"> & { clock?: unknown; playoff_round?: number | null; scheduled_at?: string | null };
  teams: (CrestTeam & { id: string })[];
  roster: RosterPlayer[];
  synced: MatchEvent[];
  registered: Registration[];
  downloadedAt: string;
  requiresCheckin: boolean;
  playMinutes?: number;
  rulebook?: MatchRulebook | null;
  /** Copia guardada en el teléfono (sin señal): su reloj puede ser más viejo que el local. */
  fromCache?: boolean;
}
interface LocalClock { clock: MatchClock | null; dirty: boolean }

const vibrate = (pattern: number | number[]) => { try { navigator.vibrate?.(pattern); } catch { /* sin vibración */ } };

/** Reloj vivo: re-renderiza cada medio segundo mientras corre. */
function useNow(running: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    if (!running) return;
    const id = window.setInterval(() => setNow(new Date()), 500);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

/**
 * ¿Ya es la hora programada? Un partido solo se inicia desde su hora (la base de datos lo exige).
 * undefined = copia vieja sin la hora: decide el servidor.
 */
function useKickoffReached(scheduledAt: string | null | undefined, waiting: boolean) {
  const check = () => scheduledAt === undefined || (scheduledAt !== null && Date.now() >= new Date(scheduledAt).getTime());
  const [reached, setReached] = useState(check);
  useEffect(() => {
    setReached(check());
    if (!waiting || check()) return;
    const id = window.setInterval(() => { if (check()) { setReached(true); window.clearInterval(id); } }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduledAt, waiting]);
  return reached;
}

/** D-15b · ¿Ya se puede abrir el registro de jugadores? Revisa cada 15 s mientras falte. */
function useCheckinReadiness(scheduledAt: string | null | undefined): Readiness {
  const [readiness, setReadiness] = useState(() => checkinReadiness(scheduledAt, Date.now()));
  useEffect(() => {
    const update = () => setReadiness(checkinReadiness(scheduledAt, Date.now()));
    update();
    if (checkinReadiness(scheduledAt, Date.now()).state !== "early") return;
    const id = window.setInterval(update, 15_000);
    return () => window.clearInterval(id);
  }, [scheduledAt]);
  return readiness;
}

/** «A punto de empezar»: respira cuando ya se puede registrar a los jugadores con QR. */
function ReadyToStart({ readiness, onReady }: { readiness: Readiness; onReady: () => void }) {
  const open = readiness.state === "open";
  const time = readiness.state === "early" ? readiness.opensAt.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "";
  return <section className="ready-card" aria-labelledby="ready-title">
    <h2 id="ready-title">Registro de jugadores</h2>
    <button type="button" className={`ready-button${open ? " is-live" : ""}`} disabled={!open} onClick={onReady} aria-describedby="ready-help">
      <span>A punto de empezar</span>
    </button>
    <p id="ready-help" className="sk-help">{open
      ? "Toca para abrir el lector de QR y registrar a los jugadores que van a jugar."
      : readiness.state === "early"
      ? `Se activa ${CHECKIN_OPENS_MINUTES} minutos antes del partido, a las ${time}.`
      : "Este partido todavía no tiene fecha y hora. Pide al organizador que lo programe."}</p>
  </section>;
}

/** Mantiene la pantalla encendida mientras el balón rueda (si el navegador lo permite). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const request = async () => {
      try {
        const next = await (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
        if (alive) lock = next; else void next.release();
      } catch { /* sin permiso: se ignora */ }
    };
    void request();
    const onVisible = () => { if (document.visibilityState === "visible") void request(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

function MatchWorkspace({ matchId, userId }: { matchId: string; userId: string }) {
  const online = useOnline();
  const localKey = `silkka.match.${userId}.${matchId}`;
  const checkinKey = `${localKey}.checkins`;
  const clockKey = `silkka.clock.${matchId}`;
  const voidKey = `silkka.voids.${matchId}`;
  const queue = useMemo(() => new OfflineEventQueue(preview ? new MemoryStorage() : new LocalStorageQueue(`silkka.queue.${matchId}`)), [matchId]);
  const [pending, setPending] = useState<MatchEvent[]>(() => queue.pending());
  const [sent, setSent] = useState<MatchEvent[]>([]);
  const [voids, setVoids] = useState<string[]>(() => preview ? [] : readLocal<string[]>(voidKey) ?? []);
  const [voidsSent, setVoidsSent] = useState<string[]>([]);
  const [local, setLocal] = useState<LocalClock>(() => {
    const saved = preview ? undefined : readLocal<LocalClock>(clockKey);
    return { clock: parseClock(saved?.clock), dirty: Boolean(saved?.dirty) };
  });
  const [checkins, setCheckins] = useState<CheckinItem[]>(() => preview ? [] : readLocal<CheckinItem[]>(checkinKey) ?? []);
  const [outcomes, setOutcomes] = useState<CheckinResult[]>(() => preview ? [] : readLocal<CheckinResult[]>(`${localKey}.outcomes`) ?? []);
  const [ready, setReady] = useState(() => !preview && readLocal<boolean>(`${localKey}.ready`) === true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [confirm, setConfirm] = useState<null | "start" | "advance" | { remove: string }>(null);
  const [toast, setToast] = useState<{ id: string; text: string } | null>(null);
  const [bump, setBump] = useState(0);
  const [editAdded, setEditAdded] = useState(false);
  const [penalties, setPenalties] = useState({ home: "", away: "" });
  const syncing = useRef(false);
  // Algo cambió mientras se enviaba lo anterior: al terminar se envía otra vez.
  const again = useRef(false);
  // Eventos que ya salieron hacia el servidor, aunque no haya llegado la respuesta.
  const attempted = useRef(new Set<string>());
  const localRef = useRef(local);
  localRef.current = local;

  const state = useAsync(async (): Promise<CaptureSnapshot> => {
    if (preview) {
      const demo = await (await import("../preview/credentials.ts")).demoCapture(matchId);
      const clock = demo.match.status === "in_progress" ? startMatch(60, new Date(Date.now() - 23 * 60_000)) : null;
      return { ...demo, match: { ...demo.match, clock }, playMinutes: 60 };
    }
    const cached = () => {
      const saved = readLocal<CaptureSnapshot>(localKey);
      if (saved) return { ...saved, fromCache: true };
      throw new Error("Conéctate para descargar la plantilla de este partido.");
    };
    if (!online) return cached();

    const matchResult = await supabase.from("matches").select("id, organization_id, status, home_team_id, away_team_id, competition_id, clock, playoff_round, scheduled_at").eq("id", matchId).single();
    if (matchResult.error && matchResult.status === 0) return cached();
    const match = must(matchResult);
    const [teams, roster, events, registered, minutes, rulebook] = await Promise.all([
      supabase.from("teams").select("id, name, logo_path").in("id", [match.home_team_id, match.away_team_id]),
      supabase.rpc("referee_match_roster", { p_match: matchId }),
      supabase.from("match_events").select("client_event_id, match_id, type, team_id, player_id, minute, voided, created_at").eq("match_id", matchId).order("created_at"),
      supabase.from("match_checkins").select("player_id, review_status").eq("match_id", matchId),
      supabase.rpc("match_play_minutes", { p_match: matchId }),
      loadMatchRulebook(matchId),
    ]);
    if ([teams, roster, events, registered, minutes].some((response) => response.error && response.status === 0)) return cached();
    const players = must(roster);
    // Descarga el lector de respaldo aunque todavía no se haya abierto la cámara.
    if (players[0]?.require_checkin) {
      try {
        await import("jsqr");
      } catch {
        setError("No se pudo descargar el lector QR. El registro manual sigue disponible.");
      }
    }
    // La RPC devuelve la regla en cada jugador. Una plantilla vacía no admite captura de jugadores.
    const snapshot: CaptureSnapshot = {
      match, teams: must(teams), roster: await downloadRosterPhotos(players, readLocal<CaptureSnapshot>(localKey)?.roster ?? []), registered: must(registered),
      downloadedAt: new Date().toISOString(),
      requiresCheckin: players[0]?.require_checkin ?? true,
      playMinutes: must(minutes), rulebook: rulebook ?? readLocal<CaptureSnapshot>(localKey)?.rulebook,
      synced: must(events).map((e) => ({
        clientEventId: e.client_event_id, matchId: e.match_id, type: e.type, teamId: e.team_id, playerId: e.player_id, minute: e.minute, voided: e.voided,
      })),
    };
    if (!writeLocal(localKey, snapshot)) setError("No se pudo guardar la plantilla en este dispositivo. La captura sin señal puede quedar limitada.");
    return snapshot;
  }, [matchId, online, localKey]);

  // Reloj del servidor: si no hay cambios locales sin enviar, manda el servidor (p. ej. el organizador lo reinició).
  useEffect(() => {
    if (!state.data) return;
    const server = parseClock(state.data.match.clock);
    const current = localRef.current;
    const serverAhead = phaseRank(server) > phaseRank(current.clock);
    // Con señal y sin cambios locales pendientes manda el servidor (incluso si lo reinició el organizador).
    const next = !current.dirty && !state.data.fromCache ? { clock: server, dirty: false }
      : serverAhead ? { clock: server, dirty: false } : current;
    if (JSON.stringify(next) !== JSON.stringify(current)) saveClock(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data]);

  function saveClock(next: LocalClock) {
    localRef.current = next;
    setLocal(next);
    if (!preview) writeLocal(clockKey, next);
  }

  const [registrations, setRegistrations] = useState<Registration[]>();
  useEffect(() => {
    setRegistrations(state.data?.registered);
  }, [state.data]);

  useEffect(() => {
    if (preview) return;
    const refresh = () => { if (navigator.onLine && !syncing.current) state.reload(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function flush(snapshot: CaptureSnapshot) {
    if (syncing.current) {
      again.current = true;
      return;
    }
    syncing.current = true;
    again.current = false;
    setBusy(true);
    setError(null);
    try {
      let known = new Map(snapshot.registered.map((row) => [row.player_id, row]));
      async function readRegistrations() {
        const updates = must(await supabase.from("match_checkins").select("player_id, review_status").eq("match_id", matchId));
        return new Map(updates.map((row) => [row.player_id, row]));
      }
      const batch = (readLocal<CheckinItem[]>(checkinKey) ?? []).slice(0, 80);
      const newOutcomes: CheckinResult[] = [];
      if (batch.length) {
        const response = await supabase.rpc("sync_match_checkins", { p_match: matchId, p_items: batch.map((item) => ({ ...item })) });
        if (response.error) throw new Error(friendlyError(response.error) ?? response.error.message);
        const answers = new Map(must(response).map((item) => [item.client_checkin_id, item]));
        known = await readRegistrations();
        for (const item of batch) {
          const answer = answers.get(item.client_checkin_id);
          if (!answer) throw new Error("La respuesta de sincronización está incompleta. Intenta de nuevo.");
          const rejected = answer.outcome === "rejected" || known.get(item.player_id)?.review_status === "rejected";
          newOutcomes.push({
            playerId: item.player_id, rejected,
            text: rejected ? (answer.outcome === "rejected" ? answer.message ?? "Registro rechazado" : "Registro rechazado por el organizador")
              : known.get(item.player_id)?.review_status === "pending" ? answer.outcome === "pending_review" ? answer.message ?? "Pendiente de revisión" : "Pendiente de revisión"
              : answer.outcome === "duplicate" ? "Ya estaba registrado" : "Registro sincronizado",
          });
        }
        const merged = [...new Map([...(readLocal<CheckinResult[]>(`${localKey}.outcomes`) ?? []), ...newOutcomes]
          .map((result) => [result.playerId, result])).values()];
        const registered = [...known.values()];
        if (!writeLocal(localKey, { ...snapshot, registered }) || !writeLocal(`${localKey}.outcomes`, merged)) {
          throw new Error("No se pudo guardar el resultado del registro. Libera espacio e intenta de nuevo.");
        }
        const sentIds = new Set(batch.map((item) => item.client_checkin_id));
        const remaining = (readLocal<CheckinItem[]>(checkinKey) ?? []).filter((item) => !sentIds.has(item.client_checkin_id));
        if (!writeLocal(checkinKey, remaining)) throw new Error("No se pudo actualizar la cola de registros.");
        setCheckins(remaining);
        setRegistrations(registered);
        setOutcomes(merged);
        if (remaining.length) {
          state.reload();
          return;
        }
      }

      // 1) Reloj: inicia el partido en el servidor antes de enviar goles.
      const clockToSend = localRef.current;
      if (clockToSend.dirty && clockToSend.clock) {
        const response = await supabase.rpc("referee_set_clock", { p_match: matchId, p_clock: { ...clockToSend.clock } });
        if (response.error) {
          // Se inició antes de la hora programada (p. ej. sin señal): el servidor no lo acepta y el reloj vuelve a cero.
          if (response.error.hint === "match_too_early" || response.error.hint === "match_not_scheduled") saveClock({ clock: null, dirty: false });
          throw new Error(friendlyError(response.error) ?? response.error.message);
        }
        const server = parseClock(response.data);
        const latest = localRef.current;
        if (phaseRank(server) > phaseRank(latest.clock)) saveClock({ clock: server, dirty: false });
        else if (JSON.stringify(latest.clock) === JSON.stringify(clockToSend.clock)) saveClock({ clock: latest.clock, dirty: false });
      }

      // 2) Eventos.
      if (!batch.length && snapshot.requiresCheckin && queue.pending().length) known = await readRegistrations();
      const rejected = new Set([
        ...[...known.values()].filter((row) => row.review_status === "rejected").map((row) => row.player_id),
        ...newOutcomes.filter((result) => result.rejected && !known.has(result.playerId)).map((result) => result.playerId),
        ...outcomes.filter((result) => result.rejected && !known.has(result.playerId)).map((result) => result.playerId),
      ]);
      let omitted = 0;
      let accepted: MatchEvent[] = [];
      await queue.flush(async (events) => {
        const eligible = events.filter((event) => !snapshot.requiresCheckin || !event.playerId || !rejected.has(event.playerId));
        omitted = events.length - eligible.length;
        if (eligible.length) {
          for (const event of eligible) attempted.current.add(event.clientEventId);
          const { error } = await supabase.from("match_events").upsert(
            eligible.map((e) => ({ organization_id: snapshot.match.organization_id, match_id: e.matchId, client_event_id: e.clientEventId, type: e.type, team_id: e.teamId, player_id: e.playerId, minute: e.minute ?? null })),
            { onConflict: "match_id,client_event_id", ignoreDuplicates: true },
          );
          if (error) throw new Error(friendlyError(error) ?? error.message);
        }
        accepted = eligible;
        return { acceptedIds: events.map((e) => e.clientEventId) };
      });
      setPending(queue.pending());
      if (accepted.length) {
        const confirmed = accepted;
        setSent((current) => [...current, ...confirmed]);
        const saved = readLocal<CaptureSnapshot>(localKey);
        if (saved) writeLocal(localKey, { ...saved, synced: [...saved.synced, ...confirmed] });
      }
      if (omitted) setMsg(`${omitted} evento(s) sin enviar porque se rechazó el registro del jugador.`);

      // 3) Goles o tarjetas quitados.
      const toVoid = readLocal<string[]>(voidKey) ?? [];
      if (toVoid.length) {
        const { error } = await supabase.rpc("void_match_events", { p_match: matchId, p_events: toVoid });
        if (error) throw new Error(friendlyError(error) ?? error.message);
        const left = (readLocal<string[]>(voidKey) ?? []).filter((id) => !toVoid.includes(id));
        writeLocal(voidKey, left);
        setVoids(left);
        setVoidsSent((current) => [...current, ...toVoid]);
        const saved = readLocal<CaptureSnapshot>(localKey);
        if (saved) writeLocal(localKey, { ...saved, synced: saved.synced.map((e) => toVoid.includes(e.clientEventId) ? { ...e, voided: true } : e) });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
      setBusy(false);
      if (again.current) setRetry((current) => current + 1);
    }
  }

  const running = local.clock?.phase === "first_half" || local.clock?.phase === "second_half" || local.clock?.phase === "halftime";
  const now = useNow(running);
  useWakeLock(running && !preview);
  const reading = readClock(local.clock, now);
  const kickoffReached = useKickoffReached(state.data?.match.scheduled_at, !local.clock);
  const readiness = useCheckinReadiness(state.data?.match.scheduled_at);

  // Avisos con vibración: al pedir tiempo agregado y al cumplirse el tiempo.
  const alerted = useRef("");
  useEffect(() => {
    const key = reading.askAdded ? `ask-${reading.half}` : reading.timeUp ? `up-${reading.half}` : "";
    if (key && alerted.current !== key) {
      alerted.current = key;
      vibrate(reading.askAdded ? [180, 90, 180] : [300, 120, 300, 120, 300]);
    }
  }, [reading.askAdded, reading.timeUp, reading.half]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!preview && online && !state.loading && !state.error && state.data && (checkins.length || pending.length || voids.length || local.dirty)) void flush(state.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, state.loading, state.error, state.data, retry]);

  if (!state.data && state.loading) return <BrandLoader />;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  const { match, teams, roster, synced, requiresCheckin, downloadedAt } = state.data;
  const playMinutes = state.data.playMinutes ?? 60;
  const registered = [...(registrations ?? state.data.registered)];
  for (const checkin of checkins) {
    if (!registered.some((row) => row.player_id === checkin.player_id)) {
      registered.push({ player_id: checkin.player_id, review_status: "queued" });
    }
  }
  const eligiblePlayers = new Set(registered.filter((row) => row.review_status !== "rejected").map((row) => row.player_id));

  function register(player: RosterPlayer, method: CheckinItem["method"]) {
    if (busy || !isCurrentCredential(player.credential_valid_until) || registered.some((row) => row.player_id === player.player_id)) return false;
    const item: CheckinItem = { client_checkin_id: crypto.randomUUID(), player_id: player.player_id, method, checked_in_at: new Date().toISOString() };
    if (preview) {
      // Demo: el registro queda solo en pantalla; no hay servidor con quien sincronizar.
      setCheckins((current) => enqueueCheckin(current, item));
      return true;
    }
    const items = enqueueCheckin(readLocal<CheckinItem[]>(checkinKey) ?? [], item);
    if (!writeLocal(checkinKey, items)) {
      setError("No se pudo guardar el registro en este dispositivo.");
      return false;
    }
    setCheckins(items);
    setRetry((current) => current + 1);
    return true;
  }

  const team = (id: string) => teams.find((t) => t.id === id);
  const tName = (id: string) => team(id)?.name ?? "";
  const hidden = new Set([...voids, ...voidsSent]);
  const all = [...new Map([...synced, ...sent, ...pending].map((event) => [event.clientEventId, event])).values()]
    .filter((event) => !event.voided && !hidden.has(event.clientEventId));
  const score = scoreFromEvents(all, match.home_team_id, match.away_team_id);
  const needsPenalties = Boolean(match.playoff_round) && score.home === score.away;
  const editable = match.status === "scheduled" || match.status === "in_progress";
  const phase = reading.phase;
  const canScore = editable && (phase === "first_half" || phase === "second_half");
  const canCard = editable && (canScore || phase === "halftime");
  const unsent = pending.length + voids.length + (local.dirty ? 1 : 0);
  const playerName = (id: string | null | undefined) => roster.find((p) => p.player_id === id)?.display_name ?? "Jugador";

  function changeClock(next: MatchClock) {
    saveClock({ clock: next, dirty: true });
    setRetry((current) => current + 1);
  }

  function add(type: MatchEventType, teamId: string, playerId: string | null) {
    if (type === "goal" ? !canScore : !canCard) return;
    const event: MatchEvent = { clientEventId: crypto.randomUUID(), matchId, type, teamId, playerId, minute: readClock(localRef.current.clock, new Date()).minute };
    try {
      queue.enqueue(event);
      setPending(queue.pending());
      setRetry((current) => current + 1);
      if (type === "goal") setBump((current) => current + 1);
      vibrate(type === "goal" ? [40, 40, 60] : 35);
      setToast({ id: event.clientEventId, text: `${type === "goal" ? "Gol de" : type === "yellow_card" ? "Amarilla a" : "Roja a"} ${playerName(playerId)} · ${event.minute}'` });
    } catch {
      setError("No se pudo guardar el evento en este dispositivo.");
    }
  }

  function removeEvent(id: string) {
    const event = all.find((e) => e.clientEventId === id);
    const queued = queue.remove(id);
    if (queued) setPending(queue.pending());
    // Si ya salió (o va en camino), quitarlo del teléfono no basta: también se anula en el servidor.
    if (!queued || attempted.current.has(id)) {
      const next = [...new Set([...(preview ? voids : readLocal<string[]>(voidKey) ?? []), id])];
      if (!preview && !writeLocal(voidKey, next)) return setError("No se pudo guardar el cambio en este dispositivo.");
      setVoids(next);
      setRetry((current) => current + 1);
    }
    if (event?.type === "goal") setBump((current) => current + 1);
    setToast(null);
    setConfirm(null);
    setMsg(`Se quitó ${event ? `${EVENT_LABEL[event.type]?.toLowerCase() ?? "el evento"} de ${playerName(event.playerId)}` : "el evento"}.`);
  }

  async function submit() {
    setError(null);
    if (unsent || checkins.length || busy) return setError("Espera a que se envíe todo lo pendiente antes de enviar el acta.");
    if (needsPenalties) {
      const home = Number(penalties.home);
      const away = Number(penalties.away);
      if (penalties.home === "" || penalties.away === "" || home === away) return setError("Escribe los penales de cada equipo; no pueden quedar empatados.");
      const shot = await supabase.rpc("set_match_shootout", { p_match: matchId, p_home: home, p_away: away });
      if (shot.error) return setError(friendlyError(shot.error));
    }
    const { data, error } = await supabase.rpc("submit_match_result", { p_match: matchId, p_home: score.home, p_away: score.away });
    if (error) return setError(friendlyError(error));
    setMsg(data === "approved" ? "Acta enviada y aprobada automáticamente." : "Acta enviada. Pendiente de aprobación del organizador.");
    state.reload();
  }

  const statusLabel = !editable ? undefined : phase === "not_started" ? "Programado" : phase === "halftime" ? "Medio tiempo" : phase === "finished" ? "Finalizado · falta el acta" : "En juego";
  const syncText = preview ? "Vista previa" : !online ? `Sin señal${unsent ? ` · ${unsent} por enviar` : " · se guarda en tu teléfono"}` : busy || unsent ? "Enviando…" : "Todo guardado";
  // Ya iniciado el partido van al final: la plantilla necesita toda la pantalla.
  const rules = state.data.rulebook && <details className="rules-details">
    <summary>Reglas del partido</summary>
    <RulesList rules={state.data.rulebook} />
  </details>;
  const showAddedSheet = editable && (reading.askAdded || editAdded) && (phase === "first_half" || phase === "second_half");
  const nextLabel = phase === "first_half" ? "Terminar 1er tiempo" : phase === "halftime" ? "Iniciar 2º tiempo" : "Finalizar partido";

  return (
    <div className="sk-container section sk-stack referee">
      <div className="sk-row referee__top">
        <Link to="/arbitro">← Mis partidos</Link>
        <span className="sk-row" style={{ gap: ".4rem" }}>
          <span className={`sync-chip ${!online ? "sync-chip--off" : busy || unsent ? "sync-chip--busy" : ""}`} role="status" aria-live="polite">{syncText}</span>
          <MatchStatus status={editable && phase !== "not_started" ? "in_progress" : match.status} label={statusLabel} />
        </span>
      </div>
      {!online && !preview && <Alert tone="warning">Sin conexión · se guarda en tu teléfono</Alert>}
      <section className="referee__score match-glass">
        <div className="sk-score">
          <strong data-winner={score.home > score.away || undefined}><TeamLabel team={team(match.home_team_id)} /></strong>
          <span className="sk-score__value" aria-live="polite"><span key={bump} className={bump ? "score-pop" : undefined}>{score.home} – {score.away}</span></span>
          <strong data-winner={score.away > score.home || undefined}><TeamLabel team={team(match.away_team_id)} /></strong>
        </div>
        {editable && <div className={`match-clock match-clock--${phase}${reading.timeUp ? " is-up" : ""}`}>
          {phase === "not_started" && <>
            <p className="match-clock__hint">Tiempo de juego: {playFormatLabel(playMinutes)}. Inicia el partido para anotar.</p>
            {!kickoffReached
              ? <div className="match-clock__wait" role="status">
                  <Button size="lg" variant="accent" block disabled>Iniciar partido</Button>
                  <p className="match-clock__hint">{match.scheduled_at
                    ? `Podrás iniciarlo desde la hora programada (${fmtDate(match.scheduled_at)}). Antes, registra a los jugadores con «A punto de empezar».`
                    : "Este partido todavía no tiene fecha y hora. Pide al organizador que lo programe."}</p>
                </div>
              : confirm === "start"
              ? <div className="sk-row match-clock__confirm"><span>¿Iniciar ahora? El reloj empieza a correr.</span>
                  <Button variant="accent" onClick={() => { changeClock(startMatch(playMinutes, new Date())); setConfirm(null); vibrate(60); }}>Sí, iniciar</Button>
                  <Button variant="ghost" onClick={() => setConfirm(null)}>No</Button></div>
              : <Button size="lg" variant="accent" block onClick={() => setConfirm("start")}>Iniciar partido</Button>}
          </>}
          {phase !== "not_started" && <>
            <div className="match-clock__live">
              <div className="match-clock__readout">
                <div className="match-clock__row">
                  <span className="match-clock__phase">{phase === "halftime" ? "Medio tiempo" : phase === "finished" ? "Partido finalizado" : HALF_LABEL[reading.half ?? 1]}</span>
                  {(phase === "first_half" || phase === "second_half") && reading.added !== null &&
                    <button type="button" className="match-clock__added" onClick={() => setEditAdded(true)} aria-label={`Tiempo agregado: ${reading.added} minutos. Cambiar`}>
                      {reading.added ? `+${reading.added}` : "Sin agregado"}</button>}
                </div>
                {phase !== "finished" && <div className="match-clock__time" role="timer" aria-label={phase === "halftime" ? "Tiempo de descanso" : "Tiempo de juego"}>
                  <span className="match-clock__main">{formatClock(phase === "halftime" ? reading.elapsedMs : Math.min(reading.elapsedMs, reading.regulationMs) + (reading.half === 2 ? reading.regulationMs : 0))}</span>
                  {reading.stoppageMs > 0 && <span className="match-clock__extra">+{formatClock(reading.stoppageMs)}</span>}
                </div>}
              </div>
              {phase !== "finished" && confirm !== "advance" &&
                <Button variant={phase === "halftime" || reading.timeUp ? "primary" : "ghost"} className={`match-clock__next${reading.timeUp ? " is-attention" : ""}`}
                  onClick={() => setConfirm("advance")}>{nextLabel}</Button>}
            </div>
            {reading.timeUp && <p className="match-clock__alert">Se cumplió el tiempo{reading.added ? " agregado" : ""}. Termina cuando lo decidas.</p>}
            {phase !== "finished" && confirm === "advance" && <div className="sk-row match-clock__confirm">
              <span>{phase === "halftime" ? "¿Iniciar el segundo tiempo?" : phase === "first_half" ? "¿Terminar el primer tiempo?" : "¿Finalizar el partido?"}</span>
              <Button variant={phase === "second_half" ? "danger" : "primary"} onClick={() => { changeClock(advance(localRef.current.clock!, new Date())); setConfirm(null); setEditAdded(false); vibrate(80); }}>
                {phase === "halftime" ? "Sí, iniciar" : phase === "first_half" ? "Sí, terminar" : "Sí, finalizar"}</Button>
              <Button variant="ghost" onClick={() => setConfirm(null)}>Seguir</Button>
            </div>}
            {phase === "finished" && <>
              <p className="match-clock__hint">Revisa las jugadas abajo; si algo está mal, quítalo antes de enviar.</p>
              {needsPenalties && <fieldset className="penalties">
                <legend>Empate en liguilla: ¿cómo quedaron los penales?</legend>
                <label>{tName(match.home_team_id)}<input className="sk-input" type="number" min={0} max={99} inputMode="numeric" value={penalties.home}
                  onChange={(e) => setPenalties({ ...penalties, home: e.target.value })} /></label>
                <label>{tName(match.away_team_id)}<input className="sk-input" type="number" min={0} max={99} inputMode="numeric" value={penalties.away}
                  onChange={(e) => setPenalties({ ...penalties, away: e.target.value })} /></label>
              </fieldset>}
              <Button size="lg" variant="accent" block onClick={submit} disabled={!online || preview || busy || state.loading}>Enviar acta ({score.home} – {score.away})</Button>
              {!online && !preview && <p className="sk-help">Necesitas señal para enviar el acta.</p>}
            </>}
          </>}
        </div>}
      </section>
      {phase === "not_started" && rules}
      {msg && <Alert>{msg}</Alert>}
      {!preview && ["submitted", "approved", "forfeit"].includes(match.status) &&
        <Link className="sk-btn sk-btn--primary" to={`/partido/${matchId}/resumen`} state={{ homeLogo: team(match.home_team_id)?.logo_path, awayLogo: team(match.away_team_id)?.logo_path }}>Ver resumen del partido</Link>}
      {error && <Alert tone="danger">{error}</Alert>}
      {online && !preview && error && (checkins.length > 0 || unsent > 0) &&
        <Button disabled={busy} onClick={() => setRetry((current) => current + 1)}>Reintentar sincronización</Button>}
      {requiresCheckin && editable && phase === "not_started" && !ready && registered.length === 0 &&
        <ReadyToStart readiness={readiness} onReady={() => {
          setReady(true);
          if (!preview) writeLocal(`${localKey}.ready`, true);
          vibrate(40);
        }} />}
      {(requiresCheckin || registered.length > 0) && (ready || registered.length > 0 || !editable || phase !== "not_started") && <MatchCheckin roster={roster} downloadedAt={downloadedAt} registered={registered}
        results={outcomes} home={match.home_team_id} away={match.away_team_id} teamName={tName}
        disabled={!editable} syncing={busy} pending={checkins.length} onConfirm={register} />}

      {editable ? <>
        {phase === "not_started" && <p className="sk-help capture-locked"><LockKeyhole size={14} aria-hidden /> Inicia el partido para anotar goles y tarjetas.</p>}
        {phase === "halftime" && <p className="sk-help capture-locked">Medio tiempo: puedes anotar tarjetas; los goles, al reanudar.</p>}
        <div className={`capture-grid${canCard ? "" : " is-locked"}`}>
          {[match.home_team_id, match.away_team_id].map((tid) => (
            <Card key={tid} title={tName(tid)}>
              <ul className="plain-list roster">
                {roster.filter((p) => p.team_id === tid && (!requiresCheckin || eligiblePlayers.has(p.player_id))).map((p) => (
                  <li key={p.player_id} className="roster__row">
                    <span className="roster__player"><strong>{p.jersey_number}</strong> {p.display_name}</span>
                    <span className="roster__actions">
                      {(["goal", "yellow_card", "red_card"] as const).map((type) => {
                        const label = `${EVENT_LABEL[type]} ${type === "goal" ? "de" : "a"} ${p.display_name}`;
                        const count = all.filter((event) => event.playerId === p.player_id && event.type === type).length;
                        return <span className="roster__action" key={type}>
                          <button type="button" className={`sk-btn roster__btn roster__btn--${type}`} aria-label={label} title={label}
                            disabled={type === "goal" ? !canScore : !canCard} onClick={() => add(type, tid, p.player_id)}>
                            {type === "goal" ? <Football className="roster__ball" size={16} aria-hidden /> : <RectangleVertical size={19} aria-hidden />}
                          </button>
                          {count > 0 && <span key={count} className="roster__count" aria-label={`${EVENT_LABEL[type]}: ${count}`}>{count}</span>}
                        </span>;
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
        <EventLog events={all} teamName={tName} playerName={playerName} confirm={confirm} setConfirm={setConfirm} onRemove={removeEvent} />
      </> : (
        <Alert>Este partido ya no admite captura.</Alert>
      )}
      {phase !== "not_started" && rules}

      {showAddedSheet && <div className="added-sheet" role="dialog" aria-labelledby="added-title">
        <p id="added-title"><strong>¿Habrá tiempo agregado en el {reading.half === 1 ? "primer" : "segundo"} tiempo?</strong></p>
        <div className="added-sheet__options">
          {ADDED_TIME_OPTIONS.map((minutes) => <Button key={minutes} variant="primary" onClick={() => { changeClock(setAddedTime(localRef.current.clock!, minutes)); setEditAdded(false); }}>+{minutes} min</Button>)}
          <Button variant="ghost" onClick={() => { changeClock(setAddedTime(localRef.current.clock!, 0)); setEditAdded(false); }}>Sin agregado</Button>
        </div>
      </div>}
      {toast && !showAddedSheet && <div className="undo-toast" role="status">
        <span>{toast.text}</span>
        <button type="button" onClick={() => removeEvent(toast.id)}>Deshacer</button>
      </div>}
    </div>
  );
}

function EventLog({ events, teamName, playerName, confirm, setConfirm, onRemove }: {
  events: MatchEvent[]; teamName: (id: string) => string; playerName: (id: string | null | undefined) => string;
  confirm: null | "start" | "advance" | { remove: string }; setConfirm: (value: null | { remove: string }) => void; onRemove: (id: string) => void;
}) {
  const list = events.filter((e) => EVENT_LABEL[e.type]).map((e, index) => ({ e, index }))
    .sort((a, b) => (a.e.minute ?? 999) - (b.e.minute ?? 999) || a.index - b.index);
  if (!list.length) return null;
  return <Card title="Jugadas del partido">
    <ul className="plain-list event-log">
      {list.map(({ e }) => {
        const what = `${EVENT_LABEL[e.type]} ${e.type === "goal" || e.type === "own_goal" ? "de" : "a"} ${playerName(e.playerId)}`;
        const asking = typeof confirm === "object" && confirm?.remove === e.clientEventId;
        return <li key={e.clientEventId} className={`event-log__item${asking ? " is-confirming" : ""}`}>
          <span className="event-log__minute">{e.minute != null ? `${e.minute}'` : "—"}</span>
          <span className="event-log__what"><EventIcon type={e.type} /> {what}<span className="sk-help"> · {teamName(e.teamId)}</span></span>
          {asking
            ? <span className="event-log__confirm">
                <Button variant="danger" onClick={() => onRemove(e.clientEventId)}>Sí, quitar</Button>
                <Button variant="ghost" onClick={() => setConfirm(null)}>No</Button>
              </span>
            : <Button variant="ghost" aria-label={`Quitar ${what.toLowerCase()}`} onClick={() => setConfirm({ remove: e.clientEventId })}>Quitar</Button>}
        </li>;
      })}
    </ul>
  </Card>;
}
