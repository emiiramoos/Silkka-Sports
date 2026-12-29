import { Link } from "react-router";
import { Alert } from "@silkka/ui";
import { trialDate, trialDaysLeft } from "../lib/trial.ts";

/** L8 · Aviso de la prueba gratis en el panel: cuánto queda, o que ya terminó y sigue en solo lectura. */
export function TrialNotice({ until }: { until?: string | null }) {
  const left = trialDaysLeft(until);
  if (left === null || !until) return null;
  if (!left) return <Alert tone="danger">Tu prueba gratis terminó el {trialDate(until)}. Tus datos están a salvo: puedes verlos y descargarlos, pero no cambiarlos. Para seguir con tu liga, <Link to="/contacto">escríbenos</Link>.</Alert>;
  return <Alert tone={left <= 7 ? "warning" : undefined}><strong>Prueba gratis: {left === 1 ? "te queda 1 día" : `te quedan ${left} días`}.</strong> Termina el {trialDate(until)}. Después podrás ver y descargar todo, pero no cambiarlo. Para seguir con tu liga, <Link to="/contacto">escríbenos</Link>.</Alert>;
}
