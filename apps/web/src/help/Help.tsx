import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { HELP_EVENT } from "./open.ts";
import "./help.css";

const Chat = lazy(() => import("./Chat.tsx"));

export function Help({ org }: { org?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => { setOpen(true); if (!dialog.current?.open) dialog.current?.showModal(); };
  useEffect(() => {
    window.addEventListener(HELP_EVENT, show);
    return () => window.removeEventListener(HELP_EVENT, show);
  }, []);
  useEffect(() => {
    // Algunos teclados reducen solo el viewport visual, incluso con dvh.
    const viewport = window.visualViewport;
    const element = dialog.current;
    if (!open || !viewport || !element) return;
    const fit = () => {
      element.style.setProperty("--help-height", `${viewport.height}px`);
      element.style.setProperty("--help-bottom", `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [open]);
  return <>
    <button className="help-trigger" type="button" aria-label="Ayuda de Silkka" aria-haspopup="dialog" onClick={show}>
      <img src="/brand/silkka-icon.svg" width="29" height="26" alt="" />
    </button>
    <dialog className="help-dialog" aria-labelledby="help-title" ref={dialog} onClose={() => setOpen(false)}>
      <header>
        <img src="/brand/silkka-icon.svg" alt="" width="24" height="22" />
        <h2 id="help-title">Ayuda de Silkka</h2>
        <button type="button" aria-label="Cerrar ayuda" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
      </header>
      {open && <Suspense fallback={<p role="status">Cargando ayuda…</p>}>
        <Chat key={org} org={org} close={() => dialog.current?.close()} />
      </Suspense>}
    </dialog>
  </>;
}
