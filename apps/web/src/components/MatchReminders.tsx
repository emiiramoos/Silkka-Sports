import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { inIosApp, sendMatches, setReminders, type NativeMatch, type ReminderState } from "../lib/native.ts";
import "./install.css";

/** L11 · Solo en la app de iPhone: aviso una hora antes de cada partido y datos para el widget. */
export function MatchReminders({ matches }: { matches: NativeMatch[] }) {
  const [state, setState] = useState<ReminderState>();
  const key = JSON.stringify(matches);
  useEffect(() => {
    if (inIosApp()) void sendMatches(JSON.parse(key) as NativeMatch[]).then(setState);
  }, [key]);
  if (!state) return null;
  return <div className="match-reminders">
    <label><Bell size={20} aria-hidden /><span>Avisarme una hora antes de cada partido</span>
      <input type="checkbox" role="switch" checked={state.on} onChange={(event) => void setReminders(event.target.checked).then((next) => next && setState(next))} /></label>
    {state.denied && <p role="status">Los avisos están apagados en tu iPhone. Enciéndelos en Ajustes, Silkka, Notificaciones.</p>}
  </div>;
}
