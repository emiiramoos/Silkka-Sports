import { useActiveSlide } from "../components/useActiveSlide.ts";
import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowRight, BadgeCheck, CalendarCheck, CalendarDays, ChartColumnIncreasing, ClipboardCheck, ClipboardList, Coins, Crown, Flag, Globe,
  Hammer, House, IdCard, Images, Megaphone, MessageCircle, QrCode, ShieldAlert, ShoppingBag, Trophy, UserCog, UserRound, Users, WifiOff, Zap,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import type { Tables } from "@silkka/types";
import { PageLink } from "../components/PageLink.tsx";
import { usePlans } from "../lib/usePlans.ts";
import { supabase } from "../lib/supabase.ts";
import "./home.css";

const preview = import.meta.env.VITE_PREVIEW === "1";
const money = (cents: number) => formatMXN(cents).replace(/\.00$/, "");

/* El kit de movimiento de taste-skill vive en public/assets y se carga como archivos sin tocar. */
function useMotionKit(ready: boolean) {
  useEffect(() => {
    if (preview || !ready) return;
    const root = document.documentElement;
    root.dataset.motion = root.dataset.motion ?? "";
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/assets/motion/motion.css";
    css.dataset.homeKit = "";
    document.head.append(css);
    import(/* @vite-ignore */ `${location.origin}/assets/motion/motion.js`).catch(() => {
      document.querySelector(".hero[data-enter]")?.classList.add("is-entered");
    });
    return () => { css.remove(); };
  }, [ready]);
}

/* El momento del kit: las cifras ruedan una vez como odómetro. */
const ProofFigures = memo(function ProofFigures({ figures }: { figures: [string, string][] }) {
  const ref = useRef<HTMLDListElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (preview || !element) return;
    (window as unknown as { __momentsManual?: boolean }).__momentsManual = true;
    import(/* @vite-ignore */ `${location.origin}/assets/moments/moments.js`)
      .then((kit: { mount: (el: Element) => unknown }) => kit.mount(element))
      .catch(() => undefined);
  }, []);
  return <dl ref={ref} className="h-figures" data-moment="counter-rolls">
    {figures.map(([value, label]) => <div key={label}><dt>{label}</dt><dd className="t-stat">{value}</dd></div>)}
  </dl>;
});

const FEATURES = [
  [QrCode, "Credencial con QR y foto", "El árbitro escanea y ve la cara, el equipo y si está suspendido."],
  [CalendarDays, "Calendario automático", "Jornadas sin encimar partidos ni canchas."],
  [ShieldAlert, "Sanciones automáticas", "Roja, doble amarilla y acumulación, con reglas por torneo."],
  [WifiOff, "Acta arbitral sin señal", "Goles y tarjetas se guardan en el celular y se envían solos."],
  [Trophy, "Tabla y liguilla", "Posiciones, desempates, penales y campeón calculados al aprobar."],
  [Globe, "Portal para la afición", "Calendario, resultados y goleo con los colores de tu liga."],
  [Images, "Imágenes para redes", "Resultados, tabla y goleo de cada jornada en 1080 × 1350."],
  [Coins, "Resumen financiero", "Ingresos, adeudos, gastos y balance de tu organización."],
] as const;

const ROLES = [
  [Crown, "Propietario", "Arma la liga, paga el plan y da permisos.", "/como-funciona#organizador"],
  [UserCog, "Administrador", "Hasta 3 por plan, cada uno con su perfil.", "/como-funciona#organizador"],
  [ClipboardCheck, "Coordinador", "Partidos, resultados y registros del día.", "/como-funciona#organizador"],
  [Flag, "Árbitro", "Registra con QR y captura el acta sin señal.", "/como-funciona#arbitro"],
  [Users, "Entrenador", "Su equipo y el resumen de cada partido.", "/como-funciona#entrenador"],
  [BadgeCheck, "Jugador", "Su credencial en el celular y su historial.", "/como-funciona#jugador"],
  [Megaphone, "Aficionado", "Tabla, calendario y goleo sin crear cuenta.", "/como-funciona#aficionado"],
] as const;

