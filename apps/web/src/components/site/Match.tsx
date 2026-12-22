import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BadgeCheck, Volume2, WifiOff } from "lucide-react";
import { LedBoard } from "./LedBoard.tsx";
import { MatchObject } from "./MatchObject.tsx";
import { Ball, usePlaying } from "./Stage.tsx";

const kickoff = [[.46,.55]] as const;
const shot = [kickoff[0],[.81,.49]] as const;
const cycle = 9600;
// Silbato → tiro → gol → impresión → sello → tabla. El resultado queda en reposo 5.5 s.
const moments = [0, 850, 1920, 2330, 3250, 4090] as const;
const before = [["Real Unión", 13], ["Deportivo Norte", 13], ["Atlético Maya", 12]] as const;
const after = [["Deportivo Norte", 16], ["Real Unión", 13], ["Atlético Maya", 12]] as const;

// El sonido solo se reproduce al tocar el silbato. El ciclo automático es mudo.
function whistle() {
  if (!window.AudioContext) return;
  const context = new AudioContext();
  const level = context.createGain();
  level.connect(context.destination);
  const t = context.currentTime;
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(.035, t + .025);
  level.gain.exponentialRampToValueAtTime(.018, t + .26);
  level.gain.linearRampToValueAtTime(0, t + .36);
  for (const [index, frequency] of [2450, 2485].entries()) {
    const tone = context.createOscillator();
    tone.connect(level);
    tone.frequency.setValueAtTime(frequency * .9, t);
    tone.frequency.linearRampToValueAtTime(frequency, t + .06);
    tone.frequency.linearRampToValueAtTime(frequency * .95, t + .35);
    tone.start(t);
    tone.stop(t + .37);
    if (index === 0) tone.onended = () => void context.close();
  }
}

function Positions({ approved, animate }: { approved: boolean; animate: boolean }) {
  const list = useRef<HTMLOListElement>(null);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const animations: Animation[] = [];
    const origin = list.current!.getBoundingClientRect().top;
    for (const row of list.current!.children) {
      const team = row.getAttribute("data-team")!;
      const top = row.getBoundingClientRect().top - origin;
      const previous = positions.current.get(team);
      positions.current.set(team, top);
      if (animate && approved && previous != null && previous !== top) {
        animations.push(row.animate([{ transform: `translateY(${previous - top}px)` }, { transform: "none" }],
          { duration: 570, easing: "cubic-bezier(.23,1,.32,1)" }));
      }
    }
    return () => animations.forEach((animation) => animation.cancel());
  }, [approved, animate]);
  return <div className="match-positions">
    <strong>Tabla de posiciones</strong>
    <ol ref={list}>{(approved ? after : before).map(([team, points], i) =>
      <li data-team={team} key={team}><span>0{i + 1}</span>{team}<b>{points} pts</b></li>)}</ol>
  </div>;
}

export function MatchStory() {
  const ref = useRef<HTMLDivElement>(null);
  const playing = usePlaying(ref);
  const [step, setStep] = useState(5);
  const [replay, setReplay] = useState(0);
  useEffect(() => {
    if (!playing) { setStep(5); return; }
    let timer: number;
    function play(index: number) {
      setStep(index);
      timer = window.setTimeout(() => play((index + 1) % moments.length), (moments[index + 1] ?? cycle) - moments[index]!);
    }
    play(0);
    return () => clearTimeout(timer);
  }, [playing, replay]);
  return <section id="silbatazo" className="night-section match-story">
    <div className="night-wrap">
      <div className="match-intro">
        <h2>El acta arbitral, del silbatazo al resultado oficial</h2>
        <p>El árbitro captura goles y tarjetas desde la cancha. Apruebas el acta y se actualizan las posiciones, el goleo y las sanciones.</p>
      </div>
      <div className="match-play" ref={ref} data-step={step}>
        <div className="match-track">
          <button type="button" className="match-whistle" aria-label="Tocar el silbato" title="Tocar el silbato"
            onClick={() => { setReplay((n) => n + 1); whistle(); }}>
            <MatchObject name="silbato" /><i /><i /><i /><Volume2 size={18} aria-hidden />
          </button>
          <svg className="match-net" viewBox="0 0 340 190" aria-hidden="true" fill="none" strokeLinejoin="round">
            <defs>
              <pattern id="goal-mesh" width="18" height="14" patternUnits="userSpaceOnUse">
                <path d="M0 0 18 14M0 14 18 0" stroke="white" strokeOpacity=".54" strokeWidth="1.2" />
              </pattern>
            </defs>
            <path d="M14 23 59 10H312L334 153 286 177H14Z" fill="#050a0559" />
            <g fill="url(#goal-mesh)" stroke="#d8e0d6" strokeWidth="2">
              <path d="M14 23 59 10H312L286 23Z" />
              <path d="M59 10H312L334 153H62Z" />
              <path d="M14 23 59 10 62 153 14 177ZM286 23 312 10 334 153 286 177Z" />
            </g>
            <path d="M14 177H286" stroke="white" strokeOpacity=".65" strokeWidth="3" />
            <path d="M14 177V23H286V177" stroke="white" strokeWidth="9" strokeLinecap="round" />
          </svg>
          <Ball path={step === 0 || step === 5 || !playing ? kickoff : shot} shotDuration={step === 1 ? moments[2] - moments[1] : 0} />
        </div>
        <div className="h-acta" role="group" aria-label="Acta de ejemplo: Deportivo Norte 2, Club Brisa 1, aprobada">
          <div className="acta-top"><strong>Acta del partido</strong><small>Jornada 6 · Ejemplo</small></div>
          <span className="sk-visually-hidden">Clausura · Cancha 1 · Finalizado</span>
          <div className="acta-score"><span>Deportivo Norte</span>
            <div aria-hidden="true"><LedBoard value={step >= 2 ? "2 – 1" : "1 – 1"} /><LedBoard value={step < 2 ? "65′" : "66′"} /></div>
            <span>Club Brisa</span>
          </div>
          <ul>{["23′ Gol · Iván Robles", "40′ Amarilla · Leo Gámez", "58′ Gol · Leo Gámez", "66′ Gol · Iván Robles"].map((event) =>
            <li key={event}>{event}</li>)}</ul>
          <span className="acta-stamp"><BadgeCheck aria-hidden /> Aprobada</span>
          <small><WifiOff size={15} aria-hidden /> Capturada sin señal a las 19:42 · enviada a las 19:58</small>
          <span className="sk-visually-hidden">Tabla, goleo, sanciones y portal al día.</span>
        </div>
        <Positions approved={step >= 5} animate={playing} />
      </div>
    </div>
  </section>;
}
