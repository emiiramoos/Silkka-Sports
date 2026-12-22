/** Retira la pantalla de carga de index.html cuando la primera pantalla ya se puede ver completa. */
export function hideSplash() {
  try { sessionStorage.removeItem("silkka-recarga"); } catch { /* sin almacenamiento */ }
  const splash = document.getElementById("splash");
  if (!splash) return;
  const start = performance.now();
  let leaving = false;
  const leave = () => {
    if (leaving) return;
    leaving = true;
    splash.dataset.done = "";
    window.setTimeout(() => splash.remove(), 450);
  };
  const ready = () => {
    const main = document.getElementById("main");
    if (!main?.childElementCount || main.querySelector(".brand-loader")) return false;
    const poster = main.querySelector<HTMLImageElement>(".stage-video img");
    return (!poster || poster.complete) && document.fonts.status === "loaded";
  };
  const check = () => {
    // Nunca retiene la página: a los 3 segundos se quita aunque falte algo por cargar.
    if (ready() || performance.now() - start > 3000) leave();
    else window.setTimeout(check, 60);
  };
  check();
}
