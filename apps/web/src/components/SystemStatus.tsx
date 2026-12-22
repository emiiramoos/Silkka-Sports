import { useEffect } from "react";
import { Alert, Badge, Card } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const when = (iso: string) => new Date(iso).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });

/** Superadmin · Lo que encontró la revisión automática (cada 10 minutos). */
export function SystemStatus() {
  const { data, error, reload } = useAsync(async () => must(await supabase.rpc("admin_system_status")), []);
  // La pestaña puede quedarse abierta: un «sin alertas» viejo no debe seguir en verde.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    const timer = setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [reload]);
  if (error) return <Alert tone="danger">No pudimos revisar el sistema: {error}</Alert>;
  if (!data) return null;
  const ok = data.running && !data.problems.length;
  return <Card title="Estado del sistema">
    <div className="sk-stack">
      {!data.running && (data.checked_at ? <Alert tone="danger">La revisión automática está detenida.</Alert> : <Alert>La primera revisión corre en menos de 10 minutos.</Alert>)}
      {data.problems.map((p) => <Alert key={p.code} tone="danger">{p.detail} Desde {when(p.since)}.</Alert>)}
      {!data.emails_ready && <Alert tone="warning">Los avisos por correo no pueden salir: falta configurar el correo de Silkka.</Alert>}
      {ok && <p><Badge tone="success">Sin alertas en la última revisión</Badge></p>}
      <p className="sk-help">{data.checked_at && `Última revisión: ${when(data.checked_at)} · `}Base de datos: {data.database_mb} de {data.limit_mb.toLocaleString("es-MX")} MB.</p>
      {data.errors.length > 0 && <details>
        <summary>Tipos de falla de pantalla en 7 días ({data.errors.length})</summary>
        <ul>{data.errors.map((e) => <li key={e.page + e.message}><strong>{e.page}</strong> {e.message} <span className="sk-help">{e.hits} {e.hits === 1 ? "vez" : "veces"}, última {when(e.last_seen)}</span></li>)}</ul>
      </details>}
    </div>
  </Card>;
}
