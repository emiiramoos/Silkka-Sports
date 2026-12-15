import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Avatar } from "./Avatar.tsx";

const fixtures = [
  ["Deportivo Norte", 2, 1, "Club Brisa"], ["Real Unión", 0, 0, "FC Cancún"],
  ["Atlético Maya", 4, 2, "Club Cima"], ["Rayo Verde", 3, 1, "Unión Lomas"],
  ["Leones del Valle", 1, 1, "Juventud Sur"], ["Club Robles", 0, 2, "Real Nopal"],
] as const;

export function StadiumLights() {
  return <div className="stadium-lights" aria-hidden="true">
    <div className="stadium-mark" /><div className="stadium-beam" />
    <svg viewBox="0 0 600 360" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="4" width="592" height="352" rx="4" />
      <path d="M300 4V356" /><circle cx="300" cy="180" r="56" />
      <path d="M4 83H98V277H4M4 136H40V224H4M98 144Q136 180 98 216" />
      <path d="M596 83H502V277H596M596 136H560V224H596M502 144Q464 180 502 216" />
    </svg>
  </div>;
}

export function Whistle() {
  return <svg className="ref-whistle" viewBox="0 0 206 139" fill="currentColor" aria-hidden="true">
    <g stroke="#0b0e0d" strokeWidth="4" strokeLinejoin="round">
      <path d="M46 53 99 29 176 60 125 87Z" />
      <path d="M125 87 176 60 174 85 123 113Z" />
      <path d="M125 87 123 113 91 103C78 146 19 134 19 91C19 63 39 48 61 57Z" />
      <path fill="#0b0e0d" d="M69 55 100 41 117 48 85 62Z" />
      <circle cx="12" cy="97" r="9" fill="none" stroke="currentColor" strokeWidth="5" />
    </g>
    <path d="M36 108C21 79 45 58 67 76C43 68 31 86 36 108Z" fill="#0b0e0d" />
    <g className="sound-waves" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
      <path d="M182 59Q190 66 184 76" /><path d="M190 51Q205 65 194 82" />
    </g>
  </svg>;
}

export function ResultRibbon() {
  return <div className="result-ribbon" role="group" aria-label="Resultados ficticios">
    <div>{[0, 1].map((copy) => <ul key={copy} aria-hidden={copy === 1}>
      {fixtures.map(([home, a, b, away]) => <li key={home} className="match-glass">
        <Avatar name={home} /><span data-winner={a > b || undefined}>{home}</span>
        <b>{a} – {b}</b>
        <span data-winner={b > a || undefined}>{away}</span><Avatar name={away} />
      </li>)}
    </ul>)}</div>
  </div>;
}

export function ScoreFlip() {
  return <span className="score-flip" aria-label="2"><span aria-hidden="true">1<br />2</span></span>;
}

export function Goal() {
  return <div className="goal-scene" aria-hidden="true">
    <div className="goal-score match-glass"><Avatar name="Deportivo Norte" /><ScoreFlip /> : 1 <Avatar name="Club Brisa" /></div>
    <svg viewBox="0 0 480 226" fill="none">
      <defs>
        <radialGradient id="goal-light"><stop stopColor="#8bfb1b" stopOpacity=".8" /><stop offset="1" stopColor="#8bfb1b" stopOpacity="0" /></radialGradient>
        <radialGradient id="ball-leather" cx=".32" cy=".25" r=".8"><stop stopColor="#fff" /><stop offset=".7" stopColor="#e8eee4" /><stop offset="1" stopColor="#81938b" /></radialGradient>
      </defs>
      <path d="M4 161H476M120 161 38 221H442L360 161" stroke="#b6dda4" strokeOpacity=".5" strokeWidth="2" />
      <g stroke="#abcfaf" strokeOpacity=".54" strokeWidth="1">
        <g className="goal-net">
          {Array.from({ length: 21 }, (_, i) => <path key={i} d={`M${78 + i * 16.2} 38L${106 + i * 13.4} 19V138`} />)}
          {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M78 ${38 + i * 12.3}L106 ${19 + i * 11.9}H374L402 ${38 + i * 12.3}`} />)}
        </g>
        <path d="M87 32V154M96 26V146M393 32V154M384 26V146M87 32H393M96 26H384" />
      </g>
      <path d="M77 161V38H403V161" stroke="#edfff0" strokeWidth="5" strokeLinejoin="round" />
      <circle className="goal-flash" cx="359" cy="54" r="94" fill="url(#goal-light)" />
      <g className="goal-ball">
        <circle r="19" fill="url(#ball-leather)" />
        <g stroke="#14201a" strokeWidth="1" fill="#14201a">
          <path d="M-7 -2 0 -7 7 -2 4 6H-4ZM-6 -17 0 -19 6 -17 0 -14ZM-18 -6 -14 -6 -13 0 -18 5ZM18 -6 14 -6 13 0 18 5ZM-14 12 -9 11 -6 17 -11 15ZM14 12 9 11 6 17 11 15Z" />
          <path d="M0 -14V-7M-7 -2 -14 -6M7 -2 14 -6M4 6 9 11M-4 6 -9 11" />
        </g>
      </g>
    </svg>
  </div>;
}

/** Las escenas fuera de la pantalla se detienen. El contenido se pinta aun sin observador. */
export function MotionControl() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-rest", paused);
    return () => root.removeAttribute("data-rest");
  }, [paused]);
  useEffect(() => {
    const nodes = document.querySelectorAll(".h-sec, .h-hero, .h-closing, .result-ribbon");
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        target.classList.toggle("offstage", !isIntersecting);
        if (isIntersecting) target.classList.add("in-view");
      }
    });
    nodes.forEach((node) => observer.observe(node));
    const pointer = matchMedia("(pointer: fine) and (hover: hover) and (prefers-reduced-motion: no-preference)");
    function illuminate(event: PointerEvent) {
      if (!pointer.matches || document.documentElement.hasAttribute("data-rest")) return;
      const card = event.target instanceof Element && event.target.closest<HTMLElement>(".h-role,.h-plan,.h-team,.h-acta");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--light-x", `${event.clientX - box.left}px`);
      card.style.setProperty("--light-y", `${event.clientY - box.top}px`);
    }
    document.addEventListener("pointermove", illuminate, { passive: true });
    return () => { observer.disconnect(); document.removeEventListener("pointermove", illuminate); };
  }, []);
  return <button type="button" className="motion-control" aria-pressed={paused} onClick={() => setPaused(!paused)}>
    {paused ? <Play size={15} /> : <Pause size={15} />}{paused ? "Reanudar animaciones" : "Pausar animaciones"}
  </button>;
}
