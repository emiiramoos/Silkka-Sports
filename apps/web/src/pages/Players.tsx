import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Button, Card, EmptyState, Field, Skeleton } from "@silkka/ui";
import {
  IMPORT_FIELD_LABELS, IMPORT_MAX_ROWS, SpreadsheetError, normalizeText, parseJersey, parsePlayerRows, readSpreadsheet, reviewConflicts,
} from "@silkka/shared";
import type { ImportField, ImportResult, PlayerPosition } from "@silkka/shared";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./players.css";

const preview = import.meta.env.VITE_PREVIEW === "1";

interface Team { id: string; name: string; league: string }
interface RosterPlayer {
  id: string; team_id: string | null; first_name: string; last_name: string; sport_name: string | null;
  jersey_number: number | null; position: string | null;
}

async function loadRoster(orgId: string): Promise<{ teams: Team[]; players: RosterPlayer[] }> {
  if (preview) {
    const { demoRoster } = await import("../preview/players.ts");
    return structuredClone(demoRoster);
  }
  if (!must(await supabase.rpc("can_edit_teams", { p_org: orgId }))) {
    throw new Error("No tienes permiso para gestionar jugadores en esta organización, o la suscripción está en solo lectura.");
  }
  const teams = must(await supabase.from("teams").select("id, name, league:leagues!teams_organization_id_league_id_fkey(name)")
    .eq("organization_id", orgId).eq("status", "active").order("name"));
  const players: RosterPlayer[] = [];
  for (let start = 0; ; start += 1000) {
    const page = must(await supabase.from("players").select("id, team_id, first_name, last_name, sport_name, jersey_number, position")
      .eq("organization_id", orgId).eq("status", "active").order("id").range(start, start + 999));
    players.push(...page);
    if (page.length < 1000) break;
  }
  return { teams: teams.map((team) => ({ id: team.id, name: team.name, league: team.league?.name ?? "" })), players };
}

interface Draft {
  key: number; row: number; include: boolean;
  first_name: string; last_name: string; sport_name: string; jersey: string; team_id: string; teamText: string;
  birthdate: string | null; position: PlayerPosition | null; email: string; phone: string;
  split: boolean; warnings: string[];
}

interface ImportRow {
  first_name: string; last_name: string; sport_name: string | null; jersey_number: number | null; team_id: string;
  birthdate?: string | null; position?: string | null; email?: string | null; phone?: string | null;
}

const columnLetter = (index: number) => {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label;
};
const POSITION_LABEL: Record<string, string> = { POR: "Portero", DEF: "Defensa", MED: "Medio", DEL: "Delantero" };

function matchTeam(teams: Team[], text: string): string {
  const wanted = normalizeText(text);
  if (!wanted) return "";
  return (teams.find((team) => normalizeText(team.name) === wanted)
    ?? teams.find((team) => normalizeText(team.name).includes(wanted) || wanted.includes(normalizeText(team.name))))?.id ?? "";
}

async function importRows(orgId: string, rows: ImportRow[]): Promise<{ inserted: number; skipped: number }> {
  if (preview) return { inserted: rows.length, skipped: 0 };
  const { data, error } = await supabase.rpc("import_players", { p_org: orgId, p_rows: rows as never });
  if (error) throw new Error(friendlyError(error) ?? error.message);
  return data as { inserted: number; skipped: number };
}

