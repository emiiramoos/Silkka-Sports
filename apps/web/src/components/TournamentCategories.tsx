import "../pages/tournaments.css";
import { useState } from "react";
import { normalizeText } from "@silkka/shared";
import { Link, useSearchParams } from "react-router";
import { Alert, Badge, Button, Card, Field, Skeleton } from "@silkka/ui";
import { payOrRun, useBillingInfo } from "../lib/billing.ts";
import { BillingNotice } from "./BillingNotice.tsx";
import { readAll } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { extraPrice } from "./CompetitionSlots.tsx";
import { Crest } from "./Scoreboard.tsx";

type Props = { embedded?: boolean; onChanged?: () => void; org: string; competition: string; league: string; open: boolean; expired: boolean; blocked: Set<string | null> };

export async function categoryIndex(org: string, competition?: string) {
  const [categories, entries] = await Promise.all([
    readAll((a, b) => {
      const query = supabase.from("tournament_categories").select("id,competition_id,name,price_cents,paid_at").eq("organization_id", org);
      return (competition ? query.eq("competition_id", competition) : query).order("created_at").order("id").range(a, b);
    }),
    readAll((a, b) => {
      const query = supabase.from("tournament_category_teams").select("category_id,team_id").eq("organization_id", org);
      return (competition ? query.eq("competition_id", competition) : query).order("category_id").order("team_id").range(a, b);
    }),
  ]);
  const teams = new Map<string, Set<string>>();
  for (const entry of entries) {
    const ids = teams.get(entry.category_id) ?? new Set<string>();
    ids.add(entry.team_id);
    teams.set(entry.category_id, ids);
  }
  return categories.map((c) => ({ ...c, ids: teams.get(c.id) ?? new Set<string>() }));
}

export function LicenseStatus({ paid, count, expired, blocked }: { paid: boolean; count: number; expired?: boolean; blocked?: boolean }) {
  return <span className="sk-row"><Badge tone={blocked || expired ? "danger" : paid ? "success" : "warning"}>{blocked ? "Deshabilitada por Silkka" : expired ? "Licencia vencida" : paid ? "Licencia pagada" : "Licencia pendiente"}</Badge>
    <small>{count} {count === 1 ? "equipo" : "equipos"}</small></span>;
}

export function CategoryActions({ org, id }: { org: string; id: string }) {
  return <div className="sk-row">
    <Link className="sk-btn sk-btn--accent" to={`/panel/${org}/equipos?categoria=${id}`}>Agregar equipos</Link>
    <Link className="sk-btn sk-btn--secondary" to={`/panel/${org}/jugadores?categoria=${id}`}>Agregar jugadores</Link>
  </div>;
}

