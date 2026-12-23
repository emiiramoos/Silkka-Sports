import { BackLink } from "../components/BackLink.tsx";
import { useActiveSlide } from "../components/useActiveSlide.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Badge, Button, EmptyState, Field } from "@silkka/ui";
import { isoToZonedInput, normalizeText, playoffRoundName, zonedInputToIso } from "@silkka/shared";
import type { Database } from "@silkka/types";
import { fmtDate, readAll } from "../lib/league-data.ts";
import { bulkRefereeTargets, hasScheduledRound, splitSameKickoff } from "../lib/bulk-referee.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { CalendarClock, CalendarDays, ChevronDown, Ellipsis, ChevronsLeft, ChevronsRight, Search, Trophy, CircleCheck, CirclePause, ClipboardCheck, Radio } from "lucide-react";
import { ScoreRow, type CrestTeam } from "../components/Scoreboard.tsx";
import "./players.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";
type Status = Database["public"]["Enums"]["match_status"];

interface Venue { id: string; name: string; fields_count: number }
interface Referee { id: string; display_name: string }
interface Match {
  readOnly?: boolean;
  competition_id: string; category_id?: string | null; category?: string;
  id: string; round: number; stage: string; status: Status; scheduled_at: string | null; venue_id: string | null; field_number: number | null;
  home_score: number | null; away_score: number | null; result_note: string | null; competition: string; home: string; away: string; changes: number; homeTeam?: CrestTeam; awayTeam?: CrestTeam;
  referee_id?: string | null; playoff_round?: number | null; seeds?: number; shootout_home?: number | null; shootout_away?: number | null;
}

/** "Jornada 3" o, en liguilla, "Liguilla · Semifinal". */
export function matchStageLabel(match: Pick<Match, "round" | "playoff_round" | "seeds">) {
  return match.playoff_round ? `Liguilla · ${playoffRoundName(match.playoff_round, match.seeds ?? 2)}` : `Jornada ${match.round}`;
}

const STATUS: Record<Status, string> = {
  scheduled: "Programado", in_progress: "En juego", submitted: "Acta por aprobar", approved: "Finalizado",
  suspended: "Suspendido", cancelled: "Cancelado", forfeit: "Por default",
};
const TABS = [
  { key: "upcoming", label: "Programados", statuses: ["scheduled"], Icon: CalendarClock },
  { key: "live", label: "En juego", statuses: ["in_progress"], Icon: Radio },
  { key: "review", label: "Por aprobar", statuses: ["submitted"], Icon: ClipboardCheck },
  { key: "played", label: "Terminados", statuses: ["approved", "forfeit"], Icon: CircleCheck },
  { key: "stopped", label: "Suspendidos", statuses: ["suspended", "cancelled"], Icon: CirclePause },
] as const;
type Tab = (typeof TABS)[number]["key"];

async function load(orgId: string) {
  if (preview) return (await import("../preview/matches.ts")).demoMatches();
  const [org, permissions, venues, rows, changes, locked, referees, directory] = await Promise.all([
    supabase.from("organizations").select("timezone").eq("id", orgId).single().then(must),
    supabase.rpc("my_permissions", { p_org: orgId }).then(must),
    supabase.from("venues").select("id, name, fields_count").eq("organization_id", orgId).order("name").then(must),
    supabase.from("matches").select(`id, competition_id, round, stage, status, scheduled_at, venue_id, field_number, home_score, away_score, result_note,
      referee_id, playoff_round, shootout_home, shootout_away, category_id,
      competition:competitions!matches_organization_id_competition_id_fkey(name, playoff_seeds),
      home:teams!matches_organization_id_home_team_id_fkey(name, short_name, primary_color, logo_path), away:teams!matches_organization_id_away_team_id_fkey(name, short_name, primary_color, logo_path)`)
      .eq("organization_id", orgId).order("scheduled_at", { nullsFirst: true }).limit(2000).then(must),
    supabase.from("match_schedule_changes").select("match_id").eq("organization_id", orgId).not("previous_at", "is", null).limit(5000).then(must),
    readAll((a, b) => supabase.rpc("readonly_matches", { p_org: orgId }).order("match_id").range(a, b)),
    supabase.rpc("org_referees", { p_org: orgId }).then((r) => r.data ?? []),
    readAll((a, b) => supabase.rpc("competition_directory", { p_org: orgId }).order("competition_id").order("category_id").range(a, b)),
  ]);
  const categories = new Map(directory.map((d) => [d.category_id, d]));
  const readOnly = new Set(locked.map((m) => m.match_id));
  const count = new Map<string, number>();
  for (const change of changes) count.set(change.match_id, (count.get(change.match_id) ?? 0) + 1);
  return {
    timezone: org.timezone, canEdit: permissions.includes("results.manage"), canAssign: permissions.includes("sports.manage"),
    venues, referees: referees as Referee[], directory,
    matches: rows.map((m) => ({
      readOnly: readOnly.has(m.id), id: m.id, competition_id: m.competition_id,
      category_id: m.category_id, category: m.category_id ? categories.get(m.category_id)?.category_name ?? "" : "", round: m.round, stage: m.stage, status: m.status, scheduled_at: m.scheduled_at, venue_id: m.venue_id, field_number: m.field_number,
      home_score: m.home_score, away_score: m.away_score, result_note: m.result_note, competition: m.competition?.name ?? "",
      home: m.home?.name ?? "Local", away: m.away?.name ?? "Visitante", changes: count.get(m.id) ?? 0,
      homeTeam: m.home ?? { name: "Local" }, awayTeam: m.away ?? { name: "Visitante" },
      referee_id: m.referee_id, playoff_round: m.playoff_round, seeds: categories.get(m.category_id)?.playoff_seeds?.length ?? m.competition?.playoff_seeds?.length ?? 0,
      shootout_home: m.shootout_home, shootout_away: m.shootout_away,
    })) as Match[],
  };
}

