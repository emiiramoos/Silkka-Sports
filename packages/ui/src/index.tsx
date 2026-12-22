import { cloneElement, isValidElement, useId, useState } from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode, Ref } from "react";
import { WORDMARK_PATH, WORDMARK_VIEWBOX } from "./wordmark.ts";

type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "primary",
  size,
  block,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "lg"; block?: boolean }) {
  const cls = ["sk-btn", `sk-btn--${variant}`, size === "lg" && "sk-btn--lg", block && "sk-btn--block", className]
    .filter(Boolean)
    .join(" ");
  const busy = rest["aria-busy"] === true || rest["aria-busy"] === "true";
  return <button className={cls} {...rest} disabled={rest.disabled || busy} />;
}

export function Card({ title, titleAs: Title = "h2", titleRef, children, flush, variant, className = "" }: {
  title?: ReactNode;
  titleAs?: "h1" | "h2";
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
  flush?: boolean;
  variant?: "metric" | "action" | "featured" | "glass";
  className?: string;
}) {
  return (
    <section className={`sk-card ${variant ? `sk-card--${variant}` : ""} ${flush ? "sk-card--flush" : ""} ${className}`}>
      {title ? <Title className="sk-card__title" ref={titleRef} tabIndex={titleRef || Title === "h1" ? -1 : undefined}>{title}</Title> : null}
      {children}
    </section>
  );
}

export function Badge({ tone, children }: { tone?: "success" | "warning" | "danger" | "provisional" | "info" | "pending" | "completed" | "limit"; children: ReactNode }) {
  return <span className={`sk-badge ${tone ? `sk-badge--${tone}` : ""}`}>{children}</span>;
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="sk-empty" role="status">
      {icon && <div className="sk-empty__icon" aria-hidden="true">{icon}</div>}
      <strong>{title}</strong>
      {children ? <div className="sk-muted">{children}</div> : null}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="sk-stack" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="sk-skeleton" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function Alert({ tone, children }: { tone?: "danger" | "warning"; children: ReactNode }) {
  return (
    <div className={`sk-alert ${tone ? `sk-alert--${tone}` : ""}`} role={tone === "danger" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Field({ label, help, error, children, htmlFor }: { label: string; help?: string; error?: string | null; htmlFor: string; children: ReactNode }) {
  let control = children;
  if ((help || error) && isValidElement<HTMLAttributes<HTMLElement>>(children) && children.props.id === htmlFor) {
    const descriptions = [children.props["aria-describedby"], help && `${htmlFor}-help`, error && `${htmlFor}-error`];
    control = cloneElement(children, {
      "aria-describedby": descriptions.filter(Boolean).join(" "),
      "aria-invalid": error ? true : children.props["aria-invalid"],
    });
  }
  return (
    <div className="sk-field">
      <label className="sk-label" htmlFor={htmlFor}>{label}</label>
      {control}
      {help ? <span id={`${htmlFor}-help`} className="sk-help">{help}</span> : null}
      {error ? <span id={`${htmlFor}-error`} className="sk-error" role="alert">{error}</span> : null}
    </div>
  );
}

/** Marca PROVISIONAL. Reemplazar por el logotipo oficial de Silkka cuando el propietario lo entregue. */
/** Marca: letras del logotipo oficial + "Sports". Hereda el color del texto. */
export function Brand({ href = "/", tone }: { href?: string; tone?: "dark" }) {
  return (
    <a className={tone === "dark" ? "sk-brand sk-brand--dark" : "sk-brand"} href={href} aria-label="Silkka Sports, inicio">
      <svg className="sk-brand__word" viewBox={WORDMARK_VIEWBOX} aria-hidden="true" focusable="false">
        <path fillRule="evenodd" fill="currentColor" d={WORDMARK_PATH} />
      </svg>
      <span className="sk-brand__sub">Sports</span>
    </a>
  );
}

/** Marca sin enlace, para documentos como la credencial. */
export function BrandMark({ className }: { className?: string }) {
  return <span className={["sk-brand", className].filter(Boolean).join(" ")} role="img" aria-label="Silkka Sports">
    <svg className="sk-brand__word" viewBox={WORDMARK_VIEWBOX} aria-hidden="true" focusable="false">
      <path fillRule="evenodd" fill="currentColor" d={WORDMARK_PATH} />
    </svg>
    <span className="sk-brand__sub" aria-hidden="true">Sports</span>
  </span>;
}

export function Disclosure({ children, openLabel = "Saber más", closeLabel = "Ver menos" }: {
  children: ReactNode;
  openLabel?: string;
  closeLabel?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="sk-disclosure">
      <Button id={`${id}-button`} type="button" variant="ghost" className="sk-disclosure__button"
        aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? closeLabel : openLabel}<span className="sk-disclosure__arrow" aria-hidden="true" />
      </Button>
      <div id={id} role="region" aria-labelledby={`${id}-button`} inert={!open}
        className={`sk-disclosure__panel${open ? " sk-disclosure__panel--open" : ""}`}>
        <div className="sk-disclosure__content">{children}</div>
      </div>
    </div>
  );
}

export { GradientMeter, NeonCard, NeonLine, meterStatusFor, useArrival } from "./premium.tsx";
