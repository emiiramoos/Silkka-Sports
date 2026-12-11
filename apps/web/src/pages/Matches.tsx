import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Button, Card, EmptyState, Field, Skeleton } from "@silkka/ui";
import { isoToZonedInput, normalizeText, playoffRoundName, zonedInputToIso } from "@silkka/shared";
import type { Database } from "@silkka/types";
import { fmtDate } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { CalendarClock, CircleCheck, CirclePause, ClipboardCheck, Radio } from "lucide-react";
import { Scoreboard, type CrestTeam } from "../components/Scoreboard.tsx";
import "./players.css";

const preview = import.meta.env.VITE_PREVIEW === "1";
type Status = Database["public"]["Enums"]["match_status"];

interface Venue { id: string; name: string; fields_count: number }
interface Referee { id: string; display_name: string }
interface Match {
  id: string; round: number; stage: string; status: Status; scheduled_at: string | null; venue_id: string | null; field_number: number | null;
  home_score: number | null; away_score: number | null; result_note: string | null; competition: string; home: string; away: string; changes: number; homeTeam?: CrestTeam; awayTeam?: CrestTeam;
  referee_id?: string | null; playoff_round?: number | null; seeds?: number; shootout_home?: number | null; shootout_away?: number | null;
}

/** "Jornada 3" o, en liguilla, "Liguilla · Semifinal". */
export function matchStageLabel(match: Pick<Match, "round" | "playoff_round" | "seeds">) {
  return match.playoff_round ? `Liguilla · ${playoffRoundName(match.playoff_round, match.seeds ?? 2)}` : `Jornada ${match.round}`;
}
const shootout = (m: Pick<Match, "shootout_home" | "shootout_away">) =>
  m.shootout_home != null && m.shootout_away != null ? ` (${m.shootout_home}-${m.shootout_away} pen.)` : "";

const STATUS: Record<Status, { label: string; tone?: "success" | "warning" | "danger" | "provisional" }> = {
  scheduled: { label: "Programado" }, in_progress: { label: "En juego", tone: "provisional" },
  submitted: { label: "Acta por aprobar", tone: "warning" }, approved: { label: "Finalizado", tone: "success" },
  suspended: { label: "Suspendido", tone: "danger" }, cancelled: { label: "Cancelado", tone: "danger" },
  forfeit: { label: "Por default", tone: "success" },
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
  const [org, permissions, venues, rows, changes, referees] = await Promise.all([
    supabase.from("organizations").select("timezone").eq("id", orgId).single().then(must),
    supabase.rpc("my_permissions", { p_org: orgId }).then(must),
    supabase.from("venues").select("id, name, fields_count").eq("organization_id", orgId).order("name").then(must),
    supabase.from("matches").select(`id, round, stage, status, scheduled_at, venue_id, field_number, home_score, away_score, result_note,
      referee_id, playoff_round, shootout_home, shootout_away,
      competition:competitions!matches_organization_id_competition_id_fkey(name, playoff_seeds),
      home:teams!matches_organization_id_home_team_id_fkey(name, short_name, primary_color), away:teams!matches_organization_id_away_team_id_fkey(name, short_name, primary_color)`)
      .eq("organization_id", orgId).order("scheduled_at", { nullsFirst: true }).limit(2000).then(must),
    supabase.from("match_schedule_changes").select("match_id").eq("organization_id", orgId).not("previous_at", "is", null).limit(5000).then(must),
    supabase.rpc("org_referees", { p_org: orgId }).then((r) => r.data ?? []),
  ]);
  const count = new Map<string, number>();
  for (const change of changes) count.set(change.match_id, (count.get(change.match_id) ?? 0) + 1);
  return {
    timezone: org.timezone, canEdit: permissions.includes("results.manage"), canAssign: permissions.includes("sports.manage"),
    venues, referees: referees as Referee[],
    matches: rows.map((m) => ({
      id: m.id, round: m.round, stage: m.stage, status: m.status, scheduled_at: m.scheduled_at, venue_id: m.venue_id, field_number: m.field_number,
      home_score: m.home_score, away_score: m.away_score, result_note: m.result_note, competition: m.competition?.name ?? "",
      home: m.home?.name ?? "Local", away: m.away?.name ?? "Visitante", changes: count.get(m.id) ?? 0,
      homeTeam: m.home ?? { name: "Local" }, awayTeam: m.away ?? { name: "Visitante" },
      referee_id: m.referee_id, playoff_round: m.playoff_round, seeds: m.competition?.playoff_seeds?.length ?? 0,
      shootout_home: m.shootout_home, shootout_away: m.shootout_away,
    })) as Match[],
  };
}

