import { ArrowRight, Check, MessageCircle, WifiOff } from "lucide-react";
import { money } from "../lib/license-price.ts";
import { ExampleRankings } from "../components/ExampleRankings.tsx";
import { ResultRibbon } from "../components/Stadium.tsx";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { LedTitle } from "../components/site/LedTitle.tsx";
import { MatchObject } from "../components/site/MatchObject.tsx";
import { StageVideo, useScenes } from "../components/site/Stage.tsx";
import { Trail } from "../components/site/Trail.tsx";
import { MatchStory } from "../components/site/Match.tsx";
import { PanelTour } from "../components/site/PanelShots.tsx";
import { PageLink } from "../components/PageLink.tsx";
import { supabase } from "../lib/supabase.ts";
import { maybe, useAsync } from "../lib/useAsync.ts";
import { usePlans } from "../lib/usePlans.ts";
import "./home.css";

const FEATURES = [
  ["Credencial con QR y foto", "El árbitro escanea y ve la cara, el equipo y si está suspendido."],
  ["Calendario automático", "Jornadas sin encimar partidos ni canchas."],
  ["Sanciones automáticas", "Roja, doble amarilla y acumulación, con reglas por torneo."],
  ["Acta arbitral sin señal", "Goles y tarjetas se guardan en el celular y se envían solos."],
] as const;

const FAQ = [
  ["¿Tengo que pagar implementación?", "No. Creas tu cuenta, eliges tu plan y armas tu liga tú mismo desde el celular."],
  ["¿Cuándo pago la licencia?", "Antes de inscribir equipos. Cada licencia cubre una categoría hasta que termina ese torneo."],
  ["¿Cuántos torneos puedo organizar?", "Puedes armar todos los torneos que quieras dentro de tu liga, sin mensualidad."],
  ["¿Qué pasa si no hay señal en la cancha?", "El árbitro descarga la plantilla antes del partido. Registra y captura sin internet y el acta se envía al volver la señal."],
  ["¿Los jugadores pagan algo?", "La licencia la paga la organización. Player Plus es una membresía opcional para mayores de 18 años."],
  ["¿Silkka cobra las cuotas de mi liga?", "No. Silkka no maneja el dinero de tu liga. Registras lo que cobras y lo que debes para llevar tus cuentas."],
] as const;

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
  return <ul className="h-features">{FEATURES.map(([title, text], index) => <li key={title} data-scene>
      <div className="feature-scene" aria-hidden="true">{scenes[index]}</div>
      <h3>{title}</h3><p>{text}</p>
    </li>)}</ul>;
}

const signup = "/entrar?modo=registro&plan=silkka_pro";
export function Home() {
  useScenes();
  return <div className="night">
    <section className="night-stage h-hero" data-enter aria-labelledby="h-title">
      <StageVideo name="hero" mobile="hero-m" />
      <div className="night-wrap stage-copy">
        <LedTitle id="h-title" lines={["Administra tu liga", "de fútbol como", "un profesional"]} />
        <div className="h-actions">
          <PageLink className="h-btn h-btn--trail" to={signup}>Arma tu torneo <ArrowRight size={18} aria-hidden /><Trail /></PageLink>
          <PageLink className="h-btn h-btn--trail" to="/como-funciona">Ver cómo funciona<Trail /></PageLink>
        </div>
      </div>
    </section>
    <ResultRibbon />
    <MatchStory />
    <section id="producto" className="night-section h-product" aria-labelledby="h-product-title">
      <div className="night-wrap">
        <header className="product-head"><h2 id="h-product-title">Tu liga en un panel</h2>
          <p>Revisa las actas pendientes, consulta los partidos y sigue la tabla de cada torneo desde el celular o la computadora.</p>
        </header>
        <PanelTour />
        <Features />
      </div>
    </section>
    <section id="rankings" className="night-section h-rankings" aria-label="Rankings de ejemplo">
      <div className="night-wrap">
        <MatchObject name="copa" className="rank-cup" />
        <ExampleRankings />
      </div>
    </section>
    <PlayerPlusTeaser />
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

/** Player Plus en el inicio. «Próximamente» sale de Beneficios, igual que en su página. */
function PlayerPlusTeaser() {
  const program = useAsync(async () => maybe(await supabase.from("benefit_programs").select("coming_soon").eq("id", "player_plus").maybeSingle()), []);
  const soon = !program.loading && !program.error && (!program.data || program.data.coming_soon);
  return <section className="night-stage h-plus" aria-labelledby="h-plus-title">
    <StageVideo name="entreno" lazy />
    <div className="night-wrap stage-copy">
      {soon && <LedBoard value="Próximamente" />}
      <h2 id="h-plus-title">Player Plus</h2>
      <p>Para jugadores mayores de 18 años: un plan semanal de entrenamiento, comida y descanso que se ajusta a tus partidos.</p>
      <PageLink className="h-btn h-btn--line" to="/player-plus">Conocer Player Plus <ArrowRight size={18} aria-hidden /></PageLink>
    </div>
  </section>;
}

export function HomeClose() {
  const pro = usePlans().data?.find((plan) => plan.id === "silkka_pro");
  return <div className="night night-stage h-closing">
    <StageVideo name="gol" lazy />
    <div className="night-wrap stage-copy">
      <h2>¿Listo para la próxima jornada?</h2>
      {pro && <dl className="h-figures">
        <div><dt>de implementación</dt><dd><LedBoard value={money(pro.price_cents)} /></dd></div>
        <div><dt>por categoría y torneo</dt><dd><LedBoard value={money(pro.category_price_cents)} /></dd></div>
      </dl>}
      <PageLink className="h-btn h-btn--volt" to={signup}>Arma tu torneo <ArrowRight size={18} aria-hidden /></PageLink>
    </div>
  </div>;
}
