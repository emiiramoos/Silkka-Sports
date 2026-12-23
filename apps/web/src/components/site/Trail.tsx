import type { CSSProperties } from "react";

const PARTS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Estela de neón que recorre el contorno de un botón. El trazo mide 100 en cualquier tamaño;
    los tramos comparten la punta y se enciman, por eso la cola se desvanece. */
export function Trail() {
  return <svg className="h-trail" aria-hidden focusable="false">
    {PARTS.map((part) => <rect key={part} pathLength={100} style={{ "--part": part } as CSSProperties} />)}
  </svg>;
}
