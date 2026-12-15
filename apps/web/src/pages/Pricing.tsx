import { PageLink } from "../components/PageLink.tsx";
import { ArrowRight, Building2, Check, Crown, Gift, Lock, User } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Disclosure, GradientMeter, Skeleton } from "@silkka/ui";
import { usePlans } from "../lib/usePlans.ts";
import { useAsync } from "../lib/useAsync.ts";
import { loadBenefits, PARTNER_LABELS, TIER_LABELS } from "../lib/store-data.ts";
import { competitionsText, leaguesText } from "../lib/plan-text.ts";
import "./landing.css";

const FEATURE_LABELS: Record<string, string> = {
  public_portal: "Portal público de la liga",
  digital_credentials: "Credenciales digitales con QR",
  finance_basic: "Control de inscripciones y adeudos",
  advanced_referee_tools: "Panel arbitral avanzado",
  custom_branding: "Personalización de marca",
  finance_reports: "Reportes financieros",
  sponsors: "Gestión de patrocinadores",
  multi_venue: "Administración multisede",
  advanced_stats: "Estadísticas avanzadas",
  ad_slots: "Espacios publicitarios",
  priority_support: "Soporte prioritario",
};

const PLAN_ICON = { organizador: User, profesional: Crown, empresarial: Building2 } as const;

