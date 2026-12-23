import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Link2, ShieldPlus } from "lucide-react";
import { Alert, Button, Card } from "@silkka/ui";
import { newTeam } from "../lib/league-builder.ts";
import { readAll } from "../lib/league-data.ts";
import { uploadTeamLogo } from "../lib/team-logos.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { LogoPick, Select, TeamFields } from "../pages/LeagueBuilderFields.tsx";
import { RegistrationPanel } from "./RegistrationPanel.tsx";
import { TeamLabel } from "./Scoreboard.tsx";
import { categoryIndex } from "./TournamentCategories.tsx";
import { useTournamentScope } from "./TournamentFilters.tsx";
import { competitionDirectory } from "../lib/competition-directory.ts";
import "../pages/league-builder.css";
import "../pages/players.css";
import { BrandLoader } from "./BrandLoader.tsx";

type Props = {
  orgId: string;
  editable: boolean;
  canBuild: boolean;
  leagues: { id: string; name: string; status: string }[];
  competitions: { id: string; name: string; league: string; season: string; phase: string }[];
  blocked: Set<string>;
  onChanged: () => void;
};
type Category = Awaited<ReturnType<typeof categoryIndex>>[number];

export function OrganizationTeams(props: Props) {
  const { orgId, editable, canBuild, leagues, competitions } = props;
  const [params, setParams] = useSearchParams();
  const categoryId = params.get("categoria");
  const tool = params.get("herramienta");
  const [page, setPage] = useState(0);
  const pageSize = 25; // Paginación de la lista, independiente del cupo de inscripción.
  const state = useAsync(async () => {
    const [rows, categories, directory] = await Promise.all([
      readAll((a, b) => supabase.from("teams").select("id,name,short_name,primary_color,logo_path,league_id,status")
        .eq("organization_id", orgId).order("name").order("id").range(a, b)),
      canBuild ? categoryIndex(orgId) : [],
      competitionDirectory(orgId),
    ]);
    const names = new Map(leagues.map((l) => [l.id, l.name]));
    return { teams: rows.map((t) => ({ ...t, league: names.get(t.league_id) ?? "" })), categories, directory };
  }, [orgId, canBuild, leagues]);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = state.data?.directory.competitions.filter((c) => c.active) ?? [];
  const scope = useTournamentScope(active, state.data?.directory.categories ?? []);

  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (name.length < 2) return setError("Escribe el nombre del equipo.");
    setBusy(true);
    setError("");
    const result = await supabase.from("teams").update({ name })
      .eq("organization_id", orgId).eq("id", id).select("id").maybeSingle();
    setBusy(false);
    if (result.error || !result.data) return setError(friendlyError(result.error) ?? "Ya no puedes editar este equipo.");
    setEditing(undefined);
    state.reload();
  }

  function toggle(next: string) {
    const copy = new URLSearchParams(params);
    if (tool === next) copy.delete("herramienta"); else copy.set("herramienta", next);
    setParams(copy, { replace: true });
    setEditing(undefined);
    setNotice("");
  }

  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <BrandLoader />;
  const { categories, teams, directory } = state.data;
  const base = `/panel/${orgId}`;
  const category = categories.find((c) => c.id === categoryId) ?? (scope.category && { ...scope.category, paid_at: null, price_cents: 0 });
  if (categoryId !== null && !category) return <Alert tone="warning">Categoría no disponible. <Link to={`${base}/equipos`}>Ver todos los equipos</Link></Alert>;
  const choosing = !!scope.tournament && !category;
  const filtered = category ? teams.filter((t) => category.ids.has(t.id)) : choosing ? [] : teams;
  const activeTeams = filtered.filter((t) => t.status === "active");
  const tournament = directory.competitions.find((c) => c.id === category?.competition_id) ?? competitions.find((c) => c.id === category?.competition_id);
  return <>
    {scope.filters}
    {category && <div className="sk-row"><strong>{tournament?.name} · {category.name}</strong>
      <small className="sk-muted">{filtered.length} {filtered.length === 1 ? "equipo inscrito" : "equipos inscritos"}</small></div>}
    {choosing && <p className="sk-help">Elige una categoría para ver sus equipos.</p>}
    {editable && <div className="players-tools" role="group" aria-label="Herramientas de equipos">
      {canBuild && <button type="button" className="players-tool" aria-pressed={tool === "nuevo"} onClick={() => toggle("nuevo")}>
        <ShieldPlus size={18} aria-hidden />Nuevo equipo</button>}
      <button type="button" className="players-tool" aria-pressed={tool === "inscripcion"} onClick={() => toggle("inscripcion")}>
        <Link2 size={18} aria-hidden />Inscripción en línea</button>
    </div>}
    {canBuild && tool === "nuevo" && <NewTeam key={categoryId} {...props} categories={categories} preset={category}
      saved={(message) => {
        toggle("nuevo");
        setNotice(message);
        setPage(0);
        state.reload();
        props.onChanged();
      }} />}
    {editable && tool === "inscripcion" && (activeTeams.length
      ? <RegistrationPanel key={categoryId} org={orgId} teams={activeTeams} refreshRoster={state.reload} scoped linksOnly />
      : <p>Agrega un equipo activo para crear su link de inscripción.</p>)}
    {notice && <p role="status">{notice}</p>}
    {!choosing && <Card title={category ? `Equipos · ${category.name}` : "Lista de equipos"}>
      {!editable && <p className="sk-help">Puedes consultar equipos. La edición requiere permiso de operación deportiva y una suscripción activa.</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {!filtered.length && <p>{category ? "Todavía no hay equipos inscritos en esta categoría." : "No hay equipos registrados."}</p>}
      <ul className="account-list org-teams">
        {filtered.slice(page * pageSize, (page + 1) * pageSize).map((team) => {
          const roster = `${base}/jugadores?equipo=${team.id}${category ? "&categoria=" + category.id : ""}`;
          return <li key={team.id}>
            <div><strong><TeamLabel team={team} /></strong>
              <small className="sk-muted">{team.league}{team.status !== "active" && " · Baja"}</small></div>
            {editable && (editing === team.id ? <form className="sk-stack" onSubmit={(event) => void save(event, team.id)}>
              <label className="sk-field">Nombre del equipo<input className="sk-input" name="name" defaultValue={team.name} minLength={2} maxLength={80} required /></label>
              <div className="sk-row"><Button type="submit" disabled={busy}>Guardar nombre</Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar</Button></div>
              {canBuild && <Link to={`${base}/ligas/${team.league_id}?seccion=equipos&equipo=${team.id}`}>Editar color, nombre corto y escudo</Link>}
            </form> : <div className="sk-row">
              {team.status === "active" && <>
                <Link className="sk-btn sk-btn--secondary" to={roster}>Ver plantilla</Link>
                <Link className="sk-btn sk-btn--ghost" to={`${roster}&herramienta=agregar`}>Agregar jugador</Link>
                <Link className="sk-btn sk-btn--ghost" to={`${roster}&herramienta=inscripcion`}>Link de inscripción</Link>
              </>}
              <Button variant="ghost" disabled={busy} onClick={() => { setEditing(team.id); setError(""); }}>Editar equipo</Button>
            </div>)}
          </li>;
        })}
      </ul>
      {filtered.length > pageSize && <div className="sk-row">
        <Button variant="ghost" disabled={busy || page === 0} onClick={() => setPage(page - 1)}>Equipos anteriores</Button>
        <Button variant="ghost" disabled={busy || filtered.length <= (page + 1) * pageSize} onClick={() => setPage(page + 1)}>Más equipos</Button>
      </div>}
    </Card>}
  </>;
}