export function TournamentCategories({ org, competition, league, open, expired, blocked, embedded, onChanged }: Props) {
  const billing = useBillingInfo();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [params, setParams] = useSearchParams();
  const expanded = params.get("categoria");
  function setExpanded(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("categoria", id); else next.delete("categoria");
    setParams(next, { replace: true });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = { p_org: org, p_competition: competition };
  const state = useAsync(async () => {
    const [terms, categories, teams, members] = await Promise.all([
      supabase.rpc("tournament_terms", { p_org: org }).then(must),
      categoryIndex(org, competition),
      readAll((a, b) => supabase.from("teams").select("id,name,logo_path,status").eq("organization_id", org)
        .eq("league_id", league).order("name").order("id").range(a, b)),
      readAll((a, b) => supabase.from("tournament_category_players").select("player_id,category_id")
        .eq("organization_id", org).eq("competition_id", competition).order("player_id").range(a, b)),
    ]);
    return { terms: terms[0], categories, teams, members };
  }, [org, competition, league]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={2} />;
  const { categories, teams, members, terms } = state.data;
  if (!terms) return null;
  const useCredit = terms.available_credits > 0 && terms.can_buy;
  const price = useCredit || categories.filter((c) => c.paid_at).length < terms.included_categories ? 0 : terms.category_price_cents;
  const writable = open && terms.writable;
  const disabled = busy || state.loading;
  async function save(action: "draft" | "license", id = "") {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      const params = { ...base, p_category: id, p_expected_cents: price };
      const result = action === "draft" ? await supabase.rpc("open_category", { ...base, p_use_credit: useCredit, p_name: name.trim() })
        : await payOrRun("license_category", params, () => supabase.rpc("license_category", params));
      if (!result) return;
      if (result.error) {
        setError(result.error.code === "23505" ? "La categoría o la inscripción ya existe." : friendlyError(result.error) ?? result.error.message);
        return;
      }
      setExpanded(id || String(result.data));
      onChanged?.();
      setName("");
      setEditing(false);
      state.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la categoría.");
    } finally { setBusy(false); }
  }
  // Aparece en cuanto hay una categoría pagada (la primera ya viene en el paquete).
  const configure = !embedded && writable && categories.some((c) => c.paid_at) && <Link className="tournament-config"
    to={`/panel/${org}/torneos/${competition}/configurar${expanded ? "?categoria=" + expanded : ""}`}>
    <span>Configuración del torneo</span>
  </Link>;
  return <Card title="Categorías" className="tournament-categories">
    <div className="sk-stack">
      {terms.available_credits > 0 && <strong>Licencias sin asignar · {terms.available_credits}</strong>}
      {categories.map((c) => {
        const suspended = blocked.has(null) || blocked.has(c.id);
        const ids = members.filter((m) => m.category_id === c.id).map((m) => m.player_id);
        const available = teams.filter((t) => !c.ids.has(t.id) && t.status === "active");
        return <div key={c.id} className="category-card sk-stack">
          <button className="category-summary slot-line" aria-expanded={expanded === c.id} disabled={disabled}
            onClick={() => { setExpanded(expanded === c.id ? "" : c.id); setError(""); }}>
            <strong>{c.name}</strong><LicenseStatus expired={expired} blocked={suspended} paid={!!c.paid_at} count={c.ids.size} />
          </button>
          {expanded === c.id && <>
            {writable && !suspended && !embedded && !!c.paid_at && <CategoryActions org={org} id={c.id} />}
            {ids.length > 0 && <Members org={org} ids={ids} />}
            {!!c.paid_at && <><span className="sk-help">{!c.price_cents ? "Licencia incluida" : `${billing.mode === "simulated" ? "Pago simulado" : "Licencia pagada"} · ${extraPrice(c.price_cents)} MXN`}</span>
              {teams.filter((t) => c.ids.has(t.id)).map((t) => <span className="team-label" key={t.id}><Crest team={t} size="sm" />{t.name}</span>)}</>}
            {writable && !suspended && (!c.paid_at ? <>
              <p>Primero activa la licencia: después podrás agregar equipos y jugadores a esta categoría.{billing.mode === "simulated" && " Pago único simulado, sin cargo real."}</p>
              {price && !terms.can_buy ? <p>Se requieren permisos de Deporte y Finanzas para activar la licencia.</p> :
                <>
                  <BillingNotice billing={billing} free={!price || useCredit} />
                  {!(billing.closed && price && !useCredit) && <Button disabled={disabled || !billing.ready} onClick={() => void save("license", c.id)}>{useCredit ? (billing.closed ? "Usar una licencia disponible" : "Usar licencia ya pagada") : `${billing.mode === "stripe_test" ? "Pagar licencia" : "Simular pago de licencia"} · ${extraPrice(price)} MXN`}</Button>}
                </>}
            </> : <EnrollTeams org={org} competition={competition} category={c.id} count={c.ids.size}
              max={terms.max_category_teams} available={available} onSaved={() => { state.reload(); onChanged?.(); }} />)}
          </>}
        </div>;
      })}
      {!categories.length && <span className="sk-muted">Sin categorías.</span>}
      {writable && <>
        {editing ? <form className="sk-stack" onSubmit={(e) => { e.preventDefault(); void save("draft"); }}>
          <Field label="Nombre de la categoría" htmlFor="category-name">
            <input id="category-name" className="sk-input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <span className="sk-help">{useCredit ? "Al crearla se asignará una licencia ya pagada hasta el fin del torneo." : `Licencia de ${extraPrice(price)} MXN al inscribir equipos.`}</span>
          <div className="sk-row"><Button type="submit" disabled={disabled || name.trim().length < 2}>Crear categoría</Button>
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => setEditing(false)}>Cancelar</Button></div>
        </form> : <div className="tournament-actions"><Button disabled={disabled} onClick={() => setEditing(true)}>Nueva categoría</Button>
          {configure}</div>}
      </>}
      {error && <Alert tone="danger">{error}</Alert>}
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

export function EnrollTeams({ org, competition, category, count, max, available, onSaved }: {
  org: string; competition: string; category: string; count: number; max: number;
  available: { id: string; name: string; logo_path: string | null }[]; onSaved: () => void;
}) {
  const [query, search] = useState("");
  const [selected, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = available.filter((t) => normalizeText(t.name).includes(normalizeText(query)));
  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("enroll_category_teams", {
        p_org: org, p_competition: competition, p_category: category, p_teams: selected,
      });
      if (result.error) return setError(friendlyError(result.error) ?? result.error.message);
      select([]);
      search("");
      onSaved();
    } finally { setBusy(false); }
  }
  return <div className="sk-stack">
    <span className="sk-help">{count} de {max} equipos inscritos</span>
    {count >= max ? <p>La categoría está llena.</p> : !available.length ? <p>No hay más equipos disponibles en esta liga.</p> : <>
      <input className="sk-input" type="search" aria-label="Buscar equipo de la liga" placeholder="Buscar equipo de la liga"
        value={query} onChange={(e) => search(e.target.value)} />
      <fieldset className="category-list" disabled={busy}><legend>Equipos disponibles</legend>
        {!matches.length && <p>Sin coincidencias.</p>}
        {matches.map((t) => <label key={t.id}><input type="checkbox" disabled={!selected.includes(t.id) && selected.length + count >= max}
          checked={selected.includes(t.id)} onChange={(e) => select(e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id))} />
          <Crest team={t} size="sm" />{t.name}</label>)}
      </fieldset>
      <Button disabled={busy || !selected.length} onClick={() => void enroll()}>Inscribir equipos ({selected.length})</Button>
    </>}
    {error && <Alert tone="danger">{error}</Alert>}
  </div>;
}
