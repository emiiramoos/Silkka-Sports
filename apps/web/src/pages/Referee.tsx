import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { OfflineEventQueue, scoreFromEvents, type MatchEvent, type MatchEventType, type QueueStorage } from "@silkka/shared";
import { Alert, Badge, Button, Card, EmptyState, GradientMeter, Skeleton } from "@silkka/ui";
import { fmtDate } from "../lib/league-data.ts";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { MatchCheckin, type CheckinResult, type Registration, type RosterPlayer } from "../components/MatchCheckin.tsx";
import { enqueueCheckin, isCurrentCredential, readLocal, writeLocal, type CheckinItem } from "../lib/credentials.ts";
import { downloadRosterPhotos } from "../lib/roster-photos.ts";
import { must, useAsync } from "../lib/useAsync.ts";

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

function MatchStatus({ status }: { status: keyof typeof MATCH_STATUS }) {
  return <Badge tone={status === "in_progress" ? "success" : status === "submitted" ? "warning" : undefined}>{MATCH_STATUS[status]}</Badge>;
}

export function RefereeHome() {
  const { session } = useSession();
  const state = useAsync(async () => {
    if (preview) return (await import("../preview/data.ts")).refereeMatches;
    const refs = must(await supabase.from("referees").select("id, organization_id").eq("user_id", session?.user.id ?? "").eq("status", "active"));
    if (!refs.length) return [];
    return must(
      await supabase.from("matches").select("id, round, scheduled_at, status, home:teams!matches_organization_id_home_team_id_fkey(name), away:teams!matches_organization_id_away_team_id_fkey(name)")
        .in("referee_id", refs.map((r) => r.id)).in("status", ["scheduled", "in_progress", "submitted"]).order("scheduled_at").limit(20),
    );
  }, [session?.user.id]);

  return (
    <div className="sk-container section sk-stack referee">
      <h1 style={{ margin: 0 }}>Mis partidos</h1>
      {state.loading ? <Skeleton /> : state.error ? <Alert tone="danger">{state.error}</Alert> : !state.data?.length ? <EmptyState icon="🟨" title="No tienes partidos asignados" /> : (
        state.data.map((m) => (
          <Link key={m.id} to={`/arbitro/partido/${m.id}`} className="sk-card card-link">
            <p className="sk-meta" style={{ margin: 0 }}>Jornada {m.round} · {fmtDate(m.scheduled_at)}</p>
            <strong>{(m.home as unknown as { name: string })?.name ?? "Local"} vs {(m.away as unknown as { name: string })?.name ?? "Visitante"}</strong>
            <div><MatchStatus status={m.status} /></div>
          </Link>
        ))
      )}
    </div>
  );
}

const EVENT_LABEL: Partial<Record<MatchEventType, string>> = { goal: "Gol", own_goal: "Autogol", yellow_card: "Amarilla", red_card: "Roja" };

export function MatchCapture() {
  const { matchId = "" } = useParams();
  const { session } = useSession();
  const userId = session?.user.id;
  return userId && <MatchWorkspace key={`${userId}:${matchId}`} matchId={matchId} userId={userId} />;
}

interface CaptureSnapshot {
  match: Pick<Tables<"matches">, "id" | "organization_id" | "status" | "home_team_id" | "away_team_id">;
  teams: { id: string; name: string }[];
  roster: RosterPlayer[];
  synced: MatchEvent[];
  registered: Registration[];
  downloadedAt: string;
  requiresCheckin: boolean;
}