const STEPS = [
  ["Crea tu liga", "Elige tu plan y arma liga, torneo, canchas y calendario en 7 pasos."],
  ["Registra equipos y jugadores", "Pega la lista o importa tu Excel. Cada jugador recibe su credencial con QR."],
  ["Juega y captura", "El árbitro registra a los jugadores con QR y captura el acta, aunque no haya señal."],
  ["Publica resultados", "Al aprobar el acta, la tabla, el goleo y la liguilla se actualizan en el portal."],
] as const;

const FAQ = [
  ["¿Tengo que pagar implementación?", "No. Creas tu cuenta, eliges tu plan y armas tu liga tú mismo desde el celular."],
  ["¿Qué pasa al terminar los días gratis?", "Starter incluye días de prueba. Al terminar eliges si sigues con tu plan; tus datos se quedan donde están."],
  ["¿Puedo llevar varias ligas y torneos?", "Las ligas son ilimitadas. Cada plan marca cuántos torneos corren al mismo tiempo; al terminar uno se libera su lugar."],
  ["¿Qué pasa si no hay señal en la cancha?", "El árbitro descarga la plantilla antes del partido. Registra y captura sin internet y el acta se envía al volver la señal."],
  ["¿Los jugadores pagan algo?", "No. Jugadores, árbitros, entrenadores y afición usan Silkka gratis. Player Plus es opcional, solo para mayores de 18."],
  ["¿Silkka cobra las cuotas de mi liga?", "No. Silkka no maneja el dinero de tu liga: registras lo que cobras y lo que debes para llevar tus cuentas."],
] as const;

const TABLE = [
  ["Deportivo Norte", 6, 5, 16], ["Real Unión", 6, 4, 13], ["Atlético Maya", 6, 4, 12],
  ["Club Brisa", 6, 3, 10], ["FC Cancún", 6, 2, 7], ["Club Cima", 6, 1, 4],
] as const;
const SCORERS = [["Iván Robles", "Deportivo Norte", 9], ["Saúl Méndez", "Real Unión", 7], ["Diego Ochoa", "Atlético Maya", 6], ["Leo Gámez", "Club Brisa", 5]] as const;
const FIXTURES = [["Deportivo Norte", "Club Brisa", "Sáb 17:00", "Cancha 1"], ["Real Unión", "FC Cancún", "Sáb 18:30", "Cancha 2"],
  ["Atlético Maya", "Club Cima", "Dom 10:00", "Cancha 1"]] as const;

type Tab = "tabla" | "calendario" | "goleo";
const SIDE = [[CalendarCheck, "Partidos", 3], [Users, "Jugadores", 0], [IdCard, "Credenciales", 0], [ShieldAlert, "Sanciones", 0],
  [ClipboardCheck, "Registros", 1], [BadgeCheck, "Equipo de trabajo", 0]] as const;

/** Barra inferior flotante de la app, igual que en celular: el botón central es la acción del rol. */
function PhoneBar({ center }: { center: "Partidos" | "Credencial" | "Actas" }) {
  const items = center === "Credencial" ? [[House, "Inicio"], [Zap, "Player Plus"], [IdCard, "Credencial"], [ShoppingBag, "Tienda"], [UserRound, "Cuenta"]] as const
    : center === "Partidos" ? [[House, "Inicio"], [ClipboardList, "Partidos"], [UserRound, "Cuenta"]] as const
      : [[House, "Inicio"], [Trophy, "Ligas"], [ClipboardCheck, "Actas"], [Users, "Equipo"], [UserRound, "Cuenta"]] as const;
  return <div className={`h-phone__bar${items.length > 3 ? " h-phone__bar--5" : ""}`}>{items.map(([Icon, label]) =>
    <span key={label} className={label === center ? "is-fab" : undefined}><i><Icon size={label === center ? 15 : 12} /></i>{label}</span>)}</div>;
}