export function OrganizerMatches() {
  const { orgId = "" } = useParams();
  return <OrganizationMatchList key={orgId} orgId={orgId} />;
}

function OrganizationMatchList({ orgId }: { orgId: string }) {
  const state = useAsync(() => load(orgId), [orgId]);
  const [local, setLocal] = useState<Match[] | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(40);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const all: Match[] = local ?? state.data?.matches ?? [];
  // Filtros encadenados en la URL: torneo → categoría → jornada.
  const [params, setParams] = useSearchParams();
  const tournament = params.get("torneo") ?? "";
  const categoryId = params.get("categoria") ?? "";
  const round = params.get("jornada") ?? "";
  function filter(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); }
    setParams(next, { replace: true });
    setLimit(40);
  }
  const tournaments = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of all) if (!seen.has(m.competition_id)) seen.set(m.competition_id, m.competition);
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  }, [all]);
  const directory: { competition_id: string; category_id: string | null; category_name: string | null }[] =
    state.data && "directory" in state.data ? state.data.directory : [];
  const categoryOptions = useMemo(() => directory
    .filter((d) => d.competition_id === tournament && d.category_id)
    .map((d) => ({ id: d.category_id!, name: d.category_name ?? "" })), [directory, tournament]);
  const scoped = useMemo(() => all.filter((m) => (!tournament || m.competition_id === tournament)
    && (!categoryId || m.category_id === categoryId)), [all, tournament, categoryId]);
  const rounds = useMemo(() => [...new Set(scoped.filter((m) => !m.playoff_round).map((m) => m.round))].sort((a, b) => a - b), [scoped]);
  const matches = useMemo(() => round ? scoped.filter((m) => !m.playoff_round && String(m.round) === round) : scoped, [scoped, round]);
  const query = normalizeText(search);
  const found = useMemo(() => query ? matches.filter((m) => normalizeText(`${m.home} ${m.away} ${m.competition} ${m.category ?? ""}`).includes(query)) : matches, [matches, query]);
  // Los contadores siguen a la búsqueda; si no se ha elegido pestaña, se abre la primera con resultados.
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, found.filter((m) => (t.statuses as readonly Status[]).includes(m.status)).length])), [found]);
  const current: Tab = tab ?? (query
    ? TABS.find((t) => counts[t.key])?.key ?? "upcoming"
    : counts.review ? "review" : counts.live ? "live" : "upcoming");
  const tabs = useActiveSlide<HTMLDivElement>('[aria-selected="true"]');
  const activeTab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const selected = activeTab.current;
    const strip = selected?.parentElement;
    if (selected && strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
    }
  }, [current, state.data]);
  const [day, setDay] = useState<string | null>(null);
  const statuses = TABS.find((t) => t.key === current)!.statuses as readonly Status[];
  const timezone = state.data?.timezone;
  const dayFormatter = useMemo(() => new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }), [timezone]);
  const dayOf = (iso: string | null) => iso ? dayFormatter.format(new Date(iso)) : "";
  const inTab = found.filter((m) => statuses.includes(m.status));
  const calendarDays = [...new Set(found.filter((m) => m.status === "scheduled").map((m) => dayOf(m.scheduled_at)).filter(Boolean))];
  const today = dayOf(new Date().toISOString());
  const days = current === "upcoming" ? calendarDays : [];
  const visible = day && days.includes(day) ? inTab.filter((m) => dayOf(m.scheduled_at) === day) : inTab;
  if (current === "played") visible.reverse();

  // Las fechas pendientes se mantienen en la lista; el destacado prioriza las próximas citas.
  const now = Date.now();
  const upcoming = current === "upcoming" ? visible.filter((m) => m.scheduled_at && Date.parse(m.scheduled_at) >= now)
    .sort((a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!)) : [];
  const groupKey = (m: Match) => m.category ? `${m.competition} · ${m.category}` : m.competition;
  const groupCounts = new Map<string, number>();
  for (const match of visible) groupCounts.set(groupKey(match), (groupCounts.get(groupKey(match)) ?? 0) + 1);
  const groups = new Map<string, Match[]>();
  for (const match of visible.slice(0, limit)) {
    const group = groups.get(groupKey(match));
    if (group) group.push(match);
    else groups.set(groupKey(match), [match]);
  }

  function selectTab(next: Tab) {
    setTab(next);
    setDay(null);
    setLimit(40);
  }

  async function act(match: Match, run: () => PromiseLike<{ error: { code?: string; message: string; hint?: string } | null }>, ok: string, demo: Partial<Match>) {
    setMessage(null);
    if (preview) {
      setLocal(matches.map((m) => m.id === match.id ? { ...m, ...demo } : m));
      setMessage({ tone: "ok", text: ok });
      return true;
    }
    const { error } = await run();
    if (error) { setMessage({ tone: "danger", text: friendlyError(error) ?? error.message }); return false; }
    setMessage({ tone: "ok", text: ok });
    setLocal(null);
    state.reload();
    return true;
  }

  return (
    <div className="sk-container sk-stack match-stage">
      <header className="stage-heading">
        <h1>Partidos</h1>
        <div className="stage-heading__actions"><BackLink fallback={`/panel/${orgId}`} />
          <label className="stage-calendar"><CalendarDays size={19} aria-hidden />
            <select aria-label="Elegir día" disabled={!calendarDays.length} value={day ?? ""} onChange={(e) => {
              selectTab("upcoming"); setDay(e.target.value || null);
            }}>
              <option value="">Todos</option>
              {calendarDays.map((key) => <option key={key} value={key}>{dayLabel(key, today)}</option>)}
            </select>
          </label>
        </div>
      </header>
      {preview && <Alert tone="warning">Vista previa: los cambios solo se ven en pantalla.</Alert>}
      {message && <div className={message.tone === "ok" ? "sk-alert import-ok" : "sk-alert sk-alert--danger"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</div>}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : !state.data ? <BrandLoader /> : <>
        <div className="stage-controls">
          <div className="stage-toolbar">
            {Boolean(counts.live) && <button className="stage-live" type="button" onClick={() => { selectTab("live"); setSearch(""); }}>
              <span aria-hidden />EN VIVO
            </button>}
            {days.length > 0 && <MatchDays days={days} day={day && days.includes(day) ? day : null}
              today={today} onChange={(value) => { setDay(value); setLimit(40); }} />}
            <label className="stage-search">
              <Search size={17} aria-hidden /><span className="sk-visually-hidden">Buscar equipo</span>
              <input id="match-search" type="search" className="sk-input" placeholder="Buscar equipo" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>
          <div className="match-filters" role="group" aria-label="Ordenar por torneo y categoría">
            <label className="sk-field"><span className="sk-label">Torneo</span>
              <select className="sk-select" value={tournament} onChange={(e) => filter({ torneo: e.target.value, categoria: "", jornada: "" })}>
                <option value="">Todos los torneos</option>
                {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
            <label className="sk-field"><span className="sk-label">Categoría</span>
              <select className="sk-select" value={categoryId} disabled={!tournament || !categoryOptions.length}
                onChange={(e) => filter({ categoria: e.target.value, jornada: "" })}>
                <option value="">{tournament ? "Todas las categorías" : "Elige un torneo"}</option>
                {categoryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <label className="sk-field"><span className="sk-label">Jornada</span>
              <select className="sk-select" value={round} disabled={!rounds.length} onChange={(e) => filter({ jornada: e.target.value })}>
                <option value="">Todas las jornadas</option>
                {rounds.map((r) => <option key={r} value={r}>Jornada {r}</option>)}
              </select></label>
          </div>
          <div ref={tabs} className="chip-tabs" role="tablist" aria-label="Filtrar partidos">
            {TABS.map(({ key, label, Icon }, index) => <button key={key} type="button" role="tab" aria-selected={current === key}
              className="chip-tab" tabIndex={current === key ? 0 : -1} ref={current === key ? activeTab : undefined}
              onKeyDown={(e) => {
                const offset = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                if (!offset) return;
                e.preventDefault();
                const next = (index + offset + TABS.length) % TABS.length;
                selectTab(TABS[next]!.key);
                (e.currentTarget.parentElement?.children[next] as HTMLButtonElement).focus();
              }} onClick={() => selectTab(key)}>
              <Icon size={16} aria-hidden />{label}<span className="chip-tab__count"><span className="sk-visually-hidden"> (</span>{counts[key]}<span className="sk-visually-hidden">)</span></span>
            </button>)}
          </div>
        </div>
        {state.data.canAssign && !preview && <BulkRefereeAssignment matches={matches.filter((m) => !m.readOnly)} referees={state.data.referees}
          refreshing={state.loading} onComplete={state.reload} />}
        {visible.length === 0 ? <EmptyState title="Sin partidos aquí" /> : <div className="stage-results stage-results--single">
          <div className="stage-groups">
            {Array.from(groups, ([competition, group]) => <details className="stage-competition" key={competition} open>
              <summary>
                <Trophy size={20} aria-hidden />
                <div>
                  <h2>{group[0]?.competition || "Competencia"}</h2>
                  <p>{group[0]?.category && <strong className="match-category">{group[0].category} · </strong>}{Array.from(new Set(group.map((m) => m.playoff_round ? "Liguilla" : m.stage === "regular" ? "Fase regular" : matchStageLabel(m)))).join(" · ")}</p>
                </div>
                <span className="stage-competition__count">{groupCounts.get(competition)} {groupCounts.get(competition) === 1 ? "partido" : "partidos"}</span>
                <ChevronDown size={16} aria-hidden />
              </summary>
              <ul className="plain-list match-board-list">{group.map((m) => <MatchItem key={m.id} match={m}
                focused={Boolean(query) || current === "review"} venues={state.data!.venues} timezone={state.data!.timezone}
                canEdit={!m.readOnly && state.data!.canEdit} canAssign={!m.readOnly && state.data!.canAssign} referees={state.data!.referees} act={act} />)}</ul>
            </details>)}
          </div>
        </div>}
        {visible.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + 40)}>Ver más partidos ({visible.length - limit} restantes)</Button>}
      </>}
    </div>
  );
}

