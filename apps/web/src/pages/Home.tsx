import { useActiveSlide } from "../components/useActiveSlide.ts";
import { useState } from "react";
import {
  ArrowRight, ArrowUpRight, BadgeCheck, CalendarCheck, Check, ClipboardCheck, Hammer,
  IdCard, MessageCircle, ShieldAlert, Users, WifiOff,
} from "lucide-react";
import { money } from "../lib/license-price.ts";
import { Avatar } from "../components/Avatar.tsx";
import { ExampleRankings } from "../components/ExampleRankings.tsx";
import { ResultRibbon } from "../components/Stadium.tsx";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { MatchObject } from "../components/site/MatchObject.tsx";
import { StageVideo, MotionControl } from "../components/site/Stage.tsx";
import { MatchStory } from "../components/site/Match.tsx";
import { PitchSteps } from "../components/site/Pitch.tsx";
import { Offers } from "./Pricing.tsx";
import { PageLink } from "../components/PageLink.tsx";
import { usePlans } from "../lib/usePlans.ts";
import "./home.css";

const FEATURES = [
  ["Credencial con QR y foto", "El árbitro escanea y ve la cara, el equipo y si está suspendido."],
  ["Calendario automático", "Jornadas sin encimar partidos ni canchas."],
  ["Sanciones automáticas", "Roja, doble amarilla y acumulación, con reglas por torneo."],
  ["Acta arbitral sin señal", "Goles y tarjetas se guardan en el celular y se envían solos."],
  ["Tabla y liguilla", "Posiciones, desempates, penales y campeón calculados al aprobar."],
  ["Portal para la afición", "Calendario, resultados y goleo con los colores de tu liga."],
  ["Imágenes para redes", "Resultados, tabla y goleo de cada jornada en 1080 × 1350."],
  ["Resumen financiero", "Ingresos, adeudos, gastos y balance de tu organización."],
] as const;

const ROLES = [
  ["Organizador", "Arma el torneo, da permisos y aprueba actas.", "/como-funciona#organizador"],
  ["Árbitro", "Registra con QR y captura el acta sin señal.", "/como-funciona#arbitro"],
  ["Jugador", "Su credencial en el celular y su historial.", "/como-funciona#jugador"],
  ["Aficionado", "Tabla, calendario y goleo sin crear cuenta.", "/como-funciona#aficionado"],
] as const;

const STEPS = [
  ["Arma tu torneo", "Crea tu liga una sola vez. Dale nombre al torneo y elige la temporada."],
  ["Activa tus categorías", "Confirma la licencia de cada categoría, inscribe a los equipos y prepara el calendario."],
  ["Juega y captura", "El árbitro registra a los jugadores con QR y captura el acta, aunque no haya señal."],
  ["Publica resultados", "Al aprobar el acta, la tabla, el goleo y la liguilla se actualizan en el portal."],
] as const;