function NewTeam({ orgId, leagues, competitions, categories, blocked, preset, saved }: Props & {
  categories: Category[]; preset?: Category; saved: (message: string) => void;
}) {
  const available = leagues.filter((l) => l.status === "active");
  const [league, setLeague] = useState(competitions.find((c) => c.id === preset?.competition_id)?.league ?? available[0]?.id ?? "");
  const events = competitions.filter((c) => c.league === league && ["Fase regular", "Liguilla"].includes(c.phase));
  const [competition, setCompetition] = useState(preset?.competition_id ?? "");
  const [category, setCategory] = useState(preset?.id ?? "");
  const [team, setTeam] = useState(() => newTeam());
  const [logo, setLogo] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = events.find((c) => c.id === competition) ?? events[0];
  const groups = categories.filter((c) => c.competition_id === current?.id && c.paid_at && !blocked.has(c.id));
  const group = groups.find((c) => c.id === category) ?? groups[0];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!current || !group || busy) return;
    if (team.name.trim().length < 2) return setError("Escribe al menos dos caracteres para el nombre del equipo.");
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("create_category_team", {
        p_org: orgId, p_league: league, p_competition: current.id, p_category: group.id, p_name: team.name.trim(),
        p_short_name: team.short_name?.trim() ?? "", p_color: team.primary_color ?? "",
      });
      if (result.error) return setError(result.error.code === "23505" ? "Ya hay un equipo con ese nombre en la liga."
        : friendlyError(result.error) ?? "No se pudo inscribir el equipo. Revisa la licencia y el cupo.");
      const message = `${team.name} quedó inscrito en ${group.name}.`;
      if (logo) {
        try { await uploadTeamLogo(orgId, result.data, logo, null); }
        catch { return saved(message + " El escudo no se pudo subir. Intenta de nuevo desde Editar equipo."); }
      }
      saved(message);
    } finally { setBusy(false); }
  }
  if (preset && group?.id !== preset.id) return <Alert tone="warning">La categoría necesita una licencia vigente para inscribir equipos.{" "}
    <Link to={`/panel/${orgId}/torneos/${preset.competition_id}`}>Ver torneo</Link></Alert>;
  return <Card title="Nuevo equipo">
    <form className="sk-stack" onSubmit={submit}>
      <div className="builder-grid">
        <Select label="Liga" value={league} disabled={busy || !!preset} onChange={(e) => { setLeague(e.target.value); setCompetition(""); setCategory(""); }}>
          {available.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
        <Select label="Competición" value={current?.id ?? ""} disabled={busy || !!preset} onChange={(e) => { setCompetition(e.target.value); setCategory(""); }}>
          {events.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.season}</option>)}
        </Select>
        <Select label="Categoría" value={group?.id ?? ""} disabled={busy || !!preset} onChange={(e) => setCategory(e.target.value)}>
          {groups.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      {!group ? <p>Primero necesitas una categoría activa. <Link to={`/panel/${orgId}/torneos${current ? "/" + current.id : ""}`}>Ir a torneos</Link></p> : <>
        <TeamFields value={team} onChange={setTeam} />
        <LogoPick team={team} index={0} file={logo} onLogo={(file) => setLogo(file ?? undefined)} />
        <div><Button type="submit" disabled={busy}>{busy ? "Guardando…" : "Crear equipo"}</Button></div>
      </>}
      {error && <Alert tone="danger">{error}</Alert>}
    </form>
  </Card>;
}
