import { CircleCheck, EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@silkka/ui";
import { currentPlatform, installNow, openedAsApp, useInstallOffer, useJustInstalled, type InstallPlatform } from "../lib/install.ts";
import "../components/install.css";

const STEPS: Record<InstallPlatform, { title: string; steps: ReactNode[] }> = {
  android: { title: "En Android", steps: [
    <>Abre esta página en <strong>Chrome</strong>.</>,
    <>Toca el menú <EllipsisVertical size={18} aria-label="de tres puntos" /> de arriba a la derecha.</>,
    <>Elige <strong>Agregar a la pantalla principal</strong> o <strong>Instalar app</strong>.</>,
  ] },
  ios: { title: "En iPhone o iPad", steps: [
    <>Abre esta página en <strong>Safari</strong>.</>,
    <>Toca <strong>Compartir</strong> <Share size={18} aria-hidden />. Si no lo ves, está en el botón <strong>···</strong></>,
    <>Baja y elige <strong>Agregar a inicio</strong> <SquarePlus size={18} aria-hidden />.</>,
  ] },
  computer: { title: "En computadora", steps: [
    <>Abre esta página en <strong>Chrome</strong> o <strong>Edge</strong>.</>,
    <>Toca el icono de instalar, al final de la barra de direcciones.</>,
  ] },
};

function Steps({ platform }: { platform: InstallPlatform }) {
  return <ol className="install-steps">{STEPS[platform].steps.map((step, index) => <li key={index}><span>{step}</span></li>)}</ol>;
}

/** L9 · Cómo poner Silkka en la pantalla de inicio. Es pública para mandarla por WhatsApp a árbitros y organizadores. */
export function Install() {
  const [platform] = useState(currentPlatform);
  const [asApp] = useState(openedAsApp);
  const offered = useInstallOffer();
  const installed = useJustInstalled();
  const others = (Object.keys(STEPS) as InstallPlatform[]).filter((item) => item !== platform);
  if (asApp || installed) return <div className="sk-container auth sk-stack">
    <h1 tabIndex={-1}>Silkka ya está instalada</h1>
    <p className="install-done"><CircleCheck size={22} aria-hidden /> {asApp ? "La estás usando desde su icono." : "Búscala en tu pantalla de inicio y entra con tu correo."}</p>
    <Link className="sk-btn sk-btn--primary" to="/inicio">Ir a mi app</Link>
  </div>;
  return <div className="sk-container auth sk-stack">
    <h1 tabIndex={-1}>Instala Silkka</h1>
    <p className="install-intro">Queda en tu pantalla de inicio con su icono y abre directo en tu liga. Es gratis y no necesitas tienda de apps.</p>
    {offered ? <Button size="lg" onClick={() => void installNow()}>Instalar app</Button> : <>
      <h2>{STEPS[platform].title}</h2>
      <Steps platform={platform} />
    </>}
    <p className="sk-help">La primera vez, entra con tu correo y contraseña desde el icono. Si abriste este link dentro de WhatsApp, Instagram o Facebook, pásalo primero a tu navegador.</p>
    <div className="install-others">{others.map((item) => <Fragment key={item}>
      <details><summary>{STEPS[item].title}</summary><Steps platform={item} /></details>
    </Fragment>)}</div>
  </div>;
}
