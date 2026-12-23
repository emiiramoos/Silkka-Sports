import { readAll } from "../lib/league-data.ts";
import { BackLink } from "../components/BackLink.tsx";
import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ChevronRight, FileSpreadsheet, Link2, UserPlus } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Field, Skeleton } from "@silkka/ui";
import {
  IMPORT_FIELD_LABELS, IMPORT_MAX_ROWS, SpreadsheetError, maskCurp, normalizeCurp, parseCurp, normalizeText, parseJersey, parsePlayerRows, readSpreadsheet, reviewConflicts,
} from "@silkka/shared";
import type { ImportField, ImportResult, PlayerPosition } from "@silkka/shared";
import { PlayerAvatar } from "../components/CredentialCard.tsx";
import { RegistrationPanel } from "../components/RegistrationPanel.tsx";
import { Crest, TeamLabel } from "../components/Scoreboard.tsx";
import { removePlayerPhoto } from "../lib/player-photos.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./players.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";

interface Team { logo_path?: string | null; id: string; name: string; league: string; leagueId: string }
interface RosterPlayer {
  id: string; team_id: string | null; first_name: string; last_name: string; sport_name: string | null;
  jersey_number: number | null; position: string | null;
  status?: "active" | "archived"; birthdate?: string | null; photo_path?: string | null;
  /** Misma persona en varias ligas: cada inscripción es un jugador con la misma identidad deportiva. */
  athlete_id?: string; curp_masked?: string | null;
}
const isActive = (player: RosterPlayer) => player.status !== "archived";

async function loadRoster(orgId: string, categoryId: string | null): Promise<{ teams: Team[]; players: RosterPlayer[]; category?: string; licensed: Set<string> }> {
  if (preview) {
    const { demoRoster } = await import("../preview/players.ts");
    const roster = structuredClone(demoRoster);
    return { ...roster, licensed: new Set(roster.teams.map((t) => t.id)) };
  }
  if (!must(await supabase.rpc("can_edit_teams", { p_org: orgId }))) {
    throw new Error("No tienes permiso para gestionar jugadores en esta organización, o la suscripción está en solo lectura.");
  }
  const category = categoryId !== null ? (await supabase.from("tournament_categories").select("id,name")
    .eq("organization_id", orgId).eq("id", categoryId).maybeSingle()).data : undefined;
  if (categoryId !== null && !category) throw new Error("Categoría no disponible.");
  const entries = category ? await readAll((a, b) => supabase.from("tournament_category_teams").select("team_id")
    .eq("organization_id", orgId).eq("category_id", category.id).order("team_id").range(a, b)) : null;
  const ids = entries && new Set(entries.map((e) => e.team_id));
  // D-16b: solo a equipos inscritos en una categoría con licencia pagada se les agregan jugadores.
  const [paid, enrolled] = await Promise.all([
    readAll((a, b) => supabase.from("tournament_categories").select("id").eq("organization_id", orgId).not("paid_at", "is", null).order("id").range(a, b)),
    readAll((a, b) => supabase.from("tournament_category_teams").select("team_id, category_id").eq("organization_id", orgId).order("team_id").order("category_id").range(a, b)),
  ]);
  const paidIds = new Set(paid.map((c) => c.id));
  const licensed = new Set(enrolled.filter((e) => paidIds.has(e.category_id)).map((e) => e.team_id));
  const teams = await readAll((a, b) => supabase.from("teams").select("id, name, logo_path, league_id, league:leagues!teams_organization_id_league_id_fkey(name)")
    .eq("organization_id", orgId).eq("status", "active").order("name").order("id").range(a, b));
  const masks = new Map<string, string>();
  const players: RosterPlayer[] = [];
  for (let start = 0; ; start += 1000) {
    const [pageResult, statusResult] = await Promise.all([
      supabase.from("players")
        .select("id, team_id, first_name, last_name, sport_name, jersey_number, position, status, birthdate, photo_path, athlete_id")
        .eq("organization_id", orgId).order("id").range(start, start + 999),
      supabase.rpc("player_curp_status", { p_org: orgId }).order("player_id").range(start, start + 999),
    ]);
    const page = must(pageResult);
    const statuses = must(statusResult);
    for (const row of statuses) masks.set(row.player_id, row.curp_masked);
    players.push(...page);
    if (page.length < 1000) break;
  }
  for (const player of players) player.curp_masked = masks.get(player.id);
  return { licensed, category: category?.name, teams: teams.filter((t) => !ids || ids.has(t.id)).map((team) => ({ id: team.id, name: team.name, logo_path: team.logo_path, league: team.league?.name ?? "", leagueId: team.league_id })),
    players: ids ? players.filter((p) => p.team_id && ids.has(p.team_id)) : players };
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
  const [params] = useSearchParams();
  const category = params.get("categoria");
  return <PlayersForOrg key={JSON.stringify([orgId, category])} orgId={orgId} category={category} />;
}

