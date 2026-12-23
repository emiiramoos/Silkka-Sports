import { BackLink } from "../components/BackLink.tsx";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Button, Card, EmptyState, Field } from "@silkka/ui";
import { normalizeText } from "@silkka/shared";
import type { Database } from "@silkka/types";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./players.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";

type Sanction = Database["public"]["Functions"]["org_sanctions"]["Returns"][number];
type Rule = Database["public"]["Functions"]["discipline_rules"]["Returns"][number];
interface Player { id: string; name: string; team: string; number: number | null }

const SOURCE: Record<Sanction["source"], { label: string; tone: "danger" | "warning" | undefined }> = {
  red_card: { label: "Roja", tone: "danger" },
  double_yellow: { label: "Doble amarilla", tone: "warning" },
  yellow_accumulation: { label: "Acumulación", tone: "warning" },
  manual: { label: "Manual", tone: undefined },
};

async function load(orgId: string, history: boolean) {
  if (preview) {
    const { demoSanctions } = await import("../preview/sanctions.ts");
    return { ...structuredClone(demoSanctions), canEdit: true };
  }
  const permissions = must(await supabase.rpc("my_permissions", { p_org: orgId }));
  const canEdit = permissions.includes("results.manage");
  const [sanctions, rules, players] = await Promise.all([
    supabase.rpc("org_sanctions", { p_org: orgId, p_include_finished: history }).then(must),
    supabase.rpc("discipline_rules", { p_org: orgId }).then(must),
    canEdit ? supabase.from("players").select("id, first_name, last_name, jersey_number, team:teams!players_organization_id_team_id_fkey(name)")
      .eq("organization_id", orgId).eq("status", "active").order("last_name").limit(5000).then(must) : Promise.resolve([]),
  ]);
  return {
    canEdit, sanctions, rules,
    players: players.map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, team: p.team?.name ?? "Sin equipo", number: p.jersey_number })),
  };
}