function saveMatchReferee(matchId: string, refereeId: string | null) {
  return supabase.rpc("assign_match_referee", { p_match: matchId, p_referee: refereeId });
}

const matchCount = (count: number) => `${count} ${count === 1 ? "partido" : "partidos"}`;

function BulkRefereeAssignment({ matches, referees, refreshing, onComplete }: {
  matches: Match[]; referees: Referee[]; refreshing: boolean; onComplete: () => void;
}) {
  const rounds = useMemo(() => {
    const options = new Map<string, { key: string; competitionId: string; competition: string; round: number; count: number }>();
    for (const match of matches) {
      if (!hasScheduledRound(match)) continue;
      const key = `${match.competition_id}:${match.round}`;
      const group = options.get(key);
      if (group) group.count++;
      else options.set(key, { key, competitionId: match.competition_id, competition: match.competition, round: match.round, count: 1 });
    }
    return [...options.values()].sort((a, b) => a.competition.localeCompare(b.competition, "es-MX") || a.round - b.round);
  }, [matches]);
  const [roundKey, setRoundKey] = useState("");
  const [refereeId, setRefereeId] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(true);
  const [progress, setProgress] = useState("");
  const [summary, setSummary] = useState("");
  const round = rounds.find((option) => option.key === roundKey) ?? rounds[0];
  if (!round) return null;
  const { assign: targets, clash } = splitSameKickoff(bulkRefereeTargets(matches, round.competitionId, round.round, onlyUnassigned));
  const referee = referees.find((candidate) => candidate.id === refereeId);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!round || !referee || !targets.length || progress || refreshing) return;
    setSummary("");
    const failures: string[] = [];
    for (const [index, match] of targets.entries()) {
      setProgress(`Asignando ${index + 1} de ${targets.length}…`);
      try {
        const { error } = await saveMatchReferee(match.id, referee.id);
        if (error) throw new Error(friendlyError(error) ?? error.message);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "No se pudo completar la solicitud";
        failures.push(`${match.home} vs ${match.away} (${reason})`);
      }
    }
    const result = `${referee.display_name} quedó en ${matchCount(targets.length - failures.length)} de la jornada ${round.round}.`;
    const skipped = clash.length ? ` Se omitieron ${clash.length} a la misma hora que otro: ${clash.map((m) => `${m.home} vs ${m.away}`).join(", ")}.` : "";
    setSummary(`${result}${failures.length ? ` No se pudo en ${failures.length}: ${failures.join(", ")}.` : ""}${skipped}`);
    setProgress("");
    onComplete();
  }

  return <details className="stage-competition bulk-referee">
    <summary><strong>Asignar árbitro a la jornada</strong><ChevronDown size={16} aria-hidden /></summary>
    <form onSubmit={assign}>
      <fieldset disabled={Boolean(progress) || refreshing}>
        <Field label="Jornada" htmlFor="bulk-round">
          <select className="sk-select" id="bulk-round" value={round.key} onChange={(e) => setRoundKey(e.target.value)}>
            {rounds.map((option) => <option key={option.key} value={option.key}>
              {option.competition} · Jornada {option.round} ({matchCount(option.count)})
            </option>)}
          </select>
        </Field>
        <Field label="Árbitro" htmlFor="bulk-referee">
          <select className="sk-select" id="bulk-referee" value={referee?.id ?? ""} onChange={(e) => setRefereeId(e.target.value)}>
            <option value="">{referees.length ? "Elige un árbitro" : "Sin árbitros activos"}</option>
            {referees.map((r) => <option key={r.id} value={r.id}>{r.display_name}</option>)}
          </select>
        </Field>
        <label className="bulk-referee__check"><input type="checkbox" checked={onlyUnassigned}
          onChange={(e) => setOnlyUnassigned(e.target.checked)} />Solo partidos sin árbitro</label>
        <Button type="submit" disabled={!targets.length || !referee}>Asignar a {matchCount(targets.length)}</Button>
        {clash.length > 0 && <p className="sk-help bulk-referee__note">{matchCount(clash.length)} a la misma hora que otro se omitirán: un árbitro no puede estar en dos canchas a la vez.</p>}
      </fieldset>
    </form>
    <div className="bulk-referee__status" role="status">{progress || summary}</div>
  </details>;
}

