import { useState } from "react";
import { useActiveSlide } from "../useActiveSlide.ts";
import { media } from "./Stage.tsx";
import "./panel-shots.css";

// Capturas de la app con la liga ficticia (tools/sitio/capturas.mjs). Vuelve a generarlas si cambia el panel.
const shot = (name: string) => media(`panel/${name}.webp`);

const VIEWS = [
  ["resumen", "Resumen", "Resumen de la liga: equipos, jugadores, credenciales, partidos, jornada actual y pendientes"],
  ["partidos", "Partidos", "Partidos con acta por aprobar: marcador, cancha, árbitro y botón para aprobar"],
  ["tabla", "Tabla", "Tabla de la fase regular con partidos jugados, diferencia de goles y puntos"],
  ["rankings", "Rankings", "Rankings del torneo: líder, goleo y los mejores cinco equipos"],
] as const;

export function PanelTour() {
  const strip = useActiveSlide<HTMLDivElement>('[aria-selected="true"]');
  const [view, setView] = useState(0);
  const [, label, alt] = VIEWS[view]!;
  return <div className="panel-tour">
    <div ref={strip} className="panel-tour__tabs" role="tablist" aria-label="Pantallas del panel">
      {VIEWS.map(([id, name], index) => <button key={id} type="button" role="tab" id={`panel-tab-${id}`} aria-controls="panel-view"
        aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)}
        onKeyDown={(event) => {
          const last = VIEWS.length - 1;
          const next = { ArrowLeft: index ? index - 1 : last, ArrowRight: index < last ? index + 1 : 0, Home: 0, End: last }[event.key];
          if (next == null) return;
          event.preventDefault();
          setView(next);
          strip.current?.querySelectorAll("button")[next]?.focus();
        }}>{name}</button>)}
    </div>
    <div className="panel-frame" role="tabpanel" id="panel-view" aria-labelledby={`panel-tab-${VIEWS[view]![0]}`}>
      <div className="panel-frame__bar" aria-hidden="true"><i /><i /><i /><span>Panel de Silkka Sports · Datos ficticios</span></div>
      <div className="panel-frame__screen">
        {VIEWS.map(([id], index) => <picture key={id} hidden={index !== view}>
          <source media="(max-width: 700px)" srcSet={shot(id + "-m")} width="780" height="1600" />
          <img src={shot(id)} width="2880" height="1800" loading="lazy" decoding="async" alt={index === view ? alt : ""} />
        </picture>)}
      </div>
      <span className="sk-visually-hidden" aria-live="polite">{label}</span>
    </div>
  </div>;
}

/** Una o dos pantallas de celular de la app. La primera es la principal. */
export function PhoneShots({ shots, label }: { shots: readonly (readonly [string, string])[]; label: string }) {
  return <div className="phone-shots" data-pair={shots.length > 1 || undefined} role="group" aria-label={label}>
    {shots.map(([name, alt]) => <div className="phone-shot" key={name}>
      <img src={shot(name)} width="780" height="1600" loading="lazy" decoding="async" alt={alt} />
    </div>)}
  </div>;
}
