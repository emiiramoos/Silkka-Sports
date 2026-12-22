import type { ReactNode } from "react";
import { LedBoard } from "./LedBoard.tsx";

/** Tablero de estadio para anunciar algo que todavía no abre. */
export function ComingSoon({ sign, title, children }: { sign: string; title: string; children: ReactNode }) {
  return <section className="night coming-soon" aria-label={title}>
    <div className="coming-soon__board">
      <LedBoard value={sign} />
    </div>
    <h2>{title}</h2>
    {children}
  </section>;
}
