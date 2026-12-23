import { useEffect, useState } from "react";
import { useBeforeUnload, useBlocker, useParams, useSearchParams } from "react-router";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Field } from "@silkka/ui";
import {
  isIfabRule, MAX_NOTES, MAX_NOTE_LENGTH, resolveRulebook, RULE_LIMITS, RULEBOOK_DEFAULTS, rulebookChanges, ruleText, sameRule,
  type Rulebook, type RuleModality,
} from "@silkka/shared";
import { BackLink } from "../components/BackLink.tsx";
import { ruleGroups, RulesList, type RowKey } from "../components/RulesList.tsx";
import { readAll } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { expiredOn } from "../lib/tournament-term.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./rules.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const modalities = { f11: "Fútbol 11", f7: "Fútbol 7", rapido: "Fútbol rápido" };

async function loadRules(orgId: string) {
  const [permissions, org, leagues, tournaments, letters] = await Promise.all([
    supabase.rpc("my_permissions", { p_org: orgId }).then(must),
    supabase.from("organizations").select("timezone").eq("id", orgId).single().then(must),
    readAll((a, b) => supabase.from("leagues").select("id,name,modality,settings,status")
      .eq("organization_id", orgId).order("status").order("name").order("id").range(a, b)),
    readAll((a, b) => supabase.from("competitions")
      .select("id,name,rules,status,finished_at,champion_team_id,ends_on,season:seasons!competitions_organization_id_season_id_fkey(league_id,name)")
      .eq("organization_id", orgId).order("created_at", { ascending: false }).order("id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_letters").select("competition_id")
      .eq("organization_id", orgId).is("category_id", null).order("id").range(a, b)),
  ]);
  const blocked = new Set(letters.map((l) => l.competition_id));
  return {
    orgId, leagues, canManage: permissions.includes("sports.manage"),
    tournaments: tournaments.map((t) => ({
      ...t, closed: t.status !== "active" || !!t.finished_at || !!t.champion_team_id || blocked.has(t.id) || expiredOn(t.ends_on, org.timezone),
    })),
  };
}

type Directory = Awaited<ReturnType<typeof loadRules>>;
type League = Directory["leagues"][number];
type Tournament = Directory["tournaments"][number];

export function Rules() {
  const { orgId = "" } = useParams();
  const [params] = useSearchParams();
  const state = useAsync(() => loadRules(orgId), [orgId]);
  const [saved, setSaved] = useState("");
  useEffect(() => setSaved(""), [params]);
  const data = state.data?.orgId === orgId ? state.data : undefined;
  const tournament = data?.tournaments.find((t) => t.id === params.get("torneo"));
  const leagueId = params.get("liga") || tournament?.season?.league_id;
  const league = leagueId ? data?.leagues.find((l) => l.id === leagueId) : data?.leagues[0];
  const scope = tournament?.id ?? league?.id ?? "";
  const invalid = params.has("torneo") && (!tournament || tournament.season?.league_id !== league?.id);

  return <div className="sk-container section sk-stack rules-page">
    <BackLink fallback={`/panel/${orgId}`} />
    <h1>Reglas</h1>
    {saved && saved === scope && <Alert>Reglas guardadas. Aplican a los partidos que empiecen desde ahora.</Alert>}
    {state.error ? <Alert tone="danger">{state.error}</Alert>
      : state.loading || !data ? <BrandLoader />
      : !data.leagues.length ? <EmptyState title="Todavía no hay ligas" />
      : !league || invalid ? <Alert tone="danger">No encontramos la liga o el torneo.</Alert>
      : <RuleSelection key={scope} data={data} league={league} tournament={tournament} clearNotice={() => setSaved("")}
          onSaved={() => { setSaved(scope); state.reload(); window.scrollTo(0, 0); }} />}
  </div>;
}

