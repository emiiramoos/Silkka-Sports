import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PageLink } from "../components/PageLink.tsx";
import "./cinematic.css";

const reduced = "(prefers-reduced-motion: reduce)";

export function useMotion<T extends HTMLElement>(rootMargin = "0px") {
  const ref = useRef<T>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const preference = matchMedia(reduced);
    let visible = !("IntersectionObserver" in window);
    const update = () => setRunning(visible && !document.hidden && !preference.matches);
    const observer = visible ? null : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      update();
    }, { rootMargin });
    observer?.observe(element);
    document.addEventListener("visibilitychange", update);
    preference.addEventListener("change", update);
    update();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      preference.removeEventListener("change", update);
    };
  }, [rootMargin]);
  return { ref, running };
}

export function followPointer(event: PointerEvent<HTMLElement>) {
  if (!matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches || event.pointerType === "touch") return;
  const { currentTarget, clientX, clientY } = event;
  const bounds = currentTarget.getBoundingClientRect();
  const x = clientX - bounds.left;
  const y = clientY - bounds.top;
  currentTarget.style.setProperty("--cinema-ball", "1");
  currentTarget.style.setProperty("--sk-light-x", `${x}px`);
  currentTarget.style.setProperty("--sk-light-y", `${y}px`);
  if (currentTarget.matches(".lp-action")) {
    currentTarget.style.setProperty("--lp-magnet-x", `${(x - bounds.width / 2) * .035}px`);
    currentTarget.style.setProperty("--lp-magnet-y", `${(y - bounds.height / 2) * .14}px`);
  }
}

export function resetPointer(event: PointerEvent<HTMLElement>) {
  for (const name of ["--cinema-ball", "--sk-light-x", "--sk-light-y", "--lp-magnet-x", "--lp-magnet-y"]) {
    event.currentTarget.style.removeProperty(name);
  }
}

const SCENES = ["Organiza", "Arbitra", "Juega"];
const photo = `${import.meta.env.BASE_URL}brand/hero-cancha`;

function ScenePhoto({ foreground = true }: { foreground?: boolean }) {
  return <img src={`${photo}.webp`} srcSet={`${photo}-960.webp 960w, ${photo}.webp 1672w`}
    sizes="100vw" fetchPriority={foreground ? "high" : "auto"} alt="" />;
}

function StripCurtain({ scene, onFinish }: { scene: number; onFinish: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let revealFrame = 0;
    const paintFrame = requestAnimationFrame(() => {
      revealFrame = requestAnimationFrame(() => ref.current?.setAttribute("data-departing", ""));
    });
    return () => {
      cancelAnimationFrame(paintFrame);
      cancelAnimationFrame(revealFrame);
    };
  }, []);

  return <div ref={ref} className="cinema-curtain" data-scene={scene} aria-hidden
    onTransitionEnd={(event) => {
      if (event.propertyName === "clip-path" && event.target === event.currentTarget.lastElementChild) onFinish();
    }}>
    {Array.from({ length: 8 }, (_, index) => <div className="cinema-strip" key={index}
      style={{ "--strip": index } as CSSProperties}><ScenePhoto foreground={false} /></div>)}
  </div>;
}

