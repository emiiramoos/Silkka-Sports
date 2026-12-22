import { LedBoard } from "./site/LedBoard.tsx";

const fixtures = [
  ["Deportivo Norte", 2, 1, "Club Brisa"], ["Real Unión", 0, 0, "FC Cancún"],
  ["Atlético Maya", 4, 2, "Club Cima"], ["Rayo Verde", 3, 1, "Unión Lomas"],
  ["Leones del Valle", 1, 1, "Juventud Sur"], ["Club Robles", 0, 2, "Real Nopal"],
] as const;

export function StadiumLights() {
  return <div className="stadium-lights" aria-hidden="true">
    <div className="stadium-mark" /><div className="stadium-beam" />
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
    <span className="ribbon-demo">DEMO</span>
    <div>{[0, 1].map((copy) => <ul key={copy} aria-hidden={copy === 1}>
      {fixtures.map(([home, a, b, away]) => <li key={home}>
        <span data-winner={a > b || undefined}>{home}</span>
        <LedBoard value={`${a} – ${b}`} />
        <span data-winner={b > a || undefined}>{away}</span>
      </li>)}
    </ul>)}</div>
  </div>;
}

export function ScoreFlip() {
  return <span className="score-flip" aria-label="2"><span aria-hidden="true">1<br />2</span></span>;
}