function RuleSelection({ data, league, tournament, onSaved, clearNotice }: {
  data: Directory; league: League; tournament?: Tournament; onSaved: () => void; clearNotice: () => void;
}) {
  const [, setParams] = useSearchParams();
  const { modality } = league;
  const tournaments = data.tournaments.filter((t) => t.season?.league_id === league.id);
  const base = tournament ? resolveRulebook(modality, league.settings).rules : RULEBOOK_DEFAULTS[modality];
  const initial = resolveRulebook(modality, league.settings, tournament?.rules).rules;
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canEdit = data.canManage && league.status === "active" && !tournament?.closed;
  const dirty = canEdit && !sameRule(initial, draft);
  const invalid = validationError(draft);
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (!busy && window.confirm("Hay cambios sin guardar. ¿Quieres descartarlos y salir?")) blocker.proceed();
    else blocker.reset();
  }, [blocker, busy]);

  useBeforeUnload((event) => {
    if (dirty) { event.preventDefault(); event.returnValue = true; }
  });

  function change(next: Rulebook) {
    clearNotice();
    setError("");
    setDraft(next);
  }

  async function save() {
    if (!dirty || busy || invalid) return;
    setBusy(true);
    try {
      await saveRules(league.id, tournament?.id ?? null, draft, base);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron guardar las reglas.");
      setBusy(false);
    }
  }

  return <>
    <div className="rules-scope">
      {data.leagues.length > 1 && <Field label="Liga" htmlFor="rules-league">
        <select id="rules-league" className="sk-select" disabled={busy} value={league.id}
          onChange={(e) => setParams({ liga: e.target.value }, { replace: true })}>
          {data.leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </Field>}
      <Field label="Aplican a" htmlFor="rules-scope">
        <select id="rules-scope" className="sk-select" disabled={busy} value={tournament?.id ?? ""}
          onChange={(e) => setParams(e.target.value ? { liga: league.id, torneo: e.target.value } : { liga: league.id }, { replace: true })}>
          <option value="">Liga completa · {league.name}</option>
          {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.season?.name}{t.closed && " · Solo lectura"}</option>)}
        </select>
      </Field>
    </div>
    <div className="rules-source sk-help">
      <span><strong>{modalities[modality]}</strong> · {modality === "f11" ? "Parte de las reglas oficiales que usa la FIFA"
        : "La FIFA no regula esta modalidad; estos valores son una sugerencia que puedes cambiar"}</span>
      <a href="https://www.theifab.com/laws/" target="_blank" rel="noreferrer">Reglas de la IFAB</a>
    </div>
    <RulesEditor rules={draft} base={base} modality={modality} tournament={!!tournament} canEdit={canEdit}
      onChange={change} busy={busy} />
    {dirty && <div className="rules-actions">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="sk-row">
        <Button variant="ghost" disabled={busy} onClick={() => change(initial)}>Descartar</Button>
        <Button aria-busy={busy} disabled={!!invalid} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar cambios"}</Button>
      </div>
      {invalid && <span role="alert" className="sk-error">{invalid}</span>}
    </div>}
  </>;
}

function validationError(rules: Rulebook) {
  if (rules.min_players > rules.players) return "El mínimo para jugar supera a los jugadores en cancha.";
  if (rules.notes.some((s) => [...s.trim()].length < 3)) return "Escribe al menos 3 caracteres en cada regla propia.";
  if (rules.play_minutes % 2) return "Elige dos tiempos de igual duración.";
}

export async function saveRules(leagueId: string, tournamentId: string | null, rules: Rulebook, base: Rulebook) {
  const values = { ...rules, notes: rules.notes.map((s) => s.trim()) };
  const { error } = await supabase.rpc("save_rulebook", {
    p_league: leagueId, p_competition: tournamentId, p_rules: rulebookChanges(values, base, tournamentId ? "competition" : "league"),
  });
  if (error) throw new Error(friendlyError(error) ?? error.message);
}

type EditableKey = RowKey | "notes";
type EditorProps = {
  rules: Rulebook; base: Rulebook; modality: RuleModality; tournament: boolean;
  canEdit: boolean; busy: boolean; onChange: (rules: Rulebook) => void;
};

// La cantidad y «Sin límite» son una sola elección, incluso al volver a la base.
function resetRule(rules: Rulebook, base: Rulebook, key: EditableKey): Rulebook {
  const next = { ...rules, [key]: base[key] };
  if (key === "substitutions") next.unlimited_substitutions = base.unlimited_substitutions;
  return next;
}