export function StadiumHero({ scene, setScene, children, jornada, paused, toggle }: {
  scene: number; setScene: (index: number) => void; children: ReactNode; jornada: ReactNode;
  paused: boolean; toggle: () => void;
}) {
  const { ref, running } = useMotion<HTMLElement>();
  const [previous, setPrevious] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [lights, setLights] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const panel = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!running) return;
    try {
      if (sessionStorage.getItem("silkka-stadium-lit")) return;
      sessionStorage.setItem("silkka-stadium-lit", "1");
      setLights(true);
    } catch { /* Storage can be unavailable in private previews. */ }
  }, [running]);

  useEffect(() => {
    if (!running || paused || focused || hovered || open) return;
    const timer = window.setTimeout(() => {
      setPrevious(scene);
      setScene((scene + 1) % SCENES.length);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [running, paused, focused, hovered, open, scene, setScene]);

  function select(index: number) {
    const next = (index + SCENES.length) % SCENES.length;
    setPrevious(scene);
    setScene(next);
    setAnnouncement(SCENES[next]!);
  }

  return <section ref={ref} className="lp-hero cinema-hero" data-running={running} data-lights={lights}
    aria-labelledby="lp-title" onPointerEnter={(event) => setHovered(event.pointerType === "mouse")}
    onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    <div className="cinema-shot" data-scene={scene} aria-hidden><ScenePhoto /></div>
    {scene !== previous && running && <StripCurtain key={scene} scene={previous} onFinish={() => setPrevious(scene)} />}
    {lights && <div className="cinema-lights" aria-hidden onAnimationEnd={(event) => {
      if (event.target === event.currentTarget.lastElementChild) setLights(false);
    }}>{Array.from({ length: 4 }, (_, index) => <i key={index} style={{ "--beam": index } as CSSProperties} />)}</div>}
    {children}
    <div className="sk-container cinema-hero-controls">
      <div className="cinema-controls" role="group" aria-label="Escenas del estadio"
        onKeyDown={(event) => {
          const next = { ArrowLeft: scene - 1, ArrowRight: scene + 1, Home: 0, End: SCENES.length - 1 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          select(next);
          event.currentTarget.querySelectorAll("button")[(next + SCENES.length) % SCENES.length]?.focus();
        }}>
        {SCENES.map((name, index) => <button type="button" className="sk-btn" key={name}
          aria-pressed={scene === index} onClick={() => select(index)}>{name}</button>)}
      </div>
      <span className="sk-visually-hidden" role="status">{announcement}</span>
      <button type="button" className="sk-btn lp-motion-toggle" aria-pressed={paused} onClick={toggle}>Pausar animación ambiental</button>
      <button type="button" className="sk-btn" ref={opener} onClick={() => {
        panel.current?.showModal();
        setOpen(true);
      }}>Ver jornada</button>
    </div>
    <dialog ref={panel} className="sk-liquid cinema-dialog cinema-jornada" aria-labelledby="cinema-jornada-title"
      onClose={() => { setOpen(false); opener.current?.focus(); }}>
      <button type="button" className="sk-btn" onClick={() => panel.current?.close()}>Cerrar jornada</button>
      <h2 id="cinema-jornada-title">Jornada de ejemplo</h2>
      {jornada}
    </dialog>
  </section>;
}

const PLAY = ["Silbatazo", "Gol al minuto 23", "Acta sin señal", "Sincronizada", "Resultado oficial", "Tabla actualizada"];

export function MatchJourney({ children }: { children: ReactNode }) {
  const { ref, running } = useMotion<HTMLElement>();
  useEffect(() => {
    const element = ref.current;
    if (!element || !running) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const { top, height } = element.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (innerHeight * .82 - top) / height));
      element.style.setProperty("--play-progress", String(progress));
      element.querySelectorAll<HTMLElement>(".cinema-play li").forEach((item, index) => {
        item.style.setProperty("--play-depth", String(Math.max(0, Math.min(1, progress * PLAY.length - index + .5))));
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ref, running]);

  return <section className="cinema-journey" ref={ref} data-running={running} aria-labelledby="cinema-journey-title">
    <svg className="cinema-field" viewBox="0 0 720 520" aria-hidden>
      <path pathLength="1" d="M45 35H675V485H45ZM360 35V485M410 260a50 50 0 1 1-100 0 50 50 0 1 1 100 0M45 125H155V395H45M675 125H565V395H675M45 200H90V320H45M675 200H630V320H675" />
    </svg>
    <div className="sk-container lp-section">
      <header className="lp-section-head"><h2 id="cinema-journey-title">Del silbatazo al resultado oficial</h2><p>Ejemplo · Datos ficticios</p></header>
      <div className="cinema-play">
        <svg viewBox="0 0 500 580" preserveAspectRatio="none" aria-hidden>
          <path pathLength="1" d="M90 5C480 55 460 125 332 145S-24 200 116 260 540 302 392 365 7 413 119 470 425 490 385 575" />
        </svg>
        <ol>{PLAY.map((word) => <li key={word}>{word}</li>)}</ol>
      </div>
      {children}
    </div>
  </section>;
}

export function StadiumScore() {
  const { ref, running } = useMotion<HTMLDivElement>();
  return <div className="cinema-score" ref={ref} data-running={running} role="img" aria-label="Club Cima 2, Club Brisa 1, minuto 73">
    <span>Club Cima</span>
    <strong aria-hidden><Flap before="1" after="2" /><b>:</b><Flap before="1" after="1" /></strong>
    <span>Club Brisa</span>
    <small aria-hidden>Min. <Flap before="72" after="73" /></small>
  </div>;
}

function Flap({ before, after }: { before: string; after: string }) {
  return <span className="cinema-flap"><span>{after}</span><i>{before}</i><i>{after}</i></span>;
}

export function ResultsRibbon({ paused, toggle }: { paused: boolean; toggle: () => void }) {
  const { ref, running } = useMotion<HTMLElement>();
  const results = "Club Cima 2–1 Club Brisa · Final   /   Club Alba 0–0 Club Sur · Final";
  return <section ref={ref} className="lp-marquee cinema-ribbon" data-running={running} aria-label="Resultados de ejemplo">
    <div className="cinema-ribbon-label">Resultados · Ejemplo <button type="button" className="sk-btn"
      aria-label="Pausar cinta de resultados" aria-pressed={paused} onClick={toggle}>Pausa</button></div>
    <p className="sk-visually-hidden">{results}</p>
    <div className="cinema-ticker" aria-hidden><div>{[0, 1, 2].map((copy) => <span key={copy}>{results}   /   </span>)}</div></div>
  </section>;
}

type Card = { title: string; description: string; to: string; visual: ReactNode };

export function ProductOrbit({ cards, paused }: { cards: readonly Card[]; paused: boolean }) {
  const { ref, running } = useMotion<HTMLElement>();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const selected = active === null ? null : cards[active];

  return <section ref={ref} className="cinema-orbit-section" data-running={running && !paused} aria-labelledby="cinema-orbit-title">
    <div className="sk-container lp-section">
      <header className="lp-section-head"><h2 id="cinema-orbit-title">Todo en un lugar</h2></header>
      <div className="cinema-orbit">
        <div className="cinema-orbit-core" aria-hidden />
        <div className="cinema-orbit-track" role="group" aria-label="Funciones del producto" onKeyDown={(event) => {
          const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          buttons[(next + buttons.length) % buttons.length]?.focus();
        }}>
          {cards.map((card, index) => <div key={card.title} className="cinema-satellite"
            style={{ "--orbit-angle": `${360 * index / cards.length}deg`, "--orbit-row": index % 2 } as CSSProperties}>
            <button type="button" className="sk-liquid cinema-orbit-card" aria-haspopup="dialog" onPointerMove={followPointer} onPointerLeave={resetPointer}
              onClick={(event) => {
                opener.current = event.currentTarget;
                const box = event.currentTarget.getBoundingClientRect();
                const panel = dialog.current;
                panel?.style.setProperty("--orbit-x", `${box.left + box.width / 2 - innerWidth / 2}px`);
                panel?.style.setProperty("--orbit-y", `${box.top + box.height / 2 - innerHeight / 2}px`);
                setActive(index);
                panel?.showModal();
              }}><span className="cinema-pointer" aria-hidden /><span aria-hidden>{card.visual}</span>{card.title}</button>
          </div>)}
        </div>
      </div>
      <dialog ref={dialog} className="sk-liquid cinema-dialog cinema-orbit-detail" aria-labelledby="cinema-detail-title"
        onClose={() => { setActive(null); opener.current?.focus({ preventScroll: true }); }}>
        <button className="sk-btn" type="button" onClick={() => dialog.current?.close()}>Cerrar detalle</button>
        {selected && <div className="cinema-detail-body"><span aria-hidden>{selected.visual}</span>
          <h3 id="cinema-detail-title">{selected.title}</h3><p>{selected.description}</p>
          <PageLink to={selected.to} onClick={() => dialog.current?.close()}>Saber más <ArrowRight size={17} aria-hidden /></PageLink></div>}
      </dialog>
    </div>
  </section>;
}

export function RoleGallery({ cards, children }: { cards: readonly { title: string; visual: ReactNode }[]; children: ReactNode }) {
  const { ref, running } = useMotion<HTMLElement>("0px 0px -15% 0px");
  const [arrived, setArrived] = useState(false);
  const [finished, setFinished] = useState(false);
  useEffect(() => { if (running) setArrived(true); }, [running]);
  return <section ref={ref} data-running={running} data-arrived={arrived && !finished} className="cinema-gallery sk-container lp-section lp-role-section">
    {!finished && <div className="cinema-gallery-intro" aria-hidden onAnimationEnd={(event) => {
      if (event.animationName === "cinema-gallery-out") setFinished(true);
    }}>
      <div className="cinema-orb" />
      {cards.map(({ title, visual }, index) => <div key={title} className="sk-liquid cinema-mini"
        style={{ "--mini-x": `${[ -118, 95, -48, 115, 12 ][index]}%`, "--mini-y": `${[ -68, -66, 38, 35, -10 ][index]}%` } as CSSProperties}>
        <small>{title} · Ejemplo</small>{visual}
      </div>)}
    </div>}
    {children}
  </section>;
}

export function RoleCoverflow({ cards }: { cards: readonly { id: string; title: string; visual: ReactNode }[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  function go(index: number) {
    const element = track.current;
    const card = element?.children[Math.max(0, Math.min(cards.length - 1, index))] as HTMLElement | undefined;
    if (!element || !card) return;
    element.scrollTo({ left: card.offsetLeft - (element.clientWidth - card.offsetWidth) / 2,
      behavior: matchMedia(reduced).matches ? "instant" : "smooth" });
  }

  return <div className="cinema-coverflow" aria-roledescription="carrusel" aria-label="Pantallas por rol">
    <div ref={track} className="cinema-cover-track" tabIndex={0} role="group" aria-label="Pantallas por rol. Usa las flechas para navegar."
      onScroll={(event) => {
        const element = event.currentTarget;
        const center = element.scrollLeft + element.clientWidth / 2;
        let nearest = 0;
        let distance = Infinity;
        Array.from(element.children).forEach((node, index) => {
          const item = node as HTMLElement;
          const delta = item.offsetLeft + item.offsetWidth / 2 - center;
          if (Math.abs(delta) < distance) { distance = Math.abs(delta); nearest = index; }
          item.style.setProperty("--cover-distance", String(Math.max(-1, Math.min(1, delta / item.offsetWidth))));
        });
        setActive(nearest);
      }} onKeyDown={(event) => {
        const next = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: cards.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        go(next);
      }}>
      {cards.map(({ id, title, visual }, index) => <article key={id} className="cinema-cover-item"
        style={{ "--cover-distance": index ? 1 : 0 } as CSSProperties}>
        <div className="lp-phone cinema-cover-phone"><div className="lp-phone__notch" aria-hidden />
          <h3>{title}</h3><small>Ejemplo</small>{visual}<PageLink to={`#${id}`} viewTransition={false}>Ver recorrido</PageLink>
        </div>
      </article>)}
    </div>
    <div className="lp-carousel-controls">
      <button className="sk-btn" type="button" aria-label="Rol anterior" disabled={active === 0} onClick={() => go(active - 1)}><ArrowLeft aria-hidden /></button>
      <span aria-live="polite">{cards[active]?.title}</span>
      <button className="sk-btn" type="button" aria-label="Rol siguiente" disabled={active === cards.length - 1} onClick={() => go(active + 1)}><ArrowRight aria-hidden /></button>
    </div>
  </div>;
}
