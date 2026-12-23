import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

// Pantalla de carga con el logo (el marcado y los estilos viven en index.html).
// Sale al abrir la página y al entrar al panel. Dura al menos MIN y espera a que la pantalla esté completa, sin pasar de MAX.
const MIN = 2000;
const MAX = 5000;
/** Durante un partido o en la puerta de la cancha no se hace esperar: se quita en cuanto la pantalla está lista. */
const URGENT = /^\/(arbitro|mi-credencial|partido)(\/|$)/;

let covered = typeof document !== "undefined" && !!document.getElementById("splash");
let timer = 0;
const listeners = new Set<() => void>();
const set = (value: boolean) => { covered = value; listeners.forEach((notify) => notify()); };

/** true mientras la pantalla de carga tapa la página: los videos esperan a que se quite para empezar. */
export const useCovered = () => useSyncExternalStore((notify) => { listeners.add(notify); return () => listeners.delete(notify); }, () => covered, () => false);

function complete() {
  const main = document.getElementById("main");
  if (!main?.childElementCount || main.querySelector(".brand-loader, .sk-skeleton")) return false;
  const poster = main.querySelector<HTMLImageElement>(".stage-video img");
  const video = main.querySelector<HTMLVideoElement>(".stage-video video");
  return (!poster || poster.complete) && (!video || video.readyState >= 3) && document.fonts.status === "loaded";
}

function uncover(start: number, min: number) {
  window.clearTimeout(timer);
  const check = () => {
    const elapsed = performance.now() - start;
    if (elapsed < min || (elapsed < MAX && !complete())) { timer = window.setTimeout(check, 60); return; }
    document.getElementById("splash")!.dataset.done = "";
    set(false);
  };
  check();
}

/** Al abrir la página: la pantalla ya está puesta desde index.html y cuenta desde que se pintó. */
export function openWithSplash() {
  try { sessionStorage.removeItem("silkka-recarga"); } catch { /* sin almacenamiento */ }
  if (!document.getElementById("splash")) return;
  uncover(performance.getEntriesByName("silkka-splash")[0]?.startTime ?? performance.now(), URGENT.test(location.pathname) ? 0 : MIN);
}

const panelOf = (path: string) => path.match(/^\/panel\/([^/]+)/)?.[1];
/** La muestra otra vez al entrar al panel de una organización, una vez por visita. */
export function usePanelSplash(pathname: string) {
  const opened = useRef(new Set<string>());
  const first = useRef(true);
  useLayoutEffect(() => {
    const panel = panelOf(pathname);
    const splash = document.getElementById("splash");
    const boot = first.current;
    first.current = false;
    if (!panel || !splash || opened.current.has(panel)) return;
    opened.current.add(panel);
    if (boot || covered) return;
    document.documentElement.dataset.splash = "app";
    delete splash.dataset.done;
    set(true);
    uncover(performance.now(), MIN);
  }, [pathname]);
}
