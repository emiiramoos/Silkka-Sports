import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ScoreRow, TeamLabel } from "../Scoreboard.tsx";
import { StageVideo, usePlaying } from "./Stage.tsx";

/** Segundo del clip en que el balón pega en la red. Si cambia `golazo.mp4`, ajústalo aquí. */
const GOAL_AT = 3.05;
// Pasos: 0 tiro · 1 gol · 2 acta por aprobar · 3 acta aprobada · 4 tabla al día. Tiempos en ms desde el gol.
const AFTER = [0, 2300, 3700, 4500] as const;
const REST = 9000;
const DONE = 4;

const before = [["Real Unión", 5, 6, 13], ["Deportivo Norte", 5, 5, 13], ["Atlético Maya", 6, 4, 12], ["Club Brisa", 5, 2, 10]] as const;
const after = [["Deportivo Norte", 6, 6, 16], ["Real Unión", 5, 6, 13], ["Atlético Maya", 6, 4, 12], ["Club Brisa", 6, 1, 10]] as const;

/** La tabla del panel: misma marca y mismas columnas que la del torneo. */
function Standings({ approved, animate }: { approved: boolean; animate: boolean }) {
  const body = useRef<HTMLTableSectionElement>(null);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const animations: Animation[] = [];
    for (const row of body.current!.children as HTMLCollectionOf<HTMLElement>) {
      const team = row.dataset.team!;
      const top = row.offsetTop;
      const previous = positions.current.get(team);
      positions.current.set(team, top);
      if (animate && approved && previous != null && previous !== top) {
        animations.push(row.animate([{ transform: `translateY(${previous - top}px)` }, { transform: "none" }],
          { duration: 620, easing: "cubic-bezier(.23,1,.32,1)" }));
      }
    }
    return () => animations.forEach((animation) => animation.cancel());
  }, [approved, animate]);
  return <div className="goal-table">
    <h3>Fase regular · Libre</h3>
    <table className="sk-table">
      <caption className="sk-visually-hidden">Tabla de posiciones de ejemplo</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Equipo</th><th scope="col" className="num">PJ</th><th scope="col" className="num">DG</th><th scope="col" className="num">PTS</th></tr></thead>
      <tbody ref={body}>{(approved ? after : before).map(([name, played, diff, points], index) =>
        <tr key={name} data-team={name} data-leader={index === 0 || undefined}>
          <td className="pos">{index + 1}</td><th scope="row"><TeamLabel team={{ name }} /></th>
          <td className="num">{played}</td><td className="num">+{diff}</td><td className="num"><strong>{points}</strong></td>
        </tr>)}</tbody>
    </table>
  </div>;
}

/** Cae el gol en el video, sube el marcador del panel, se aprueba el acta y se mueve la tabla. */
export function MatchStory() {
  const stage = useRef<HTMLDivElement>(null);
  const playing = usePlaying(stage);
  const [step, setStep] = useState(DONE);
  useEffect(() => {
    const node = stage.current;
    if (!playing || !node) { setStep(DONE); return; }
    let frame = 0;
    let timers: number[] = [];
    const goal = () => {
      timers = AFTER.map((ms, index) => window.setTimeout(() => setStep(index + 1), ms));
      timers.push(window.setTimeout(() => {
        const video = node.querySelector("video");
        if (video) { video.currentTime = 0; void video.play().catch(() => {}); }
        begin();
      }, REST));
    };
    // El gol sigue al video, no a un reloj: si el video tarda en cargar, el marcador espera.
    const watch = () => {
      const video = node.querySelector("video");
      if (video && video.currentTime >= GOAL_AT) goal();
      else frame = requestAnimationFrame(watch);
    };
    function begin() { setStep(0); frame = requestAnimationFrame(watch); }
    const current = node.querySelector("video");
    if (current && current.currentTime >= GOAL_AT) current.currentTime = 0;
    // Sin video (ahorro de datos o falla) se queda el resultado final sobre la imagen.
    const waiting = window.setInterval(() => {
      if (!node.querySelector("video[data-ready]")) return;
      clearInterval(waiting);
      begin();
    }, 120);
    return () => { clearInterval(waiting); cancelAnimationFrame(frame); timers.forEach(clearTimeout); };
  }, [playing]);
  const status = step < 2 ? "En juego" : step < 3 ? "Acta por aprobar" : "Acta aprobada";
  return <section id="gol" className="night-section goal-story" aria-labelledby="h-goal-title">
    <div className="goal-stage" ref={stage} data-step={step}>
      <StageVideo name="golazo" mobile="golazo-m" loop={false} lazy />
      <div className="goal-word" aria-hidden="true"><b>G</b><b>O</b><b>L</b></div>
      <div className="goal-by" aria-hidden="true"><b>66′</b><span>Iván Robles<small>Deportivo Norte</small></span></div>
    </div>
    <div className="night-wrap">
      <div className="panel-surface goal-panel" role="group" aria-label="Panel de ejemplo: Deportivo Norte 2, Club Brisa 1, acta aprobada" data-step={step}>
        <div className="match-item match-glass">
          <ScoreRow home={{ name: "Deportivo Norte" }} away={{ name: "Club Brisa" }} status={step < 3 ? "in_progress" : "approved"}
            homeScore={step < 1 ? 1 : 2} awayScore={1} side={<>sáb 19 de dic, 05:00 p.m. · {status}</>} meta="Cancha 1 · Jornada 6" />
          <div className="match-item__bar" aria-hidden="true">
            <span className="match-item__ref">Árbitro: Mateo Ruiz</span>
            {step < 2 ? <span className="goal-live">66′</span>
              : step < 3 ? <span className="goal-approve">Aprobar acta</span>
                : <span className="stage-round-button match-item__report">Ver resumen →</span>}
          </div>
        </div>
        <Standings approved={step >= DONE} animate={playing} />
      </div>
      <div className="goal-copy">
        <h2 id="h-goal-title">Cae el gol y tu tabla se mueve</h2>
        <p>El árbitro captura goles y tarjetas desde la cancha. Apruebas el acta y se actualizan las posiciones, el goleo y las sanciones.</p>
      </div>
    </div>
  </section>;
}
