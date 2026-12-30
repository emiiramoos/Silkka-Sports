import { ArrowRight, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { readLocal, writeLocal } from "../lib/credentials.ts";
import { currentPlatform, openedAsApp } from "../lib/install.ts";
import "./install.css";

const HIDDEN = "silkka.instalar.oculto";

/** Invita a instalar Silkka, solo en el celular y mientras se use desde el navegador. */
export function InstallNotice() {
  const [show, setShow] = useState(() => import.meta.env.VITE_PREVIEW !== "1"
    && currentPlatform() !== "computer" && !openedAsApp() && readLocal<boolean>(HIDDEN) !== true);
  if (!show) return null;
  return <aside className="install-notice" aria-label="Instalar app">
    <Link to="/instalar"><Smartphone size={20} aria-hidden /><span>Instala Silkka en tu celular</span><ArrowRight size={17} aria-hidden /></Link>
    <button type="button" aria-label="No mostrar otra vez" onClick={() => { writeLocal(HIDDEN, true); setShow(false); }}><X size={18} aria-hidden /></button>
  </aside>;
}