export function OrganizerMatches() {
  const { orgId = "" } = useParams();
  const state = useAsync(() => load(orgId), [orgId]);
  const [local, setLocal] = useState<Match[] | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(40);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const matches = local ?? state.data?.matches ?? [];
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, matches.filter((m) => (t.statuses as readonly Status[]).includes(m.status)).length])), [matches]);
  const current: Tab = tab ?? (counts.review ? "review" : counts.live ? "live" : "upcoming");
  const [day, setDay] = useState<string | null>(null);
  const statuses = TABS.find((t) => t.key === current)!.statuses as readonly Status[];
  const query = normalizeText(search);
  const timezone = state.data?.timezone;
  const dayOf = (iso: string | null) => iso ? new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)) : "";
  const inTab = matches.filter((m) => statuses.includes(m.status) && (!query || normalizeText(`${m.home} ${m.away} ${m.competition}`).includes(query)));
  const days = current === "upcoming" ? [...new Set(inTab.map((m) => dayOf(m.scheduled_at)).filter(Boolean))].slice(0, 14) : [];
  const visible = day && days.includes(day) ? inTab.filter((m) => dayOf(m.scheduled_at) === day) : inTab;
  if (current === "played") visible.reverse();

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
    <div className="sk-container section sk-stack players-page">
      <Link to={`/panel/${orgId}`}>← Volver al panel</Link>
      <div>
        <h1 style={{ margin: 0 }}>Partidos</h1>
        <p className="sk-muted" style={{ margin: 0 }}>Aprueba actas, reprograma, suspende o resuelve por default. Los cambios se ven al momento en el portal y en la app del árbitro.</p>
      </div>
      {preview && <Alert tone="warning">Vista previa: los cambios solo se ven en pantalla.</Alert>}
      {message && <div className={message.tone === "ok" ? "sk-alert import-ok" : "sk-alert sk-alert--danger"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</div>}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : !state.data ? <Skeleton lines={6} /> : <>
        <div className="chip-tabs" role="tablist" aria-label="Filtrar partidos">
          {TABS.map(({ key, label, Icon }) => <button key={key} type="button" role="tab" aria-selected={current === key}
            className={`chip-tab chip-tab--${key}`} onClick={() => { setTab(key); setLimit(40); setDay(null); }}>
            <Icon size={16} aria-hidden />{label}<span className="chip-tab__count"><span className="sk-visually-hidden"> (</span>{counts[key]}<span className="sk-visually-hidden">)</span></span>
          </button>)}
        </div>
        {days.length > 1 && <div className="date-strip" role="group" aria-label="Filtrar por día">
          <button type="button" aria-pressed={!day} onClick={() => setDay(null)}><span>Todos</span><strong>{inTab.length}</strong></button>
          {days.map((key) => {
            const date = new Date(`${key}T12:00:00`);
            const today = key === dayOf(new Date().toISOString());
            return <button key={key} type="button" aria-pressed={day === key} onClick={() => setDay(key)}
              aria-label={date.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}>
              <span>{today ? "Hoy" : date.toLocaleDateString("es-MX", { weekday: "short" }).replace(".", "")}</span>
              <strong>{date.getDate()}</strong>
              <span>{date.toLocaleDateString("es-MX", { month: "short" }).replace(".", "")}</span>
            </button>;
          })}
        </div>}
        <Field label="Buscar equipo" htmlFor="match-search">
          <input id="match-search" type="search" className="sk-input" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        {visible.length === 0 ? <EmptyState title="Sin partidos aquí" />
          : <ul className="plain-list match-list match-board-list">
            {visible.slice(0, limit).map((m) => <MatchItem key={m.id} match={m} venues={state.data!.venues} timezone={state.data!.timezone}
              canEdit={state.data!.canEdit} canAssign={state.data!.canAssign} referees={state.data!.referees} act={act} />)}
          </ul>}
        {visible.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + 40)}>Ver más partidos ({visible.length - limit} restantes)</Button>}
      </>}
    </div>
  );
}

