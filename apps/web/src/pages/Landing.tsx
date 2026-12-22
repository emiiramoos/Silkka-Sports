import { PageLink } from "../components/PageLink.tsx";
import { Tutorials } from "../components/Tutorials.tsx";
import { StageHeader } from "../components/site/Stage.tsx";
import { MatchObject } from "../components/site/MatchObject.tsx";
import { PitchSteps } from "../components/site/Pitch.tsx";
import { RoleGuide } from "./Cinematic.tsx";
import "./landing.css";

const ROLES = [
  {
    id: "organizador", title: "Organizador",
    steps: [
      "Inicia sesión, elige tu organización y revisa los torneos en curso y las licencias de cada categoría.",
      "En Equipo de trabajo, asigna el rol y el alcance de cada invitación. Comparte el enlace con la persona correspondiente.",
      "Consulta el estado de los resultados y las finanzas. Comparte el portal de las ligas públicas con la afición.",
    ],
  },
  {
    id: "arbitro", title: "Árbitro",
    steps: [
      "En Mis partidos, abre tu encuentro con conexión antes de entrar a la cancha.",
      "Registra goles y tarjetas durante el partido. Si estás sin señal, encontrarás los eventos en la cola del dispositivo.",
      "Al volver la conexión, verifica que la cola se vacíe y envía el acta a la organización.",
    ],
  },
  {
    id: "entrenador", title: "Entrenador",
    steps: [
      "Abre el enlace de invitación e inicia sesión con el correo que recibió la invitación.",
      "Acepta los términos vigentes y revisa el equipo indicado antes de aceptar el acceso.",
      "En el portal público de tu liga, ubica el próximo partido y comparte la jornada con tu equipo.",
    ],
  },
  {
    id: "jugador", title: "Jugador",
    steps: [
      "Si eres mayor de edad, acepta la invitación enviada al correo de tu cuenta para vincular tu ficha. La credencial digital se valida mediante QR.",
      "Consulta tus partidos en el portal de la liga. Puedes entrar a Player Plus desde tu espacio.",
      "Si decides activar Player Plus, revisa la declaración de aptitud y los términos para ver tu plan alrededor de tus partidos.",
    ],
  },
  {
    id: "aficionado", title: "Aficionado",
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

export function HowItWorks() {
  return <div className="night">
    <StageHeader name="tunel">
      <h1>De la invitación al silbatazo</h1>
      <p>Conoce el recorrido de cada persona antes, durante y después del partido.</p>
      <div className="h-actions"><PageLink className="h-btn h-btn--volt" to="#tutoriales">Ver tutoriales</PageLink></div>
    </StageHeader>
    <PitchSteps title="Tu primer torneo en 4 pasos" steps={STEPS} />
    <section className="night-section" id="tutoriales" aria-labelledby="tutoriales-title">
      <div className="night-wrap">
        <h2 id="tutoriales-title">Tutoriales en video</h2>
        <Tutorials />
      </div>
    </section>
    <RoleGuide roles={ROLES} />
  </div>;
}

export function About() {
  return <div className="night about">
    <StageHeader name="aerea">
      <h1>El fútbol amateur merece más</h1>
      <p>Silkka Sports ayuda a organizar ligas de fútbol amateur en México.</p>
    </StageHeader>
    <div className="night-wrap">
      <section className="night-section statement">
        <div>
          <h2>Misión</h2>
          <p>Dar a los organizadores herramientas para coordinar su liga y publicar información clara para equipos, árbitros y afición.</p>
        </div>
        <div className="statement-art"><MatchObject name="silbato" /></div>
      </section>
      <section className="night-section statement">
        <div>
          <h2>Visión</h2>
          <p>Que una liga amateur en México pueda operar con procesos profesionales desde la cancha.</p>
        </div>
        <div className="statement-art"><MatchObject name="copa" /></div>
      </section>
      <section className="night-section statement">
        <div>
          <h2>Uniformes</h2>
          <p>Cotiza los uniformes de tu equipo con bordado o sublimado en Silkka Store.</p>
          <PageLink className="h-btn h-btn--volt" to="/tienda">Conoce la tienda</PageLink>
        </div>
        <div className="statement-art"><MatchObject name="playera" /></div>
      </section>
    </div>
  </div>;
}
