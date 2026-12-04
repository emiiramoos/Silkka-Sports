import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import {
  ArrowDownRight, ArrowRight, CalendarDays, ChartColumnIncreasing, CircleCheck, Coins,
  Flag, Gift, Globe, ListChecks, MapPin, MessageCircle, QrCode, ShieldCheck, Trophy, Users, WifiOff,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Disclosure, Skeleton } from "@silkka/ui";
import { usePlans } from "../lib/usePlans.ts";
import "./landing.css";

const FEATURES = [
  [CalendarDays, "Calendario automático", "Genera jornadas balanceadas y organiza los encuentros de tu torneo.", "/como-funciona#organizador"],
  [ChartColumnIncreasing, "Tabla y estadísticas", "Consulta posiciones, resultados y goleadores cuando se aprueba el acta.", "/como-funciona#aficionado"],
  [WifiOff, "Captura arbitral sin señal", "Registra goles y tarjetas desde la cancha. Sincroniza el acta al recuperar la conexión.", "/como-funciona#arbitro"],
  [QrCode, "Credenciales QR", "Verifica la vigencia de una credencial desde el celular.", "/como-funciona#jugador"],
  [Globe, "Portal público de la liga", "Comparte calendario, resultados oficiales y novedades con la afición.", "/ligas"],
  [Coins, "Finanzas de la liga", "Consulta inscripciones, pagos y adeudos registrados por tu organización.", "/como-funciona#organizador"],
  [MessageCircle, "Invitaciones por WhatsApp", "Comparte un enlace de invitación para que cada integrante active su acceso.", "/como-funciona#entrenador"],
  [Gift, "Beneficios Silkka", "Consulta los beneficios de tu plan en uniformes y productos participantes.", "/tienda"],
] as const;

const ROLES = [
  {
    id: "organizador", title: "Organizador", icon: Trophy, visual: "approval",
    benefits: ["Reúne tus ligas en una organización.", "Consulta actas, cupos, ingresos y adeudos."],
    steps: [
      "Inicia sesión, elige tu organización y revisa las ligas activas y el uso de los cupos del plan.",
      "En Equipo de trabajo, asigna el rol y el alcance de cada invitación. Comparte el enlace con la persona correspondiente.",
      "Consulta el estado de los resultados y las finanzas. Comparte el portal de las ligas públicas con la afición.",
    ],
  },
  {
    id: "arbitro", title: "Árbitro", icon: Flag, visual: "offline",
    benefits: ["Consulta tus partidos asignados.", "Captura goles y tarjetas sin señal.", "Envía el acta cuando se sincronice."],
    steps: [
      "En Mis partidos, abre tu encuentro con conexión antes de entrar a la cancha.",
      "Registra goles y tarjetas durante el partido. Si estás sin señal, encontrarás los eventos en la cola del dispositivo.",
      "Al volver la conexión, verifica que la cola se vacíe y envía el acta a la organización.",
    ],
  },
  {
    id: "entrenador", title: "Entrenador", icon: Users, visual: "phone",
    benefits: ["Acepta la invitación del equipo.", "Consulta jornadas y resultados publicados."],
    steps: [
      "Abre el enlace de invitación e inicia sesión con el correo que recibió la invitación.",
      "Acepta los términos vigentes y revisa el equipo indicado antes de aceptar el acceso.",
      "En el portal público de tu liga, ubica el próximo partido y comparte la jornada con tu equipo.",
    ],
  },
  {
    id: "jugador", title: "Jugador", icon: QrCode, visual: "credential",
    benefits: ["Vincula tu ficha si eres mayor de edad.", "Accede a un plan semanal con Player Plus si cumples los requisitos."],
    steps: [
      "Si eres mayor de edad, acepta la invitación enviada al correo de tu cuenta para vincular tu ficha. La credencial digital se valida mediante QR.",
      "Consulta tus partidos en el portal de la liga. Puedes entrar a Player Plus desde tu espacio.",
      "Si decides activar Player Plus, revisa la declaración de aptitud y los términos para ver tu plan alrededor de tus partidos.",
    ],
  },
  {
    id: "aficionado", title: "Aficionado", icon: Globe, visual: "standings",
    benefits: ["Encuentra ligas públicas.", "Sigue encuentros, tabla y goleadores sin iniciar sesión."],
    steps: [
      "En Explorar ligas, abre el portal público que quieres seguir.",
      "Consulta el calendario para conocer el próximo encuentro y revisa el marcador cuando se publique.",
      "Usa las pestañas de posiciones y goleadores para seguir el torneo durante la temporada.",
    ],
  },
] as const;