function AppFrame() {
  const strip = useActiveSlide<HTMLDivElement>('[aria-selected="true"]');
  const [tab, setTab] = useState<Tab>("tabla");
  const tabs: [Tab, string][] = [["tabla", "Tabla"], ["calendario", "Calendario"], ["goleo", "Goleo"]];
  return <div className="h-app" data-ui aria-label="Panel de Silkka con datos de ejemplo" role="group">
    <div className="h-app__bar" aria-hidden="true"><i /><i /><i /><span>silkka.mx/panel</span></div>
    <div className="h-app__body">
      <nav className="h-app__side" aria-label="Menú de ejemplo">
        <b>Silkka <em>Sports</em></b>
        <small>Liga Clausura</small>
        {SIDE.map(([Icon, item, count], index) =>
          <span key={item} aria-current={index === 0 ? "page" : undefined}><Icon size={14} aria-hidden />{item}{count ? <i>{count}</i> : null}</span>)}
        <span className="h-app__cta"><Hammer size={14} aria-hidden />Armar liga</span>
      </nav>
      <div className="h-app__main">
        <div className="h-app__hero">
          <div className="h-app__head"><small>Panel de la organización</small><strong>Liga Clausura · Ejemplo</strong></div>
          <div className="h-app__kpis">
            {([["Equipos", 12, 20], ["Jugadores", 216, 400], ["Actas por aprobar", 3, 0]] as const).map(([label, value, max]) =>
              <div key={label}><small>{label}</small><b>{value}</b>{max ? <span className="h-app__meter"><i style={{ width: `${(value / max) * 100}%` }} /></span> : <span className="h-app__note">Jornada 6</span>}</div>)}
          </div>
        </div>
        <div ref={strip} className="h-tabs" role="tablist" aria-label="Vista del torneo">
          {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`h-tab-${id}`} aria-controls="h-tabpanel"
            aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
        </div>
        <div id="h-tabpanel" role="tabpanel" aria-labelledby={`h-tab-${tab}`} className="h-app__panel">
          {tab === "tabla" && <table><caption className="sk-visually-hidden">Tabla de ejemplo</caption>
            <thead><tr><th scope="col">#</th><th scope="col">Equipo</th><th scope="col">PJ</th><th scope="col">G</th><th scope="col">Pts</th></tr></thead>
            <tbody>{TABLE.map(([team, played, won, points], index) => <tr key={team}><td>{index + 1}</td><th scope="row">{team}</th><td>{played}</td><td>{won}</td><td><b>{points}</b></td></tr>)}</tbody>
          </table>}
          {tab === "calendario" && <ul className="h-app__list">{FIXTURES.map(([home, away, time, field]) =>
            <li key={home}><span>{home} <em>vs.</em> {away}</span><small>{time} · {field}</small></li>)}</ul>}
          {tab === "goleo" && <ul className="h-app__list">{SCORERS.map(([name, team, goals]) =>
            <li key={name}><span>{name} <em>{team}</em></span><b>{goals}</b></li>)}</ul>}
        </div>
      </div>
    </div>
  </div>;
}

