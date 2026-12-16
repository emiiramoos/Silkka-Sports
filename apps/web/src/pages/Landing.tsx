import { useEffect, useRef, useState } from "react";
import { ScoreRow } from "../components/Scoreboard.tsx";
import { PageLink } from "../components/PageLink.tsx";
import { Tutorials } from "../components/Tutorials.tsx";
import { CalendarDays, CircleCheck, Flag, Gift, Globe, ListChecks, QrCode, Trophy, Users, WifiOff } from "lucide-react";
import "./landing.css";
import { RoleCoverflow } from "./Cinematic.tsx";

const ROLES = [
  {
    id: "organizador", title: "Organizador", icon: Trophy, visual: "approval",
    benefits: ["Organiza los torneos de tu liga.", "Consulta actas, licencias, ingresos y adeudos."],
    steps: [
      "Inicia sesión, elige tu organización y revisa los torneos en curso y las licencias de cada categoría.",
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
  ["Arma tu torneo", "Personaliza tu liga y activa cada categoría cuando vayas a inscribir equipos."],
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

function MatchScreen() {
  return <>
      <div className="lp-demo-line"><CalendarDays size={16} aria-hidden /> Jornada 06 <span>Ejemplo</span></div>
      <div className="lp-pitch match-glass">
        <ScoreRow home={{ name: "Club Cima" }} away={{ name: "Club Brisa" }} status="approved" homeScore={2} awayScore={1} side="Resultado oficial" />
      </div>
      <div className="lp-phone__next match-glass">
        <ScoreRow home={{ name: "Club Alba" }} away={{ name: "Club Sur" }} status="scheduled" side="Próximo partido · Sábado · 17:00" />
      </div>
  </>;
}

function Preview({ kind }: { kind: PreviewKind }) {
  switch (kind) {
    case "phone": return <div className="lp-phone">
      <div className="lp-phone__notch" aria-hidden />
      <MatchScreen />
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

function Steps() {
  return <ol className="lp-grid lp-steps">
    {STEPS.map(([title, description], index) => <li key={title} className="lp-glass">
      <span className="lp-step">Paso {index + 1}</span><h3>{title}</h3><p>{description}</p>
    </li>)}
  </ol>;
}

export function HowItWorks() {
  return <div className="lp">
    <header className="lp-page-head"><div className="sk-container"><h1>De la invitación <em>al silbatazo</em></h1><p>Conoce el recorrido de cada persona antes, durante y después del partido.</p></div></header>
    <section className="sk-container lp-section">
      <header className="lp-section-head"><h2>Cómo funciona</h2></header><Steps />
    </section>
    <section className="sk-container lp-section" id="tutoriales" aria-labelledby="tutoriales-title">
      <header className="lp-section-head"><h2 id="tutoriales-title">Tutoriales en video</h2><p>Cinco videos cortos con la app real, de crear el torneo a publicar resultados.</p></header>
      <Tutorials />
    </section>
    <section className="sk-container lp-section lp-role-guide">
      <h2>El recorrido por rol</h2>
      <RoleCoverflow cards={ROLES.map(({ id, title, visual }) => ({
        id, title, visual: visual === "phone" ? <MatchScreen /> : <Preview kind={visual} />,
      }))} />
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
        <article className="lp-glass"><Gift className="lp-volt" aria-hidden /><h2>Silkka y sus uniformes</h2><p>Silkka Sports conecta la gestión deportiva con la marca de uniformes Silkka. Los planes participantes tienen acceso a beneficios en productos elegibles.</p><PageLink to="/tienda">Conoce la tienda</PageLink></article>
      </div>
    </section>
  </div>;
}