function dayLabel(key: string | null, today: string) {
  if (!key) return "Todos";
  const date = new Date(`${key}T12:00:00`);
  const weekday = key === today ? "Hoy" : date.toLocaleDateString("es-MX", { weekday: "short" });
  return `${weekday} ${date.getDate()} ${date.toLocaleDateString("es-MX", { month: "short" })}`.replaceAll(".", "");
}

function MatchDays({ days, day, today, onChange }: {
  days: string[]; day: string | null; today: string; onChange: (value: string | null) => void;
}) {
  const strip = useActiveSlide<HTMLDivElement>('[aria-pressed="true"]');
  const options = [null, ...days];
  const selected = options.indexOf(day);
  const start = Math.max(0, Math.min(selected - 1, options.length - 3));
  const month = new Date(`${day ?? days[0]}T12:00:00`).toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  return <div className="stage-dates"><span className="stage-month">{month}</span><div ref={strip} className="stage-days" role="group" aria-label="Filtrar por día">
    <button type="button" aria-label="Día anterior" disabled={selected === 0} onClick={() => onChange(options[selected - 1]!)}><ChevronsLeft size={17} /></button>
    {options.slice(start, start + 3).map((key) => <button type="button" key={key ?? "all"} aria-pressed={key === day}
      aria-label={dayLabel(key, today)} onClick={() => onChange(key)}>{key ? <>
        <span>{dayLabel(key, today).split(" ")[0]}</span><b>{Number(key.slice(-2))}</b>
      </> : "Todos"}</button>)}
    <button type="button" aria-label="Día siguiente" disabled={selected === options.length - 1} onClick={() => onChange(options[selected + 1]!)}><ChevronsRight size={17} /></button>
  </div></div>;
}