export function OrganizerSanctions() {
  const { orgId = "" } = useParams();
  const [history, setHistory] = useState(false);
  const state = useAsync(() => load(orgId, history), [orgId, history]);
  const [local, setLocal] = useState<Sanction[] | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sanctions = local ?? state.data?.sanctions ?? [];
  const canEdit = state.data?.canEdit ?? false;

  async function run(action: () => Promise<void>, ok: string, demo?: () => void) {
    setBusy(true);
    setMessage(null);
    try {
      if (preview) demo?.();
      else { await action(); setLocal(null); state.reload(); }
      setMessage({ tone: "ok", text: ok });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }
  const call = async (result: PromiseLike<{ error: { code?: string; message: string; hint?: string } | null }>) => {
    const { error } = await result;
    if (error) throw new Error(friendlyError(error) ?? error.message);
  };

  const active = sanctions.filter((row) => !row.cancelled_at && row.remaining > 0);
  const finished = sanctions.filter((row) => row.cancelled_at || row.remaining <= 0);

  return (
    <div className="sk-container section sk-stack players-page">
      <BackLink fallback={`/panel/${orgId}`} />
      <div>
        <div className="sk-row">
          <h1 style={{ margin: 0 }}>Sanciones</h1>
          {!preview && <Link className="sk-btn sk-btn--ghost" to={`/panel/${orgId}/reglas`}>Reglas</Link>}
        </div>
        <p className="sk-muted" style={{ margin: 0 }}>
          Se generan solas al aprobar cada acta: roja, doble amarilla y acumulación de amarillas. El árbitro ve al jugador como suspendido al escanearlo.
        </p>
      </div>
      {preview && <Alert tone="warning">Vista previa: los cambios solo se ven en pantalla.</Alert>}
      {message && <div className={message.tone === "ok" ? "sk-alert import-ok" : "sk-alert sk-alert--danger"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</div>}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : !state.data ? <BrandLoader /> : <>
        <Card title={`Suspendidos ahora (${active.length})`}>
          {active.length === 0 ? <EmptyState icon={<ShieldCheck size={28} aria-hidden />} title="Nadie suspendido">Cuando un acta aprobada traiga rojas o amarillas acumuladas, aparecerán aquí.</EmptyState>
            : <ul className="plain-list sanction-list">
              {active.map((row) => <SanctionItem key={row.id} row={row} canEdit={canEdit} busy={busy} onCancel={() => void run(
                () => call(supabase.rpc("cancel_sanction", { p_sanction: row.id })),
                `Sanción anulada para ${row.player_name}.`,
                () => setLocal(sanctions.map((item) => item.id === row.id ? { ...item, cancelled_at: new Date().toISOString() } : item)),
              )} />)}
            </ul>}
          <label className="sk-row" style={{ gap: ".4rem", marginTop: "var(--sk-space-3)" }}>
            <input type="checkbox" checked={history} onChange={(e) => { setLocal(null); setHistory(e.target.checked); }} /> Ver también cumplidas y anuladas
          </label>
          {history && finished.length > 0 && <ul className="plain-list sanction-list is-history">
            {finished.map((row) => <SanctionItem key={row.id} row={row} canEdit={false} busy />)}
          </ul>}
        </Card>
        {canEdit && <ManualSanction players={state.data.players} busy={busy} onSubmit={(player, matches, reason) => void run(
          () => call(supabase.rpc("add_sanction", { p_org: orgId, p_player: player.id, p_matches: matches, p_reason: reason })),
          `${player.name} quedó suspendido ${matches} partido${matches === 1 ? "" : "s"}.`,
          () => setLocal([{
            id: `demo-${Date.now()}`, player_id: player.id, player_name: player.name, sport_name: null, jersey_number: player.number,
            team_name: player.team, reason, source: "manual", matches_suspended: matches, served: 0, remaining: matches,
            match_label: null, created_at: new Date().toISOString(), cancelled_at: null,
          }, ...sanctions]),
        )} />}
        <Card title="Reglas de tarjetas">
          {state.data.rules.length === 0 ? <p className="sk-muted">Arma una liga para configurar sus reglas.</p>
            : <div className="sk-stack">{state.data.rules.map((rule) => <RuleForm key={rule.competition_id} rule={rule} canEdit={canEdit} busy={busy}
              onSave={(red, double, every, yellow) => void run(
                () => call(supabase.rpc("set_discipline_rules", { p_competition: rule.competition_id, p_red: red, p_double: double, p_every: every, p_yellow: yellow })),
                `Reglas guardadas para ${rule.competition_name}. Aplican a las actas que se aprueben desde ahora.`,
              )} />)}</div>}
        </Card>
      </>}
    </div>
  );
}

function SanctionItem({ row, canEdit, busy, onCancel }: { row: Sanction; canEdit: boolean; busy: boolean; onCancel?: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const source = SOURCE[row.source];
  return <li className="sanction-item">
    <div className="sanction-item__main">
      <strong>{row.jersey_number != null && `${row.jersey_number} · `}{row.player_name}{row.sport_name && <em className="sk-muted"> «{row.sport_name}»</em>}</strong>
      <span className="sk-muted">{row.team_name ?? "Sin equipo"}</span>
      <span><Badge tone={source.tone}>{source.label}</Badge> {row.reason}{row.match_label && <span className="sk-muted"> · {row.match_label}</span>}</span>
    </div>
    <div className="sanction-item__side">
      {row.cancelled_at ? <Badge>Anulada</Badge>
        : row.remaining > 0 ? <strong className="sanction-remaining">Falta{row.remaining === 1 ? "" : "n"} {row.remaining} de {row.matches_suspended}</strong>
        : <Badge tone="success">Cumplida</Badge>}
      {canEdit && onCancel && (confirm
        ? <span className="sk-row"><Button variant="danger" disabled={busy} onClick={onCancel}>Sí, anular</Button><Button variant="ghost" onClick={() => setConfirm(false)}>No</Button></span>
        : <Button variant="ghost" disabled={busy} onClick={() => setConfirm(true)} aria-label={`Anular sanción de ${row.player_name}`}>Anular</Button>)}
    </div>
  </li>;
}

function ManualSanction({ players, busy, onSubmit }: { players: Player[]; busy: boolean; onSubmit: (player: Player, matches: number, reason: string) => void }) {
  const [search, setSearch] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [matches, setMatches] = useState("1");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const query = normalizeText(search);
  const options = query ? players.filter((p) => normalizeText(`${p.name} ${p.team}`).includes(query) || String(p.number) === search.trim()).slice(0, 50) : [];
  const player = players.find((p) => p.id === playerId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(matches);
    if (!player) return setError("Busca y elige al jugador.");
    if (!Number.isInteger(count) || count < 1 || count > 50) return setError("La suspensión debe ser de 1 a 50 partidos.");
    if (reason.trim().length < 3) return setError("Escribe el motivo.");
    setError("");
    onSubmit(player, count, reason.trim());
    setSearch(""); setPlayerId(""); setMatches("1"); setReason("");
  }

  return <Card title="Sancionar manualmente">
    <form className="add-player" onSubmit={submit}>
      <Field label="Buscar jugador" htmlFor="sanction-search" help={player ? `Elegido: ${player.name} · ${player.team}` : "Nombre, equipo o número"}>
        <input id="sanction-search" type="search" className="sk-input" value={search} onChange={(e) => { setSearch(e.target.value); setPlayerId(""); }} />
      </Field>
      {options.length > 0 && !player && <Field label="Jugador" htmlFor="sanction-player">
        <select id="sanction-player" className="sk-select" value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
          <option value="">Elige…</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.number != null ? `${p.number} · ` : ""}{p.name} · {p.team}</option>)}
        </select>
      </Field>}
      <Field label="Partidos de suspensión" htmlFor="sanction-matches">
        <input id="sanction-matches" className="sk-input" inputMode="numeric" value={matches} onChange={(e) => setMatches(e.target.value)} />
      </Field>
      <Field label="Motivo" htmlFor="sanction-reason">
        <input id="sanction-reason" className="sk-input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. conducta antideportiva" />
      </Field>
      <div className="add-player__submit"><Button type="submit" disabled={busy}>Suspender</Button></div>
    </form>
    {error && <p className="sk-error" role="alert">{error}</p>}
  </Card>;
}

