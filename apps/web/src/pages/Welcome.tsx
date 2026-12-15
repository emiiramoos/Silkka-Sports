import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { BrandMark } from "@silkka/ui";
import { StadiumLights } from "../components/Stadium.tsx";
import { BrandArt, ChainArt, FeaturesArt, GoalLoop, KickoffLoop, PhoneArt, RefereeArt, TeamArt } from "./WelcomeArt.tsx";

/* D-14e · La bienvenida llega después de pagar la licencia y no se puede saltar. */
const scenes = [
  ["Bienvenido a Silkka Sports", "Tu licencia está activa. De la primera inscripción al silbatazo final, tu liga se organiza aquí."],
  ["Qué puedes hacer", "Organiza cada jornada y comparte lo que pasa en la cancha."],
  ["Tu liga en el celular", "Escanea credenciales al llegar. Aprueba el acta para hacer oficial el resultado y comparte el ranking desde tu teléfono."],
  ["Cómo funciona, en corto", "Abre un torneo dentro de tu liga. Agrupa a los equipos por categoría y programa sus partidos."],
  ["Trabaja en equipo", "Invita a tus administradores con un enlace. Deporte gestiona el calendario y los equipos. Finanzas revisa las cuentas. Tú eliges los permisos."],
  ["Árbitros", "Envía una invitación y asigna el partido. El árbitro captura el acta aun sin señal y la envía al reconectarse para que tú la apruebes."],
  ["Empecemos a hablar de fútbol", "Ya tienes tu liga, tu primer torneo y una categoría. Cuéntanos cómo es tu liga y cuántas categorías tendrá tu torneo."],
  ["Que empiece el juego", "Tu liga está lista. Usa tus licencias al crear las categorías del torneo. Tus pases de Coach Pro están en Mi cuenta."],
] as const;
const LAST = scenes.length - 2;

function Scene({ index }: { index: number }) {
  switch (index) {
    case 0: return <BrandArt />;
    case 1: return <FeaturesArt />;
    case 2: return <PhoneArt />;
    case 3: return <ChainArt items={["Liga", "Torneo", "Categorías", "Equipos", "Partidos"]} />;
    case 4: return <TeamArt />;
    case 5: return <RefereeArt />;
    case 6: return <GoalLoop />;
    default: return <KickoffLoop />;
  }
}

export function Welcome({ finish, onContinue }: { finish?: boolean; onContinue: () => void }) {
  const [index, setIndex] = useState(finish ? LAST + 1 : 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [title, text] = scenes[index]!;
  function next() {
    if (finish || index >= LAST) onContinue();
    else setIndex(index + 1);
  }
  const back = () => { if (!finish && index) setIndex(index - 1); };
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    function key(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") back();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return <section className="welcome" data-scene={index} onTouchStart={(e) => {
    const touch = e.touches[0];
    swipe.current = touch && e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }} onTouchEnd={(e) => {
    const end = e.changedTouches[0], start = swipe.current;
    swipe.current = null;
    if (!start || !end) return;
    const dx = end.clientX - start.x;
    if (Math.abs(dx) < Math.max(56, Math.abs(end.clientY - start.y) * 1.5)) return;
    if (dx < 0) next();
    else back();
  }}>
    <header><BrandMark /></header>
    <div key={index} className="welcome-scene">
      <div className="welcome-copy"><h1 tabIndex={-1} ref={heading}>{title}</h1><p>{text}</p></div>
      <div className="welcome-graphic"><StadiumLights /><Scene index={index} /></div>
    </div>
    <footer>
      {!finish && <div className="welcome-track" aria-label={`Pantalla ${index + 1} de ${LAST + 1}`}>
        {scenes.slice(0, LAST + 1).map(([name], i) => <i key={name} data-current={i <= index} />)}</div>}
      {index > 0 && !finish && <button aria-label="Anterior" onClick={back}><ArrowLeft /></button>}
      <button className="welcome-next" onClick={next}>{finish ? "Entrar al panel" : index === LAST ? "Configurar mi liga" : "Siguiente"}<ArrowRight aria-hidden /></button>
    </footer>
  </section>;
}
