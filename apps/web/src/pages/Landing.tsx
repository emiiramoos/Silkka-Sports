import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router";
import {
  ArrowDownRight, ArrowLeft, ArrowRight, CalendarDays, ChartColumnIncreasing, CircleCheck, Coins,
  Flag, Gift, Globe, ListChecks, MessageCircle, QrCode, Trophy, Users, WifiOff,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Disclosure, GradientMeter, NeonCard, NeonLine, Skeleton } from "@silkka/ui";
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

type PreviewKind = typeof ROLES[number]["visual"];

function ExampleCount({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [count, setCount] = useState(value);
  useEffect(() => {
    const element = ref.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || !("IntersectionObserver" in window) || motion.matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (time: number) => {
        const progress = Math.min(1, (time - start) / 550);
        setCount(Math.round(value * progress));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    const stop = () => {
      if (motion.matches) { observer.disconnect(); cancelAnimationFrame(frame); setCount(value); }
    };
    motion.addEventListener("change", stop);
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", stop);
    };
  }, [value]);
  return <span ref={ref}><span className="sk-visually-hidden">{value}</span><span aria-hidden>{count}</span></span>;
}

function Wave() {
  return <div className="lp-wave" aria-hidden="true">
    {Array.from({ length: 20 }, (_, index) => <span key={index} style={{ "--wave-index": index } as CSSProperties} />)}
  </div>;
}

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
        <tbody>{[["Club Cima", 14], ["Club Brisa", 12], ["Club Alba", 10]].map(([club, points]) => <tr key={club}><th scope="row">{club}</th><td><ExampleCount value={Number(points)} /></td></tr>)}</tbody>
      </table>
    </div>;
    case "offline": return <div className="lp-demo"><div className="lp-demo-line"><WifiOff size={18} aria-hidden /> Acta capturada sin internet</div><strong className="lp-demo-state"><CircleCheck size={18} aria-hidden /> Sincronizada</strong></div>;
    case "approval": return <div className="lp-demo"><div className="lp-demo-line"><ListChecks size={18} aria-hidden /> Mesa de control</div><strong className="lp-demo-number"><ExampleCount value={3} /></strong><span>Resultados por aprobar</span></div>;
    case "credential": return <div className="lp-demo lp-demo-credential"><QrCode size={42} aria-hidden /><div><b>Credencial digital</b><span>Jugador de ejemplo · N.º 10</span></div></div>;
  }
}

function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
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
  return <Link className="sk-btn sk-btn--accent lp-action" to={to} onPointerMove={followPointer} onPointerLeave={resetPointer}>{children}<span><ArrowRight size={19} aria-hidden /></span></Link>;
}

function Steps() {
  return <ol className="lp-grid lp-steps">
    {STEPS.map(([title, description], index) => <li key={title} className="lp-glass">
      <span className="lp-step">Paso {index + 1}</span><h3>{title}</h3><p>{description}</p>
    </li>)}
  </ol>;
}

function followPointer(event: PointerEvent<HTMLElement>) {
  if (!matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches || event.pointerType === "touch") return;
  const { currentTarget, clientX, clientY } = event;
  const bounds = currentTarget.getBoundingClientRect();
  const x = clientX - bounds.left;
  const y = clientY - bounds.top;
  currentTarget.style.setProperty("--sk-light-x", `${x}px`);
  currentTarget.style.setProperty("--sk-light-y", `${y}px`);
  if (currentTarget.matches(".lp-action")) {
    currentTarget.style.setProperty("--lp-magnet-x", `${(x - bounds.width / 2) * .035}px`);
    currentTarget.style.setProperty("--lp-magnet-y", `${(y - bounds.height / 2) * .14}px`);
  }
}

function resetPointer(event: PointerEvent<HTMLElement>) {
  for (const name of ["--sk-light-x", "--sk-light-y", "--lp-magnet-x", "--lp-magnet-y"]) {
    event.currentTarget.style.removeProperty(name);
  }
}

function Photo({ slot, children }: { slot: "hero" | "carousel"; children?: ReactNode }) {
  return <div className={`lp-photo lp-photo--${slot}`}>
    {slot === "hero" ? <img src={`${import.meta.env.BASE_URL}brand/hero-cancha.webp`}
      srcSet={`${import.meta.env.BASE_URL}brand/hero-cancha-960.webp 960w, ${import.meta.env.BASE_URL}brand/hero-cancha.webp 1672w`}
      sizes="100vw" fetchPriority="high" alt="" /> : children}
  </div>;
}

