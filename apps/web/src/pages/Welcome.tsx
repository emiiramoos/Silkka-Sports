import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardCheck, Globe, Medal, QrCode, Trophy } from "lucide-react";
import { BrandMark } from "@silkka/ui";
import { Avatar } from "../components/Avatar.tsx";
import { Goal, StadiumLights, Whistle } from "../components/Stadium.tsx";

const scenes = [
  ["Bienvenido a Silkka Sports", "De la primera inscripción al silbatazo final, tu liga se organiza aquí."],
  ["Qué puedes hacer", "Organiza cada jornada y comparte lo que pasa en la cancha."],
  ["Tu liga en el celular", "Escanea credenciales al llegar. Aprueba el acta para hacer oficial el resultado y comparte el ranking desde tu teléfono."],
  ["Cómo funciona, en corto", "Abre un torneo dentro de tu liga. Agrupa a los equipos por categoría y programa sus partidos."],
  ["Trabaja en equipo", "Invita a tus administradores con un enlace. Deporte gestiona el calendario y los equipos. Finanzas revisa las cuentas. Tú eliges los permisos."],
  ["Árbitros", "Envía una invitación y asigna el partido. El árbitro descarga la plantilla antes de salir y captura el acta aun sin señal. Al reconectarse la envía para que tú la apruebes."],
  ["Empecemos a hablar de fútbol", "Ten a la mano tu CURP y los datos de tu liga. Al final elegirás cuántas categorías comprar."],
  ["Que empiece el juego", "Tu liga está lista. Al crear una categoría en tu torneo usarás una licencia. Tus pases de Coach Pro están en Mi cuenta."],
] as const;
const features = [
  [Trophy, "Liga y torneos"], [CalendarDays, "Partidos"], [ClipboardCheck, "Actas"],
  [QrCode, "Credenciales QR"], [Medal, "Rankings"], [Globe, "Portal público"],
] as const;

function Scene({ index }: { index: number }) {
  switch (index) {
    case 0: return <img className="welcome-symbol" src="/brand/silkka-icon.svg" alt="" />;
    case 1: return <ul className="welcome-features">{features.map(([Icon, label]) =>
      <li key={label}><Icon aria-hidden />{label}</li>)}</ul>;
    case 2: return <div className="welcome-phone"><Avatar name="Liga Norte" />
      <span className="scan-window"><QrCode size={96} aria-hidden /></span>
      <strong><Check aria-hidden /> Credencial activa</strong><div className="welcome-medals" aria-hidden><Medal /><Medal /><Medal /></div></div>;
    case 3: return <ol className="welcome-chain">{["Liga", "Torneo", "Categorías", "Equipos", "Partidos"].map((item) =>
      <li key={item}>{item}</li>)}</ol>;
    case 4: return <div className="welcome-staff">{["Organización", "Deporte", "Finanzas"].map((role) =>
      <div key={role}><Avatar name={role} />{role}</div>)}</div>;
    case 5: return <div className="welcome-ref"><Whistle /><ol className="welcome-chain">
      <li>Invitación aceptada</li><li>Acta sin conexión</li><li>Envío y aprobación</li></ol></div>;
    default: return <Goal />;
  }
}

export function Welcome({ finish, onContinue }: { finish?: boolean; onContinue: () => void }) {
  const [index, setIndex] = useState(finish ? 7 : 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [title, text] = scenes[index]!;
  function next() {
    if (index >= 6) onContinue();
    else setIndex(index + 1);
  }
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    function key(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft" && !finish && index) setIndex(index - 1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return <section className="welcome" onTouchStart={(e) => {
    const touch = e.touches[0];
    swipe.current = touch && e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }} onTouchEnd={(e) => {
    const end = e.changedTouches[0], start = swipe.current;
    swipe.current = null;
    if (!start || !end) return;
    const dx = end.clientX - start.x;
    if (Math.abs(dx) < Math.max(56, Math.abs(end.clientY - start.y) * 1.5)) return;
    if (dx < 0) next();
    else if (!finish && index) setIndex(index - 1);
  }}>
    <header><BrandMark />{!finish && <button onClick={onContinue}>Saltar intro</button>}</header>
    <div key={index} className="welcome-scene">
      <div className="welcome-copy"><h1 tabIndex={-1} ref={heading}>{title}</h1><p>{text}</p></div>
      <div className="welcome-graphic">{(index === 0 || index === 3 || finish) && <StadiumLights />}<Scene index={index} /></div>
    </div>
    <footer>
      {!finish && <div className="welcome-track" aria-label={`Pantalla ${index + 1} de 7`}>
        {scenes.slice(0, 7).map(([name], i) => <i key={name} data-current={i <= index} />)}</div>}
      {index > 0 && !finish && <button aria-label="Anterior" onClick={() => setIndex(index - 1)}><ArrowLeft /></button>}
      <button className="welcome-next" onClick={next}>{finish ? "Entrar al panel" : index === 6 ? "Configurar mi liga" : "Siguiente"}<ArrowRight aria-hidden /></button>
    </footer>
  </section>;
}
