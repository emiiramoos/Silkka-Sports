import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { BrandMark } from "@silkka/ui";
import { CalendarDays, Check, ClipboardCheck, House, UserRound, WifiOff } from "lucide-react";
import { Avatar } from "../components/Avatar.tsx";
import { CredentialQr } from "../components/CredentialCard.tsx";
import { ScoreRow } from "../components/Scoreboard.tsx";
import "./cinematic.css";

const screens = {
  organizador: "Equipo de trabajo", arbitro: "Acta del partido", entrenador: "Mis partidos",
  jugador: "Mi credencial", aficionado: "Tabla de posiciones",
};
type Role = { id: keyof typeof screens; title: string; steps: readonly string[] };

function RoleScreen({ id }: Pick<Role, "id">) {
  const match = <ScoreRow home={{ name: "Club Cima" }} away={{ name: "Club Brisa" }}
    status={id === "arbitro" ? "in_progress" : "approved"} homeScore={2} awayScore={1}
    side={id === "arbitro" ? "Segundo tiempo · 66′" : "Jornada 6 · Finalizado"} />;
  return <div className="guide-device" role="group" aria-label={`Ejemplo de ${screens[id]} con datos ficticios`}>
    <div className="device-top"><BrandMark /><small>DEMO</small></div>
    <strong>{screens[id]}</strong>
    <small>Liga del Valle · Datos ficticios</small>
    {id === "organizador" && <ul>
      {[["Ana López", "Propietaria"], ["Mara Vega", "Coordinadora"], ["Luis Torres", "Árbitro"], ["Carlos Ruiz", "Administrador"]].map(([name, role]) =>
        <li key={name}><Avatar name={name!} /><span>{name}<small>{role}</small></span><Check size={17} aria-hidden /></li>)}
    </ul>}
    {id === "arbitro" && <>{match}<ul>
      <li>23′<b>Gol · Iván Robles</b></li><li>58′<b>Gol · Leo Gámez</b></li><li>66′<b>Gol · Iván Robles</b></li>
      <li><WifiOff size={16} aria-hidden /> Guardada sin señal</li>
    </ul></>}
    {id === "entrenador" && <>{match}<ScoreRow home={{ name: "Club Cima" }} away={{ name: "Real Unión" }}
      status="scheduled" side="Jornada 7 · Sábado · 17:00" meta="Cancha 1" /></>}
    {id === "jugador" && <div className="device-pass"><Avatar name="Jorge Ríos" /><b>Jorge Ríos</b>
      <span>Real Unión · N.º 10</span><CredentialQr token="DEMO-FICTICIA" /></div>}
    {id === "aficionado" && <ol>{["Deportivo Norte", "Real Unión", "Atlético Maya", "Club Brisa", "FC Cancún"].map((name, i) =>
      <li key={name}>{i + 1}<Avatar name={name} />{name}<b>{[16,13,12,10,7][i]} pts</b></li>)}</ol>}
    <div className="device-bar" aria-hidden="true"><House /><CalendarDays /><ClipboardCheck /><UserRound /></div>
  </div>;
}

/** Recorrido vertical. Inicio, Fin y flechas llevan el foco a la sección correspondiente. */
export function RoleGuide({ roles }: { roles: readonly Role[] }) {
  const [active, setActive] = useState(0);
  const { hash } = useLocation();
  useEffect(() => {
    const index = roles.findIndex((role) => hash === "#" + role.id);
    if (index >= 0) setActive(index);
  }, [hash, roles]);
  return <section className="night-section guide">
    <div className="night-wrap">
      <h2>El recorrido por rol</h2>
      <div className="cinema-coverflow" tabIndex={0} role="group" aria-label="Pantallas por rol. Usa las flechas para navegar."
        onKeyDown={(event) => {
          const next = { Home: 0, End: roles.length - 1, ArrowLeft: active - 1, ArrowRight: active + 1 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          const role = roles[next];
          if (role) document.getElementById(role.id)?.focus();
        }}>
        <span className="sk-visually-hidden" aria-live="polite">{roles[active]?.title}</span>
        {roles.map(({ id, title, steps }, i) => <article key={id} id={id} tabIndex={-1}
          data-scene onFocus={() => setActive(i)} aria-labelledby={`role-${id}`}>
          <div><h3 id={`role-${id}`}>{title}</h3>
            <ol className="guide-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
          </div>
          <RoleScreen id={id} />
        </article>)}
      </div>
    </div>
  </section>;
}