export function Prices() {
  const plans = usePlans();
  const teamLimit = Math.max(0, ...(plans.data ?? []).map((plan) => plan.max_teams));
  const benefits = useAsync(loadBenefits, []);
  return <div className="lp">
    <header className="lp-page-head"><div className="sk-container">
      <h1>Un plan a la medida <em>de tu liga</em></h1>
      <p>Precios mensuales en MXN. Empieza sin costo de implementación.</p>
    </div></header>
    <div className="sk-container lp-section lp-pricing sk-stack">
      <h2>Planes para organizadores</h2>
      {plans.loading ? <Skeleton /> : plans.error ? <Alert tone="danger">{plans.error}</Alert> : (
        <div className="lp-plans">
          {plans.data?.map((p) => {
            const featured = p.id === "profesional";
            const Icon = PLAN_ICON[p.id as keyof typeof PLAN_ICON] ?? User;
            const feats = Object.entries(p.features as Record<string, boolean>).filter(([, v]) => v).slice(0, 3);
            const program = benefits.data?.programs.find((b) => b.plan_id === p.id);
            // Estrategia: un plan sin beneficios muestra desde qué plan se activan (venta cruzada).
            const firstProgram = benefits.data?.programs
              .filter((b) => b.audience === "organization" && b.plan_id)
              .sort((a, b) => a.discount_pct - b.discount_pct)[0];
            const upsell = firstProgram && {
              planId: firstProgram.plan_id,
              pct: firstProgram.discount_pct.toLocaleString("es-MX"),
              planName: plans.data?.find((x) => x.id === firstProgram.plan_id)?.name ?? firstProgram.name,
            };
            const categories = benefits.data?.categories.filter((c) =>
              benefits.data?.assignments.some((a) => a.program_id === program?.id && a.category_id === c.id)) ?? [];
            return (
              <article key={p.id} className={`lp-plan ${featured ? "lp-plan--featured" : ""}`} id={`plan-${p.id}`} style={{ viewTransitionName: `silkka-plan-${p.id}` }} aria-label={`Plan ${p.name}`}>
                {featured && <span className="lp-plan__tag">Recomendado</span>}
                <h3 className="lp-plan__name"><Icon size={22} aria-hidden /> {p.name}</h3>
                <p className="lp-plan__price"><strong>{formatMXN(p.price_cents).replace(/\.00$/, "")}</strong> <span>MXN/mes</span></p>
                <ul className="lp-plan__list">
                  <li><Check size={16} aria-hidden /> {competitionsText(p.max_active_competitions)}</li>
                  <li><Check size={16} aria-hidden /> {leaguesText(p.max_active_leagues)}</li>
                  <li><Check size={16} aria-hidden /> {p.included_credentials} credenciales incluidas por torneo</li>
                  <li><Check size={16} aria-hidden /> Hasta {p.max_teams} equipos</li>
                  <li><Check size={16} aria-hidden /> Hasta {p.max_players.toLocaleString("es-MX")} jugadores</li>
                  {feats.map(([k]) => <li key={k}><Check size={16} aria-hidden /> {FEATURE_LABELS[k] ?? k}</li>)}
                </ul>
                <PageLink to={`/entrar?modo=registro&plan=${p.id}`} className={`sk-btn sk-btn--block ${featured ? "sk-btn--accent" : "lp-btn-outline"}`}>
                  {p.trial_days > 0 ? `Probar ${p.trial_days} días gratis` : `Contratar ${p.name}`}
                </PageLink>
                {!program && upsell && (
                  <div className="lp-benefits lp-benefits--locked">
                    <h4><Lock size={18} aria-hidden /> Beneficios Silkka</h4>
                    <p>Disponibles desde <a href={`#plan-${upsell.planId}`}>{upsell.planName}</a>: {upsell.pct}% en uniformes, personalización y productos de línea Silkka.</p>
                  </div>
                )}
                {program && (
                  <div className="lp-benefits">
                    <h4><Gift size={18} aria-hidden /> Beneficios Silkka</h4>
                    <strong>{program.discount_pct.toLocaleString("es-MX")}%</strong>
                    <p>Beneficios exclusivos en Silkka</p>
                    <Disclosure>
                      <p className="lp-benefits__summary">{program.summary}</p>
                      {Object.entries(TIER_LABELS).map(([group, label]) => {
                        const items = categories.filter((c) => c.tier_group === group);
                        return items.length > 0 && (
                          <div key={group}>
                            <h5>{label}</h5>
                            <ul className="lp-benefits__list">
                              {items.map((c) => (
                                <li key={c.id}>
                                  <Check size={15} aria-hidden />
                                  <span>{c.name}{group === "product_line" && <small>{c.description}</small>}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                      <p className="lp-benefits__terms">
                        {[...new Set(categories.flatMap((c) => [c.conditions, c.exclusions]).filter(Boolean))].join(" ")}{" "}
                        Proyectos especiales, producción masiva y productos de aliados sujetos a cotización y elegibilidad. Los descuentos no se acumulan.
                      </p>
                    </Disclosure>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {plans.data && <section className="sk-stack" aria-labelledby="plan-comparison">
        <h2 id="plan-comparison">Compara los planes</h2>
        <div className="sk-table-wrap sk-card sk-card--flush">
          <table className="sk-table">
            <caption className="sk-visually-hidden">Capacidad y beneficios por plan</caption>
            <thead><tr><th scope="col">Incluye</th>{plans.data.map((p) => <th scope="col" key={p.id}>{p.name}</th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">Torneos al mismo tiempo</th>{plans.data.map((p) => <td key={p.id}>{p.max_active_competitions ?? "Sin límite"}</td>)}</tr>
              <tr><th scope="row">Categoría (simulación)</th>{plans.data.map((p) => <td key={p.id}>{formatMXN(p.category_price_cents)}</td>)}</tr>
              <tr><th scope="row">Credencial adicional</th>{plans.data.map((p) => <td key={p.id}>{formatMXN(p.credential_price_cents)}</td>)}</tr>
              <tr><th scope="row">Torneo extra (pago único, IVA incluido)</th>{plans.data.map((p) => <td key={p.id}>{formatMXN(p.extra_competition_price_cents).replace(/\.00$/, "")}</td>)}</tr>
              <tr><th scope="row">Ligas</th>{plans.data.map((p) => <td key={p.id}>{p.max_active_leagues ?? "Ilimitadas"}</td>)}</tr>
              <tr><th scope="row">Credenciales incluidas por torneo</th>{plans.data.map((p) => <td key={p.id}>{p.included_credentials}</td>)}</tr>
              <tr><th scope="row">Equipos</th>{plans.data.map((p) => <td key={p.id}>{p.max_teams > 0 ? <GradientMeter label={`Cupo de equipos de ${p.name}`}
                value={p.max_teams} max={teamLimit}
                from={p.max_teams} to="equipos" text={`Hasta ${p.max_teams} equipos`} /> : p.max_teams}</td>)}</tr>
              <tr><th scope="row">Jugadores</th>{plans.data.map((p) => <td key={p.id}>{p.max_players.toLocaleString("es-MX")}</td>)}</tr>
              <tr><th scope="row">Beneficios Silkka</th>{plans.data.map((p) => {
                const program = benefits.data?.programs.find((item) => item.plan_id === p.id);
                return <td key={p.id}>{program ? `${program.discount_pct}%` : benefits.data ? "—" : "Por consultar"}</td>;
              })}</tr>
            </tbody>
          </table>
        </div>
      </section>}
    </div>

    {benefits.error && <div className="sk-container"><Alert tone="warning">No se pudieron cargar los beneficios.</Alert></div>}
    <div className="sk-container lp-store-link">
      <PageLink to="/tienda" className="sk-btn lp-btn-outline">Ver Silkka Store <ArrowRight size={18} aria-hidden /></PageLink>
    </div>

    {!!benefits.data?.agreements.length && (
      <section className="sk-container lp-section" aria-labelledby="convenios-title">
        <h2 id="convenios-title">Convenios</h2>
        <ul className="lp-grid">
          {benefits.data.agreements.map((a) => (
            <li key={a.id} className="lp-glass">
              <span>{a.kind && PARTNER_LABELS[a.kind]}</span>
              <h3>{a.partner_name}</h3>
              <p>{a.benefit_text}</p>
              {a.discount_pct !== null && <strong>{a.discount_pct.toLocaleString("es-MX")}% de descuento</strong>}
            </li>
          ))}
        </ul>
      </section>
    )}

    <section className="sk-container lp-section lp-faq"><h2>Preguntas sobre el cobro</h2>
      <Disclosure openLabel="¿Qué plan tiene prueba gratuita?"><p>Starter incluye 30 días de prueba. Pro y Elite requieren activar la suscripción para comenzar a operar.</p></Disclosure>
      <Disclosure openLabel="¿Hay cargo de implementación?"><p>El costo de implementación es de $0. Los planes se muestran con su precio mensual en MXN.</p></Disclosure>
      <Disclosure openLabel="¿Cómo se aplican los beneficios?"><p>Dependen de tu plan y de la categoría del producto. Consulta las condiciones en cada tarjeta.</p></Disclosure>
    </section>
  </div>;
}