export function RulesEditor({ rules, base, modality, tournament, canEdit, busy, onChange }: EditorProps) {
  if (!canEdit) return <Card><Badge>Solo lectura</Badge><RulesList rules={rules} /></Card>;

  function reset(key: EditableKey) {
    if (sameRule(rules[key], base[key]) && (key !== "substitutions" || rules.unlimited_substitutions === base.unlimited_substitutions)) return null;
    return <div className="rule-reset">
      <Badge tone="info">Cambiada</Badge>
      <Button variant="secondary" onClick={() => {
        onChange(resetRule(rules, base, key));
        const target = key === "notes" ? (base.notes.length ? "rule-note-0" : "rule-add") : `rule-${key}`;
        requestAnimationFrame(() => document.getElementById(target)?.focus());
      }}>
        {tournament ? "Usar la de la liga" : isIfabRule(modality, key) ? "Usar regla FIFA" : "Usar sugerencia"}
      </Button>
    </div>;
  }

  function updateNotes(notes: string[], focus: number) {
    onChange({ ...rules, notes });
    requestAnimationFrame(() => (document.getElementById(`rule-note-${focus}`) ?? document.getElementById("rule-add"))?.focus());
  }

  return <fieldset className="sk-stack rules-fields" disabled={busy}>
    <legend className="sk-visually-hidden">Reglas de juego</legend>
    {ruleGroups.map(({ title, rows }) => <Card key={title} title={title}>
      {rows.map(([key, label]) => <div className="rule-row" role="group" aria-labelledby={`rule-${key}-label`} key={key}>
        <label id={`rule-${key}-label`} htmlFor={`rule-${key}`}>{label}</label>
        <RuleControl name={key} label={label} rules={rules} base={base} onChange={onChange} />
        {reset(key)}
      </div>)}
    </Card>)}
    <Card title="Reglas propias" className="rule-notes">
      {rules.notes.map((note, i) => <div className="rule-note" key={i}>
        <label className="sk-visually-hidden" htmlFor={`rule-note-${i}`}>Regla propia {i + 1}</label>
        <textarea className="sk-textarea" rows={2} id={`rule-note-${i}`} value={note} maxLength={MAX_NOTE_LENGTH} minLength={3}
          placeholder="Escribe la regla" onChange={(e) => {
            const text = e.target.value.replace(/[\r\n\t]/g, " ");
            onChange({ ...rules, notes: rules.notes.map((s, index) => i === index ? text : s) });
          }} />
        <Button variant="ghost" aria-label={`Quitar regla propia ${i + 1}`}
          onClick={() => updateNotes(rules.notes.filter((_, index) => i !== index), i)}><Trash2 size={17} aria-hidden /></Button>
      </div>)}
      <Button id="rule-add" variant="ghost" disabled={rules.notes.length >= MAX_NOTES}
        onClick={() => updateNotes([...rules.notes, ""], rules.notes.length)}><Plus size={16} aria-hidden />Agregar regla</Button>
      {tournament && reset("notes")}
    </Card>
  </fieldset>;
}

function RuleControl({ name, label, rules, base, onChange }: Pick<EditorProps, "rules" | "base" | "onChange"> & { name: RowKey; label: string }) {
  const id = `rule-${name}`;
  if (name === "offside" || name === "return_substitutions") {
    return <button id={id} type="button" role="switch" className="rule-switch" aria-checked={rules[name]}
      onClick={() => onChange({ ...rules, [name]: !rules[name] })}>{rules[name] ? "Sí" : "No"}<span /></button>;
  }
  const [min, max] = RULE_LIMITS[name];
  const factor = name === "play_minutes" ? 2 : 1;
  const value = rules[name] / factor;
  const options = Array.from({ length: (max - min) / factor + 1 }, (_, i) => min / factor + i);
  if (name === "substitutions") {
    return <select className="sk-select rule-changes" id={id} value={rules.unlimited_substitutions ? "all" : value}
      onChange={(e) => onChange({ ...rules, unlimited_substitutions: e.target.value === "all",
        substitutions: e.target.value === "all" ? base.substitutions : Number(e.target.value) })}>
      <option value="all">Sin límite</option>
      {options.map((n) => <option key={n} value={n}>{n || "Sin cambios"}</option>)}
    </select>;
  }

  function display(n: number) {
    if (name === "play_minutes") return `${n} min por tiempo`;
    if (name === "ball_size") return `Núm. ${n}`;
    if (name === "yellow_cards_for_suspension") return n ? `Cada ${n}` : "No se acumulan";
    if (!n && name === "restart_seconds") return "Sin cuenta";
    if (!n || name.endsWith("_matches")) return ruleText({ ...rules, [name]: n }, name);
    if (name.endsWith("_minutes")) return `${n} min`;
    if (name.endsWith("_seconds")) return `${n} s`;
    return String(n);
  }
  const set = (n: number) => onChange({ ...rules, [name]: n * factor });
  return <div className="rule-step">
    <Button variant="ghost" aria-label={`Disminuir ${label}`} disabled={value <= min / factor}
      onClick={() => set(Math.ceil(value) - 1)}><Minus size={16} aria-hidden /></Button>
    <select className="sk-select" id={id} value={value} onChange={(e) => set(Number(e.target.value))}>
      {!options.includes(value) && <option disabled value={value}>{display(value)}</option>}
      {options.map((n) => <option key={n} value={n}>{display(n)}</option>)}
    </select>
    <Button variant="ghost" aria-label={`Aumentar ${label}`} disabled={value >= max / factor}
      onClick={() => set(Math.floor(value) + 1)}><Plus size={16} aria-hidden /></Button>
  </div>;
}
