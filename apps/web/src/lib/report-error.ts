import { supabase } from "./supabase.ts";

// Ruido que no es una falla de Silkka: extensiones del navegador, redes caídas y cancelaciones.
const NOISE = /^Script error\.?$|ResizeObserver loop|Failed to fetch|Load failed|NetworkError|network error|dynamically imported module|Importing a module script|AbortError|aborted|extension:\/\//i;
const seen = new Set<string>();

/** Avisa a Silkka de una falla de pantalla. La BD quita datos personales y guarda solo la sección, no la dirección. */
export function reportError(error: unknown) {
  if (!import.meta.env.PROD || import.meta.env.VITE_PREVIEW === "1" || !(error instanceof Error)) return;
  const message = `${error.name}: ${error.message}`;
  if (NOISE.test(message) || NOISE.test(error.stack ?? "") || seen.has(message) || seen.size >= 5) return;
  seen.add(message);
  void supabase.rpc("report_client_error", { p_message: message.slice(0, 1000), p_page: window.location.pathname.slice(0, 200) }).then(undefined, () => undefined);
}

export function watchErrors() {
  window.addEventListener("error", (event) => reportError(event.error));
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason));
}