const STEPS = [
  ["Crea tu cuenta", "Confirma tu correo y elige cómo participar."],
  ["Arma tu liga", "Crea tu organización y elige el plan que se ajuste a tus cupos."],
  ["Invita a tu equipo", "Comparte invitaciones con los roles que necesita tu operación."],
  ["Juega y publica", "Captura el acta, revisa el resultado y compártelo en el portal."],
] as const;

type PreviewKind = typeof ROLES[number]["visual"] | "plus";

function Preview({ kind }: { kind: PreviewKind }) {
  switch (kind) {
    case "phone": return <div className="lp-phone">
      <div className="lp-phone__notch" aria-hidden />
      <div className="lp-demo-line"><CalendarDays size={16} aria-hidden /> Jornada 06 <span>Ejemplo</span></div>
      <div className="lp-pitch">
        <span>Resultado oficial</span>
        <div className="lp-demo-score"><span>Club Cima</span><strong>2 : 1</strong><span>Club Brisa</span></div>
      </div>
      <div className="lp-phone__next"><small>Próximo partido</small><b>Club Alba vs. Club Sur</b><span>Sábado · 17:00</span></div>
      <div className="lp-phone__tabs" aria-hidden><CalendarDays /><Trophy /><Users /></div>
    </div>;
    case "standings": return <div className="lp-demo">
      <div className="lp-demo-line"><Trophy size={16} aria-hidden /> Posiciones</div>
      <table><caption className="sk-visually-hidden">Tabla ficticia</caption><thead><tr><th scope="col">Equipo</th><th scope="col">Pts</th></tr></thead>
        <tbody>{[["Club Cima", 14], ["Club Brisa", 12], ["Club Alba", 10]].map(([club, points]) => <tr key={club}><th scope="row">{club}</th><td>{points}</td></tr>)}</tbody>
      </table>
    </div>;
    case "offline": return <div className="lp-demo"><div className="lp-demo-line"><WifiOff size={18} aria-hidden /> Acta capturada sin internet</div><strong className="lp-demo-state"><CircleCheck size={18} aria-hidden /> Sincronizada</strong></div>;
    case "approval": return <div className="lp-demo"><div className="lp-demo-line"><ListChecks size={18} aria-hidden /> Mesa de control</div><strong className="lp-demo-number">03</strong><span>Resultados por aprobar</span></div>;
    case "credential": return <div className="lp-demo lp-demo-credential"><QrCode size={42} aria-hidden /><div><b>Credencial digital</b><span>Jugador de ejemplo · N.º 10</span></div></div>;
    case "plus": return <div className="lp-demo"><div className="lp-demo-line"><CalendarDays size={18} aria-hidden /> Player Plus</div><strong>2 días antes del partido</strong><span>Plan semanal · Ejemplo</span></div>;
  }
}

function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      element.classList.add("lp-arrived");
      observer.disconnect();
    }, { threshold: 0.12 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className="lp-reveal">{children}</div>;
}

