import { useState } from "react";
import { Alert, Badge, Button, Card, Skeleton } from "@silkka/ui";
import { LetterView } from "../components/TournamentLetters.tsx";
import { readAll } from "../lib/league-data.ts";
import { useSession } from "../lib/session.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { shortDate } from "../lib/tournament-term.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const reasons = ["Duración del torneo", "Incumplimiento de condiciones", "Uso indebido", "Otro motivo"];

async function load() {
  const [tournaments, categories, acts, letters] = await Promise.all([
    readAll((a, b) => supabase.rpc("admin_tournaments").order("alert_on", { ascending: false, nullsFirst: false })
      .order("competition_id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_categories").select("id,competition_id,name").order("name").order("id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_acts").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_letters").select("*").order("effective_on", { ascending: false }).order("id").range(a, b)),
  ]);
  return { tournaments, categories, acts, letters };
}

type Tournament = Awaited<ReturnType<typeof load>>["tournaments"][number];
const title = (t: Tournament) => [t.organization_name, t.league_name, t.tournament_name].join(" · ");

export function AdminTournaments() {
  const { session } = useSession();
  const state = useAsync(load, [session?.user.id]);
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filing, setFiling] = useState(false);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={3} />;
  const { tournaments, categories, acts, letters } = state.data;
  const alerts = tournaments.filter((t) => t.alert_on);
  const current = tournaments.find((t) => t.competition_id === selected);
  const pending = acts.filter((act) => !act.approved_at && tournaments.some((t) => t.competition_id === act.competition_id));
  async function save(request: PromiseLike<{ error: { message: string; code?: string } | null }>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request;
      if (result.error) return setError(friendlyError(result.error) ?? "No se pudo guardar el cambio.");
      setMessage(success);
      setFiling(false);
      select("");
      state.reload();
    } catch { setError("No se pudo confirmar el cambio. Actualiza la página."); }
    finally { setBusy(false); }
  }
  const disabled = state.loading || busy;
  const entry = (t: Tournament) => ({ p_org: t.organization_id, p_competition: t.competition_id });
  return <Card title="Vigencia de torneos" className="tournament-review">
    <div className="sk-stack">
      {error && <Alert tone="danger">{error}</Alert>}
      {message && <p role="status">{message}</p>}
      <div className="sk-row"><strong>Alertas semanales ({alerts.length})</strong>
        <Button variant="ghost" disabled={disabled} onClick={state.reload}>Actualizar bandeja</Button>
      </div>
      {alerts.map((t) => <div className="review-entry sk-stack" key={t.competition_id}>
        <strong>{title(t)}</strong>
        <span>Supera el máximo de {t.max_months} meses · {shortDate(t.starts_on)} al {shortDate(t.ends_on)}</span>
        <span>Aviso {t.reminder} · {shortDate(t.alert_on!)}</span>
        <div className="sk-row">
          <Button disabled={disabled} onClick={() => { select(t.competition_id); setFiling(true); requestAnimationFrame(() => document.getElementById("act-target")?.focus()); }}>Levantar acta</Button>
          <details><summary>Revisar alerta</summary>
            <form className="sk-stack" onSubmit={(e) => {
              e.preventDefault();
              void save(supabase.rpc("review_tournament", { ...entry(t), p_note: String(new FormData(e.currentTarget).get("note")) }), "Alerta revisada.");
            }}>
              <label>Nota de revisión<textarea className="sk-input" required name="note" maxLength={1500} /></label>
              <Button type="submit" disabled={disabled}>Marcar como revisada</Button>
            </form>
          </details>
        </div>
      </div>)}
      <details open={filing} onToggle={(e) => setFiling(e.currentTarget.open)}>
        <summary>Nueva acta de deshabilitación</summary>
        <label className="sk-field">Torneo afectado
          <select id="act-target" className="sk-select" value={selected} onChange={(e) => select(e.target.value)}>
            <option value="">Elige organización, liga y torneo</option>
            {tournaments.map((t) => <option key={t.competition_id} value={t.competition_id}>{title(t)}</option>)}
          </select>
        </label>
        {current && <form className="sk-stack" key={selected} onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const choices = data.getAll("reason").map(String);
          if (!choices.length) return setError("Elige al menos un motivo.");
          void save(supabase.rpc("file_tournament_act", { ...entry(current), p_category: String(data.get("category")) || undefined,
            p_reasons: choices, p_explanation: String(data.get("explanation")), p_evidence: String(data.get("evidence")) }),
          "Acta registrada. Falta la aprobación de otra persona de Silkka.");
        }}>
          <label>Alcance<select name="category" className="sk-select">
            <option value="">Todo el torneo</option>
            {categories.filter((c) => c.competition_id === selected).map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select></label>
          <fieldset><legend>Motivos para la carta</legend>
            {reasons.map((r) => <label key={r}><input type="checkbox" name="reason" value={r} />{r}</label>)}
          </fieldset>
          <label>Explicación para la liga<textarea className="sk-input" required name="explanation" maxLength={1500} /></label>
          <label>Evidencia interna<textarea className="sk-input" name="evidence" required maxLength={3000}
            defaultValue={current.alert_on ? `Alerta del ${shortDate(current.alert_on)}. Máximo de ${current.max_months} meses. Fechas del torneo ${current.starts_on} a ${current.ends_on}.` : ""} /></label>
          <Button type="submit" disabled={disabled}>Registrar acta</Button>
        </form>}
      </details>
      <strong>Actas pendientes ({pending.length})</strong>
      {pending.map((a) => {
        const t = tournaments.find((row) => row.competition_id === a.competition_id)!;
        const category = categories.find((c) => c.id === a.category_id);
        return <section key={a.id} className="review-entry sk-stack">
          <strong>{title(t)} · {category?.name ?? "Todo el torneo"}</strong>
          <small>Levantada por {a.created_by} · {new Date(a.created_at).toLocaleString("es-MX")}</small>
          <span>{a.reasons.join(", ")} · {a.explanation}</span>
          <span>Evidencia interna · {a.evidence}</span>
          {a.created_by === session?.user.id ? <Badge tone="warning">Requiere otra persona</Badge> :
            <details><summary>Aprobar acta</summary>
              <p>La deshabilitación tendrá efecto inmediato. La liga verá los motivos y la explicación en su carta.</p>
              <Button disabled={disabled} onClick={() => void save(supabase.rpc("approve_tournament_act", { p_org: a.organization_id, p_act: a.id }),
                "Deshabilitación confirmada. Carta disponible en el panel.")}>Confirmar deshabilitación</Button>
            </details>}
        </section>;
      })}
      <details><summary>Actas aprobadas ({acts.filter((a) => a.approved_at).length})</summary>
        {acts.filter((a) => a.approved_at).map((a) => <details key={a.id} className="review-entry">
          <summary>{letters.find((l) => l.id === a.id)?.target} · {new Date(a.approved_at!).toLocaleDateString("es-MX")}</summary>
          <p>Folio {a.id}</p>
          <p>Levantada por {a.created_by} · {new Date(a.created_at).toLocaleString("es-MX")}</p>
          <p>Aprobada por {a.approved_by} · {new Date(a.approved_at!).toLocaleString("es-MX")}</p>
          <p>{a.reasons.join(", ")} · {a.explanation}</p>
          <p>Evidencia interna · {a.evidence}</p>
        </details>)}
      </details>
      <details><summary>Cartas emitidas ({letters.length})</summary>
        {letters.map((l) => <LetterView key={l.id} letter={l} />)}
      </details>
    </div>
  </Card>;
}