function PlayersForOrg({ orgId, category }: { orgId: string; category: string | null }) {
  const categoryQuery = category ? `?categoria=${encodeURIComponent(category)}` : "";
  const state = useAsync(() => loadRoster(orgId, category), [orgId, category]);
  const [added, setAdded] = useState<RosterPlayer[]>([]);
  const [edited, setEdited] = useState<Record<string, RosterPlayer | null>>({});
  const teams = state.data?.teams ?? [];
  const licensedTeams = useMemo(() => teams.filter((t) => state.data?.licensed.has(t.id)), [teams, state.data]);
  const everyone = useMemo(() => [...(state.data?.players ?? []), ...added]
    .flatMap((player) => edited[player.id] === null ? [] : [edited[player.id] ?? player]), [state.data, added, edited]);
  const players = useMemo(() => everyone.filter(isActive), [everyone]);

  /** En la vista previa los cambios viven solo en memoria; con sesión real se recarga la plantilla. */
  function changed(id: string, next: RosterPlayer | null, created?: RosterPlayer) {
    if (preview) {
      if (created) setAdded((current) => [...current, created]);
      else setEdited((current) => ({ ...current, [id]: next }));
    } else state.reload();
  }

  function saved(rows: ImportRow[]) {
    if (preview) {
      setAdded((current) => [...current, ...rows.map((row, index) => ({
        id: `demo-${Date.now()}-${index}`, team_id: row.team_id, first_name: row.first_name, last_name: row.last_name,
        sport_name: row.sport_name, jersey_number: row.jersey_number, position: row.position ?? null,
      }))]);
    } else state.reload();
  }

  const [params, setParams] = useSearchParams();
  const tool = params.get("herramienta");
  const teamId = params.get("equipo");
  function setTool(next: string | null) {
    const copy = new URLSearchParams(params);
    if (next && next !== tool) copy.set("herramienta", next); else copy.delete("herramienta");
    setParams(copy, { replace: true });
  }
  const tools = [
    { key: "importar", label: "Importar Excel", Icon: FileSpreadsheet },
    { key: "agregar", label: "Nuevo jugador", Icon: UserPlus },
    ...(!preview ? [{ key: "inscripcion", label: "Inscripción en línea", Icon: Link2 }] : []),
  ];

  return (
    <div className="sk-container section sk-stack players-page">
      <BackLink fallback={teamId ? `/panel/${orgId}/jugadores${categoryQuery}` : `/panel/${orgId}`} />
      {category && <div className="sk-row"><strong>{state.data?.category}</strong>
        <Link to={`/panel/${orgId}/jugadores`}>Ver todas las plantillas</Link></div>}
      {!teamId && <div className="players-head">
        <div>
          <h1>Jugadores</h1>
          <p className="sk-muted">{players.length.toLocaleString("es-MX")} jugadores en {teams.length} equipos.</p>
        </div>
        {teams.length > 0 && <div className="players-tools" role="group" aria-label="Herramientas de jugadores">
          {tools.map(({ key, label, Icon }) => <button key={key} type="button" className="players-tool" aria-pressed={tool === key}
            onClick={() => setTool(key)}><Icon size={18} aria-hidden />{label}</button>)}
        </div>}
      </div>}
      {preview && <Alert tone="warning">Vista previa: puedes probar la importación con tu archivo, pero nada se guarda.</Alert>}
      {state.error ? <Alert tone="danger">{state.error}</Alert>
        : !state.data ? <BrandLoader />
        : teams.length === 0 ? <>
          <EmptyState title="Primero crea equipos">Arma tu torneo y registra los equipos para importar a sus jugadores.</EmptyState>
          {!preview && <Link className="sk-btn sk-btn--accent" to={`/panel/${orgId}/equipos${categoryQuery}`}>Agregar equipos</Link>}
          {!preview && !category && <RegistrationPanel key={orgId} org={orgId} teams={teams} refreshRoster={state.reload} />}
        </>
        : <>
          {!teamId && !licensedTeams.length && <Alert tone="warning">Primero paga la licencia de una categoría e inscribe ahí a tus equipos; después podrás agregar jugadores.</Alert>}
          {!teamId && tool === "importar" && licensedTeams.length > 0 && <PlayerImport orgId={orgId} teams={licensedTeams} existing={players} onSaved={saved} />}
          {!teamId && tool === "agregar" && licensedTeams.length > 0 && <AddPlayer orgId={orgId} teams={licensedTeams} existing={players} onSaved={saved} />}
          {!teamId && !preview && licensedTeams.length > 0 && <RegistrationPanel key={orgId} org={orgId} teams={licensedTeams} refreshRoster={state.reload} scoped={!!category} showLinks={tool === "inscripcion"} />}
          {teamId && !teams.some((t) => t.id === teamId) ? <Alert tone="warning">Equipo no disponible.</Alert>
            : <RosterList key={teamId} teams={teams} players={everyone} onChanged={changed} teamId={teamId} category={category}>
              {teamId && !licensedTeams.some((t) => t.id === teamId) ? <Alert tone="warning">Este equipo no está en una categoría con licencia pagada. Inscríbelo en una categoría pagada para agregarle jugadores.</Alert> : <>
              <div className="players-tools" role="group" aria-label="Herramientas de la plantilla">
                <button type="button" className="players-tool" aria-pressed={tool === "agregar"} onClick={() => setTool("agregar")}>
                  <UserPlus size={18} aria-hidden />{tool === "agregar" ? "Cerrar formulario" : "Agregar jugador"}</button>
                {!preview && <button type="button" className="players-tool" aria-pressed={tool === "inscripcion"} onClick={() => setTool("inscripcion")}>
                  <Link2 size={18} aria-hidden />Inscripción en línea</button>}
              </div>
              {tool === "agregar" && <AddPlayer orgId={orgId} teams={teams.filter(t => t.id === teamId)} existing={players} onSaved={saved} />}
              {!preview && tool === "inscripcion" && <RegistrationPanel org={orgId} teams={teams.filter(t => t.id === teamId)} scoped refreshRoster={state.reload} />}
              </>}
            </RosterList>}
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
          Detectamos solo el <strong>número</strong>, <strong>nombre</strong>, <strong>apellidos</strong> y el <strong>apodo</strong>,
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

type Action = { kind: "save"; curp?: string; data: Record<string, unknown> } | { kind: "archive" } | { kind: "reactivate" } | { kind: "delete" };

async function runAction(player: RosterPlayer, action: Action): Promise<void> {
  if (preview) return;
  const call = async () => action.kind === "save" && action.curp ? supabase.rpc("update_player_with_curp", { p_player: player.id, p_data: action.data as never, p_curp: action.curp })
    : action.kind === "save" ? supabase.rpc("update_player", { p_player: player.id, p_data: action.data as never })
    : action.kind === "delete" ? supabase.rpc("delete_player", { p_player: player.id })
    : supabase.rpc("set_player_active", { p_player: player.id, p_active: action.kind === "reactivate" });
  let { error } = await call();
  if (error?.hint === "player_has_photo" && action.kind === "delete") {
    await removePlayerPhoto(player.id, player.photo_path ?? null);
    ({ error } = await call());
  }
  if (error) throw new Error(friendlyError(error) ?? error.message);
}

const fullName = (player: RosterPlayer) => `${player.first_name} ${player.last_name}`;

function RosterList({ teams, players, onChanged, teamId, children, category }: {
  children: ReactNode; category: string | null;
  teams: Team[]; players: RosterPlayer[]; onChanged: (id: string, next: RosterPlayer | null, created?: RosterPlayer) => void; teamId: string | null;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const active = players.filter(isActive);
  const archived = players.filter((player) => !isActive(player)).sort((a, b) => a.last_name.localeCompare(b.last_name, "es"));
  const teamName = (id: string | null) => teams.find((team) => team.id === id)?.name ?? "Sin equipo";
  const manyLeagues = new Set(teams.map((team) => team.leagueId)).size > 1;
  const ordered = manyLeagues ? [...teams].sort((a, b) => a.league.localeCompare(b.league, "es") || a.name.localeCompare(b.name, "es")) : teams;
  /** Otras inscripciones activas de la misma persona (otra liga). */
  const elsewhere = (player: RosterPlayer) => player.athlete_id
    ? active.filter((other) => other.id !== player.id && other.athlete_id === player.athlete_id) : [];

  function done(player: RosterPlayer, next: RosterPlayer | null, text: string, created?: RosterPlayer) {
    setEditing(null);
    setNotice(text);
    onChanged(player.id, next, created);
  }

  const rosterOf = (id: string) => active.filter((player) => player.team_id === id)
    .sort((a, b) => (a.jersey_number ?? 999) - (b.jersey_number ?? 999) || a.last_name.localeCompare(b.last_name, "es"));
  const team = teamId ? teams.find((item) => item.id === teamId) : undefined;

  if (team) {
    const roster = rosterOf(team.id);
    return <section className="team-page sk-stack" aria-labelledby="team-page-title">
      <header className="team-page__head">
        <Crest team={team} size="lg" />
        <div><h1 id="team-page-title">{team.name}</h1>
          <p className="sk-muted">{team.league} · {roster.length} jugador{roster.length === 1 ? "" : "es"}</p></div>
      </header>
      {children}
      {notice && <div className="sk-alert import-ok" role="status">{notice}</div>}
      <div className="roster-team" data-team={team.id}>
        {roster.length ? <ul className="plain-list roster-list roster-cards">
          {roster.map((player) => <li key={player.id} className={editing === player.id ? "is-editing" : undefined}>
            <PlayerAvatar name={fullName(player)} path={player.photo_path} />
            <span className="roster-name"><strong>{fullName(player)}</strong>{player.sport_name ? <em className="sk-muted"> «{player.sport_name}»</em> : null}
              {player.position && <small className="sk-muted">{POSITION_LABEL[player.position] ?? player.position}</small>}
              {elsewhere(player).map((other) => <span key={other.id} className="roster-also">También en {teamName(other.team_id)}
                {" "}({teams.find((item) => item.id === other.team_id)?.league})</span>)}</span>
            <span className="roster-side">
              <Button variant="ghost" aria-expanded={editing === player.id} aria-label={`Editar a ${fullName(player)}`}
                onClick={() => { setNotice(null); setEditing(editing === player.id ? null : player.id); }}>
                {editing === player.id ? "Cerrar" : "Editar"}
              </Button>
            </span>
            {editing === player.id && <div className="roster-full sk-stack">
              <PlayerEditor player={player} teams={teams} roster={active} teamName={teamName} onDone={done} onCancel={() => setEditing(null)} />
              <OtherLeagues player={player} teams={teams} roster={active} onDone={done} />
              <PlayerHistory player={player} />
            </div>}
          </li>)}
        </ul> : <p className="sk-muted">Sin jugadores todavía.</p>}
      </div>
    </section>;
  }

  return (
    <section className="sk-stack" aria-labelledby="rosters-title">
      <h2 id="rosters-title" className="players-section-title">Plantillas <span className="sk-muted">({active.length})</span></h2>
      {notice && <div className="sk-alert import-ok" role="status">{notice}</div>}
      <ul className="team-grid">
        {ordered.map((item) => {
          const count = rosterOf(item.id).length;
          return <li key={item.id}>
            <Link className="team-card card-link" to={`?equipo=${item.id}${category ? "&categoria=" + encodeURIComponent(category) : ""}`}>
              <Crest team={item} size="lg" />
              <span className="team-card__text"><strong>{item.name}</strong>
                <small>{manyLeagues ? `${item.league} · ` : ""}{count} jugador{count === 1 ? "" : "es"}</small></span>
              <ChevronRight size={18} aria-hidden />
            </Link>
          </li>;
        })}
      </ul>
      {archived.length > 0 && <details className="roster-team roster-archived team-archived">
        <summary><strong>Dados de baja</strong> <span className="sk-muted">· {archived.length} · conservan su historial y no ocupan lugar en tu plan</span></summary>
        <ul className="plain-list roster-list">
          {archived.map((player) => <ArchivedRow key={player.id} player={player} teamName={teamName(player.team_id)} onDone={done} />)}
        </ul>
      </details>}
    </section>
  );
}

function ArchivedRow({ player, teamName, onDone }: {
  player: RosterPlayer; teamName: string; onDone: (player: RosterPlayer, next: RosterPlayer | null, text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function reactivate() {
    setBusy(true);
    setError(null);
    try {
      await runAction(player, { kind: "reactivate" });
      onDone(player, { ...player, status: "active" }, `${fullName(player)} volvió a ${teamName}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return <li>
    <PlayerAvatar name={fullName(player)} path={player.photo_path} />
    <span>{fullName(player)} <span className="sk-muted">· {teamName}</span></span>
    <span className="roster-side">
      <Button variant="ghost" disabled={busy} aria-label={`Reactivar a ${fullName(player)}`} onClick={() => void reactivate()}>
        {busy ? "Reactivando…" : "Reactivar"}
      </Button>
    </span>
    {error && <p className="sk-error roster-full" role="alert">{error}</p>}
  </li>;
}

function PlayerEditor({ player, teams, roster, teamName, onDone, onCancel }: {
  player: RosterPlayer; teams: Team[]; roster: RosterPlayer[]; teamName: (id: string | null) => string;
  onDone: (player: RosterPlayer, next: RosterPlayer | null, text: string) => void; onCancel: () => void;
}) {
  const [form, setForm] = useState({
    first_name: player.first_name, last_name: player.last_name, sport_name: player.sport_name ?? "",
    jersey: player.jersey_number == null ? "" : String(player.jersey_number), position: player.position ?? "",
    birthdate: player.birthdate ?? "", team_id: player.team_id ?? "",
  });
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; history?: boolean } | null>(null);
  const [curp, setCurp] = useState("");
  const [changingCurp, setChangingCurp] = useState(false);
  const parsed = curp ? parseCurp(curp) : null;
  const transferring = form.team_id !== (player.team_id ?? "");
  const id = (field: string) => `edit-${player.id}-${field}`;

  async function run(action: Action, next: RosterPlayer | null, text: string) {
    setBusy(true);
    setError(null);
    try {
      await runAction(player, action);
      onDone(player, next, text);
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setError({ text, history: /historial/.test(text) });
      setConfirm(null);
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const jersey = parseJersey(form.jersey);
    const first = form.first_name.trim().replace(/\s+/g, " ");
    const last = form.last_name.trim().replace(/\s+/g, " ");
    const clash = jersey != null && roster.find((other) => other.id !== player.id && other.team_id === form.team_id && other.jersey_number === jersey);
    const problem = !first || !last ? "Escribe nombre y apellidos."
      : jersey === undefined ? "El número debe estar entre 0 y 99."
      : !form.team_id ? "Elige el equipo."
      : clash ? `El ${jersey} ya lo usa ${fullName(clash)} en ${teamName(form.team_id)}.`
      : null;
    if (problem) { setError({ text: problem }); return; }
    if (parsed && !parsed.ok) { setError({ text: parsed.reason }); return; }
    if (parsed?.ok && form.birthdate && parsed.birthdate !== form.birthdate) {
      setError({ text: "La fecha de nacimiento no coincide con el CURP." }); return;
    }
    const next: RosterPlayer = {
      ...player, curp_masked: parsed?.ok ? maskCurp(curp) : player.curp_masked, first_name: first, last_name: last, sport_name: form.sport_name.trim() || null, jersey_number: jersey ?? null,
      position: form.position || null, birthdate: form.birthdate || null, team_id: form.team_id,
    };
    void run({ kind: "save", curp, data: {
      first_name: next.first_name, last_name: next.last_name, sport_name: next.sport_name, jersey_number: next.jersey_number,
      position: next.position, birthdate: next.birthdate, team_id: next.team_id,
    } }, next, transferring ? `${fullName(next)} ahora juega en ${teamName(next.team_id)}.` : `Guardamos los cambios de ${fullName(next)}.`);
  }

  return (
    <form className="player-editor" onSubmit={save} aria-label={`Editar a ${fullName(player)}`}>
      <div className="add-player">
        <Field label="Nombre(s)" htmlFor={id("first")}><input id={id("first")} className="sk-input" maxLength={80} value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></Field>
        <Field label="Apellidos" htmlFor={id("last")}><input id={id("last")} className="sk-input" maxLength={80} value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></Field>
        <Field label="Apodo (opcional)" htmlFor={id("nick")}><input id={id("nick")} className="sk-input" maxLength={40} value={form.sport_name} onChange={(e) => setForm({ ...form, sport_name: e.target.value })} /></Field>
        <Field label="Número" htmlFor={id("number")}><input id={id("number")} className="sk-input" inputMode="numeric" value={form.jersey} onChange={(e) => setForm({ ...form, jersey: e.target.value })} /></Field>
        <Field label="Posición" htmlFor={id("position")}>
          <select id={id("position")} className="sk-select" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })}>
            <option value="">Sin definir</option>
            {Object.entries(POSITION_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Fecha de nacimiento (opcional)" htmlFor={id("birth")}>
          <input id={id("birth")} type="date" className="sk-input" max={new Date().toISOString().slice(0, 10)} value={form.birthdate}
            onChange={(e) => setForm({ ...form, birthdate: e.target.value })} />
        </Field>
        <div className="sk-stack">
          {player.curp_masked && <div className="sk-row"><span>CURP · {player.curp_masked}</span>
            <Button type="button" variant="ghost" onClick={() => { setChangingCurp(!changingCurp); setCurp(""); }}>
              {changingCurp ? "Conservar CURP" : "Cambiar CURP"}
            </Button></div>}
          {(!player.curp_masked || changingCurp) && <Field label="CURP (opcional)" htmlFor={id("curp")}>
            <input id={id("curp")} className="sk-input" autoComplete="off" spellCheck={false} value={curp} aria-invalid={parsed?.ok === false}
              onChange={(e) => setCurp(normalizeCurp(e.target.value))} aria-describedby={id("curp-help")} />
            <span id={id("curp-help")} aria-live="polite" className="sk-help">{parsed?.ok ? "CURP válido." : parsed?.reason}</span>
          </Field>}
          {parsed?.ok && !form.birthdate && <Button type="button" variant="ghost"
            onClick={() => setForm({ ...form, birthdate: parsed.birthdate })}>Usar fecha del CURP ({parsed.birthdate})</Button>}
        </div>
        <Field label="Equipo" htmlFor={id("team")} help="Cambia el equipo para transferirlo.">
          <select id={id("team")} className="sk-select" value={form.team_id} onChange={(e) => setForm({ ...form, team_id: e.target.value })}>
            {!form.team_id && <option value="">Elige…</option>}
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </Field>
      </div>
      {transferring && <Alert tone="warning">
        Transferencia de <strong>{teamName(player.team_id)}</strong> a <strong>{teamName(form.team_id)}</strong>: sus goles y tarjetas
        ya jugados se quedan con su equipo anterior, las suspensiones pendientes lo siguen y su credencial sigue siendo válida.
      </Alert>}
      {error && <div className="sk-alert sk-alert--danger player-error" role="alert"><span>{error.text}</span>
        {error.history && <Button type="button" variant="ghost" onClick={() => setConfirm("archive")}>Darlo de baja</Button>}
      </div>}
      {confirm ? <div className="player-confirm" role="group" aria-label="Confirmar">
        <p style={{ margin: 0 }}>{confirm === "archive"
          ? <>¿Dar de baja a <strong>{fullName(player)}</strong>? Conservamos sus partidos, goles y tarjetas, deja de aparecer en la plantilla y libera su lugar en tu plan. Puedes reactivarlo cuando quieras.</>
          : <>¿Borrar a <strong>{fullName(player)}</strong> para siempre? Solo se puede si todavía no tiene partidos, tarjetas, credencial ni pagos.</>}</p>
        <div className="sk-row">
          <Button type="button" variant={confirm === "delete" ? "danger" : "primary"} disabled={busy} onClick={() => void (confirm === "archive"
            ? run({ kind: "archive" }, { ...player, status: "archived" }, `${fullName(player)} quedó dado de baja. Lo encuentras en «Dados de baja».`)
            : run({ kind: "delete" }, null, `${fullName(player)} se borró.`))}>
            {busy ? "Un momento…" : confirm === "archive" ? "Sí, dar de baja" : "Sí, borrar"}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>No</Button>
        </div>
      </div> : <div className="player-editor__actions">
        <div className="sk-row">
          <Button type="submit" disabled={busy}>{busy ? "Guardando…" : transferring ? "Transferir y guardar" : "Guardar cambios"}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancelar</Button>
        </div>
        <div className="sk-row">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => { setError(null); setConfirm("archive"); }}>Dar de baja</Button>
          <Button type="button" variant="ghost" className="is-danger" disabled={busy} onClick={() => { setError(null); setConfirm("delete"); }}>Borrar</Button>
        </div>
      </div>}
    </form>
  );
}

/**
 * Inscribir a la misma persona en un equipo de otra liga (otra categoría o torneo).
 * En una misma liga solo puede estar en un equipo a la vez: para eso está Transferir.
 */
function OtherLeagues({ player, teams, roster, onDone }: {
  player: RosterPlayer; teams: Team[]; roster: RosterPlayer[];
  onDone: (player: RosterPlayer, next: RosterPlayer | null, text: string, created?: RosterPlayer) => void;
}) {
  const leagueOf = (teamId: string | null) => teams.find((team) => team.id === teamId)?.leagueId;
  const taken = new Set(roster.filter((other) => other.id === player.id || (player.athlete_id && other.athlete_id === player.athlete_id))
    .map((other) => leagueOf(other.team_id)));
  const options = teams.filter((team) => !taken.has(team.leagueId));
  const [team, setTeam] = useState("");
  const [jersey, setJersey] = useState(player.jersey_number == null ? "" : String(player.jersey_number));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!options.length) return null;
  const leagues = [...new Set(options.map((option) => option.league))];
  const id = `register-${player.id}`;

  async function register() {
    const number = parseJersey(jersey);
    const target = teams.find((option) => option.id === team);
    const clash = number != null && roster.find((other) => other.team_id === team && other.jersey_number === number);
    const problem = !target ? "Elige el equipo." : number === undefined ? "El número debe estar entre 0 y 99."
      : clash ? `El ${number} ya lo usa ${fullName(clash)} en ${target.name}.` : null;
    if (problem || !target) { setError(problem); return; }
    setBusy(true);
    setError(null);
    let created: RosterPlayer = { ...player, id: `demo-${Date.now()}`, team_id: team, jersey_number: number ?? null, photo_path: null };
    if (!preview) {
      const { data, error: failure } = await supabase.rpc("register_player_in_team", { p_player: player.id, p_team: team, ...(number == null ? {} : { p_jersey: number }) });
      if (failure) {
        setError(friendlyError(failure) ?? failure.message);
        setBusy(false);
        return;
      }
      created = { ...created, id: data };
    }
    onDone(player, player, `${fullName(player)} también juega ahora en ${target.name} (${target.league}). Su foto y credencial de esa liga se agregan aparte.`, created);
  }

  return <details className="player-extra">
    <summary>Inscribir en otra liga</summary>
    <p className="sk-help">La misma persona puede jugar en varias ligas y torneos, pero en una misma liga solo en un equipo a la vez.
      Conserva su historial: sus goles de cada torneo se suman a su perfil.</p>
    <div className="add-player">
      <Field label="Equipo" htmlFor={`${id}-team`}>
        <select id={`${id}-team`} className="sk-select" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">Elige…</option>
          {leagues.map((league) => <optgroup key={league} label={league}>
            {options.filter((option) => option.league === league).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </optgroup>)}
        </select>
      </Field>
      <Field label="Número en ese equipo" htmlFor={`${id}-number`}>
        <input id={`${id}-number`} className="sk-input" inputMode="numeric" value={jersey} onChange={(e) => setJersey(e.target.value)} />
      </Field>
      <div className="add-player__submit"><Button type="button" disabled={busy} onClick={() => void register()}>{busy ? "Inscribiendo…" : "Inscribir"}</Button></div>
    </div>
    {error && <p className="sk-error" role="alert">{error}</p>}
  </details>;
}

interface HistoryRow {
  league_name: string; competition_id: string; competition_name: string; season_name: string; team_name: string;
  is_current: boolean; played: number; goals: number; yellow_cards: number; red_cards: number;
}

/** Goles, partidos y tarjetas de la persona en cada torneo de la organización (todas sus ligas). */
function PlayerHistory({ player }: { player: RosterPlayer }) {
  const [open, setOpen] = useState(false);
  const state = useAsync(async (): Promise<HistoryRow[]> => {
    if (!open) return [];
    if (preview) return [
      { league_name: "Libre Ficticia", competition_id: "apertura", competition_name: "Apertura Ficticio", season_name: "Temporada ficticia", team_name: "Club Cima Ficticio", is_current: true, played: 6, goals: 4, yellow_cards: 1, red_cards: 0 },
    ];
    return must(await supabase.rpc("player_history", { p_player: player.id })) as HistoryRow[];
  }, [open, player.id]);
  return <details className="player-extra" onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}>
    <summary>Historial por torneo</summary>
    {!open ? null : state.error ? <p className="sk-error" role="alert">{state.error}</p>
      : !state.data || state.loading ? <Skeleton lines={2} />
      : state.data.length === 0 ? <p className="sk-muted">Todavía no tiene partidos en ningún torneo.</p>
      : <ul className="plain-list history-list" aria-label={`Historial de ${fullName(player)} por torneo`}>
        {state.data.map((row) => <li key={`${row.competition_id}-${row.team_name}`}>
          <span className="history-list__title">{row.competition_name} <span className="sk-muted">· {row.league_name}</span>
            {row.is_current && <> <Badge tone="success">Actual</Badge></>}</span>
          <span className="history-list__stats">{row.team_name} · {row.played} PJ · <strong>{row.goals} {row.goals === 1 ? "gol" : "goles"}</strong>
            {" "}· {row.yellow_cards} <abbr title="tarjetas amarillas">TA</abbr> · {row.red_cards} <abbr title="tarjetas rojas">TR</abbr></span>
        </li>)}
      </ul>}
  </details>;
}
