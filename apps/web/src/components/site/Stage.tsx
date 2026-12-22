import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { Pause, Play } from "lucide-react";
import { bucketMedia } from "../../lib/media-origin.ts";
import "./site.css";

export const media = (file: string) => `${import.meta.env.BASE_URL}media/${file}`;
// Los videos no caben en el Worker gratuito: en el sitio de pruebas salen del bucket público site-media
// (scripts/hosted/upload-media.mjs sitio). Sube VIDEO_VERSION al reemplazar un video: el bucket guarda caché un día.
const VIDEO_VERSION = 1;
const clip = (name: string) => bucketMedia
  ? `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/site-media/sitio/${name}.mp4?v=${VIDEO_VERSION}`
  : media(name + ".mp4");
const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const portrait = globalThis.matchMedia?.("(orientation: portrait)");
const connection = (globalThis.navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } })?.connection;

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-rest"] });
  const sources = [motion, portrait, connection];
  sources.forEach((s) => s?.addEventListener?.("change", notify));
  document.addEventListener("visibilitychange", notify);
  return () => {
    observer.disconnect();
    sources.forEach((s) => s?.removeEventListener?.("change", notify));
    document.removeEventListener("visibilitychange", notify);
  };
}

const resting = () => document.hidden || document.documentElement.hasAttribute("data-rest");
// Los objetos conservan su espacio y su URL tras la primera aparición.
export function useInView(ref: RefObject<HTMLElement | null>, once = false) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!("IntersectionObserver" in window)) { setVisible(once); return; }
    const observer = new IntersectionObserver((entries) => {
      const onScreen = !!entries.at(-1)?.isIntersecting;
      setVisible(onScreen);
      if (once && onScreen) observer.disconnect();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, once]);
  return visible;
}

export function usePlaying(ref: RefObject<HTMLElement | null>) {
  const visible = useInView(ref);
  const stopped = useSyncExternalStore(subscribe, () => resting() || motion?.matches);
  return visible && !stopped;
}

export function MotionControl() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-rest", paused);
    return () => root.removeAttribute("data-rest");
  }, [paused]);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle("on-field", entry.isIntersecting);
        if (entry.isIntersecting) entry.target.classList.add("arrived");
      }
    });
    document.querySelectorAll(".night-section, .result-ribbon, [data-scene]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return <button type="button" className="motion-control" aria-pressed={paused} onClick={() => setPaused(!paused)}>
    {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
    <span>{paused ? "Reanudar animaciones" : "Pausar animaciones"}</span>
  </button>;
}

export function StageVideo({ name, mobile, lazy = false, loop = true }: { name: string; mobile?: string; lazy?: boolean; loop?: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const play = usePlaying(stage);
  const source = useSyncExternalStore(subscribe, () => mobile && portrait?.matches ? mobile : name);
  const still = useSyncExternalStore(subscribe, () => motion?.matches || !!connection?.saveData);
  const [failed, setFailed] = useState<string>();
  const poster = media(source + ".webp");
  const [loaded, setLoaded] = useState<string>();
  const [ready, setReady] = useState<string>();
  const available = !still && failed !== source && ready === source;
  // Dale al póster un cuadro completo de pintura antes de pedir el MP4.
  useEffect(() => {
    if (!play || still || loaded !== source || ready === source) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setReady(source));
    });
    return () => cancelAnimationFrame(frame);
  }, [play, still, loaded, ready, source]);
  useEffect(() => {
    const node = video.current;
    if (!node || !play) return;
    let active = true;
    void node.play().catch(() => { if (active) setFailed(source); });
    return () => { active = false; node.pause(); };
  }, [available, play, source]);
  return <div className="stage-video" ref={stage} aria-hidden="true">
    <img key={poster} src={poster} alt="" fetchPriority={lazy ? "auto" : "high"} loading={lazy ? "lazy" : "eager"}
      onLoad={() => setLoaded(source)}
      onError={(event) => {
        const image = event.currentTarget;
        if (!image.src.endsWith("/brand/hero-cancha.webp")) image.src = `${import.meta.env.BASE_URL}brand/hero-cancha.webp`;
        else setLoaded(source);
      }} />
    {available && <video key={source} ref={video} muted loop={loop} playsInline preload="none"
      src={clip(source)} onPlaying={(event) => event.currentTarget.setAttribute("data-ready", "")}
      onError={() => setFailed(source)} />}
  </div>;
}

