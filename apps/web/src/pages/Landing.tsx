/**
 * Landing v1 — dirección visual "noche de estadio" (D-01), basada en la
 * referencia del propietario (2026-12-04). Sin fotos de terceros: la cancha y
 * los dispositivos son CSS/SVG. Los precios se leen de la tabla `plans`.
 * No se muestran testimonios ni cifras de uso: aún no existen clientes reales.
 */
import { Link } from "react-router";
import {
  ArrowRight, Building2, CalendarDays, ChartColumnIncreasing, Check, Coins, Crown, Gift, QrCode,
  ShieldCheck, Smartphone, Trophy, User, Users, WifiOff,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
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
  { icon: CalendarDays, value: "14 días", label: "De prueba gratis" },
  { icon: WifiOff, value: "Sin señal", label: "El árbitro captura y sincroniza después" },
  { icon: ShieldCheck, value: "Aislado", label: "Los datos de cada liga, separados" },
  { icon: Users, value: "Gratis", label: "Para jugadores, árbitros y aficionados" },
];

export function Landing() {
  const plans = useAsync(async () => must(await supabase.from("plans").select("*").order("sort_order")), []);
  return (
    <div className="lp">
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="lp-hero" aria-labelledby="lp-title">
        <PitchArt />
        <div className="sk-container lp-hero__inner">
          <p className="lp-chip"><span className="lp-chip__dot" aria-hidden /> Plataforma para ligas de fútbol 7 y 11</p>
          <h1 id="lp-title" className="lp-hero__title">
            Crea, administra y monetiza competiciones <em>de fútbol</em>
          </h1>
          <p className="lp-hero__lead">La solución todo en uno para organizadores, academias, canchas y ligas deportivas: calendario, resultados, credenciales y finanzas en un solo lugar.</p>
          <div className="sk-row">
            <Link to="/entrar?modo=registro" className="sk-btn sk-btn--accent sk-btn--lg">Empieza hoy <ArrowRight size={18} aria-hidden /></Link>
            <Link to="/ligas" className="sk-btn sk-btn--lg lp-btn-outline">Ver ligas en vivo</Link>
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
            <p>Comienza sin costo de implementación y escala tu liga cuando lo necesites. Precios en MXN + IVA.</p>
          </div>
          {plans.loading ? <Skeleton /> : plans.error ? <Alert tone="danger">{plans.error}</Alert> : (
            <div className="lp-plans">
              {plans.data?.map((p) => {
                const featured = p.id === "profesional";
                const Icon = PLAN_ICON[p.id as keyof typeof PLAN_ICON] ?? User;
                const feats = Object.entries(p.features as Record<string, boolean>).filter(([, v]) => v).slice(0, 3);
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
                      Probar {p.trial_days} días gratis
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </div>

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

/** Cancha nocturna en perspectiva (decorativa). */
function PitchArt() {
  return (
    <svg className="lp-hero__art" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="grass" x1="0" y1="0" x2="1" y2="0">
          {Array.from({ length: 12 }, (_, i) => (
            <stop key={i} offset={`${(i / 12) * 100}%`} stopColor={i % 2 ? "#0a3a26" : "#0d4630"} />
          ))}
        </linearGradient>
        <radialGradient id="glow" cx="0.72" cy="0.35" r="0.6">
          <stop offset="0" stopColor="#c8f31d" stopOpacity="0.16" />
          <stop offset="1" stopColor="#c8f31d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#061a12" stopOpacity="0.95" />
          <stop offset="0.55" stopColor="#061a12" stopOpacity="0.35" />
          <stop offset="1" stopColor="#061a12" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <g transform="translate(600 0) skewX(-12) translate(-600 0)">
        <rect x="-200" y="0" width="1600" height="600" fill="url(#grass)" />
      </g>
      <g fill="none" stroke="#f5f7f2" strokeOpacity="0.28" strokeWidth="3">
        <ellipse cx="860" cy="250" rx="170" ry="120" />
        <line x1="700" y1="-20" x2="1020" y2="620" />
        <rect x="1080" y="120" width="160" height="260" transform="skewX(-12)" />
      </g>
      <circle cx="860" cy="250" r="6" fill="#f5f7f2" fillOpacity="0.5" />
      <rect width="1200" height="600" fill="url(#glow)" />
      <rect width="1200" height="600" fill="url(#fade)" />
    </svg>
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
              <polyline fill="none" stroke="#c8f31d" strokeWidth="2.5" points="0,52 25,46 50,48 75,34 100,38 125,24 150,26 175,12 200,8" />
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
