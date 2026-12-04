/**
 * Landing v1 — dirección visual "noche de estadio" (D-01), basada en la
 * referencia del propietario (2026-12-04). Foto de la cancha proporcionada por el
 * propietario; los dispositivos son CSS/SVG. Los precios se leen de la tabla `plans`.
 * No se muestran testimonios ni cifras de uso: aún no existen clientes reales.
 */
import { Link } from "react-router";
import {
  ArrowRight, Building2, PlayCircle, CalendarDays, ChartColumnIncreasing, Check, Coins, Crown, Gift, QrCode,
  Lock, ShieldCheck, Smartphone, Trophy, User, Users, WifiOff,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Disclosure, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { loadBenefits, PARTNER_LABELS, TIER_LABELS } from "../lib/store-data.ts";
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

const STRIP = [
  { icon: Trophy, label: "Ligas y torneos personalizables" },
  { icon: Users, label: "Gestión completa de equipos" },
  { icon: ChartColumnIncreasing, label: "Estadísticas y tablas al instante" },
  { icon: QrCode, label: "Credenciales con QR" },
  { icon: Coins, label: "Administración financiera" },
  { icon: Smartphone, label: "Web y móvil (app instalable)" },
];

const FEATURES = [
  { icon: CalendarDays, title: "Calendarios inteligentes", text: "Jornadas balanceadas, canchas y horarios sin traslapes en segundos." },
  { icon: ChartColumnIncreasing, title: "Resultados y estadísticas", text: "Tabla con desempates, goleadores y resultados en cuanto se aprueban." },
  { icon: Users, title: "Equipos y jugadores", text: "Registro, historial deportivo y protección de datos de menores." },
  { icon: Coins, title: "Control financiero", text: "Inscripciones, cuotas, adeudos, arbitrajes y patrocinios." },
];

const BENEFITS = [
  "Administra varias ligas y torneos desde un solo panel.",
  "Controla equipos, jugadores, árbitros y canchas.",
  "Publica resultados y estadísticas al instante.",
  "Genera credenciales digitales con código QR.",
  "Registra inscripciones, pagos y adeudos.",
  "Acta arbitral desde el celular, incluso sin señal.",
];

const FACTS = [
  { icon: Gift, value: "$0", label: "Costo de implementación" },
  { icon: CalendarDays, value: "30 días", label: "De prueba gratis en Starter" },
  { icon: WifiOff, value: "Sin señal", label: "El árbitro captura y sincroniza después" },
  { icon: ShieldCheck, value: "Aislado", label: "Los datos de cada liga, separados" },
  { icon: Users, value: "Gratis", label: "Para jugadores, árbitros y aficionados" },
];

export function Landing() {
  const plans = useAsync(async () => must(await supabase.from("plans").select("*").order("sort_order")), []);
  const benefits = useAsync(loadBenefits, []);
  return (
    <div className="lp">
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="lp-hero" aria-labelledby="lp-title">
        <picture className="lp-hero__photo">
          <source media="(max-width: 720px)" srcSet="/brand/hero-cancha-960.webp" />
          <img src="/brand/hero-cancha.webp" alt="" width={1672} height={941} fetchPriority="high" />
        </picture>
        <div className="sk-container lp-hero__inner">
          <h1 id="lp-title" className="lp-hero__title">
            Crea, administra y monetiza competiciones <em>de fútbol</em>
          </h1>
          <p className="lp-hero__lead">La solución todo en uno para organizadores, academias, canchas y ligas deportivas: calendario, resultados, credenciales y finanzas en un solo lugar.</p>
          <div className="sk-row">
            <Link to="/entrar?modo=registro" className="sk-btn sk-btn--accent sk-btn--lg">Empieza hoy <ArrowRight size={18} aria-hidden /></Link>
            <Link to="/ligas" className="sk-btn sk-btn--lg lp-btn-outline"><PlayCircle size={20} aria-hidden /> Ver ligas en vivo</Link>
          </div>
        </div>
        <div className="sk-container">
          <ul className="lp-strip" aria-label="Incluye">
            {STRIP.map(({ icon: Icon, label }) => (
              <li key={label}><Icon size={26} aria-hidden /><span>{label}</span></li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Todo en un solo lugar ────────────────────────────── */}
      <section id="producto" className="sk-container lp-section lp-intro" aria-labelledby="lp-features">
        <div>
          <h2 id="lp-features" className="lp-h2">Todo lo que necesitas para tu liga, <span className="lp-hl">en un solo lugar</span></h2>
          <p className="sk-muted">Herramientas profesionales, fáciles de usar y diseñadas para hacer crecer tu proyecto deportivo.</p>
        </div>
        <ul className="lp-features">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="lp-feature">
              <span className="lp-icon"><Icon size={24} aria-hidden /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Plataforma ───────────────────────────────────────── */}
      <section className="sk-container lp-section lp-platform" aria-labelledby="lp-platform">
        <DevicesArt />
        <div>
          <h2 id="lp-platform" className="lp-h2">Una plataforma <span className="lp-hl">profesional y moderna</span></h2>
          <ul className="lp-checks">
            {BENEFITS.map((b) => <li key={b}><Check size={20} aria-hidden /> {b}</li>)}
          </ul>
        </div>
      </section>

      {/* ── Planes ───────────────────────────────────────────── */}
      <section id="precios" className="lp-dark" aria-labelledby="precios-title">
        <div className="sk-container lp-section lp-pricing">
          <div className="lp-pricing__intro">
            <h2 id="precios-title" className="lp-h2">Planes diseñados para <span className="lp-hl">cada necesidad</span></h2>
            <p>Comienza sin costo de implementación y escala tu liga cuando lo necesites. Precios mensuales en MXN con IVA incluido.</p>
          </div>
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
                  pct: firstProgram.discount_pct.toLocaleString("es-MX"),
                  planName: plans.data?.find((x) => x.id === firstProgram.plan_id)?.name ?? firstProgram.name,
                };
                const categories = benefits.data?.categories.filter((c) =>
                  benefits.data?.assignments.some((a) => a.program_id === program?.id && a.category_id === c.id)) ?? [];
                return (
                  <article key={p.id} className={`lp-plan ${featured ? "lp-plan--featured" : ""}`} aria-label={`Plan ${p.name}`}>
                    {featured && <span className="lp-plan__tag">Más popular</span>}
                    <h3 className="lp-plan__name"><Icon size={22} aria-hidden /> {p.name}</h3>
                    <p className="lp-plan__price"><strong>{formatMXN(p.price_cents).replace(/\.00$/, "")}</strong> <span>MXN/mes</span></p>
                    <ul className="lp-plan__list">
                      <li><Check size={16} aria-hidden /> {p.max_active_leagues} {p.max_active_leagues === 1 ? "liga activa" : "ligas activas"}</li>
                      <li><Check size={16} aria-hidden /> Hasta {p.max_teams} equipos</li>
                      <li><Check size={16} aria-hidden /> Hasta {p.max_players.toLocaleString("es-MX")} jugadores</li>
                      {feats.map(([k]) => <li key={k}><Check size={16} aria-hidden /> {FEATURE_LABELS[k] ?? k}</li>)}
                    </ul>
                    <Link to={`/entrar?modo=registro&plan=${p.id}`} className={`sk-btn sk-btn--block ${featured ? "sk-btn--accent" : "lp-btn-outline"}`}>
                      {p.trial_days > 0 ? `Probar ${p.trial_days} días gratis` : `Contratar ${p.name}`}
                    </Link>
                    {!program && upsell && (
                      <div className="lp-benefits lp-benefits--locked">
                        <h4><Lock size={18} aria-hidden /> Beneficios Silkka</h4>
                        <p>Disponibles desde <strong>{upsell.planName}</strong>: {upsell.pct}% en uniformes, personalización y productos de línea Silkka.</p>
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
        </div>

        {benefits.error && <div className="sk-container"><Alert tone="warning">No se pudieron cargar los beneficios.</Alert></div>}
        <div className="sk-container lp-store-link">
          <Link to="/tienda" className="sk-btn lp-btn-outline">Ver Silkka Store <ArrowRight size={18} aria-hidden /></Link>
        </div>

        {!!benefits.data?.agreements.length && (
          <section className="sk-container lp-section" aria-labelledby="convenios-title">
            <h2 id="convenios-title" className="lp-h2">Convenios</h2>
            <ul className="lp-features">
              {benefits.data.agreements.map((a) => (
                <li key={a.id} className="lp-feature">
                  <span>{a.kind && PARTNER_LABELS[a.kind]}</span>
                  <h3>{a.partner_name}</h3>
                  <p>{a.benefit_text}</p>
                  {a.discount_pct !== null && <strong>{a.discount_pct.toLocaleString("es-MX")}% de descuento</strong>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="sk-container">
          <ul className="lp-facts" aria-label="Datos clave">
            {FACTS.map(({ icon: Icon, value, label }) => (
              <li key={label}><Icon size={26} aria-hidden /><span><strong>{value}</strong>{label}</span></li>
            ))}
          </ul>
        </div>

        <div className="sk-container lp-cta">
          <h2 className="lp-h2">¿Listo para llevar tu liga <span className="lp-hl">al siguiente nivel</span>?</h2>
          <p>Crea tu organización en minutos. Jugadores, entrenadores, árbitros y aficionados usan Silkka gratis.</p>
          <Link to="/entrar?modo=registro" className="sk-btn sk-btn--accent sk-btn--lg">Crear mi liga ahora <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </section>
    </div>
  );
}

/** Panel y credencial de ejemplo (datos ficticios, decorativo). */
function DevicesArt() {
  return (
    <div className="lp-devices" aria-hidden="true">
      <div className="lp-laptop">
        <div className="lp-laptop__screen">
          <aside className="lp-mock-nav">
            <span className="lp-mock-brand">SILKKA</span>
            {["Inicio", "Ligas", "Equipos", "Jugadores", "Partidos", "Finanzas"].map((t) => <span key={t}>{t}</span>)}
          </aside>
          <div className="lp-mock-main">
            <strong>Liga Apertura (ejemplo)</strong>
            <div className="lp-mock-kpis">
              {[["20", "Equipos"], ["360", "Jugadores"], ["190", "Partidos"], ["98%", "Registro"]].map(([v, l]) => (
                <span key={l}><b>{v}</b>{l}</span>
              ))}
            </div>
            <svg viewBox="0 0 200 60" className="lp-mock-chart">
              <polyline fill="none" stroke="#8bfb1b" strokeWidth="2.5" points="0,52 25,46 50,48 75,34 100,38 125,24 150,26 175,12 200,8" />
            </svg>
          </div>
        </div>
        <div className="lp-laptop__base" />
      </div>
      <div className="lp-phone">
        <span className="lp-phone__title">Credencial digital</span>
        <FakeQr />
        <span className="lp-phone__name">Jugador de ejemplo</span>
        <span className="lp-phone__meta">Club Ficticio · No. 10</span>
      </div>
    </div>
  );
}

/** Patrón decorativo con forma de QR (no codifica nada). */
function FakeQr() {
  const cells: [number, number][] = [];
  let seed = 7;
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      seed = (seed * 9301 + 49297) % 233280;
      if (!finder && seed / 233280 > 0.55) cells.push([x, y]);
    }
  }
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width="7" height="7" fill="#0e1116" />
      <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" fill="#0e1116" />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" className="lp-qr">
      <rect x="-1" y="-1" width="23" height="23" fill="#fff" rx="1" />
      {cells.map(([x, y]) => <rect key={`${x},${y}`} x={x} y={y} width="1" height="1" fill="#0e1116" />)}
      {finder(0, 0)}{finder(14, 0)}{finder(0, 14)}
    </svg>
  );
}
