import { useLayoutEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import "../pages/tournaments.css";

type Option = { id: string; name: string };
type Category = Option & { competition_id: string };

export function ChoiceStrip({ label, options, value, onChange }: {
  label: string; options: Option[]; value: string; onChange: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = strip.current;
    const selected = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !selected) return;
    const bounds = el.getBoundingClientRect();
    const rect = selected.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
      el.scrollLeft += rect.left - bounds.left - (bounds.width - rect.width) / 2;
    }
  }, [value, options.length]);
  return <div ref={strip} role="group" aria-label={label} className="tournament-strip">
    {options.map((o) => <button type="button" key={o.id} aria-pressed={value === o.id}
      onClick={() => onChange(o.id)}>{o.name}</button>)}
  </div>;
}

/** También acepta los enlaces anteriores que solo incluían ?categoria=. */
export function useTournamentScope<T extends Category>(competitions: Option[], categories: T[]) {
  const [params, setParams] = useSearchParams();
  const categoryId = params.get("categoria") ?? "";
  const tournament = params.get("torneo") || categories.find((c) => c.id === categoryId)?.competition_id || "";
  const groups = categories.filter((c) => c.competition_id === tournament);
  const category = groups.find((c) => c.id === categoryId);
  const team = params.get("equipo") ?? "";
  function change(id: string, group = "", teamId = "") {
    const next = new URLSearchParams(params);
    next.delete("herramienta");
    for (const [key, value] of Object.entries({ torneo: id, categoria: group, equipo: teamId })) {
      if (value) next.set(key, value); else next.delete(key);
    }
    setParams(next);
  }
  const filters = <>
    <ChoiceStrip label="Torneos" options={[{ id: "", name: "Liga (todo)" }, ...competitions]}
      value={tournament} onChange={(id) => change(id)} />
    {tournament && (groups.length ? <ChoiceStrip label="Categorías del torneo" options={groups}
      value={categoryId} onChange={(id) => change(tournament, id)} /> : <p>Este torneo no tiene categorías disponibles.</p>)}
    {categoryId && !category && <p role="alert">Categoría no disponible.</p>}
  </>;
  return { tournament, category, team, filters, scoped: !!(tournament || categoryId), change };
}