function MatchWorkspace({ matchId, userId }: { matchId: string; userId: string }) {
  const online = useOnline();
  const localKey = `silkka.match.${userId}.${matchId}`;
  const checkinKey = `${localKey}.checkins`;
  const queue = useMemo(() => new OfflineEventQueue(preview ? { load: () => [], save: () => {} } : new LocalStorageQueue(`silkka.queue.${matchId}`)), [matchId]);
  const [pending, setPending] = useState<MatchEvent[]>(() => queue.pending());
  const [checkins, setCheckins] = useState<CheckinItem[]>(() => preview ? [] : readLocal<CheckinItem[]>(checkinKey) ?? []);
  const [outcomes, setOutcomes] = useState<CheckinResult[]>(() => preview ? [] : readLocal<CheckinResult[]>(`${localKey}.outcomes`) ?? []);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const syncing = useRef(false);

  const state = useAsync(async (): Promise<CaptureSnapshot> => {
    if (preview) return (await import("../preview/credentials.ts")).demoCapture(matchId);
    const cached = () => {
      const saved = readLocal<CaptureSnapshot>(localKey);
      if (saved) return saved;
      throw new Error("Conéctate para descargar la plantilla de este partido.");
    };
    if (!online) return cached();

    const matchResult = await supabase.from("matches").select("id, organization_id, status, home_team_id, away_team_id, competition_id").eq("id", matchId).single();
    if (matchResult.error && matchResult.status === 0) return cached();
    const match = must(matchResult);
    const [teams, roster, events, registered] = await Promise.all([
      supabase.from("teams").select("id, name").in("id", [match.home_team_id, match.away_team_id]),
      supabase.rpc("referee_match_roster", { p_match: matchId }),
      supabase.from("match_events").select("client_event_id, match_id, type, team_id, player_id, minute").eq("match_id", matchId),
      supabase.from("match_checkins").select("player_id, review_status").eq("match_id", matchId),
    ]);
    if ([teams, roster, events, registered].some((response) => response.error && response.status === 0)) return cached();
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
    const snapshot = {
      match, teams: must(teams), roster: await downloadRosterPhotos(players, readLocal<CaptureSnapshot>(localKey)?.roster ?? []), registered: must(registered),
      downloadedAt: new Date().toISOString(),
      requiresCheckin: players[0]?.require_checkin ?? true,
      synced: must(events).map((e) => ({
        clientEventId: e.client_event_id, matchId: e.match_id, type: e.type, teamId: e.team_id, playerId: e.player_id, minute: e.minute,
      })),
    };
    if (!writeLocal(localKey, snapshot)) setError("No se pudo guardar la plantilla en este dispositivo. La captura sin señal puede quedar limitada.");
    return snapshot;
  }, [matchId, online, localKey]);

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
    if (syncing.current) return;
    syncing.current = true;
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
        const sent = new Set(batch.map((item) => item.client_checkin_id));
        const remaining = (readLocal<CheckinItem[]>(checkinKey) ?? []).filter((item) => !sent.has(item.client_checkin_id));
        if (!writeLocal(checkinKey, remaining)) throw new Error("No se pudo actualizar la cola de registros.");
        setCheckins(remaining);
        setRegistrations(registered);
        setOutcomes(merged);
        if (remaining.length) {
          state.reload();
          return;
        }
      }

      if (!batch.length && snapshot.requiresCheckin && queue.pending().length) known = await readRegistrations();
      const rejected = new Set([
        ...[...known.values()].filter((row) => row.review_status === "rejected").map((row) => row.player_id),
        ...newOutcomes.filter((result) => result.rejected && !known.has(result.playerId)).map((result) => result.playerId),
        ...outcomes.filter((result) => result.rejected && !known.has(result.playerId)).map((result) => result.playerId),
      ]);
      let omitted = 0;
      const result = await queue.flush(async (events) => {
        const eligible = events.filter((event) => !snapshot.requiresCheckin || !event.playerId || !rejected.has(event.playerId));
        omitted = events.length - eligible.length;
        if (eligible.length) {
          const { error } = await supabase.from("match_events").upsert(
            eligible.map((e) => ({ organization_id: snapshot.match.organization_id, match_id: e.matchId, client_event_id: e.clientEventId, type: e.type, team_id: e.teamId, player_id: e.playerId, minute: e.minute ?? null })),
            { onConflict: "match_id,client_event_id", ignoreDuplicates: true },
          );
          if (error) throw new Error(friendlyError(error) ?? error.message);
        }
        return { acceptedIds: events.map((e) => e.clientEventId) };
      });
      setPending(queue.pending());
      if (result.sent) {
        const sent = result.sent - omitted;
        setMsg(`Sincronizado · ${sent} evento(s) sincronizado(s).${omitted ? ` ${omitted} evento(s) sin enviar por rechazo del registro.` : ""}`);
        state.reload();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!preview && online && !state.loading && !state.error && state.data && (checkins.length || pending.length)) void flush(state.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, state.loading, state.error, state.data, retry]);

  if (!state.data && state.loading) return <div className="sk-container section"><Skeleton lines={6} /></div>;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  const { match, teams, roster, synced, requiresCheckin, downloadedAt } = state.data;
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

  const tName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const all = [...new Map([...synced, ...pending].map((event) => [event.clientEventId, event])).values()];
  const score = scoreFromEvents(all, match.home_team_id, match.away_team_id);
  const lastMinute = all.reduce<number | undefined>((latest, event) =>
    event.minute == null ? latest : Math.max(latest ?? 0, event.minute), undefined);
  const editable = match.status === "scheduled" || match.status === "in_progress";

  function add(type: MatchEventType, teamId: string, playerId: string | null) {
    try {
      queue.enqueue({ clientEventId: crypto.randomUUID(), matchId, type, teamId, playerId, minute: null });
      setPending(queue.pending());
      setRetry((current) => current + 1);
    } catch {
      setError("No se pudo guardar el evento en este dispositivo.");
    }
  }

  async function submit() {
    setError(null);
    if (pending.length || checkins.length || busy) return setError("Sincroniza los registros y eventos pendientes antes de enviar el acta.");
    const { data, error } = await supabase.rpc("submit_match_result", { p_match: matchId, p_home: score.home, p_away: score.away });
    if (error) return setError(friendlyError(error));
    setMsg(data === "approved" ? "Acta enviada y aprobada automáticamente." : "Acta enviada. Pendiente de aprobación del organizador.");
    state.reload();
  }

  return (
    <div className="sk-container section sk-stack referee">
      <div className="sk-row referee__top">
        <Link to="/arbitro">← Mis partidos</Link>
        <MatchStatus status={match.status === "scheduled" && all.length > 0 ? "in_progress" : match.status} />
      </div>
      {!online && !preview && <Alert tone="warning">Sin conexión · se guarda en tu teléfono</Alert>}
      <Card className="referee__score">
        <div className="sk-score">
          <strong>{tName(match.home_team_id)}</strong>
          <span className="sk-score__value" aria-live="polite">{score.home} – {score.away}</span>
          <strong style={{ textAlign: "right" }}>{tName(match.away_team_id)}</strong>
        </div>
        <GradientMeter label="Último minuto registrado" {...(lastMinute === undefined ? {} : { value: lastMinute })}
          max={Math.max(90, lastMinute ?? 0)} from={lastMinute === undefined ? "Sin minuto registrado" : `Minuto ${lastMinute}`}
          to={lastMinute === undefined ? undefined : `Escala · ${Math.max(90, lastMinute)} min`}
          text={lastMinute === undefined ? "Sin minuto registrado" : `Último minuto registrado: ${lastMinute}`} icon="⚽︎" />
        {pending.length > 0 && <p className="sk-help">{pending.length} evento(s) pendientes de sincronizar.</p>}
      </Card>
      {msg && <Alert>{msg}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      {online && !preview && error && (checkins.length > 0 || pending.length > 0) &&
        <Button disabled={busy} onClick={() => setRetry((current) => current + 1)}>Reintentar sincronización</Button>}
      {(requiresCheckin || registered.length > 0) && <MatchCheckin roster={roster} downloadedAt={downloadedAt} registered={registered}
        results={outcomes} home={match.home_team_id} away={match.away_team_id} teamName={tName}
        disabled={!editable} syncing={busy} pending={checkins.length} onConfirm={register} />}

      {editable ? (
        <div className="capture-grid">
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
                            disabled={preview || busy} onClick={() => add(type, tid, p.player_id)}>
                            {type === "goal" ? <span className="roster__ball" aria-hidden>⚽︎</span> : <svg width="15" height="19" viewBox="0 0 15 19" aria-hidden="true"><rect x="2" y="1" width="11" height="17" rx="2" /></svg>}
                          </button>
                          {count > 0 && <span className="roster__count" aria-label={`${EVENT_LABEL[type]}: ${count}`}>{count}</span>}
                        </span>;
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      ) : (
        <Alert>Este partido ya no admite captura.</Alert>
      )}
      {editable && <Button size="lg" variant="accent" block onClick={submit} disabled={!online || preview || busy || state.loading}>Enviar acta ({score.home} – {score.away})</Button>}
    </div>
  );
}
