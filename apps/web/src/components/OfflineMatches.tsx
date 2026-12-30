import { ArrowRight, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert } from "@silkka/ui";
import { readLocal } from "../lib/credentials.ts";
import { savedMatches } from "../lib/saved-matches.ts";

export function useOffline() {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return offline;
}

/** Al abrir Silkka sin señal: los partidos guardados en el teléfono se pueden seguir capturando. */
export function OfflineMatches({ userId }: { userId: string }) {
  const [matches] = useState(() => savedMatches(userId));
  const [credential] = useState(() => Boolean(readLocal<unknown[]>(`silkka.credentials.${userId}`)?.length));
  return <section className="sk-container section sk-stack account-page">
    <h1>Estás sin señal</h1>
    {matches.length ? <>
      <p>Puedes seguir con los partidos que ya abriste en este teléfono. Lo que captures se envía cuando vuelva la señal.</p>
      <div className="account-choices">{matches.map(({ id, name, at }) => <Link key={id} className="sk-card choice-tile" to={`/arbitro/partido/${id}`}>
        <span className="choice-tile__icon"><WifiOff size={20} aria-hidden /></span>
        <strong>{name}</strong>
        {at && <span>{new Date(at).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}</span>}
        <ArrowRight className="choice-tile__go" size={18} aria-hidden />
      </Link>)}</div>
    </> : !credential && <Alert tone="warning">Esta pantalla necesita internet. Se abre sola cuando vuelva la señal.</Alert>}
    {credential && <div className="account-links"><Link className="sk-btn sk-btn--primary" to="/mi-credencial">Ver mi credencial</Link></div>}
  </section>;
}
