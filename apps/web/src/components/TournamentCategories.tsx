import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Alert, Button, Card, Field, Skeleton } from "@silkka/ui";
import { normalizeText } from "@silkka/shared";
import { readAll } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { extraPrice } from "./CompetitionSlots.tsx";

type Props = { org: string; competition: string; league: string; open: boolean };

async function loadCategories(org: string, competition: string) {
  const [terms, categories, members] = await Promise.all([
    supabase.rpc("tournament_terms", { p_org: org }).then(must),
    readAll((a, b) => supabase.from("tournament_categories").select("id,name,price_cents").eq("organization_id", org)
      .eq("competition_id", competition).order("created_at").order("id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_category_players").select("player_id,category_id")
      .eq("organization_id", org).eq("competition_id", competition).order("player_id").range(a, b)),
  ]);
  return { terms: terms[0], categories, members };
}

export function TournamentCategories(props: Props) {
  const { org, competition, open } = props;
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState("");
  const state = useAsync(() => loadCategories(org, competition), [org, competition]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={2} />;
  const { categories, members, terms } = state.data;
  if (!terms) return null;
  const price = categories.length < terms.included_categories ? 0 : terms.category_price_cents;
  return <Card title="Categorías" className="tournament-categories">
    <div className="sk-stack">
      {categories.length > 0 && <ul className="plain-list">{categories.map((c) => {
        const ids = members.filter((m) => m.category_id === c.id).map((m) => m.player_id);
        return <li key={c.id}>
          <button className="category-summary slot-line" aria-expanded={expanded === c.id}
            onClick={() => setExpanded(expanded === c.id ? "" : c.id)}>
            <strong>{c.name}</strong><span>{ids.length} {ids.length === 1 ? "inscrito" : "inscritos"} · {extraPrice(c.price_cents)} MXN {expanded === c.id ? "−" : "+"}</span>
          </button>
          {expanded === c.id && <Members org={org} ids={ids} />}
        </li>;
      })}</ul>}
      {open && terms.writable && <>
        <div className="sk-row"><Link to={`/panel/${org}/ligas/${props.league}`}>Equipos y calendario</Link>
          <Link to={`/panel/${org}/jugadores`}>Inscribir jugadores</Link></div>
        {price > 0 && !terms.can_buy ? <span className="sk-help">Para confirmar una categoría se necesitan permisos de Deporte y Finanzas.</span>
          : editing ? <CategoryForm {...props} price={price} assigned={new Set(members.map((m) => m.player_id))}
            close={(saved) => { setEditing(false); if (saved) state.reload(); }} />
          : <div><Button disabled={state.loading} onClick={() => setEditing(true)}>Nueva categoría</Button></div>}
      </>}
      {(!open || !terms.writable) && !categories.length && <span className="sk-muted">Sin categorías.</span>}
    </div>
  </Card>;
}

function Members({ org, ids }: { org: string; ids: string[] }) {
  const key = ids.join(",");
  const players = useAsync(async () => {
    const rows = [];
    for (let i = 0; i < ids.length; i += 100) {
      rows.push(...must(await supabase.from("players").select("id,first_name,last_name,team:teams!players_organization_id_team_id_fkey(name)")
        .eq("organization_id", org).in("id", ids.slice(i, i + 100))));
    }
    return rows.sort((a, b) => a.last_name.localeCompare(b.last_name, "es"));
  }, [org, key]);
  if (players.error) return <Alert tone="danger">{players.error}</Alert>;
  if (players.loading) return <Skeleton lines={2} />;
  return <ul className="plain-list category-list">{players.data?.map((p) => <li key={p.id}>
    {p.first_name} {p.last_name} <small className="sk-muted">{p.team?.name}</small>
  </li>)}</ul>;
}

function CategoryForm({ org, competition, league, price, assigned, close }: Props & {
  price: number; assigned: Set<string>; close: (saved: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const players = useAsync(() => readAll((a, b) => supabase.from("players")
    .select("id,first_name,last_name,team:teams!players_organization_id_team_id_fkey!inner(name,league_id,status)")
    .eq("organization_id", org).eq("status", "active").eq("team.league_id", league).eq("team.status", "active")
    .order("last_name").order("id").range(a, b)), [org, league]);
  const available = (players.data ?? []).filter((p) => !assigned.has(p.id));
  const filter = normalizeText(query);
  const rows = available.filter((p) => normalizeText(`${p.first_name} ${p.last_name} ${p.team?.name}`).includes(filter));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !selected.length) return;
    setBusy(true);
    setError("");
    const result = await supabase.rpc("create_tournament_category", {
      p_org: org, p_competition: competition, p_name: name.trim(), p_players: selected, p_expected_cents: price,
    });
    setBusy(false);
    if (result.error) return setError(result.error.code === "23505" ? "Ya existe la categoría o alguien ya fue asignado. Actualiza el torneo." : friendlyError(result.error) ?? "Revisa los datos.");
    close(true);
  }
  return <form className="sk-stack" onSubmit={submit}>
    {players.loading ? <Skeleton lines={3} /> : players.error ? <Alert tone="danger">{players.error}</Alert>
      : !available.length ? <p>No hay inscritos disponibles. Agrega jugadores a un equipo de esta liga.</p> : <>
        <Field label="Nombre de la categoría" htmlFor="category-name">
          <input id="category-name" className="sk-input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Buscar por jugador o equipo" htmlFor="category-filter">
          <input type="search" id="category-filter" className="sk-input" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
        <fieldset className="category-list" disabled={busy}><legend>Inscritos seleccionados ({selected.length})</legend>
          {!rows.length && <span role="status">Sin coincidencias</span>}
          {rows.map((p) => <label key={p.id}><input type="checkbox" checked={selected.includes(p.id)} onChange={(e) =>
            setSelected(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))} />
            <span>{p.first_name} {p.last_name} <small className="sk-muted">{p.team?.name}</small></span></label>)}
        </fieldset>
        <span className="sk-help">Pago simulado por categoría. No se hará ningún cargo.</span>
        <Button type="submit" disabled={busy || !selected.length || name.trim().length < 2}>
          {busy ? "Guardando…" : `Crear categoría · ${extraPrice(price)} MXN`}</Button>
      </>}
    {error && <Alert tone="danger">{error}</Alert>}
    <Button type="button" variant="ghost" disabled={busy} onClick={() => close(false)}>Cancelar</Button>
  </form>;
}