function downloadTemplate(teams: Team[]) {
  const team = teams[0]?.name ?? "Mi equipo";
  const csv = "﻿Número,Nombre,Apellidos,Apodo,Fecha de nacimiento,Posición,Equipo\r\n"
    + `10,Juan Carlos,Ejemplo Ficticio,El Chapo,03/04/1998,Delantero,"${team.replace(/"/g, '""')}"\r\n`
    + `1,Mateo,Muestra Ficticia,,15/08/2001,Portero,"${team.replace(/"/g, '""')}"\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "plantilla-jugadores-silkka.csv" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OrganizerPlayers() {
  const { orgId = "" } = useParams();
  const state = useAsync(() => loadRoster(orgId), [orgId]);
  const [added, setAdded] = useState<RosterPlayer[]>([]);
  const teams = state.data?.teams ?? [];
  const players = useMemo(() => [...(state.data?.players ?? []), ...added], [state.data, added]);

  function saved(rows: ImportRow[]) {
    if (preview) {
      setAdded((current) => [...current, ...rows.map((row, index) => ({
        id: `demo-${Date.now()}-${index}`, team_id: row.team_id, first_name: row.first_name, last_name: row.last_name,
        sport_name: row.sport_name, jersey_number: row.jersey_number, position: row.position ?? null,
      }))]);
    } else state.reload();
  }

  return (
    <div className="sk-container section sk-stack players-page">
      <Link to={`/panel/${orgId}`}>← Volver al panel</Link>
      <div>
        <h1 style={{ margin: 0 }}>Jugadores</h1>
        <p className="sk-muted" style={{ margin: 0 }}>Sube tu lista de Excel o CSV, o agrega jugadores uno por uno.</p>
      </div>
      {preview && <Alert tone="warning">Vista previa: puedes probar la importación con tu archivo, pero nada se guarda.</Alert>}
      {state.error ? <Alert tone="danger">{state.error}</Alert>
        : !state.data ? <Skeleton lines={6} />
        : teams.length === 0 ? <EmptyState title="Primero crea equipos">Arma tu liga y registra los equipos; después podrás importar a sus jugadores.</EmptyState>
        : <>
          <PlayerImport orgId={orgId} teams={teams} existing={players} onSaved={saved} />
          <AddPlayer orgId={orgId} teams={teams} existing={players} onSaved={saved} />
          <RosterList teams={teams} players={players} />
        </>}
    </div>
  );
}

function PlayerImport({ orgId, teams, existing, onSaved }: {
  orgId: string; teams: Team[]; existing: RosterPlayer[]; onSaved: (rows: ImportRow[]) => void;
}) {
  const [defaultTeam, setDefaultTeam] = useState(teams.length === 1 ? teams[0]!.id : "");
  const [file, setFile] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function choose(input: HTMLInputElement) {
    const picked = input.files?.[0];
    input.value = "";
    if (!picked) return;
    setMessage(null);
    setReading(true);
    try {
      const rows = await readSpreadsheet(picked.name, new Uint8Array(await picked.arrayBuffer()));
      const parsed = parsePlayerRows(rows);
      if (!parsed.players.length) throw new SpreadsheetError("No encontramos jugadores en el archivo. Revisa que tenga una columna de nombres.");
      setFile(picked.name);
      setResult(parsed);
      setDrafts(parsed.players.map((player, key) => ({
        key, row: player.row, include: true, first_name: player.first_name, last_name: player.last_name,
        sport_name: player.sport_name, jersey: player.jersey_number == null ? "" : String(player.jersey_number),
        team_id: player.team ? matchTeam(teams, player.team) : defaultTeam, teamText: player.team,
        birthdate: player.birthdate, position: player.position, email: player.email, phone: player.phone,
        split: player.split, warnings: player.warnings,
      })));
      setProblemsOnly(false);
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof SpreadsheetError ? error.message : "No pudimos leer el archivo. Guárdalo como .xlsx o .csv e inténtalo de nuevo." });
    } finally {
      setReading(false);
    }
  }

  function setAllTeams(team: string) {
    setDefaultTeam(team);
    setDrafts((current) => current.map((draft) => draft.teamText && matchTeam(teams, draft.teamText) ? draft : { ...draft, team_id: team }));
  }
  const update = (key: number, change: Partial<Draft>) =>
    setDrafts((current) => current.map((draft) => draft.key === key ? { ...draft, ...change } : draft));

  const review = useMemo(() => {
    const included = drafts.filter((draft) => draft.include);
    const conflicts = reviewConflicts(included.map((draft) => ({
      team_id: draft.team_id || null, first_name: draft.first_name.trim(), last_name: draft.last_name.trim(),
      jersey_number: parseJersey(draft.jersey) ?? null,
    })), existing);
    const byKey = new Map<number, { errors: string[]; exists: boolean }>();
    included.forEach((draft, index) => {
      const errors: string[] = [];
      if (!draft.first_name.trim()) errors.push("Falta el nombre");
      if (!draft.last_name.trim()) errors.push("Falta el apellido");
      if (draft.first_name.trim().length > 80 || draft.last_name.trim().length > 80) errors.push("Nombre o apellido demasiado largo");
      if (draft.sport_name.trim().length > 40) errors.push("El apodo admite 40 caracteres");
      if (parseJersey(draft.jersey) === undefined) errors.push("Número inválido (0 a 99)");
      if (!draft.team_id) errors.push(draft.teamText ? `No encontramos el equipo "${draft.teamText}"` : "Elige el equipo");
      const conflict = conflicts[index]!;
      byKey.set(draft.key, { errors: [...errors, ...conflict.errors], exists: conflict.exists });
    });
    return byKey;
  }, [drafts, existing]);

  const included = drafts.filter((draft) => draft.include);
  const withErrors = included.filter((draft) => review.get(draft.key)!.errors.length);
  const existingRows = included.filter((draft) => review.get(draft.key)!.exists && !review.get(draft.key)!.errors.length);
  const ready = included.filter((draft) => !review.get(draft.key)!.errors.length && !review.get(draft.key)!.exists);
  const visible = problemsOnly ? drafts.filter((draft) => draft.include && (review.get(draft.key)!.errors.length || draft.warnings.length)) : drafts;

  async function submit() {
    setBusy(true);
    setMessage(null);
    const rows: ImportRow[] = ready.map((draft) => ({
      first_name: draft.first_name.trim(), last_name: draft.last_name.trim(), sport_name: draft.sport_name.trim() || null,
      jersey_number: parseJersey(draft.jersey) ?? null, team_id: draft.team_id, birthdate: draft.birthdate,
      position: draft.position, email: draft.email || null, phone: draft.phone || null,
    }));
    try {
      const saved = await importRows(orgId, rows);
      onSaved(rows);
      const skipped = saved.skipped + existingRows.length;
      setMessage({ tone: "ok", text: `Listo: se agregaron ${saved.inserted} jugador${saved.inserted === 1 ? "" : "es"}.`
        + (skipped ? ` ${skipped} ya estaba${skipped === 1 ? "" : "n"} registrado${skipped === 1 ? "" : "s"} y se omitió${skipped === 1 ? "" : "eron"}.` : "") });
      setResult(null);
      setDrafts([]);
      setFile("");
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  const detected = result ? (Object.entries(result.columns) as [ImportField, number][]).sort((a, b) => a[1] - b[1]) : [];

  return (
    <Card title="Importar desde Excel o CSV">
      <div className="sk-stack">
        <p style={{ margin: 0 }}>
          Detectamos solos el <strong>número</strong>, <strong>nombre</strong>, <strong>apellidos</strong> y el <strong>apodo</strong>,
          aunque el nombre venga completo en una sola columna o el apodo entre comillas (Juan "El Chapo" Pérez).
        </p>
        <div className="import-controls">
          <Field label="Equipo de los jugadores" htmlFor="import-team" help="Si tu archivo tiene una columna «Equipo», la usamos fila por fila.">
            <select id="import-team" className="sk-select" value={defaultTeam} onChange={(e) => setAllTeams(e.target.value)}>
              <option value="">Elige un equipo…</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}{team.league ? ` · ${team.league}` : ""}</option>)}
            </select>
          </Field>
          <div className="sk-row">
            <label className={`sk-btn sk-btn--primary import-file${reading || busy ? " is-disabled" : ""}`}>
              {reading ? "Leyendo archivo…" : file ? "Elegir otro archivo" : "Subir Excel o CSV"}
              <input type="file" accept=".xlsx,.csv,.txt,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={reading || busy} onChange={(e) => void choose(e.currentTarget)} aria-label="Subir lista de jugadores (Excel o CSV)" />
            </label>
            <Button type="button" variant="ghost" onClick={() => downloadTemplate(teams)}>Descargar plantilla</Button>
          </div>
        </div>
        {message && <div className={message.tone === "ok" ? "sk-alert import-ok" : "sk-alert sk-alert--danger"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</div>}

        {result && <>
          <div className="import-detected" aria-label="Columnas detectadas">
            <strong>{file}</strong> · {drafts.length} fila{drafts.length === 1 ? "" : "s"} con jugadores
            {result.headerRow ? ` · encabezados en la fila ${result.headerRow}` : " · sin encabezados (columnas adivinadas por su contenido)"}
            <ul className="plain-list import-chips">
              {detected.map(([field, index]) => <li key={field}>
                <Badge tone="success">{IMPORT_FIELD_LABELS[field]}</Badge> columna {columnLetter(index)}
                {result.headers[index] ? ` «${result.headers[index]}»` : ""}
              </li>)}
            </ul>
          </div>
          <div className="import-summary" role="status">
            <span><strong>{ready.length}</strong> listos</span>
            {existingRows.length > 0 && <span><strong>{existingRows.length}</strong> ya registrados (se omiten)</span>}
            {withErrors.length > 0 && <span className="is-error"><strong>{withErrors.length}</strong> con error</span>}
            {drafts.length - included.length > 0 && <span><strong>{drafts.length - included.length}</strong> excluidos</span>}
            <label className="sk-row" style={{ gap: ".4rem" }}>
              <input type="checkbox" checked={problemsOnly} onChange={(e) => setProblemsOnly(e.target.checked)} /> Ver solo filas con avisos
            </label>
          </div>
          {included.length > IMPORT_MAX_ROWS && <Alert tone="danger">Puedes importar hasta {IMPORT_MAX_ROWS} jugadores por archivo. Divide la lista.</Alert>}
          <ol className="plain-list import-rows">
            {visible.map((draft) => {
              const status = review.get(draft.key);
              const errors = status?.errors ?? [];
              const id = (field: string) => `import-${draft.key}-${field}`;
              return <li key={draft.key} className={`import-row${!draft.include ? " is-excluded" : errors.length ? " is-error" : status?.exists ? " is-existing" : ""}`}>
                <div className="import-row__head">
                  <label className="sk-row" style={{ gap: ".4rem" }}>
                    <input type="checkbox" checked={draft.include} onChange={(e) => update(draft.key, { include: e.target.checked })}
                      aria-label={`Incluir fila ${draft.row}`} />
                    <strong>Fila {draft.row}</strong>
                  </label>
                  {!draft.include ? <Badge>Excluida</Badge> : errors.length ? <Badge tone="danger">Revisar</Badge>
                    : status?.exists ? <Badge>Ya registrado</Badge> : <Badge tone="success">Listo</Badge>}
                </div>
                <div className="import-row__fields">
                  <Field label="Número" htmlFor={id("n")}>
                    <input id={id("n")} className="sk-input" inputMode="numeric" value={draft.jersey} disabled={!draft.include}
                      aria-label={`Número, fila ${draft.row}`} onChange={(e) => update(draft.key, { jersey: e.target.value })} />
                  </Field>
                  <Field label="Nombre" htmlFor={id("f")}>
                    <input id={id("f")} className="sk-input" value={draft.first_name} disabled={!draft.include} maxLength={80}
                      aria-label={`Nombre, fila ${draft.row}`} onChange={(e) => update(draft.key, { first_name: e.target.value })} />
                  </Field>
                  <Field label="Apellidos" htmlFor={id("l")}>
                    <input id={id("l")} className="sk-input" value={draft.last_name} disabled={!draft.include} maxLength={80}
                      aria-label={`Apellidos, fila ${draft.row}`} onChange={(e) => update(draft.key, { last_name: e.target.value })} />
                  </Field>
                  <Field label="Apodo" htmlFor={id("a")}>
                    <input id={id("a")} className="sk-input" value={draft.sport_name} disabled={!draft.include} maxLength={40}
                      aria-label={`Apodo, fila ${draft.row}`} onChange={(e) => update(draft.key, { sport_name: e.target.value })} />
                  </Field>
                  <Field label="Equipo" htmlFor={id("t")}>
                    <select id={id("t")} className="sk-select" value={draft.team_id} disabled={!draft.include}
                      aria-label={`Equipo, fila ${draft.row}`} onChange={(e) => update(draft.key, { team_id: e.target.value })}>
                      <option value="">Elige…</option>
                      {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                    </select>
                  </Field>
                </div>
                {(draft.birthdate || draft.position || draft.email || draft.phone) && <p className="sk-help import-extra">
                  {[draft.position && POSITION_LABEL[draft.position], draft.birthdate && `Nació ${draft.birthdate.split("-").reverse().join("/")}`,
                    draft.email, draft.phone].filter(Boolean).join(" · ")}
                </p>}
                {draft.include && draft.split && !errors.length && <p className="sk-help">Separamos el nombre automáticamente; corrígelo si hace falta.</p>}
                {draft.include && errors.map((error) => <p key={error} className="sk-error">{error}</p>)}
                {draft.include && draft.warnings.map((warning) => <p key={warning} className="sk-help import-warning">{warning}</p>)}
              </li>;
            })}
          </ol>
          {withErrors.length > 0 && <p className="sk-error" style={{ margin: 0 }}>Corrige o desmarca las filas con error para continuar.</p>}
          <div className="import-actions">
            <Button disabled={busy || !ready.length || withErrors.length > 0 || included.length > IMPORT_MAX_ROWS} onClick={() => void submit()}>
              {busy ? "Importando…" : `Importar ${ready.length} jugador${ready.length === 1 ? "" : "es"}`}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setResult(null); setDrafts([]); setFile(""); }}>Cancelar</Button>
          </div>
        </>}
      </div>
    </Card>
  );
}

function AddPlayer({ orgId, teams, existing, onSaved }: {
  orgId: string; teams: Team[]; existing: RosterPlayer[]; onSaved: (rows: ImportRow[]) => void;
}) {
  const empty = { first_name: "", last_name: "", sport_name: "", jersey: "", team_id: teams.length === 1 ? teams[0]!.id : "" };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const jersey = parseJersey(form.jersey);
    const conflict = reviewConflicts([{ team_id: form.team_id, first_name: form.first_name.trim(), last_name: form.last_name.trim(), jersey_number: jersey ?? null }], existing)[0]!;
    const problem = !form.first_name.trim() || !form.last_name.trim() ? "Escribe nombre y apellidos."
      : jersey === undefined ? "El número debe estar entre 0 y 99."
      : !form.team_id ? "Elige el equipo."
      : conflict.exists ? "Ese jugador ya está registrado en el equipo."
      : conflict.errors[0];
    if (problem) { setMessage({ tone: "danger", text: problem }); return; }
    setBusy(true);
    setMessage(null);
    const row: ImportRow = { first_name: form.first_name.trim(), last_name: form.last_name.trim(), sport_name: form.sport_name.trim() || null, jersey_number: jersey ?? null, team_id: form.team_id };
    try {
      await importRows(orgId, [row]);
      onSaved([row]);
      setMessage({ tone: "ok", text: `${row.first_name} ${row.last_name} quedó registrado.` });
      setForm({ ...empty, team_id: form.team_id });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Agregar un jugador">
      <form className="add-player" onSubmit={(e) => void submit(e)}>
        <Field label="Nombre(s)" htmlFor="add-first"><input id="add-first" className="sk-input" maxLength={80} value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></Field>
        <Field label="Apellidos" htmlFor="add-last"><input id="add-last" className="sk-input" maxLength={80} value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></Field>
        <Field label="Apodo (opcional)" htmlFor="add-nick"><input id="add-nick" className="sk-input" maxLength={40} value={form.sport_name} onChange={(e) => setForm({ ...form, sport_name: e.target.value })} /></Field>
        <Field label="Número" htmlFor="add-number"><input id="add-number" className="sk-input" inputMode="numeric" value={form.jersey} onChange={(e) => setForm({ ...form, jersey: e.target.value })} /></Field>
        <Field label="Equipo" htmlFor="add-team">
          <select id="add-team" className="sk-select" value={form.team_id} onChange={(e) => setForm({ ...form, team_id: e.target.value })}>
            <option value="">Elige…</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </Field>
        <div className="add-player__submit"><Button type="submit" disabled={busy}>{busy ? "Guardando…" : "Agregar jugador"}</Button></div>
      </form>
      {message && <div className={message.tone === "ok" ? "sk-alert import-ok" : "sk-alert sk-alert--danger"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</div>}
    </Card>
  );
}

function RosterList({ teams, players }: { teams: Team[]; players: RosterPlayer[] }) {
  return (
    <Card title={`Plantillas (${players.length})`}>
      <div className="sk-stack">
        {teams.map((team) => {
          const roster = players.filter((player) => player.team_id === team.id)
            .sort((a, b) => (a.jersey_number ?? 999) - (b.jersey_number ?? 999) || a.last_name.localeCompare(b.last_name, "es"));
          return <details key={team.id} className="roster-team">
            <summary><strong>{team.name}</strong> <span className="sk-muted">· {roster.length} jugador{roster.length === 1 ? "" : "es"}</span></summary>
            {roster.length ? <ul className="plain-list roster-list">
              {roster.map((player) => <li key={player.id}>
                <span className="roster-number">{player.jersey_number ?? "–"}</span>
                <span>{player.first_name} {player.last_name}{player.sport_name ? <em className="sk-muted"> «{player.sport_name}»</em> : null}</span>
                {player.position && <span className="sk-muted">{POSITION_LABEL[player.position] ?? player.position}</span>}
              </li>)}
            </ul> : <p className="sk-muted">Sin jugadores todavía.</p>}
          </details>;
        })}
      </div>
    </Card>
  );
}
