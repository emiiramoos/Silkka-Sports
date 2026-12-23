import { useCovered } from "../../lib/splash.ts";

/** Título de tablero LED. Cada renglón se dibuja en tres franjas de focos que se desfasan un instante.
    El texto real va una sola vez, como focos a media luz; las franjas son adorno. */
export function LedTitle({ id, lines }: { id?: string; lines: readonly string[] }) {
  const covered = useCovered();
  return <h1 id={id} className="led-title" data-on={covered ? undefined : ""}>
    {lines.map((line, index) => <span className="led-line" key={line}>
      {line}{index < lines.length - 1 && " "}
      <i data-text={line} aria-hidden /><i data-text={line} aria-hidden /><i data-text={line} aria-hidden /><i data-text={line} aria-hidden />
    </span>)}
  </h1>;
}
