import { useState } from "react";
import { Alert, Button, Card } from "@silkka/ui";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { trialDate, trialDaysLeft } from "../lib/trial.ts";

/** L8 · Alargar la prueba de una liga o dejarla activa cuando ya pagó. Pide el código por correo y queda en la bitácora. */
export function AdminTrial({ org, name, until, onChanged }: { org: string; name: string; until: string; onChanged: () => void }) {
  const confirm = useStepUp();
  const [days, setDays] = useState("15");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = trialDaysLeft(until);
  const amount = Number(days);
  const noteOk = note.trim().length >= 3 && !note.includes("@");

  async function change(extend: boolean) {
    setError(null);
    setBusy(true);
    try {
      if (!(await confirm(extend ? `¿Dar ${amount} días más de prueba a ${name}?` : `¿Dejar activa a ${name}? Su prueba deja de vencer. Hazlo solo si ya te pagó.`))) return;
      const result = await supabase.rpc("admin_set_trial", { p_org: org, p_days: extend ? amount : null, p_seen: until, p_note: note.trim() });
      if (result.error) return setError(friendlyError(result.error));
      setNote("");
      onChanged();
    } finally { setBusy(false); }
  }

  return <Card title="Prueba gratis">
    <div className="sk-stack">
      <p style={{ margin: 0 }}>{left ? <><strong>Le {left === 1 ? "queda 1 día" : `quedan ${left} días`}.</strong> Termina el {trialDate(until)}.</> : <><strong>Terminó el {trialDate(until)}.</strong> La liga está en solo lectura.</>}</p>
      <div className="admin-form-grid">
        <label className="sk-field" htmlFor="trial-note"><span className="sk-label">Motivo</span>
          <input className="sk-input" id="trial-note" maxLength={300} placeholder="Ej. Pagó por transferencia" autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <label className="sk-field" htmlFor="trial-days"><span className="sk-label">Días para alargar</span>
          <input className="sk-input" id="trial-days" type="number" inputMode="numeric" min={1} max={90} value={days} onChange={(event) => setDays(event.target.value)} /></label>
      </div>
      {!noteOk && <p className="sk-help">Escribe el motivo, sin correos, para usar los botones.</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="sk-row">
        <Button type="button" variant="accent" disabled={busy || !noteOk} onClick={() => void change(false)}>Ya pagó: dejar activa</Button>
        <Button type="button" variant="ghost" disabled={busy || !noteOk || !Number.isInteger(amount) || amount < 1 || amount > 90} onClick={() => void change(true)}>Alargar prueba</Button>
      </div>
    </div>
  </Card>;
}
