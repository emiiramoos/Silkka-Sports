import { CircleDot, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { OfflineEventQueue, scoreFromEvents, type MatchEvent, type MatchEventType, type QueueStorage } from "@silkka/shared";
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from "@silkka/ui";
import { fmtDate } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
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

export function RefereeHome() {
  const { session } = useSession();
  const state = useAsync(async () => {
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
            <p className="sk-eyebrow" style={{ margin: 0 }}>Jornada {m.round} · {fmtDate(m.scheduled_at)}</p>
            <strong>{(m.home as unknown as { name: string })?.name ?? "Local"} vs {(m.away as unknown as { name: string })?.name ?? "Visitante"}</strong>
            <div><Badge tone={m.status === "submitted" ? "warning" : undefined}>{m.status === "submitted" ? "Acta enviada" : "Por jugar"}</Badge></div>
          </Link>
        ))
      )}
    </div>
  );
}

const EVENT_LABEL: Partial<Record<MatchEventType, string>> = { goal: "Gol", own_goal: "Autogol", yellow_card: "Amarilla", red_card: "Roja" };

export function MatchCapture() {
  const { matchId = "" } = useParams();
  const online = useOnline();
  const queue = useMemo(() => new OfflineEventQueue(new LocalStorageQueue(`silkka.queue.${matchId}`)), [matchId]);
  const [pending, setPending] = useState<MatchEvent[]>(() => queue.pending());
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const state = useAsync(async () => {
    const match = must(await supabase.from("matches").select("*").eq("id", matchId).single());
    const teams = must(await supabase.from("teams").select("id, name").in("id", [match.home_team_id, match.away_team_id]));
    const roster = must(await supabase.from("public_players").select("id, display_name, jersey_number, team_id").in("team_id", [match.home_team_id, match.away_team_id]).order("jersey_number"));
    const synced = must(await supabase.from("match_events").select("client_event_id, match_id, type, team_id, player_id").eq("match_id", matchId));
    return { match, teams, roster, synced };
  }, [matchId]);

  async function flush() {
    setError(null);
    try {
      const org = state.data?.match.organization_id;
      const r = await queue.flush(async (events) => {
        const { error } = await supabase.from("match_events").upsert(
          events.map((e) => ({ organization_id: org as string, match_id: e.matchId, client_event_id: e.clientEventId, type: e.type, team_id: e.teamId, player_id: e.playerId, minute: e.minute ?? null })),
          { onConflict: "match_id,client_event_id", ignoreDuplicates: true },
        );
        if (error) throw new Error(friendlyError(error) ?? error.message);
        return { acceptedIds: events.map((e) => e.clientEventId) };
      });
      setPending(queue.pending());
      if (r.sent) {
        setMsg(`${r.sent} evento(s) sincronizado(s).`);
        state.reload();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    if (online && pending.length && state.data) void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, state.data]);

  if (state.loading) return <div className="sk-container section"><Skeleton lines={6} /></div>;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  const { match, teams, roster, synced } = state.data;
  const tName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const all: MatchEvent[] = [
    ...synced.map((e) => ({ clientEventId: e.client_event_id, matchId: e.match_id, type: e.type, teamId: e.team_id, playerId: e.player_id })),
    ...pending,
  ];
  const score = scoreFromEvents(all, match.home_team_id, match.away_team_id);
  const editable = match.status === "scheduled" || match.status === "in_progress";

  function add(type: MatchEventType, teamId: string, playerId: string | null) {
    queue.enqueue({ clientEventId: crypto.randomUUID(), matchId, type, teamId, playerId, minute: null });
    setPending(queue.pending());
    if (online) void flush();
  }

  async function submit() {
    setError(null);
    if (pending.length) return setError("Sincroniza los eventos pendientes antes de enviar el acta.");
    const { data, error } = await supabase.rpc("submit_match_result", { p_match: matchId, p_home: score.home, p_away: score.away });
    if (error) return setError(friendlyError(error));
    setMsg(data === "approved" ? "Acta enviada y aprobada automáticamente." : "Acta enviada. Pendiente de aprobación del organizador.");
    state.reload();
  }

  return (
    <div className="sk-container section sk-stack referee">
      <div className="sk-row" style={{ justifyContent: "space-between" }}>
        <Link to="/arbitro">← Mis partidos</Link>
        <Badge tone={online ? "success" : "warning"}>{online ? "En línea" : "Sin conexión — se guardará localmente"}</Badge>
      </div>
      <Card>
        <div className="sk-score">
          <strong>{tName(match.home_team_id)}</strong>
          <span className="sk-score__value" aria-live="polite">{score.home} – {score.away}</span>
          <strong style={{ textAlign: "right" }}>{tName(match.away_team_id)}</strong>
        </div>
        {pending.length > 0 && <p className="sk-help">{pending.length} evento(s) pendientes de sincronizar.</p>}
      </Card>
      {msg && <Alert>{msg}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      {editable ? (
        <div className="capture-grid">
          {[match.home_team_id, match.away_team_id].map((tid) => (
            <Card key={tid} title={tName(tid)}>
              <ul className="plain-list roster">
                {roster.filter((p) => p.team_id === tid).map((p) => (
                  <li key={p.id as string} className="roster__row">
                    <span><strong>{p.jersey_number}</strong> {p.display_name}</span>
                    <span className="sk-row">
                      {(["goal", "yellow_card", "red_card"] as MatchEventType[]).map((t) => (
                        <button key={t} className={`sk-btn roster__btn roster__btn--${t}`} aria-label={`${EVENT_LABEL[t]} ${p.display_name}`} onClick={() => add(t, tid, p.id as string)}>{t === "goal" ? <CircleDot size={16} aria-hidden /> : <Square size={15} fill="currentColor" aria-hidden />} {EVENT_LABEL[t]}</button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      ) : (
        <Alert>Este partido ya no admite captura (estado: {match.status}).</Alert>
      )}
      {editable && <Button size="lg" variant="accent" block onClick={submit} disabled={!online}>Enviar acta ({score.home} – {score.away})</Button>}
    </div>
  );
}