type Mode = null | "reschedule" | "suspend" | "cancel" | "void" | "forfeit" | "reopen";

function MatchItem({ match, venues, timezone, canEdit, canAssign, referees, act }: {
  match: Match; venues: Venue[]; timezone: string; canEdit: boolean; canAssign: boolean; referees: Referee[];
  act: (match: Match, run: () => PromiseLike<{ error: { code?: string; message: string; hint?: string } | null }>, ok: string, demo: Partial<Match>) => Promise<boolean>;
}) {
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
    await act(match, () => supabase.rpc("assign_match_referee", { p_match: match.id, p_referee: referee || null }),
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
  return <li className={`match-item match-item--${match.status}`}>
    <Scoreboard status={match.status} home={match.homeTeam ?? { name: match.home }} away={match.awayTeam ?? { name: match.away }}
      homeScore={match.home_score} awayScore={match.away_score} extra={shootout(match)}
      top={matchStageLabel(match)} sub={match.competition}
      chip={<Badge tone={status.tone}>{status.label}</Badge>} />
    <span className="match-item__when">{fmtDate(match.scheduled_at, timezone)} · {venueName ?? "Sede por definir"}{match.field_number ? ` · Cancha ${match.field_number}` : ""}
      {match.changes > 0 && <> · <Badge>Reprogramado</Badge></>}</span>
    {["submitted", "approved", "forfeit"].includes(match.status) && !preview &&
      <Link className="match-report-link" to={`/partido/${match.id}/resumen`} aria-label={`Ver resumen de ${label}`}>Ver resumen del partido →</Link>}
    {match.result_note && (["suspended", "cancelled", "forfeit"].includes(match.status) || (match.status === "scheduled" && match.changes > 0)) && <span className="sk-help">Motivo: {match.result_note}</span>}
    {canAssign && ["scheduled", "suspended"].includes(match.status) && !preview
      ? <label className="referee-pick"><span className="sk-muted">Árbitro</span>
        <select className="sk-select" aria-label={`Árbitro de ${label}`} value={match.referee_id ?? ""} disabled={busy}
          onChange={(e) => void assignReferee(e.target.value)}>
          <option value="">{referees.length ? "Sin árbitro" : "Invita árbitros desde el panel"}</option>
          {referees.map((r) => <option key={r.id} value={r.id}>{r.display_name}</option>)}
        </select></label>
      : refereeName && <span className="sk-muted">Árbitro: {refereeName}</span>}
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
        <Button variant="ghost" onClick={() => open("reopen")}>Devolver al árbitro</Button>
      </>}
      {editable && <Button variant={match.status === "scheduled" ? "ghost" : "primary"} onClick={() => open("reschedule")}>{match.scheduled_at ? "Reprogramar" : "Poner fecha"}</Button>}
      {["scheduled", "in_progress"].includes(match.status) && <Button variant="ghost" onClick={() => open("suspend")}>Suspender</Button>}
      {match.status === "scheduled" && <Button variant="ghost" onClick={() => open("cancel")}>Cancelar</Button>}
      {match.status !== "cancelled" && !["approved", "forfeit"].includes(match.status) && <Button variant="ghost" onClick={() => { setScore({ home: 3, away: 0 }); open("forfeit"); }}>Por default</Button>}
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
  </li>;
}
