import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Search, X } from "lucide-react";
import { money } from "../lib/license-price.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { usePlans } from "../lib/usePlans.ts";
import { faq, searchFaq } from "./faq.ts";
import { HELP_EVENT } from "./open.ts";
import "./help.css";

export function Help({ org }: { org?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => { setOpen(true); if (!dialog.current?.open) dialog.current?.showModal(); };
  useEffect(() => {
    window.addEventListener(HELP_EVENT, show);
    return () => window.removeEventListener(HELP_EVENT, show);
  }, []);
  return <>
    <button className="help-trigger" type="button" aria-label="Ayuda de Silkka" aria-haspopup="dialog" onClick={show}>
      <img src="/brand/silkka-icon.svg" width="29" height="26" alt="" />
    </button>
    <dialog className="help-dialog" aria-labelledby="help-title" ref={dialog} onClose={() => setOpen(false)}>
      {open && <HelpContent org={org} close={() => dialog.current?.close()} />}
    </dialog>
  </>;
}

function HelpContent({ org, close }: { org?: string; close: () => void }) {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const plans = usePlans();
  const pro = plans.data?.find((p) => p.id === "silkka_pro");
  const months = useAsync(async () => import.meta.env.VITE_PREVIEW === "1" ? null : must(await supabase.rpc("tournament_months")), []);
  const answer = submitted ? searchFaq(query) : undefined;
  const href = answer?.path.startsWith("@org") && !org ? "/onboarding" : answer?.path.replace("@org", "/panel/" + org);
  const render = (text: string) => text
    .replace("{term}", months.data ? `El máximo es de ${months.data} meses.` : "El formulario muestra el máximo de meses.")
    .replace("{price}", pro ? money(pro.category_price_cents) + " MXN" : "la tarifa indicada en Precios")
    .replace("{limits}", pro ? `Silkka Pro permite ${pro.max_active_leagues} liga por organización, ${pro.max_active_competitions ?? "sin límite de"} torneos, ${pro.max_teams} equipos, ${pro.max_players} jugadores y ${pro.max_admins} administradores.` : "Consulta los límites vigentes en tu panel.");
  return <div className="sk-stack">
    <header><h2 id="help-title">Ayuda de Silkka</h2>
      <button type="button" aria-label="Cerrar ayuda" onClick={close}><X size={20} aria-hidden /></button></header>
    <form role="search" onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }}>
      <input type="search" className="sk-input" autoFocus aria-label="Buscar en la ayuda" maxLength={180}
        placeholder="¿Qué necesitas hacer?" value={query} onChange={(e) => { setQuery(e.target.value); setSubmitted(false); }} />
      <button type="submit" aria-label="Buscar respuesta" disabled={!query.trim()}><Search size={20} aria-hidden /></button>
    </form>
    <small className="sk-help">Búsqueda local. Evita escribir datos personales.</small>
    <div aria-live="polite">
      {answer && <><strong>{answer.question}</strong>
        {answer.answer.length > 1 ? <ol>{answer.answer.map((s) => <li key={s}>{render(s)}</li>)}</ol> : <p>{render(answer.answer[0]!)}</p>}
        <Link to={href!} onClick={close}>{href === "/onboarding" ? "Crear organización" : answer.link} <ArrowRight size={16} aria-hidden /></Link>
      </>}
      {submitted && !answer && <p>No encontré una respuesta. Intenta con otra palabra o contacta al equipo.</p>}
    </div>
    {!submitted && <div className="help-suggestions">
      {faq.map((item) => <button key={item.id} type="button" onClick={() => { setQuery(item.question); setSubmitted(true); }}>
        {item.question}<ArrowRight size={16} aria-hidden /></button>)}
    </div>}
    {submitted && <button type="button" onClick={() => { setQuery(""); setSubmitted(false); }}>Ver más preguntas</button>}
    <Link to="/como-funciona#tutoriales" onClick={close}>Ver tutoriales en video <ArrowRight size={16} aria-hidden /></Link>
    {answer?.id !== "contacto" && <Link to="/contacto" onClick={close}>Hablar con Silkka</Link>}
  </div>;
}
