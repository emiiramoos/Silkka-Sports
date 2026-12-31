import { useSyncExternalStore } from "react";

/** L9 · Silkka como app instalada en el celular o la computadora, sin tienda. */
export type InstallPlatform = "android" | "ios" | "computer";

/** El iPad se presenta como Mac: se reconoce por la pantalla táctil. */
export function installPlatform(agent: string, touchPoints = 0): InstallPlatform {
  if (/android/i.test(agent)) return "android";
  if (/iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && touchPoints > 1)) return "ios";
  return "computer";
}

export const currentPlatform = () => installPlatform(navigator.userAgent, navigator.maxTouchPoints);

/** true cuando Silkka se abrió desde su icono y no desde una pestaña del navegador. */
export const openedAsApp = () => typeof window !== "undefined"
  && (inPlayApp() || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** Identificador de Silkka en Google Play. No se puede cambiar después de subirla. */
export const PLAY_PACKAGE = "com.silkkasports.app";
const PLAY_KEY = "silkka.origen";

/** Lo que la app de iPhone agrega al agente del navegador (`ios/Silkka/Silkka.swift`). */
export const IOS_AGENT = "SilkkaiOS/";

/**
 * Las apps de las tiendas abren en `/inicio?origen=play` (Google Play) o `?origen=ios` (App Store).
 * Un enlace abierto con la de Android llega con su nombre como origen; la de iPhone se reconoce también por el agente.
 * Las dos tiendas exigen cobrar con su sistema lo digital que se venda en la app, así que ahí se cierra igual.
 */
export const cameFromPlay = (search: string, referrer: string, agent = "") =>
  ["play", "ios"].includes(new URLSearchParams(search).get("origen") ?? "")
  || referrer.startsWith(`android-app://${PLAY_PACKAGE}`)
  || agent.includes(IOS_AGENT);

// La marca dura lo que la pestaña: el navegador comparte lo demás con la app y ahí sí se puede comprar.
let fromPlay = false;
if (typeof window !== "undefined") {
  fromPlay = cameFromPlay(window.location.search, document.referrer, navigator.userAgent);
  try {
    if (fromPlay) sessionStorage.setItem(PLAY_KEY, "play");
    else fromPlay = sessionStorage.getItem(PLAY_KEY) === "play";
  } catch { /* sin almacenamiento solo vale para esta carga */ }
}
/** true dentro de la app de Google Play o de App Store, que no pueden vender licencias ni credenciales por fuera de la tienda. */
export const inPlayApp = () => fromPlay;

/** Al cerrar sesión: en el navegador, al sitio; desde el icono, a Entrar. */
export const signedOutPath = () => openedAsApp() ? "/entrar" : "/";

interface InstallPrompt extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

let offer: InstallPrompt | null = null;
let done = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((notify) => notify());
const subscribe = (notify: () => void) => { listeners.add(notify); return () => listeners.delete(notify); };

// El navegador avisa una sola vez y muy pronto: por eso se escucha al cargar la página y no al abrir «Instalar app».
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); offer = event as InstallPrompt; tell(); });
  window.addEventListener("appinstalled", () => { offer = null; done = true; tell(); });
}

/** Chrome, Edge y Samsung ofrecen instalar con un toque. En iPhone solo se puede con el menú de compartir. */
export const useInstallOffer = () => useSyncExternalStore(subscribe, () => offer !== null, () => false);
export const useJustInstalled = () => useSyncExternalStore(subscribe, () => done, () => false);

export async function installNow() {
  const current = offer;
  if (!current) return;
  // Cada ofrecimiento sirve una sola vez.
  offer = null;
  await current.prompt();
  await current.userChoice;
  tell();
}
