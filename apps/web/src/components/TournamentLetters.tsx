import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "@silkka/ui";
import { readAll } from "../lib/league-data.ts";
import { supabase, type Tables } from "../lib/supabase.ts";
import { shortDate } from "../lib/tournament-term.ts";
import { printPage } from "../lib/native.ts";
import "./tournament-review.css";

type Letter = Tables<"tournament_letters">;

export function loadLetters(org: string, competition?: string) {
  return readAll((a, b) => {
    const q = supabase.from("tournament_letters").select("*").eq("organization_id", org);
    return (competition ? q.eq("competition_id", competition) : q)
      .order("effective_on", { ascending: false }).order("id").range(a, b);
  });
}

export function LetterView({ letter }: { letter: Letter }) {
  const [printing, setPrinting] = useState(false);
  const documentBody = <article className="silkka-letter">
    <h2>Carta de deshabilitación</h2>
    <p>{letter.body}</p>
  </article>;
  async function print() {
    // Solo se imprime la carta seleccionada, incluso dentro de la bandeja interna.
    flushSync(() => setPrinting(true));
    try { await printPage(); } finally { setPrinting(false); }
  }
  return <details className="sk-card tournament-notice">
    <summary><strong>{letter.category_id ? "Categoría deshabilitada" : "Torneo deshabilitado"} por Silkka</strong>
      <span>{letter.target} · {shortDate(letter.effective_on)} · Ver carta</span></summary>
    {documentBody}
    <Button onClick={() => void print()} variant="ghost">Imprimir o guardar PDF</Button>
    {printing && createPortal(<div className="letter-print">{documentBody}</div>, document.body)}
  </details>;
}