const FAQ = [
  ["¿Tengo que pagar implementación?", "No. Creas tu cuenta, eliges tu plan y armas tu liga tú mismo desde el celular."],
  ["¿Cuándo pago la licencia?", "Antes de inscribir equipos. Cada licencia cubre una categoría hasta que termina ese torneo."],
  ["¿Cuántos torneos puedo organizar?", "Puedes armar todos los torneos que quieras dentro de tu liga, sin mensualidad."],
  ["¿Qué pasa si no hay señal en la cancha?", "El árbitro descarga la plantilla antes del partido. Registra y captura sin internet y el acta se envía al volver la señal."],
  ["¿Los jugadores pagan algo?", "La licencia la paga la organización. Player Plus es una membresía opcional para mayores de 18 años."],
  ["¿Silkka cobra las cuotas de mi liga?", "No. Silkka no maneja el dinero de tu liga. Registras lo que cobras y lo que debes para llevar tus cuentas."],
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

function AppFrame() {
  const strip = useActiveSlide<HTMLDivElement>('[aria-selected="true"]');
  const [tab, setTab] = useState<Tab>("tabla");
  const tabs: [Tab, string][] = [["tabla", "Tabla"], ["calendario", "Calendario"], ["goleo", "Goleo"]];
  return <div className="h-app" data-ui aria-label="Panel de Silkka con datos de ejemplo" role="group">
    <div className="h-app__bar" aria-hidden="true"><i /><i /><i /><span>Panel de Silkka Sports · Datos ficticios</span></div>
    <div className="h-app__body">
      <nav className="h-app__side" aria-label="Menú de ejemplo">
        <b>Silkka <em>Sports</em></b>
        <small>Liga del Valle</small>
        {SIDE.map(([Icon, item, count], index) =>
          <span key={item} aria-current={index === 0 ? "page" : undefined}><Icon size={14} aria-hidden />{item}{count ? <i>{count}</i> : null}</span>)}
        <span className="h-app__cta"><Hammer size={14} aria-hidden />Armar torneo</span>
      </nav>
      <div className="h-app__main">
        <div className="h-app__hero">
          <div className="h-app__head"><small>Panel de la organización</small><strong>Liga del Valle · Ejemplo</strong></div>
          <div className="h-app__kpis">
            {([["Equipos", 12, 20], ["Jugadores", 216, 400], ["Actas por aprobar", 3, 0]] as const).map(([label, value, max]) =>
              <div key={label}><small>{label}</small><b>{value}</b>{max ? <span className="h-app__meter"><i style={{ width: `${(value / max) * 100}%` }} /></span> : <span className="h-app__note">Jornada 6</span>}</div>)}
          </div>
        </div>
        <div ref={strip} className="h-tabs" role="tablist" aria-label="Vista del torneo">
          {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`h-tab-${id}`} aria-controls="h-tabpanel"
            aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
            onKeyDown={(event) => {
              const index = tabs.findIndex(([key]) => key === id);
              const next = { ArrowLeft: (index + 2) % 3, ArrowRight: (index + 1) % 3, Home: 0, End: 2 }[event.key];
              if (next == null) return;
              event.preventDefault();
              setTab(tabs[next]![0]);
              strip.current?.querySelectorAll("button")[next]?.focus();
            }} onClick={() => setTab(id)}>{label}</button>)}
        </div>
        <div id="h-tabpanel" role="tabpanel" aria-labelledby={`h-tab-${tab}`} className="h-app__panel">
          {tab === "tabla" && <table><caption className="sk-visually-hidden">Tabla de ejemplo</caption>
            <thead><tr><th scope="col">#</th><th scope="col">Equipo</th><th scope="col">PJ</th><th scope="col">G</th><th scope="col">Pts</th></tr></thead>
            <tbody>{TABLE.map(([team, played, won, points], index) => <tr key={team}><td>{index + 1}</td><th scope="row"><Avatar name={team} /> {team}</th><td>{played}</td><td>{won}</td><td><b>{points}</b></td></tr>)}</tbody>
          </table>}
          {tab === "calendario" && <ul className="h-app__list">{FIXTURES.map(([home, away, time, field]) =>
            <li key={home}><span><Avatar name={home} /> {home} <em>vs.</em> {away} <Avatar name={away} /></span><small>{time} · {field}</small></li>)}</ul>}
          {tab === "goleo" && <ul className="h-app__list">{SCORERS.map(([name, team, goals]) =>
            <li key={name}><span><Avatar name={name} /> {name} <em>{team}</em></span><b>{goals}</b></li>)}</ul>}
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

const TEAM = [
  ["AL", "Ana López", "Propietaria", ["Plan y pagos", "Permisos", "Todo el torneo"]],
  ["CR", "Carlos Ruiz", "Administrador", ["Equipos", "Credenciales", "Finanzas"]],
  ["MV", "Mara Vega", "Coordinadora", ["Partidos del día", "Resultados"]],
  ["LT", "Luis Torres", "Árbitro", ["Registro con QR", "Acta del partido"]],
] as const;

function TeamPanel() {
  return <div className="h-team" data-ui role="group" aria-label="Equipo de trabajo de ejemplo con sus permisos">
    <div className="h-team__top"><b>Equipo de trabajo</b><small>Ejemplo · Datos ficticios</small></div>
    <ul>{TEAM.map(([initials, name, role, can]) =>
      <li key={name}><Avatar name={name} short={initials} /><div><span>{name}</span><small>{role}</small></div>
        <p>{can.map((item) => <em key={item}>{item}</em>)}</p></li>)}</ul>
  </div>;
}

function OfflineReport() {
  return <div className="feature-sync">
    <div className="sync-head">Acta · Ejemplo <div className="sync-signal"><i /><i /><i /><i /></div></div>
    <div className="sync-score">NTE <LedBoard value="2 – 1" /> BRI</div>
    <div className="sync-event">58′ <b>Gol</b> BRI</div>
    <div className="sync-event">66′ <b>Gol</b> NTE</div>
    <div className="sync-state">
      <span><WifiOff size={15} /> Acta guardada sin señal</span>
      <span>Acta enviada <Check size={17} /></span>
    </div>
  </div>;
}

function Features() {
  const scenes = [
    <div className="feature-qr"><Qr /><i /><b><Check /> Registrado</b></div>,
    <div className="feature-calendar">{["Vie 14", "Sáb 15", "Dom 16"].map((day, i) =>
      <div key={day}>{day}<b>{["18:00", "17:00", "10:00"][i]}</b><b>{["19:30", "18:30", "11:30"][i]}</b></div>)}</div>,
    <div className="feature-cards"><MatchObject name="tarjetas" /><i /><i /><b>Suspendido</b></div>,
    <OfflineReport />,
  ];
  return <>
    <ul className="h-features">{FEATURES.slice(0, 4).map(([title, text], index) => <li key={title} data-scene>
      <div className="feature-scene" aria-hidden="true">{scenes[index]}</div>
      <h3>{title}</h3><p>{text}</p>
    </li>)}</ul>
    <ul className="feature-list">{FEATURES.slice(4).map(([title, text]) => <li key={title}>
      <b>{title}</b><span>{text}</span></li>)}</ul>
  </>;
}

