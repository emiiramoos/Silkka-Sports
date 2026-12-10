import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export function useArrival<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      element.dataset.arrived = "true";
      observer.disconnect();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

export function NeonLine({ points, highlight }: { points: readonly number[]; highlight: number }) {
  const coordinates = points.map((height, index) => [8 + index * 224 / Math.max(1, points.length - 1), 62 - height * .54] as const);
  return <svg className="sk-neon-line" viewBox="0 0 240 68" aria-hidden="true">
    <path pathLength="1" d={coordinates.map(([x, y], index) => `${index ? "L" : "M"}${x} ${y}`).join(" ")} />
    {coordinates.map(([x, y], index) => <circle key={x} cx={x} cy={y} r={index === highlight ? 4.5 : 2.1} />)}
  </svg>;
}

export function NeonCard({ label, value, detail, chart }: { label: string; value: ReactNode; detail: ReactNode; chart?: ReactNode }) {
  const ref = useArrival<HTMLElement>();
  return <article ref={ref} className="sk-liquid sk-neon">
    <span className="sk-data-label">{label}</span>
    {chart}
    <strong className="sk-data-value">{value}</strong>
    <span className="sk-neon__detail">{detail}</span>
  </article>;
}

const meterStatus = {
  available: "Disponible",
  near: "Próximo al límite",
  limit: "Límite alcanzado",
} as const;

/** Estado de uso de un límite: disponible, próximo (≥ 80 %) o alcanzado. */
export function meterStatusFor(value: number, max: number): keyof typeof meterStatus {
  if (max > 0 && value >= max) return "limit";
  return max > 0 && value / max >= .8 ? "near" : "available";
}

export function GradientMeter({ label, value, max, text, from, to, icon = "→", status }: {
  label: string; value?: number; max: number; text: string; from: ReactNode; to: ReactNode; icon?: ReactNode;
  status?: keyof typeof meterStatus;
}) {
  const ref = useArrival<HTMLDivElement>();
  const bounded = value === undefined ? undefined : Math.min(Math.max(0, value), max);
  const fraction = max > 0 ? (bounded ?? 0) / max : 0;
  const statusText = status && meterStatus[status];
  return <div ref={ref} className="sk-gradient-meter" data-status={status} role={bounded === undefined ? "progressbar" : "meter"}
    aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={bounded} aria-valuetext={statusText ? `${text} · ${statusText}` : text}>
    <div className="sk-gradient-meter__labels" aria-hidden="true"><span>{from}</span><span>{to}</span></div>
    <div className="sk-gradient-meter__track" aria-hidden="true" style={{ "--sk-meter-fraction": fraction } as CSSProperties}>
      <div className="sk-gradient-meter__fill" />
      {bounded !== undefined && <span className="sk-gradient-meter__knob">{icon}</span>}
    </div>
    {(statusText || bounded === undefined) && <span className="sk-gradient-meter__status" aria-hidden="true">
      {statusText ?? text}
    </span>}
  </div>;
}
