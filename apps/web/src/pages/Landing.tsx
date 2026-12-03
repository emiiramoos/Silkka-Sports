import { Link } from "react-router";
import { formatMXN } from "@silkka/shared";
import { Alert, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const FEATURE_LABELS: Record<string, string> = {
  public_portal: "Portal público de la liga",
  digital_credentials: "Credenciales digitales con QR",
  finance_basic: "Control de inscripciones y adeudos",
  advanced_referee_tools: "Herramientas arbitrales avanzadas",
  custom_branding: "Personalización de marca",
  finance_reports: "Reportes financieros",
  sponsors: "Gestión de patrocinadores",
  multi_venue: "Administración multisede",
  advanced_stats: "Estadísticas avanzadas",
  ad_slots: "Espacios publicitarios",
  priority_support: "Soporte prioritario",
};

export function Landing() {
  const plans = useAsync(async () => must(await supabase.from("plans").select("*").order("sort_order")), []);
  return (
    <>
      <section className="hero">
        <div className="sk-container hero__inner">
          <p className="sk-eyebrow hero__eyebrow">Fútbol 7 · Fútbol 11 · Varonil · Femenil · Mixto</p>
          <h1 className="sk-display hero__title">Tu liga,<br />a nivel profesional.</h1>
          <p className="hero__lead">Calendarios automáticos, resultados en vivo desde la cancha, tablas, estadísticas, credenciales y finanzas. Sin costo de implementación: regístrate y empieza hoy.</p>
          <div className="sk-row">
            <Link to="/entrar?modo=registro" className="sk-btn sk-btn--accent sk-btn--lg">Crear mi liga</Link>
            <Link to="/ligas" className="sk-btn sk-btn--ghost sk-btn--lg hero__ghost">Ver ligas</Link>
          </div>
        </div>
      </section>

      <section className="sk-container section">
        <div className="sk-grid">
          {[
            ["Calendario en segundos", "Genera jornadas round-robin balanceadas, asigna canchas y horarios sin traslapes."],
            ["Árbitros con superpoderes", "Acta digital desde el celular, incluso sin señal. Nada se duplica al sincronizar."],
            ["Tu marca, tu portal", "Portal público con tabla, goleadores y resultados para compartir en redes."],
            ["Finanzas claras", "Inscripciones, adeudos, arbitrajes y patrocinios en un solo lugar."],
          ].map(([t, d]) => (
            <article key={t} className="sk-card feature">
              <h2 className="sk-card__title">{t}</h2>
              <p className="sk-muted" style={{ margin: 0 }}>{d}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="precios" className="sk-container section" aria-labelledby="precios-title">
        <p className="sk-eyebrow">Planes</p>
        <h2 id="precios-title" className="sk-display" style={{ fontSize: "var(--sk-text-3xl)", margin: "4px 0 24px" }}>Precios en MXN, sin implementación</h2>
        {plans.loading ? <Skeleton /> : plans.error ? <Alert tone="danger">{plans.error}</Alert> : (
          <div className="sk-grid pricing">
            {plans.data?.map((p) => {
              const feats = Object.entries(p.features as Record<string, boolean>).filter(([, v]) => v);
              return (
                <article key={p.id} className={`sk-card plan ${p.id === "profesional" ? "plan--featured" : ""}`}>
                  <h3 className="sk-card__title">{p.name}</h3>
                  <p className="plan__price"><strong>{formatMXN(p.price_cents)}</strong> <span className="sk-muted">/ mes</span></p>
                  <p className="sk-muted">{p.description}</p>
                  <ul className="plan__list">
                    <li><strong>{p.max_active_leagues}</strong> {p.max_active_leagues === 1 ? "liga activa" : "ligas activas"}</li>
                    <li>Hasta <strong>{p.max_teams}</strong> equipos y <strong>{p.max_players.toLocaleString("es-MX")}</strong> jugadores</li>
                    {feats.map(([k]) => <li key={k}>{FEATURE_LABELS[k] ?? k}</li>)}
                  </ul>
                  <Link to={`/entrar?modo=registro&plan=${p.id}`} className={`sk-btn sk-btn--block ${p.id === "profesional" ? "sk-btn--accent" : "sk-btn--primary"}`}>Probar {p.trial_days} días gratis</Link>
                </article>
              );
            })}
          </div>
        )}
        <p className="sk-help" style={{ marginTop: 12 }}>Precios provisionales. Jugadores, entrenadores, árbitros y aficionados usan Silkka gratis.</p>
      </section>
    </>
  );
}