function Action({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="sk-btn sk-btn--accent lp-action" to={to}>{children}<span><ArrowRight size={19} aria-hidden /></span></Link>;
}

function Steps() {
  return <ol className="lp-grid lp-steps">
    {STEPS.map(([title, description], index) => <li key={title} className="lp-glass">
      <span className="lp-step">Paso {index + 1}</span><h3>{title}</h3><p>{description}</p>
    </li>)}
  </ol>;
}

export function Landing() {
  const plans = usePlans();
  return <div className="lp">
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="sk-container lp-hero__inner">
        <p className="lp-kicker">Gestión de ligas de fútbol</p>
        <h1 id="lp-title">Tu liga, de la cancha<br className="lp-desktop-break" /> <em>a la pantalla.</em></h1>
        <p className="lp-hero__lead">Organiza jornadas, captura actas sin señal y publica resultados oficiales desde una sola plataforma.</p>
        <div className="lp-actions">
          <Action to="/entrar?modo=registro">Empieza hoy</Action>
          <Link className="sk-btn lp-btn-outline" to="/ligas">Explorar ligas <ArrowDownRight size={18} aria-hidden /></Link>
        </div>
        <figure className="lp-stage" aria-label="Demostración de Silkka Sports con datos ficticios">
          <div className="lp-float lp-float--standings"><Preview kind="standings" /></div>
          <div className="lp-float lp-float--offline"><Preview kind="offline" /></div>
          <div className="lp-float lp-float--phone"><Preview kind="phone" /></div>
          <div className="lp-float lp-float--approval"><Preview kind="approval" /></div>
          <div className="lp-float lp-float--credential"><Preview kind="credential" /></div>
          <div className="lp-float lp-float--plus"><Preview kind="plus" /></div>
        </figure>
      </div>
    </section>

    <div className="lp-trust">
      <ul className="sk-container">
        <li><Gift aria-hidden /> Sin costo de implementación</li>
        <li><WifiOff aria-hidden /> Funciona sin internet en la cancha</li>
        <li><ShieldCheck aria-hidden /> Datos aislados por liga</li>
        <li><MapPin aria-hidden /> Hecho en México</li>
      </ul>
    </div>

    <section id="producto" className="lp-functions">
      <div className="sk-container lp-section">
        <Reveal>
          <header className="lp-section-head"><h2>Todo lo que mueve tu liga</h2><p>De la primera jornada al resultado oficial.</p></header>
          <ul className="lp-grid lp-features">
            {FEATURES.map(([Icon, title, description, to], index) => <li className={index === 0 ? "lp-feature lp-feature--highlight" : "lp-feature"} key={title}>
              <span className="lp-icon"><Icon size={23} aria-hidden /></span><h3>{title}</h3><p>{description}</p>
              <Link to={to} aria-label={`Saber más sobre ${title.toLowerCase()}`}>Saber más <ArrowRight size={16} aria-hidden /></Link>
            </li>)}
          </ul>
        </Reveal>
      </div>
    </section>

    <section className="sk-container lp-section">
      <Reveal>
        <header className="lp-section-head"><h2>Un lugar para cada quien</h2></header>
        <ul className="lp-grid lp-roles">{ROLES.map(({ title, icon: Icon, benefits }) => <li className="lp-glass" key={title}>
          <Icon className="lp-volt" aria-hidden /><h3>{title}</h3><ul>{benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
        </li>)}</ul>
      </Reveal>
    </section>

    <section className="sk-container lp-section" id="como-funciona">
      <Reveal><header className="lp-section-head"><h2>Cómo funciona</h2></header><Steps />
        <div className="lp-actions"><Link className="sk-btn lp-btn-outline" to="/como-funciona">Ver el recorrido <ArrowRight size={17} aria-hidden /></Link></div>
      </Reveal>
    </section>

    <section className="sk-container lp-section" id="precios">
      <header className="lp-section-head"><h2>Precios para organizar tu liga</h2><p>30 días de prueba en Starter.</p></header>
      {plans.loading ? <Skeleton /> : plans.error ? <p className="sk-muted">Los precios no están disponibles por el momento.</p> :
        <ul className="lp-grid lp-price-summary">{plans.data?.map((plan) => <li className="lp-glass" key={plan.id}>
          <h3>{plan.name}</h3><strong>{formatMXN(plan.price_cents).replace(/\.00$/, "")}</strong> <span>MXN/mes</span>
          <p>Hasta {plan.max_teams} equipos</p>
        </li>)}</ul>}
      <div className="lp-actions"><Link className="sk-btn lp-btn-outline" to="/precios">Ver precios y comparar planes <ArrowRight size={17} aria-hidden /></Link></div>
    </section>

    <section className="sk-container lp-section lp-plus-band">
      <div className="lp-glass"><div><h2>Player Plus</h2><p>Tu semana de fútbol, organizada alrededor de tus partidos.</p><Action to="/player-plus">Conoce Player Plus</Action></div><Preview kind="plus" /></div>
    </section>

    <section className="sk-container lp-section lp-faq">
      <h2>Preguntas frecuentes</h2>
      <Disclosure openLabel="¿Puedo organizar más de una liga?"><p>Sí. Tu organización reúne las ligas y sus cupos dependen del plan contratado.</p></Disclosure>
      <Disclosure openLabel="¿Qué pasa si no hay señal en la cancha?"><p>El árbitro puede registrar eventos del partido cargado previamente. Los eventos pendientes se sincronizan cuando vuelve la conexión.</p></Disclosure>
      <Disclosure openLabel="¿La afición necesita una cuenta?"><p>Puede consultar calendario, tabla y resultados de las ligas que tienen un portal público sin iniciar sesión.</p></Disclosure>
      <Disclosure openLabel="¿Cómo invito a otra persona?"><p>Desde Equipo de trabajo, genera un enlace para su rol y compártelo por WhatsApp o por el medio que prefieras.</p></Disclosure>
    </section>

    <section className="lp-final"><div className="sk-container lp-section">
      <h2>¿Listo para la próxima jornada?</h2><Action to="/entrar?modo=registro">Crear mi cuenta</Action>
    </div></section>
  </div>;
}

export function HowItWorks() {
  return <div className="lp">
    <header className="lp-page-head"><div className="sk-container"><h1>De la invitación <em>al silbatazo</em></h1><p>Conoce el recorrido de cada persona antes, durante y después del partido.</p></div></header>
    <section className="sk-container lp-section">
      <header className="lp-section-head"><h2>Cómo funciona</h2></header><Steps />
    </section>
    <section className="sk-container lp-section lp-role-guide">
      <h2>El recorrido por rol</h2>
      {ROLES.map(({ id, title, icon: Icon, steps, visual }) => <article className="lp-glass" id={id} key={id}>
        <div><Icon className="lp-volt" aria-hidden /><h3>{title}</h3><ol>{steps.map((step) => <li key={step}>{step}</li>)}</ol></div>
        <figure><Preview kind={visual} /><figcaption>Vista ilustrativa · Datos ficticios</figcaption></figure>
      </article>)}
    </section>
  </div>;
}

export function About() {
  return <div className="lp">
    <header className="lp-page-head"><div className="sk-container"><h1>El fútbol amateur <em>merece más</em></h1><p>Silkka Sports existe para profesionalizar la operación de las ligas de fútbol amateur en México.</p></div></header>
    <section className="sk-container lp-section">
      <div className="lp-grid lp-about">
        <article className="lp-glass"><Flag className="lp-volt" aria-hidden /><h2>Misión</h2><p>Dar a los organizadores herramientas para coordinar su liga y publicar información clara para equipos, árbitros y afición.</p></article>
        <article className="lp-glass"><Trophy className="lp-volt" aria-hidden /><h2>Visión</h2><p>Que una liga amateur en México pueda operar con procesos profesionales desde la cancha.</p></article>
        <article className="lp-glass"><Gift className="lp-volt" aria-hidden /><h2>Silkka y sus uniformes</h2><p>Silkka Sports conecta la gestión deportiva con la marca de uniformes Silkka. Los planes participantes tienen acceso a beneficios en productos elegibles.</p><Link to="/tienda">Conoce la tienda</Link></article>
      </div>
      <p className="lp-placeholder">[POR DEFINIR: historia del fundador]</p>
    </section>
  </div>;
}
