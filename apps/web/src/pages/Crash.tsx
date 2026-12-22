import { useEffect } from "react";
import { RotateCw } from "lucide-react";
import { useRouteError } from "react-router";
import { MatchObject } from "../components/site/MatchObject.tsx";
import { reportError } from "../lib/report-error.ts";

/** Una pantalla falló: se avisa a Silkka y la persona puede volver a cargar sin quedarse en blanco. */
export function Crash() {
  const error = useRouteError();
  useEffect(() => reportError(error), [error]);
  return <main className="night offside">
    <div className="night-wrap">
      <div role="alert">
        <h1>Esta pantalla falló</h1>
        <p>Lo que ya guardaste sigue ahí.</p>
        <div className="h-actions">
          <button type="button" className="h-btn h-btn--volt" onClick={() => window.location.reload()}>Volver a cargar <RotateCw size={18} aria-hidden /></button>
          <a className="h-btn h-btn--line" href="/">Inicio</a>
        </div>
      </div>
      <div className="offside-cards" aria-hidden="true"><MatchObject name="tarjetas" /></div>
    </div>
  </main>;
}
