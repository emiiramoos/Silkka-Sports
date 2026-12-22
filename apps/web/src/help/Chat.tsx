import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ArrowUp, ChevronRight, RotateCcw } from "lucide-react";
import { useBillingInfo } from "../lib/billing.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { usePlans } from "../lib/usePlans.ts";
import { catalog, loadLeagues } from "./catalog.ts";
import { ask, byId, start, type Reply } from "./faq.ts";
import { ifab, ruleAnswer, ruleGuides, type League } from "./rules.ts";

type Turn = Reply & { leagueId?: string };

export default function Chat({ org, close }: { org?: string; close: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const plans = usePlans();
  const billing = useBillingInfo();
  const months = useAsync(async () => import.meta.env.VITE_PREVIEW === "1" ? null : must(await supabase.rpc("tournament_months")), []);
  const directory = useAsync(() => loadLeagues(org), [org]);
  const leagues = directory.data ?? [];
  const render = catalog(plans.data?.find(p => p.id === "silkka_pro"), months.data, billing);

  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, [turns]);

  useLayoutEffect(() => {
    const box = log.current;
    if (!box) return;
    const last = box.querySelector<HTMLElement>(".help-turn:last-child .help-answer");
    // Con teclado abierto deja visible el comienzo de una respuesta larga.
    box.scrollTop = last ? last.offsetTop - 8 : 0;
  }, [turns, directory.loading, months.loading, billing.loading, plans.loading]);

  function send(text: string) {
    if (!text.trim()) return;
    const previous = [...turns].reverse().find(t => t.id);
    const reply = ask(text, previous?.id);
    setTurns([...turns, { ...reply, modality: reply.modality ?? previous?.modality, leagueId: previous?.leagueId }]);
    setQuery("");
  }

  function questions(ids: string[]) {
    return <div className="help-suggestions">{ids.map(id => {
      const item = byId.get(id)!;
      return <button type="button" key={id} onClick={() => send(item.question)}>
        {item.question}<ChevronRight size={16} aria-hidden />
      </button>;
    })}</div>;
  }

  return <>
    <div className="help-log" ref={log} role="log" aria-label="Conversación" aria-relevant="additions text" tabIndex={0}>
      {!turns.length ? <>
        <p className="help-answer">¡Hola! ¿En qué te ayudo?</p>
        {questions(start)}
      </> : turns.map((turn, index) =>
        <Exchange key={index} turn={turn} org={org} close={close} render={render} leagues={leagues}
          loading={directory.loading} latest={index === turns.length - 1} questions={questions}
          select={leagueId => setTurns(turns.map((t, i) => i === index ? { ...t, leagueId } : t))} />)}
    </div>
    <footer>
      <form role="search" autoComplete="off" onSubmit={e => { e.preventDefault(); send(query); }}>
        <input type="search" className="sk-input" ref={input} aria-label="Buscar en la ayuda" maxLength={240}
          autoComplete="off" spellCheck={false} enterKeyHint="send" placeholder="Escribe tu pregunta" value={query}
          onChange={e => setQuery(e.target.value)} />
        <button type="submit" aria-label="Buscar respuesta" disabled={!query.trim()}><ArrowUp size={22} aria-hidden /></button>
      </form>
      {turns.length ? <button type="button" className="help-reset" onClick={() => { setTurns([]); setQuery(""); }}>
        <RotateCcw size={15} aria-hidden />Empezar de nuevo
      </button> : <small>Chat local. No escribas datos personales.</small>}
    </footer>
  </>;
}

export function Exchange({ turn, org, render, leagues, loading, close, select, latest, questions }: {
  turn: Turn; org?: string; render: (text: string) => string; leagues: League[]; loading: boolean; close: () => void;
  select: (id: string) => void; latest: boolean; questions: (ids: string[]) => React.ReactNode;
}) {
  const item = byId.get(turn.id ?? "");
  const rule = ruleGuides.some(g => g.id === turn.id);
  const league = leagues.length === 1 ? leagues[0] : leagues.find(l => l.id === turn.leagueId);
  const choose = rule && leagues.length > 1;
  const waiting = rule && (loading || (choose && !league));
  const steps = waiting ? [loading ? "Consultando las reglas…" : "¿De qué liga quieres ver las reglas?"]
    : rule ? ruleAnswer(turn.id!, league, turn.modality)!
    : item?.answer.map(render) ?? [turn.message];
  let path = item?.path ?? turn.path;
  let link = item?.link ?? turn.link;
  if (rule && league) path = "@org/reglas?liga=" + encodeURIComponent(league.id);
  if (path?.startsWith("@org")) {
    if (org) path = path.replace("@org", "/panel/" + org);
    else {
      path = "/panel";
      link = "Abrir mi panel";
    }
  }
  const related = item?.related ?? turn.choices;
  return <div className="help-turn">
    <p className="help-question"><span className="sk-visually-hidden">Tú. </span>{turn.question}</p>
    <div className="help-answer">
      <span className="sk-visually-hidden">Silkka. </span>
      {steps.length === 1 ? <p>{steps[0]}</p> : <ol>{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}
      {choose && (latest || !league) && <select aria-label="Liga para esta respuesta" className="sk-select" value={league?.id ?? ""}
        onChange={e => select(e.target.value)}>
        <option disabled value="">Elige una liga</option>
        {leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>}
      {!waiting && path && <Link to={path} onClick={close}>{link}<ArrowRight size={16} aria-hidden /></Link>}
      {(turn.id === "ifab" || (rule && !waiting && (league?.modality ?? turn.modality ?? "f11") === "f11")) &&
        <a href={ifab} target="_blank" rel="noreferrer">Reglas de la IFAB<ArrowRight size={16} aria-hidden /></a>}
    </div>
    {latest && !waiting && related && questions(related)}
  </div>;
}
