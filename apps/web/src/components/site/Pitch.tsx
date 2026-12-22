import { useRef, useSyncExternalStore, type ReactNode } from "react";
import { LedBoard } from "./LedBoard.tsx";
import { Ball, usePlaying } from "./Stage.tsx";

const passes = [[.044,.5],[.23,.26],[.49,.72],[.73,.33],[.984,.5]] as const;
const vertical = matchMedia("(max-width: 759px)");
function subscribe(notify: () => void) {
  vertical.addEventListener("change", notify);
  return () => vertical.removeEventListener("change", notify);
}
function progress(rect: DOMRect) {
  const range = rect.height + innerHeight * .17;
  return Math.max(0, Math.min(4, (innerHeight * .79 - rect.top) / range * 4));
}

export function PitchSteps({ title, steps, children }: {
  title: string; steps: ReadonlyArray<readonly [string, string]>; children?: ReactNode;
}) {
  const field = useRef<HTMLDivElement>(null);
  const playing = usePlaying(field);
  const tall = useSyncExternalStore(subscribe, () => vertical.matches);
  return <section id="como-funciona" className="night-section match-steps">
    <div className="night-wrap">
      <h2>{title}</h2>
      <div className="pitch-layout">
        <div ref={field} className="pitch" aria-hidden="true">
          <svg viewBox={tall ? "0 0 400 1000" : "0 0 1000 400"} preserveAspectRatio="none" fill="none" stroke="currentColor">
            <g transform={tall ? "matrix(0 1 1 0 0 0)" : undefined}>
              <path d="M30 16H970V384H30ZM500 16V384M30 90H157V310H30M970 90H843V310H970M30 150H82V250H30M970 150H918V250H970M30 167H12V233H30M970 167H988V233H970" />
              <path d="M157 147Q202 200 157 253M843 147Q798 200 843 253" />
              <polyline points={passes.map(([x,y]) => `${x * 1000},${y * 400}`).join(" ")} strokeDasharray="7 7" stroke="white" />
              <path d="M971 166H990V234H971" stroke="#8bfb1b" strokeWidth="5" />
            </g>
          </svg>
          {passes.slice(0,4).map(([x,y]) => <i key={x} style={{ left: `${(tall ? y : x) * 100}%`, top: `${(tall ? x : y) * 100}%` }} />)}
          <Ball path={passes} playing={playing} scrollProgress={progress} vertical={tall} />
        </div>
        <ol>{steps.map(([heading, text], i) => <li key={heading}>
          <LedBoard value={`0${i + 1}`} /><h3>{heading}</h3><p>{text}</p>
        </li>)}</ol>
      </div>
      {children}
    </div>
  </section>;
}
