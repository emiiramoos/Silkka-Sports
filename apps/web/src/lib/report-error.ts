import { supabase } from "./supabase.ts";

// Ruido que no es una falla de Silkka: extensiones del navegador, redes caídas y cancelaciones.
const NOISE = /^Script error\.?$|ResizeObserver loop|Failed to fetch|Load failed|NetworkError|network error|dynamically imported module|Importing a module script|AbortError|aborted|extension:\/\//i;
const seen = new Set<string>();

/** El archivo y la línea donde falló, sin direcciones: [index-Ab12.js:3:4567]. */
export const errorPlace = (stack = "") => {
  const at = /\/([\w-]{1,60}\.js):(\d{1,6}):(\d{1,7})/.exec(stack);
  return at ? ` [${at[1]}:${at[2]}:${at[3]}]` : "";
};

/** Avisa a Silkka de una falla de pantalla. La BD guarda solo el tipo de falla, la sección y el archivo: nunca texto libre. */
export function reportError(error: unknown) {
  if (!import.meta.env.PROD || import.meta.env.VITE_PREVIEW === "1" || !(error instanceof Error)) return;
  const message = `${error.name}: ${error.message}`;
  if (NOISE.test(message) || NOISE.test(error.stack ?? "") || seen.has(message) || seen.size >= 5) return;
  seen.add(message);
  void supabase.rpc("report_client_error", { p_message: message.slice(0, 1000) + errorPlace(error.stack), p_page: `/${window.location.pathname.split("/")[1] ?? ""}`.slice(0, 60) }).then(undefined, () => undefined);
}

export function watchErrors() {
  window.addEventListener("error", (event) => reportError(event.error));
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason));
}