function RuleForm({ rule, canEdit, busy, onSave }: {
  rule: Rule; canEdit: boolean; busy: boolean; onSave: (red: number, double: number, every: number, yellow: number) => void;
}) {
  const [values, setValues] = useState({
    red: String(rule.red_card_matches), double: String(rule.double_yellow_matches),
    every: String(rule.yellow_cards_for_suspension), yellow: String(rule.yellow_suspension_matches),
  });
  const parsed = Object.values(values).map(Number);
  const valid = parsed.every((n) => Number.isInteger(n) && n >= 0 && n <= 20);
  const id = (key: string) => `rule-${rule.competition_id}-${key}`;
  const input = (key: keyof typeof values, label: string, help?: string) => <Field label={label} htmlFor={id(key)} help={help}>
    <input id={id(key)} className="sk-input" inputMode="numeric" value={values[key]} disabled={!canEdit}
      onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
  </Field>;
  return <form className="rule-form" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(parsed[0]!, parsed[1]!, parsed[2]!, parsed[3]!); }}>
    <h3 style={{ margin: 0 }}>{rule.competition_name} <span className="sk-muted">· {rule.league_name}</span></h3>
    <div className="add-player">
      {input("red", "Roja directa: partidos")}
      {input("double", "Doble amarilla: partidos")}
      {input("every", "Amarillas para suspensión", "0 = sin acumulación")}
      {input("yellow", "Partidos por acumulación")}
    </div>
    {canEdit && <div><Button type="submit" variant="ghost" disabled={busy || !valid}>Guardar reglas</Button></div>}
    {!valid && <p className="sk-error">Usa números de 0 a 20.</p>}
  </form>;
}