const HOTSPOTS = [[WifiOff, "Acta sin internet"], [ChartColumnIncreasing, "Tabla al instante"],
  [QrCode, "Credencial QR"], [Coins, "Finanzas"]] as const;

const SLIDES = [
  ["El partido", "sigue en juego.", "phone"],
  ["Tu credencial", "siempre a mano.", "credential"],
  ["Cada punto", "cuenta.", "standings"],
] as const;

function ShowcaseCarousel() {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  function go(index: number) {
    const next = Math.min(SLIDES.length - 1, Math.max(0, index));
    const element = track.current;
    if (!element) return;
    const rtl = getComputedStyle(element).direction === "rtl";
    element.scrollTo({ left: next * element.clientWidth * (rtl ? -1 : 1),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return <section className="lp-showcase" aria-roledescription="carrusel" aria-label="Vistas del producto">
    <div className="sk-container lp-section"><Reveal>
      <div className="lp-slides" ref={track} role="group" tabIndex={0} aria-label="Vistas del producto. Usa las flechas para cambiar de vista."
        onScroll={(event) => setActive(Math.round(Math.abs(event.currentTarget.scrollLeft) / event.currentTarget.clientWidth))}
        onKeyDown={(event) => {
          const destination = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: SLIDES.length - 1 }[event.key];
          if (destination === undefined) return;
          event.preventDefault();
          go(destination);
        }}>
        {SLIDES.map(([first, second, kind], index) => <article key={kind} className="lp-slide"
          aria-roledescription="diapositiva" aria-label={`${index + 1} de ${SLIDES.length}`}>
          <h2>{first}<span>{second}</span></h2>
          <Photo slot="carousel"><Preview kind={kind} /></Photo>
          <small>Ejemplo</small>
        </article>)}
      </div>
      <div className="lp-carousel-controls">
        <button type="button" className="sk-btn" aria-label="Vista anterior" aria-disabled={active === 0} onClick={() => go(active - 1)}><ArrowLeft aria-hidden /></button>
        <span aria-live="polite" aria-atomic="true">Vista {active + 1} de {SLIDES.length}</span>
        <button type="button" className="sk-btn" aria-label="Vista siguiente" aria-disabled={active === SLIDES.length - 1} onClick={() => go(active + 1)}><ArrowRight aria-hidden /></button>
      </div>
    </Reveal></div>
  </section>;
}

const DEMO_STATS = [
  ["Tabla de posiciones", "14 pts", "Club Cima · primer lugar", [12, 24, 27, 42, 69, 85]],
  ["Goleadores", "8 goles", "Dorsal 10 · Club Brisa", [16, 20, 17, 39, 65, 81]],
  ["Resultados por aprobar", "3", "Actas en revisión", [74, 54, 62, 37, 52, 34]],
  ["Finanzas de la liga", formatMXN(1840000).replace(/\.00$/, ""), "Saldo registrado", [8, 26, 22, 54, 49, 83]],
] as const;

export function Landing() {
  const plans = usePlans();
  const teamLimit = Math.max(0, ...(plans.data ?? []).map((plan) => plan.max_teams));
  const [ambientPaused, setAmbientPaused] = useState(false);
  const hero = useRef<HTMLElement>(null);
  useEffect(() => {
    const scene = hero.current;
    if (!scene || CSS.supports("animation-timeline: view()")) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = scene.getBoundingClientRect();
        scene.style.setProperty("--lp-parallax", motion.matches ? "0px" : `${Math.min(90, Math.max(0, -bounds.top) * .18)}px`);
      });
    };
    window.addEventListener("scroll", update, { passive: true });
    motion.addEventListener("change", update);
    update();
    return () => {
      window.removeEventListener("scroll", update);
      motion.removeEventListener("change", update);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <div className={`lp lp-premium${ambientPaused ? " lp-ambient-paused" : ""}`}>
    <section ref={hero} className="lp-hero" aria-labelledby="lp-title">
      <Wave />
      <Photo slot="hero" />
      <svg className="lp-glass-filter" width="0" height="0" aria-hidden="true"><defs>
        <filter id="lp-refraction" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".018 .035" numOctaves="1" seed="7" result="ripples" />
          <feDisplacementMap in="SourceGraphic" in2="ripples" scale="8" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs></svg>
      <div className="sk-container lp-hero__inner">
        <h1 id="lp-title"><span>Tu liga, de la cancha</span><span>a la pantalla.</span></h1>
        <div className="lp-hero-grid">
          <dl className="lp-hero-stats">
            <div className={!plans.data?.length ? "lp-stat-pending" : undefined} aria-hidden={!plans.data?.length || undefined}>
              <dt>planes para organizar tu liga</dt><dd>{plans.data?.length ? <ExampleCount value={plans.data.length} /> : "—"}</dd>
            </div>
            <div><dt>señal necesaria para capturar el acta en la cancha</dt><dd><ExampleCount value={0} /></dd></div>
            <div className={!plans.data?.length ? "lp-stat-pending" : undefined} aria-hidden={!plans.data?.length || undefined}>
              <dt>administradores que puedes nombrar para tu liga</dt><dd>{plans.data?.length ? <ExampleCount value={plans.data[0]!.max_admins} /> : "—"}</dd>
            </div>
          </dl>
          <div className="lp-hero-pitch">
            <div className="lp-actions">
              <Action to="/entrar?modo=registro">Empieza hoy</Action>
              <Link className="sk-btn lp-btn-outline" to="/ligas">Explorar ligas <ArrowDownRight size={18} aria-hidden /></Link>
            </div>
          </div>
          <div className="lp-fixtures" aria-label="Próximos partidos de ejemplo">
            {[["Club Cima", "Club Brisa", "Sábado", "17:00"], ["Club Alba", "Club Sur", "Domingo", "10:00"]].map(([home, away, day, time]) =>
              <article key={home} className="sk-liquid lp-fixture" onPointerMove={followPointer} onPointerLeave={resetPointer}>
                <small>Próximo partido · Ejemplo</small>
                <strong>{home} <span>vs.</span> {away}</strong><time dateTime={time}>{day} · {time}</time>
              </article>)}
          </div>
        </div>
        <button type="button" className="sk-btn lp-motion-toggle" aria-pressed={ambientPaused}
          onClick={() => setAmbientPaused((paused) => !paused)}>Pausar animación ambiental</button>
      </div>
    </section>

    <section id="producto" className="lp-functions">
      <div className="sk-container lp-section">
        <Reveal>
          <header className="lp-section-head"><h2>Silkka Sports para tu liga</h2><p>Organiza jornadas, captura actas sin señal y publica resultados oficiales desde una sola plataforma.</p></header>
          <figure className="lp-hotspots" aria-label="Funciones destacadas de la app, ejemplo">
            <Preview kind="phone" />
            <ul>{HOTSPOTS.map(([Icon, label]) => <li key={label}><Icon size={18} aria-hidden />{label}</li>)}</ul>
          </figure>
        </Reveal>
        <ul className="lp-feature-sequence">
          {FEATURES.map(([Icon, title, description, to]) => <li key={title}>
            <Reveal><div className="lp-feature">
              <div><span className="lp-icon"><Icon size={23} aria-hidden /></span><h3>{title}</h3><p>{description}</p>
                <Link to={to} aria-label={`Saber más sobre ${title.toLowerCase()}`}>Saber más <ArrowRight size={16} aria-hidden /></Link>
              </div>
            </div></Reveal>
          </li>)}
        </ul>
      </div>
    </section>

    <section className="sk-container lp-section lp-role-section">
      <Reveal><header className="lp-section-head"><h2>Un lugar para cada quien</h2></header></Reveal>
      <ul className="lp-perspective">{ROLES.map(({ id, title, icon: Icon, benefits, visual }) => <li key={id}>
        <Reveal><article className="sk-liquid lp-role-card" onPointerMove={followPointer} onPointerLeave={resetPointer}>
          <div><Icon className="lp-volt" aria-hidden /><h3>{title}</h3>
            <ul>{benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
            <Link to={`/como-funciona#${id}`}>Ver recorrido <ArrowRight size={16} aria-hidden /></Link>
          </div>
          <div><Preview kind={visual} /><small>Ejemplo</small></div>
        </article></Reveal>
      </li>)}</ul>
    </section>

    <ShowcaseCarousel />

    <section className="sk-container lp-section" id="como-funciona">
      <Reveal><header className="lp-section-head"><h2>Cómo funciona</h2></header><Steps />
        <div className="lp-actions"><Link className="sk-btn lp-btn-outline" to="/como-funciona">Ver el recorrido <ArrowRight size={17} aria-hidden /></Link></div>
      </Reveal>
    </section>

    <section className="sk-container lp-section lp-matchday">
      <Reveal><header className="lp-section-head"><h2>La jornada en cifras</h2><p>Ejemplo · Datos ficticios</p></header>
        <div className="lp-grid lp-neon-grid">{DEMO_STATS.map(([label, value, detail, points]) =>
          <NeonCard key={label} label={label} value={value} detail={detail} chart={<NeonLine points={points} highlight={4} />} />)}</div>
        <div className="sk-liquid lp-season"><h3>Avance de la temporada</h3>
          <GradientMeter label="Temporada de ejemplo" value={6} max={17} from="Jornada 6" to="Jornada 17" text="Jornada 6 de 17" />
        </div>
      </Reveal>
    </section>

    <section className="lp-price-band" id="precios"><div className="sk-container lp-section">
      <Reveal><header className="lp-section-head"><h2>Precios para organizar tu liga</h2><p>30 días de prueba en Starter.</p></header>
      {plans.loading ? <Skeleton /> : plans.error ? <p className="sk-muted">Los precios no están disponibles por el momento.</p> :
        <ul className="lp-grid lp-price-summary">{plans.data?.map((plan) => <li className="lp-price-float" key={plan.id}>
          <h3>{plan.name}</h3><strong>{formatMXN(plan.price_cents).replace(/\.00$/, "")}</strong> <span>MXN/mes</span>
          <p>Hasta {plan.max_teams} equipos</p>
          {plan.max_teams > 0 && <GradientMeter label={`Cupo de equipos de ${plan.name}`} value={plan.max_teams}
            max={teamLimit}
            from={plan.max_teams} to="equipos" text={`Hasta ${plan.max_teams} equipos`} />}
        </li>)}</ul>}
      <div className="lp-actions"><Link className="sk-btn lp-btn-outline" to="/precios">Ver precios y comparar planes <ArrowRight size={17} aria-hidden /></Link></div></Reveal>
    </div></section>

    <section className="sk-container lp-section"><Reveal>
      <div className="lp-plus-band"><div className="sk-liquid"><div><h2>Player Plus</h2><p>Tu semana de fútbol, organizada alrededor de tus partidos.</p><Action to="/player-plus">Conoce Player Plus</Action></div>
        <div className="lp-countdown"><span>Plan semanal · Ejemplo</span><strong>2 días antes del partido</strong>
          <GradientMeter label="Cuenta regresiva de ejemplo" value={3} max={5} from="Día −5" to="Partido" text="2 días antes del partido" />
        </div></div></div></Reveal>
    </section>

    <div className="lp-marquee" aria-hidden="true"><div>
      {[0, 1].map((copy) => <span key={copy}>Jornada · Cancha · Afición · Silbatazo · Gol · </span>)}
    </div></div>

    <section className="sk-container lp-section lp-faq">
      <Reveal><h2>Preguntas frecuentes</h2>
      <Disclosure openLabel="¿Puedo organizar más de una liga?"><p>Sí. Tu organización reúne las ligas y sus cupos dependen del plan contratado.</p></Disclosure>
      <Disclosure openLabel="¿Qué pasa si no hay señal en la cancha?"><p>El árbitro puede registrar eventos del partido cargado previamente. Los eventos pendientes se sincronizan cuando vuelve la conexión.</p></Disclosure>
      <Disclosure openLabel="¿La afición necesita una cuenta?"><p>Puede consultar calendario, tabla y resultados de las ligas que tienen un portal público sin iniciar sesión.</p></Disclosure>
      <Disclosure openLabel="¿Cómo invito a otra persona?"><p>Desde Equipo de trabajo, genera un enlace para su rol y compártelo por WhatsApp o por el medio que prefieras.</p></Disclosure></Reveal>
    </section>

    <section className="lp-final"><Wave /><div className="sk-container lp-section"><Reveal>
      <h2>¿Listo para la próxima jornada?</h2><Action to="/entrar?modo=registro">Crear mi cuenta</Action></Reveal>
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
    </section>
  </div>;
}