type Mode = null | "reschedule" | "suspend" | "cancel" | "void" | "forfeit" | "reopen";

function MatchItem({ match, focused, venues, timezone, canEdit, canAssign, referees, act }: {
  match: Match; focused: boolean; venues: Venue[]; timezone: string; canEdit: boolean; canAssign: boolean; referees: Referee[];
  act: (match: Match, run: () => PromiseLike<{ error: { code?: string; message: string; hint?: string } | null }>, ok: string, demo: Partial<Match>) => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [more, setMore] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(isoToZonedInput(match.scheduled_at, timezone));
  const [venue, setVenue] = useState(match.venue_id ?? "");
  const [field, setField] = useState(match.field_number ? String(match.field_number) : "");
  const [score, setScore] = useState<{ home: number; away: number }>({ home: 3, away: 0 });
  const [error, setError] = useState("");
  const [penalties, setPenalties] = useState({ home: "", away: "" });
  const status = STATUS[match.status];
  const venueName = venues.find((v) => v.id === match.venue_id)?.name;
  const fields = venues.find((v) => v.id === venue)?.fields_count ?? 0;
  const label = `${match.home} vs ${match.away}`;

  function open(next: Mode) { setMode(next); setReason(""); setError(""); }
  async function run(work: () => Promise<boolean>) {
    setBusy(true);
    const ok = await work();
    setBusy(false);
    if (ok) setMode(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reason.trim();
    const firstDate = mode === "reschedule" && !match.scheduled_at;
    if (mode !== "reopen" && !firstDate && text.length < 3) return setError("Escribe el motivo.");
    if (mode === "reschedule") {
      const iso = zonedInputToIso(when, timezone);
      if (!iso) return setError("Elige fecha y hora.");
      const fieldNumber = field ? Number(field) : null;
      void run(() => act(match, () => supabase.rpc("reschedule_match", { p_match: match.id, p_scheduled_at: iso, p_venue: venue || null, p_field: fieldNumber, p_reason: firstDate && text.length < 3 ? "Fecha asignada por el organizador" : text }),
        `${label} ${firstDate ? "quedó programado" : "se reprogramó"} para el ${fmtDate(iso, timezone)}`,
        { scheduled_at: iso, venue_id: venue || null, field_number: fieldNumber, status: "scheduled", result_note: text, changes: match.changes + 1, home_score: null, away_score: null }));
    } else if (mode === "suspend" || mode === "cancel") {
      const next = mode === "suspend" ? "suspended" : "cancelled";
      void run(() => act(match, () => supabase.rpc("set_match_status", { p_match: match.id, p_status: next, p_reason: text }),
        `${label} quedó ${mode === "suspend" ? "suspendido" : "cancelado"}.`, { status: next, result_note: text }));
    } else if (mode === "void") {
      void run(() => act(match, () => supabase.rpc("void_match_result", { p_match: match.id, p_reason: text }),
        `Se anuló el resultado de ${label}. La tabla ya no lo cuenta.`, { status: "cancelled", home_score: null, away_score: null, result_note: text }));
    } else if (mode === "forfeit") {
      void run(() => act(match, () => supabase.rpc("correct_match_result", { p_match: match.id, p_home: score.home, p_away: score.away, p_administrative: true, p_reason: text }),
        `${label} quedó ${score.home}-${score.away} por default.`, { status: "forfeit", home_score: score.home, away_score: score.away, result_note: text }));
    } else if (mode === "reopen") {
      void run(() => act(match, () => supabase.rpc("set_match_status", { p_match: match.id, p_status: "in_progress", p_reason: text || "Acta devuelta al árbitro" }),
        `El acta de ${label} se devolvió al árbitro.`, { status: "in_progress", home_score: null, away_score: null }));
    }
  }

  const editable = ["scheduled", "suspended", "cancelled"].includes(match.status);
  const tiedPlayoff = Boolean(match.playoff_round) && match.status === "submitted" && match.home_score === match.away_score;
  const needsPenalties = tiedPlayoff && match.shootout_home == null;
  const refereeName = referees.find((r) => r.id === match.referee_id)?.display_name;

  async function assignReferee(referee: string) {
    setBusy(true);
    await act(match, () => saveMatchReferee(match.id, referee || null),
      referee ? `${referees.find((r) => r.id === referee)?.display_name ?? "El árbitro"} pitará ${label}.` : `${label} quedó sin árbitro.`,
      { referee_id: referee || null });
    setBusy(false);
  }

  async function savePenalties(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const home = Number(penalties.home);
    const away = Number(penalties.away);
    if (penalties.home === "" || penalties.away === "" || home === away) return setError("Escribe los penales de cada equipo; no pueden quedar empatados.");
    setError("");
    setBusy(true);
    await act(match, () => supabase.rpc("set_match_shootout", { p_match: match.id, p_home: home, p_away: away }),
      `Penales guardados: ${match.home} ${home}-${away} ${match.away}. Ya puedes aprobar el acta.`, { shootout_home: home, shootout_away: away });
    setBusy(false);
  }
  const hasActions = canEdit || (canAssign && !preview && ["scheduled", "suspended"].includes(match.status));
  const showActions = hasActions && (expanded ?? focused);
  return <li className={`match-item match-glass match-item--${match.status}`}>
    <ScoreRow status={match.status} home={match.homeTeam ?? { name: match.home }} away={match.awayTeam ?? { name: match.away }}
      homeScore={match.home_score} awayScore={match.away_score} shootoutHome={match.shootout_home} shootoutAway={match.shootout_away}
      side={<>{fmtDate(match.scheduled_at, timezone)} · {status}</>}
      meta={<>{venueName ?? "Sede por definir"}{match.field_number ? ` · Cancha ${match.field_number}` : ""} · {matchStageLabel(match)}</>} />
    <div className="match-item__bar">
      {match.readOnly && <span>Solo lectura</span>}
      <span className="match-item__ref">{refereeName ? `Árbitro: ${refereeName}` : match.changes > 0 ? "Reprogramado" : ""}</span>
      {["submitted", "approved", "forfeit"].includes(match.status) && !preview &&
        <Link className="stage-round-button match-item__report" to={`/partido/${match.id}/resumen`}
          state={{ homeLogo: match.homeTeam?.logo_path, awayLogo: match.awayTeam?.logo_path }} aria-label={`Ver resumen de ${label}`}>Ver resumen →</Link>}
      {hasActions && <button className="stage-round-button" type="button" aria-label={`Acciones de ${label}, ${matchStageLabel(match)}`}
        aria-controls={`actions-${match.id}`} aria-expanded={showActions} onClick={() => setExpanded(!showActions)}><Ellipsis size={18} aria-hidden /></button>}
    </div>
    {match.changes > 0 && refereeName && <Badge>Reprogramado</Badge>}
    <div className="match-item__panel" id={`actions-${match.id}`} hidden={hasActions && !showActions}>
      {match.result_note && (["suspended", "cancelled", "forfeit"].includes(match.status) || (match.status === "scheduled" && match.changes > 0)) && <span className="sk-help">Motivo: {match.result_note}</span>}
      {canAssign && ["scheduled", "suspended"].includes(match.status) && !preview
        ? <label className="referee-pick"><span className="sk-muted">Árbitro</span>
          <select className="sk-select" aria-label={`Árbitro de ${label}`} value={match.referee_id ?? ""} disabled={busy}
            onChange={(e) => void assignReferee(e.target.value)}>
            <option value="">{referees.length ? "Sin árbitro" : "Invita árbitros desde el panel"}</option>
            {referees.map((r) => <option key={r.id} value={r.id}>{r.display_name}</option>)}
          </select></label>
        : null}
      {needsPenalties && canEdit && <form className="match-form" onSubmit={savePenalties} aria-label={`Penales de ${label}`}>
        <p style={{ margin: 0 }}><strong>Empate en liguilla.</strong> ¿Cómo quedaron los penales?</p>
        <div className="sk-row">
          <Field label={`Penales ${match.home}`} htmlFor={`pen-home-${match.id}`}>
            <input id={`pen-home-${match.id}`} className="sk-input" type="number" min={0} max={99} inputMode="numeric" value={penalties.home}
              onChange={(e) => setPenalties({ ...penalties, home: e.target.value })} />
          </Field>
          <Field label={`Penales ${match.away}`} htmlFor={`pen-away-${match.id}`}>
            <input id={`pen-away-${match.id}`} className="sk-input" type="number" min={0} max={99} inputMode="numeric" value={penalties.away}
              onChange={(e) => setPenalties({ ...penalties, away: e.target.value })} />
          </Field>
        </div>
        {error && !mode && <p className="sk-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>Guardar penales</Button>
      </form>}

      {canEdit && !mode && <div className="sk-row match-actions">
        {match.status === "submitted" && <>
          <Button disabled={busy || needsPenalties} onClick={() => void run(() => act(match, () => supabase.rpc("approve_match_result", { p_match: match.id }),
            `Acta aprobada: ${match.home} ${match.home_score}-${match.away_score} ${match.away}.`, { status: "approved" }))}>Aprobar acta</Button>
          {more && <Button variant="ghost" onClick={() => open("reopen")}>Devolver al árbitro</Button>}
          {!more && <Button variant="ghost" aria-expanded={false} onClick={() => setMore(true)}>Más opciones</Button>}
        </>}
        {editable && <Button variant={match.status === "scheduled" ? "ghost" : "primary"} onClick={() => open("reschedule")}>{match.scheduled_at ? "Reprogramar" : "Poner fecha"}</Button>}
        {["scheduled", "in_progress"].includes(match.status) && <Button variant="ghost" onClick={() => open("suspend")}>Suspender</Button>}
        {match.status === "scheduled" && <Button variant="ghost" onClick={() => open("cancel")}>Cancelar</Button>}
        {match.status !== "cancelled" && !["approved", "forfeit"].includes(match.status) && (match.status !== "submitted" || more) && <Button variant="ghost" onClick={() => { setScore({ home: 3, away: 0 }); open("forfeit"); }}>Por default</Button>}
        {["approved", "forfeit"].includes(match.status) && <Button variant="ghost" onClick={() => open("void")}>Anular resultado</Button>}
      </div>}

      {mode && <form className="match-form" onSubmit={submit}>
        {mode === "reschedule" && <div className="add-player">
          <Field label="Nueva fecha y hora" htmlFor={`when-${match.id}`} help={`Hora de la liga (${timezone.replace("_", " ")})`}>
            <input id={`when-${match.id}`} type="datetime-local" className="sk-input" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label="Sede" htmlFor={`venue-${match.id}`}>
            <select id={`venue-${match.id}`} className="sk-select" value={venue} onChange={(e) => { setVenue(e.target.value); setField(""); }}>
              <option value="">Por definir</option>
              {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Field>
          {fields > 1 && <Field label="Cancha" htmlFor={`field-${match.id}`}>
            <select id={`field-${match.id}`} className="sk-select" value={field} onChange={(e) => setField(e.target.value)}>
              <option value="">Sin asignar</option>
              {Array.from({ length: fields }, (_, i) => <option key={i} value={i + 1}>Cancha {i + 1}</option>)}
            </select>
          </Field>}
        </div>}
        {mode === "forfeit" && <div className="sk-row">
          <Button type="button" variant={score.home > score.away ? "primary" : "ghost"} onClick={() => setScore({ home: 3, away: 0 })}>Gana {match.home} 3-0</Button>
          <Button type="button" variant={score.away > score.home ? "primary" : "ghost"} onClick={() => setScore({ home: 0, away: 3 })}>Gana {match.away} 0-3</Button>
        </div>}
        {mode === "void" && <Alert tone="warning">Se quita el resultado de la tabla y las sanciones automáticas de este partido.</Alert>}
        {!(mode === "reschedule" && !match.scheduled_at) && <Field label={mode === "reopen" ? "Motivo (opcional)" : "Motivo"} htmlFor={`reason-${match.id}`}>
          <input id={`reason-${match.id}`} className="sk-input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder={mode === "reschedule" ? "Ej. lluvia, cancha no disponible" : mode === "forfeit" ? "Ej. no se presentó el equipo" : ""} />
        </Field>}
        {error && <p className="sk-error" role="alert">{error}</p>}
        <div className="sk-row">
          <Button type="submit" variant={mode === "void" || mode === "cancel" ? "danger" : "primary"} disabled={busy}>
            {busy ? "Guardando…" : { reschedule: match.scheduled_at ? "Guardar nueva fecha" : "Guardar fecha", suspend: "Suspender partido", cancel: "Cancelar partido", void: "Anular resultado", forfeit: "Guardar resultado por default", reopen: "Devolver acta" }[mode]}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode(null)}>Cerrar</Button>
        </div>
      </form>}
    </div>
  </li>;
}