function Qr() {
  const cells: [number, number][] = [];
  let seed = 7;
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
    seed = (seed * 9301 + 49297) % 233280;
    if (!finder && seed / 233280 > 0.52) cells.push([x, y]);
  }
  const finder = (x: number, y: number) => <g key={`${x}-${y}`}><rect x={x} y={y} width="7" height="7" fill="currentColor" />
    <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" fill="currentColor" /></g>;
  return <svg viewBox="0 0 21 21" className="h-qr" aria-hidden="true" shapeRendering="crispEdges">
    <rect width="21" height="21" fill="#fff" />{cells.map(([x, y]) => <rect key={`${x}.${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />)}
    {finder(0, 0)}{finder(14, 0)}{finder(0, 14)}
  </svg>;
}

function Phones() {
  return <div className="h-phones" data-ui aria-hidden="true">
    <div className="h-phone">
      <div className="h-phone__top"><b>Mi credencial</b></div>
      <div className="h-cred"><em>Liga Clausura</em><b>Jorge Ríos</b><small>Real Unión · N.º 10</small><span className="h-cred__plate"><Qr /></span></div>
      <PhoneBar center="Credencial" />
    </div>
    <div className="h-phone h-phone--lead">
      <div className="h-phone__top"><b>Registro con QR</b><small>14 de 18</small></div>
      <div className="h-scan"><QrCode aria-hidden /><span>Escanea la credencial</span></div>
      <ul className="h-checkin">
        {[["Iván Robles", "ok"], ["Saúl Méndez", "ok"], ["Leo Gámez", "ok"], ["Diego Ochoa", "out"]].map(([name, state]) =>
          <li key={name} className={state === "out" ? "is-out" : undefined}><span>{name}</span><small>{state === "out" ? "Suspendido" : "Registrado"}</small></li>)}
      </ul>
      <PhoneBar center="Partidos" />
    </div>
    <div className="h-phone">
      <div className="h-phone__top"><b>Mis partidos</b></div>
      <ul className="h-tiles">{FIXTURES.map(([home, away, time]) => <li key={home}>
        <span><i>{home.split(" ").map((word) => word[0]).join("")}</i>{home}</span>
        <span><i>{away.split(" ").map((word) => word[0]).join("")}</i>{away}</span>
        <b>{time.split(" ")[1]}</b>
      </li>)}</ul>
      <PhoneBar center="Partidos" />
    </div>
  </div>;
}

function ActaReview() {
  return <div className="h-acta" data-ui role="group" aria-label="Acta de ejemplo: Deportivo Norte 2, Club Brisa 1, aprobada">
    <div className="h-acta__top"><b>Acta del partido</b><span><BadgeCheck size={16} aria-hidden /> Aprobada</span></div>
    <small className="h-acta__meta">Torneo Clausura · Jornada 6 · Cancha 1</small>
    <div className="h-acta__score"><span>Deportivo Norte</span><strong>2 – 1</strong><span>Club Brisa</span></div>
    <ul className="h-acta__events">
      <li><span>23′</span><i className="is-g" />Gol · Iván Robles</li>
      <li><span>40′</span><i className="is-y" />Amarilla · Leo Gámez</li>
      <li><span>58′</span><i className="is-g" />Gol · Leo Gámez</li>
      <li><span>66′</span><i className="is-g" />Gol · Iván Robles</li>
    </ul>
    <p className="h-acta__sync"><WifiOff size={15} aria-hidden /> Capturada sin señal a las 19:42 · enviada a las 19:58</p>
    <ul className="h-acta__done">{["Tabla", "Goleo", "Sanciones", "Portal"].map((item) => <li key={item}>{item} al día</li>)}</ul>
  </div>;
}

const TEAM = [
  ["AL", "Ana López", "Propietaria", ["Plan y pagos", "Permisos", "Todo el torneo"]],
  ["CR", "Carlos Ruiz", "Administrador", ["Equipos", "Credenciales", "Finanzas"]],
  ["MV", "Mara Vega", "Coordinadora", ["Partidos del día", "Resultados"]],
  ["LT", "Luis Torres", "Árbitro", ["Registro con QR", "Acta del partido"]],
] as const;

function TeamPanel() {
  return <div className="h-team" data-ui role="group" aria-label="Equipo de trabajo de ejemplo con sus permisos">
    <div className="h-team__top"><b>Equipo de trabajo</b><small>Liga Clausura · Ejemplo</small></div>
    <ul>{TEAM.map(([initials, name, role, can]) =>
      <li key={name}><i>{initials}</i><div><span>{name}</span><small>{role}</small></div>
        <p>{can.map((item) => <em key={item}>{item}</em>)}</p></li>)}</ul>
  </div>;
}

function usePlayerPlusPrice() {
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const cents = preview ? (await import("../preview/data.ts")).playerPlus.membership_price_cents
        : (await supabase.from("benefit_programs").select("membership_price_cents").eq("id", "player_plus").maybeSingle()).data?.membership_price_cents;
      if (alive && cents) setPrice(cents);
    })().catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return price;
}

function PlanCard({ plan, featured }: { plan: Tables<"plans">; featured: boolean }) {
  const items = [
    `Hasta ${plan.max_teams} equipos`,
    `${plan.max_active_competitions ?? "Sin límite de"} ${plan.max_active_competitions === 1 ? "torneo" : "torneos"} al mismo tiempo`,
    `${plan.included_credentials} credenciales por torneo`,
    plan.trial_days > 0 ? `${plan.trial_days} días gratis` : "Ligas ilimitadas",
  ];
  return <article className={`h-plan${featured ? " is-featured" : ""}`}>
    {featured && <span className="h-plan__flag">Más popular</span>}
    <h3>{plan.name}</h3>
    <p className="h-plan__price"><b>{money(plan.price_cents)}</b><span>/mes</span></p>
    <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
    <PageLink className={`h-btn ${featured ? "h-btn--volt" : "h-btn--line"} btn`} to={`/entrar?modo=registro&plan=${plan.id}`}>Elegir {plan.name}</PageLink>
  </article>;
}

export function Home() {
  const plans = usePlans();
  const plusPrice = usePlayerPlusPrice();
  useMotionKit(true);
  const list = plans.data ?? [];
  const starter = list[0];

  return <>
    <section className="h hero h-hero" data-enter aria-labelledby="h-title">
      <img className="hero__bg h-hero__bg" src="/brand/hero-cancha.webp" srcSet="/brand/hero-cancha-960.webp 960w, /brand/hero-cancha.webp 1672w"
        sizes="(orientation: portrait) 1672px, 100vw" alt="Cancha de fútbol vista desde arriba" fetchPriority="high" />
      <div className="wrap h-wrap h-hero__inner">
        <div className="hero-text h-hero__text">
        <h1 id="h-title">Administra tu liga de fútbol <em>como un profesional</em></h1>
        <p className="h-lead">Calendario, credenciales con QR, actas del árbitro y tabla en un solo lugar.
          {starter ? ` ${starter.name} incluye ${starter.trial_days} días gratis, desde ${money(starter.price_cents)} al mes.` : ""}</p>
        <div className="h-actions">
          <PageLink className="h-btn h-btn--volt btn" to="/entrar?modo=registro&plan=organizador">Crear mi liga gratis <ArrowRight size={18} aria-hidden /></PageLink>
          <PageLink className="h-btn h-btn--line btn" to="/como-funciona">Ver cómo funciona</PageLink>
        </div>
        </div>
        <ul className="h-roles-strip" aria-label="Qué hace cada quien">
          <li className="is-on"><Trophy aria-hidden /><span><b>Organiza</b>tu liga</span></li>
          <li><Flag aria-hidden /><span><b>Arbitra</b>tus partidos</span></li>
          <li><QrCode aria-hidden /><span><b>Juega</b>y sigue tu torneo</span></li>
        </ul>
      </div>
    </section>

    <section id="silbatazo" className="h h-sec h-sec--paper h-whistle" aria-labelledby="h-whistle-title">
      <div className="wrap h-wrap h-split">
        <div className="h-whistle__copy">
          <h2 id="h-whistle-title">El acta arbitral, del silbatazo al resultado oficial</h2>
          <p className="h-lead">El acta sale de la cancha y llega a tu tabla sin capturar nada dos veces.</p>
          <ol className="h-flow">
            <li><Flag aria-hidden /><div><b>El árbitro captura</b><span>Goles, tarjetas y registrados desde su celular, con o sin señal.</span></div></li>
            <li><ClipboardCheck aria-hidden /><div><b>Tú apruebas el acta</b><span>Revisas el resumen y el resultado se vuelve oficial.</span></div></li>
            <li><ChartColumnIncreasing aria-hidden /><div><b>Todo se actualiza</b><span>Tabla, goleo, sanciones y liguilla, al instante y en el portal.</span></div></li>
          </ol>
        </div>
        <ActaReview />
      </div>
    </section>

    <section id="producto" className="h h-sec h-sec--mist" aria-labelledby="h-product-title">
      <div className="wrap h-wrap">
        <header className="h-head"><h2 id="h-product-title">Silkka Sports para tu liga</h2>
          <p className="h-lead">Todo lo que hoy llevas en libretas, Excel y grupos de WhatsApp, en un panel que funciona desde el celular.</p></header>
        <div className="h-product">
          <AppFrame />
          <ul className="h-features">{FEATURES.map(([Icon, title, text]) => <li key={title}>
            <span className="h-icon"><Icon aria-hidden /></span><b>{title}</b><span>{text}</span>
          </li>)}</ul>
        </div>
      </div>
    </section>

    <section id="roles" className="h h-sec h-sec--paper" aria-labelledby="h-roles-title">
      <div className="wrap h-wrap">
        <header className="h-head"><h2 id="h-roles-title">Para cada quien en tu liga</h2>
          <p className="h-lead">Cada persona entra con su cuenta y ve solo lo suyo. La base de datos lo protege, no la pantalla.</p></header>
        <div className="h-split">
          <ul className="h-roles">{ROLES.map(([Icon, title, text, to]) => <li key={title}>
            <PageLink className="h-role" to={to}><span className="h-icon"><Icon aria-hidden /></span><span><b>{title}</b><small>{text}</small></span><ArrowRight size={18} aria-hidden /></PageLink>
          </li>)}</ul>
          <TeamPanel />
        </div>
      </div>
    </section>

    <section id="como-funciona" className="h h-sec h-sec--night h-how" aria-labelledby="h-how-title">
      <div className="wrap h-wrap h-split">
        <div>
          <h2 id="h-how-title">Cómo funciona Silkka, en 4 pasos</h2>
          <ol className="h-steps">{STEPS.map(([title, text], index) => <li key={title}>
            <span className="h-step__n">Paso {index + 1}</span><b>{title}</b><span>{text}</span></li>)}</ol>
          <PageLink className="h-btn h-btn--line btn" to="/como-funciona">Ver el recorrido por rol <ArrowRight size={18} aria-hidden /></PageLink>
        </div>
        <Phones />
      </div>
    </section>

    <section id="precios" className="h h-sec h-sec--paper h-pricing" aria-labelledby="h-pricing-title">
      <div className="wrap h-wrap">
        <header className="h-head"><h2 id="h-pricing-title">Planes para organizadores</h2>
          <p className="h-lead">Precios con IVA incluido. Las ligas son ilimitadas en todos los planes.</p></header>
        {plans.loading ? <p className="h-muted">Cargando planes…</p> : plans.error ? <p className="h-muted">Los precios no están disponibles por el momento.</p> :
          <div className="h-plans">
            {list.map((plan, index) => <PlanCard key={plan.id} plan={plan} featured={index === 1} />)}
            <article className="h-plan h-plan--plus">
              <h3>Player Plus</h3>
              <p className="h-plan__price">{plusPrice ? <><b>{money(plusPrice)}</b><span>/mes</span></> : <b>Para jugadores</b>}</p>
              <ul><li>Para jugadores mayores de 18</li><li>Plan semanal alrededor de tus partidos</li><li>Métricas de tu temporada</li><li>Descuento personal en la tienda</li></ul>
              <PageLink className="h-btn h-btn--line btn" to="/player-plus">Conocer Player Plus</PageLink>
            </article>
          </div>}
        <div className="h-store">
          <div><b>Silkka Store</b><span>Uniformes, bordados y sublimados con el descuento de tu plan Pro o Elite.</span></div>
          <PageLink className="h-btn h-btn--volt btn" to="/tienda">Solicitar cotización <ArrowRight size={18} aria-hidden /></PageLink>
        </div>
      </div>
    </section>

    <section id="preguntas" className="h h-sec h-sec--mist" aria-labelledby="h-faq-title">
      <div className="wrap h-wrap h-faq">
        <header><h2 id="h-faq-title">Preguntas sobre planes, señal y pagos</h2>
          <p className="h-lead">¿Te falta alguna? Escríbenos y te respondemos.</p>
          <PageLink className="h-link" to="/contacto"><MessageCircle size={26} aria-hidden /> Escribir al equipo de Silkka</PageLink></header>
        <div className="h-faq__list">{FAQ.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary><p>{answer}</p></details>)}</div>
      </div>
    </section>

  </>;
}

/* El cierre vive dentro del pie de página (footer.closing) que dibuja Layout en la portada. */
export function HomeClose() {
  const starter = usePlans().data?.[0];
  const figures: [string, string][] | null = starter ? [
    ["$0", "de implementación"],
    [`${starter.trial_days}`, `días gratis en ${starter.name}`],
    [`${starter.max_teams}`, `equipos en ${starter.name}`],
    [`${starter.included_credentials}`, "credenciales incluidas por torneo"],
  ] : null;
  return <div className="h h-close">
    <div className="h-close__copy">
      <h2 id="h-close-title">¿Listo para la próxima jornada?</h2>
      <p className="h-lead">Crea tu cuenta, arma tu liga y manda la primera invitación hoy.</p>
      <PageLink className="h-btn h-btn--volt btn" to="/entrar?modo=registro&plan=organizador">Crear mi liga gratis <ArrowRight size={18} aria-hidden /></PageLink>
    </div>
    {figures && <ProofFigures figures={figures} />}
  </div>;
}