export function StageHeader({ name, children }: { name: string; children: ReactNode }) {
  return <header className={`night-stage stage-${name}`} data-enter>
    <StageVideo name={name} />
    <div className="night-wrap stage-copy">{children}</div>
    <MotionControl />
  </header>;
}

type Point = readonly [number, number];
/** Coordenadas normalizadas. Un ciclo de 36 cuadros equivale a una circunferencia. */
export function Ball({ path, playing = false, scrollProgress, shotDuration = 0, vertical = false }: {
  path: readonly Point[]; playing?: boolean; scrollProgress?: (box: DOMRect) => number; shotDuration?: number; vertical?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const sheet = useRef<HTMLImageElement>(null);
  const visible = useInView(ref);
  const [failed, setFailed] = useState<string>();
  const saveData = useSyncExternalStore(subscribe, () => !!connection?.saveData);
  const sprite = playing && !saveData && failed !== "balon-giro.webp";
  const file = sprite ? "balon-giro.webp" : "balon.webp";
  const [endX, endY] = path[path.length - 1]!;
  useEffect(() => {
    const ball = ref.current;
    const field = ball?.parentElement;
    if (!field || !ball || !playing) return;
    let frame = 0;
    let points: Point[] = [];
    let diameter = 1;
    const start = performance.now();
    const draw = (time: number) => {
      const t = scrollProgress ? scrollProgress(field.getBoundingClientRect())
        : shotDuration ? Math.min(1, (time - start) / shotDuration) : path.length - 1;
      let distance = 0;
      let [x, y] = points[0]!;
      for (let i = 1; i < points.length; i++) {
        const [endX, endY] = points[i]!;
        const fraction = Math.min(1, Math.max(0, t - i + 1));
        distance += Math.hypot(endX - x, endY - y) * fraction;
        x += (endX - x) * fraction;
        y += (endY - y) * fraction;
        if (fraction < 1) break;
      }
      ball.toggleAttribute("data-goal", t >= path.length - 1);
      const turns = distance / (Math.PI * diameter);
      const index = Math.floor(turns * 36) % 36;
      ball.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${sprite ? (vertical ? 90 : 0) : turns * 360}deg)`;
      if (sprite && sheet.current) {
        sheet.current.style.transform = `translate(${-(index % 6) * 100 / 6}%,${-Math.floor(index / 6) * 100 / 6}%)`;
      }
      frame = shotDuration && t < 1 ? requestAnimationFrame(draw) : 0;
    };
    const measure = () => {
      diameter = Math.max(1, ball.offsetWidth);
      points = path.map(([x, y]) => [field.clientWidth * (vertical ? y : x), field.clientHeight * (vertical ? x : y)]);
      cancelAnimationFrame(frame);
      draw(performance.now());
    };
    const update = () => { if (!frame) frame = requestAnimationFrame(draw); };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(field);
    window.addEventListener("resize", measure);
    if (scrollProgress) window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [path, scrollProgress, vertical, shotDuration, sprite, playing]);
  return <span aria-hidden="true" className="stage-ball" ref={ref} data-goal={!playing || undefined}
    data-fallback={failed === file || undefined}
    style={playing ? undefined : {
      left: `${(vertical ? endY : endX) * 100}%`, top: `${(vertical ? endX : endY) * 100}%`, transform: "translate(-50%, -50%)",
    }}>
    {(playing || visible) && failed !== file && <span className="ball-window">
      <img key={file} ref={sheet} src={media(file)} alt="" data-sprite={sprite || undefined} onError={() => setFailed(file)} />
    </span>}
  </span>;
}
