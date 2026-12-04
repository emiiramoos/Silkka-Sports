import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "accent" | "ghost" | "danger";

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
  return <button className={cls} {...rest} />;
}

export function Card({ title, children, flush, className = "" }: { title?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`sk-card ${flush ? "sk-card--flush" : ""} ${className}`}>
      {title ? <h2 className="sk-card__title">{title}</h2> : null}
      {children}
    </section>
  );
}

export function Badge({ tone, children }: { tone?: "success" | "warning" | "danger" | "provisional"; children: ReactNode }) {
  return <span className={`sk-badge ${tone ? `sk-badge--${tone}` : ""}`}>{children}</span>;
}

export function EmptyState({ icon = "⚽", title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="sk-empty" role="status">
      <div className="sk-empty__icon" aria-hidden="true">{icon}</div>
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
  return (
    <div className="sk-field">
      <label className="sk-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {help ? <span className="sk-help">{help}</span> : null}
      {error ? <span className="sk-error" role="alert">{error}</span> : null}
    </div>
  );
}

/** Marca PROVISIONAL. Reemplazar por el logotipo oficial de Silkka cuando el propietario lo entregue. */
export function ProvisionalBrand({ href = "/" }: { href?: string }) {
  return (
    <a className="sk-brand" href={href} aria-label="Silkka Sports — inicio" title="Identidad provisional">
      <span className="sk-brand__word">SILKKA</span>
      <span className="sk-brand__sub">SPORTS</span>
    </a>
  );
}