function Roles() {
  const [active, setActive] = useState(0);
  const visuals = [
    <TeamPanel />,
    <div className="role-ref"><MatchObject name="silbato" /><b>66′</b><span>Gol · Iván Robles · Ejemplo</span></div>,
    <div className="role-pass"><Avatar name="Jorge Ríos" /><b>Jorge Ríos</b><span>Real Unión · N.º 10</span><Qr /><small>Credencial de ejemplo</small></div>,
    <div className="role-results"><strong>Jornada 6 · Ejemplo</strong>{FIXTURES.map(([home,away,time]) =>
      <div key={home}><span>{home}</span><b>{time}</b><span>{away}</span></div>)}</div>,
  ];
  return <section id="roles" className="night-section" aria-labelledby="h-roles-title">
    <div className="night-wrap">
      <h2 id="h-roles-title">Cada quien en su posición</h2>
      <div className="role-lineup">{ROLES.map(([title, text, to], index) =>
        <div className="role-pair" key={title} data-active={active === index}>
          <PageLink to={to} className="h-role" onPointerEnter={() => setActive(index)} onFocus={() => setActive(index)}>
            <span><b>{title}</b><small>{text}</small></span><ArrowUpRight aria-hidden />
          </PageLink>
          <div className="role-visual">{visuals[index]}</div>
        </div>)}</div>
    </div>
  </section>;
}

const signup = "/entrar?modo=registro&plan=silkka_pro";
export function Home() {
  const plans = usePlans();
  return <div className="night">
    <section className="night-stage h-hero" data-enter aria-labelledby="h-title">
      <StageVideo name="hero" mobile="hero-m" />
      <div className="night-wrap stage-copy">
        <h1 id="h-title">Administra tu liga <br />de fútbol como <br />un profesional</h1>
        <p>Calendario, credenciales y actas desde tu celular.</p>
        <div className="h-actions">
          <PageLink className="h-btn h-btn--volt" to={signup}>Arma tu torneo <ArrowRight size={18} aria-hidden /></PageLink>
          <PageLink className="h-btn h-btn--line" to="/como-funciona">Ver cómo funciona</PageLink>
        </div>
      </div>
      <MotionControl />
    </section>
    <ResultRibbon />
    <MatchStory />
    <section id="producto" className="night-section h-product" aria-labelledby="h-product-title">
      <div className="night-wrap">
        <div className="product-overview">
          <header><h2 id="h-product-title">Tu liga en un panel</h2>
            <p>Revisa las actas pendientes, consulta el calendario y sigue la tabla de cada torneo desde el celular o la computadora.</p>
          </header>
          <AppFrame />
        </div>
        <Features />
      </div>
    </section>
    <section id="rankings" className="night-section h-rankings" aria-label="Rankings de ejemplo">
      <div className="night-wrap">
        <MatchObject name="copa" className="rank-cup" />
        <ExampleRankings />
      </div>
    </section>
    <Roles />
    <PitchSteps title="Cómo funciona Silkka en 4 pasos" steps={STEPS}>
      <PageLink className="h-btn h-btn--line" to="/como-funciona">Ver el recorrido por rol <ArrowRight size={18} aria-hidden /></PageLink>
    </PitchSteps>
    <section id="precios" className="night-section h-pricing" aria-labelledby="h-pricing-title">
      <div className="night-wrap">
        <header className="h-head"><h2 id="h-pricing-title">Planes de Silkka Sports</h2>
          <p>Activa una licencia por categoría y torneo. Los pagos son de prueba.</p></header>
        {plans.error ? <p>Los precios no están disponibles por el momento.</p> : <Offers plan={plans.data} />}
        <div className="h-store">
          <div><b>Silkka Store</b><span>Cotiza uniformes, bordados y sublimados para tu equipo.</span></div>
          <PageLink className="h-btn h-btn--line" to="/tienda">Solicitar cotización <ArrowRight size={18} aria-hidden /></PageLink>
        </div>
      </div>
    </section>

    <section id="preguntas" className="night-section" aria-labelledby="h-faq-title">
      <div className="night-wrap h-faq">
        <header><h2 id="h-faq-title">Preguntas sobre planes, señal y pagos</h2>
          <p>¿Te falta alguna? Escríbenos y te respondemos.</p>
          <PageLink className="h-link" to="/contacto"><MessageCircle size={26} aria-hidden /> Escribir al equipo de Silkka</PageLink></header>
        <div className="h-faq__list">{FAQ.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary><p>{answer}</p></details>)}</div>
      </div>
    </section>

  </div>;
}

export function HomeClose() {
  const pro = usePlans().data?.find((plan) => plan.id === "silkka_pro");
  return <div className="night night-stage h-closing">
    <StageVideo name="gol" lazy />
    <div className="night-wrap stage-copy">
      <h2>¿Listo para la próxima jornada?</h2>
      {pro && <dl className="h-figures">
        <div><dt>de implementación</dt><dd>{money(pro.price_cents)}</dd></div>
        <div><dt>por categoría y torneo</dt><dd>{money(pro.category_price_cents)}</dd></div>
      </dl>}
      <PageLink className="h-btn h-btn--volt" to={signup}>Arma tu torneo <ArrowRight size={18} aria-hidden /></PageLink>
    </div>
  </div>;
}
