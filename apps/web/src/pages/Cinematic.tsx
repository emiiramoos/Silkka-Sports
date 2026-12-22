import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { PhoneShots } from "../components/site/PanelShots.tsx";
import "./cinematic.css";

// Pantallas reales de la app con la liga ficticia. Se regeneran con tools/sitio/capturas.mjs.
const screens = {
  organizador: [["partidos-m", "Partidos con acta por aprobar y botón Aprobar acta"], ["equipo-m", "Equipo de trabajo con el rol de cada persona"]],
  arbitro: [["acta-m", "Captura del partido: marcador, reloj y botones de gol y tarjetas por jugador"], ["arbitro-m", "Mis partidos: el de hoy y los próximos"]],
  entrenador: [["portal-calendario-m", "Calendario del portal con los partidos de la jornada"]],
  jugador: [["credencial-m", "Credencial digital con nombre, equipo, número y código QR"]],
  aficionado: [["portal-tabla-m", "Tabla de posiciones en el portal público"]],
} as const;
type Role = { id: keyof typeof screens; title: string; steps: readonly string[] };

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
            <ol className="guide-steps">{steps.map((step, index) => <li key={step}><LedBoard value={`0${index + 1}`} />{step}</li>)}</ol>
          </div>
          <PhoneShots shots={screens[id]} label={`Pantallas de ${title} con datos ficticios`} />
        </article>)}
      </div>
    </div>
  </section>;
}
