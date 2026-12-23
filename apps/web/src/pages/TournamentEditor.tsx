import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Skeleton } from "@silkka/ui";
import { resolveRulebook } from "@silkka/shared";
import { RulesList } from "../components/RulesList.tsx";
import { ChoiceStrip } from "../components/TournamentFilters.tsx";
import { categoryIndex, EnrollTeams, LicenseStatus, TournamentCategories } from "../components/TournamentCategories.tsx";
import { Crest } from "../components/Scoreboard.tsx";
import { leagueSettings, type BuilderData } from "../lib/league-builder.ts";
import { readAll } from "../lib/league-data.ts";
import { supabase } from "../lib/supabase.ts";
import { expiredOn } from "../lib/tournament-term.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { BuilderPage } from "./LeagueBuilder.tsx";
import { EditorSection, POINTS, TIEBREAKERS } from "./LeagueBuilderFields.tsx";
import { CompetitionForm, Regenerate } from "./LeagueEditor.tsx";
import "./tournaments.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

/** Editor del torneo: todo lo del día a día, ordenado por categoría. La liga solo organiza. */
export function TournamentEditor() {
  const { orgId = "", competitionId = "" } = useParams();
  return <BuilderPage title="Configurar torneo" back={`/panel/${orgId}/torneos/${competitionId}`}>{(data, reload) =>
    <EditableTournament key={competitionId} data={data} competitionId={competitionId} reloadBuilder={reload} />
  }</BuilderPage>;
}

async function load(orgId: string, competitionId: string) {
  const competition = must(await supabase.from("competitions").select("*")
    .eq("organization_id", orgId).eq("id", competitionId).single());
  const season = must(await supabase.from("seasons").select("*").eq("organization_id", orgId).eq("id", competition.season_id).single());
  const [league, seasons, teams, categories, letters, terms] = await Promise.all([
    supabase.from("leagues").select("*").eq("organization_id", orgId).eq("id", season.league_id).single().then(must),
    supabase.from("seasons").select("*").eq("organization_id", orgId).eq("league_id", season.league_id).order("starts_on", { ascending: false }).then(must),
    readAll((a, b) => supabase.from("teams").select("*").eq("organization_id", orgId).eq("league_id", season.league_id)
      .order("name").order("id").range(a, b)),
    categoryIndex(orgId, competitionId),
    supabase.from("tournament_letters").select("category_id").eq("organization_id", orgId).eq("competition_id", competitionId).then(must),
    supabase.rpc("tournament_terms", { p_org: orgId }).then(must),
  ]);
  return { competition, season, league, seasons, teams, categories, blocked: new Set(letters.map((l) => l.category_id)), terms: terms[0] };
}

function EditableTournament({ data, competitionId, reloadBuilder }: { data: BuilderData; competitionId: string; reloadBuilder: () => void }) {
  const orgId = data.org.id;
  const [params, setParams] = useSearchParams();
  const state = useAsync(() => load(orgId, competitionId), [orgId, competitionId]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <BrandLoader />;
  const { competition, season, league, seasons, teams, categories, blocked, terms } = state.data;
  const expired = expiredOn(competition.ends_on, data.org.timezone);
  const open = competition.status === "active" && !competition.finished_at && !competition.champion_team_id && !blocked.has(null) && !expired;
  const selectedId = params.get("categoria") ?? "";
  const category = categories.find((c) => c.id === selectedId) ?? categories.find((c) => c.paid_at) ?? categories[0];
  const writable = open && !!terms?.writable && !!category && !blocked.has(category.id) && !!category.paid_at;
  const enrolled = category ? teams.filter((t) => category.ids.has(t.id)) : [];
  const base = `/panel/${orgId}`;
  const scope = category ? `torneo=${competitionId}&categoria=${category.id}` : `torneo=${competitionId}`;
  const settings = leagueSettings(league.settings);
  function choose(id: string) {
    const next = new URLSearchParams(params);
    next.set("categoria", id);
    setParams(next, { replace: true });
  }
  const refresh = () => { state.reload(); reloadBuilder(); };

  return <div className="sk-stack tournament-editor">
    <div className="sk-stack">
      <h2>{competition.name}</h2>
      <p className="sk-muted">{league.name} · {season.name}{!open && " · Solo lectura"}</p>
      {categories.length > 0 && <>
        <span className="sk-label" id="editor-categories">Categoría</span>
        <ChoiceStrip label="Categorías del torneo" options={categories} value={category?.id ?? ""} onChange={choose} />
        {category && <LicenseStatus paid={!!category.paid_at} count={category.ids.size} expired={expired} blocked={blocked.has(category.id) || blocked.has(null)} />}
      </>}
    </div>

    <EditorSection section="datos" title="Datos del torneo">
      {open ? <CompetitionForm months={data.months} orgId={orgId} record={competition} seasons={seasons} modality={league.modality}
        leaguePlayMinutes={settings.play_minutes} onSaved={() => state.reload()} />
        : <p>El torneo está en solo lectura. <Link to={`${base}/torneos/${competitionId}`}>Ver historial</Link></p>}
    </EditorSection>

    <EditorSection section="categorias" title="Categorías">
      <TournamentCategories embedded org={orgId} competition={competitionId} league={league.id} blocked={blocked}
        expired={expired} open={open} onChanged={refresh} />
    </EditorSection>

    <EditorSection section="equipos" title={category ? `Equipos · ${category.name}` : "Equipos"}>
      {!category ? <p>Crea una categoría para inscribir equipos.</p> : <>
        {writable && <div className="sk-row">
          <Link className="sk-btn sk-btn--accent" to={`${base}/equipos?${scope}&herramienta=nuevo`}>Nuevo equipo</Link>
          <Link className="sk-btn sk-btn--ghost" to={`${base}/equipos?${scope}&herramienta=inscripcion`}>Inscripción en línea</Link>
        </div>}
        {enrolled.length ? <ul className="account-list org-teams">
          {enrolled.map((team) => {
            const roster = `${base}/jugadores?equipo=${team.id}&categoria=${category.id}`;
            return <li key={team.id}>
              <span className="team-label"><Crest team={team} size="sm" /><strong>{team.name}</strong></span>
              <div className="sk-row">
                <Link className="sk-btn sk-btn--secondary" to={roster}>Ver plantilla</Link>
                {writable && <>
                  <Link className="sk-btn sk-btn--ghost" to={`${roster}&herramienta=agregar`}>Agregar jugador</Link>
                  <Link className="sk-btn sk-btn--ghost" to={`${roster}&herramienta=inscripcion`}>Link de inscripción</Link>
                  <Link className="sk-btn sk-btn--ghost" to={`${base}/ligas/${league.id}?seccion=equipos&equipo=${team.id}`}>Editar equipo</Link>
                </>}
              </div>
            </li>;
          })}
        </ul> : <p>Todavía no hay equipos inscritos en {category.name}.</p>}
        {writable && terms && <>
          <h3>Inscribir equipos de la liga</h3>
          <EnrollTeams org={orgId} competition={competitionId} category={category.id} count={category.ids.size}
            max={terms.max_category_teams} available={teams.filter((t) => t.status === "active" && !category.ids.has(t.id))}
            onSaved={refresh} />
        </>}
        {!category.paid_at && <p>Activa la licencia de {category.name} en «Categorías» para inscribir equipos.</p>}
      </>}
    </EditorSection>

    <EditorSection section="jugadores" title={category ? `Jugadores · ${category.name}` : "Jugadores"}>
      {!category ? <p>Crea una categoría para registrar jugadores.</p>
        : <CategoryPlayers orgId={orgId} competitionId={competitionId} categoryId={category.id} teams={enrolled} writable={writable} />}
    </EditorSection>

    <EditorSection section="calendario" title={category ? `Calendario · ${category.name}` : "Calendario"}>
      {!category ? <p>Crea una categoría para armar su calendario.</p>
        : params.get("seccion") === "calendario" && <Regenerate key={category.id} competition={competition} category={category}
          season={{ ...season, starts_on: competition.starts_on, ends_on: competition.ends_on }}
          teams={teams.filter((t) => t.status === "active")} data={data} modality={league.modality} onSaved={state.reload} />}
      <Link to={`${base}/partidos?${scope}`}>Ver partidos, fechas y árbitros de {category?.name ?? "este torneo"}</Link>
    </EditorSection>

    <EditorSection section="reglas" title="Reglas">
      <p>Este torneo usa las reglas de {league.name} como base.</p>
      <dl className="tournament-rules">
        <dt>Puntos</dt><dd>{(Object.keys(POINTS) as (keyof typeof POINTS)[]).map((k) => `${POINTS[k]} ${settings.points[k]}`).join(" · ")}</dd>
        <dt>Desempate</dt><dd>{settings.tiebreakers.filter((t) => t !== "points").map((t) => TIEBREAKERS[t]).join(", ") || "Sin criterios"}</dd>
      </dl>
      <div className="sk-row">
        <Link className="sk-btn sk-btn--ghost" to={`${base}/ligas/${league.id}?seccion=datos`}>Cambiar en Editar liga</Link>
        <Link className="sk-btn sk-btn--primary" to={`${base}/reglas?liga=${league.id}&torneo=${competitionId}`}>Editar reglas</Link>
      </div>
      <RulesList rules={resolveRulebook(league.modality, league.settings, competition.rules).rules} />
    </EditorSection>
  </div>;
}

function CategoryPlayers({ orgId, competitionId, categoryId, teams, writable }: {
  orgId: string; competitionId: string; categoryId: string; teams: { id: string; name: string; logo_path: string | null }[]; writable: boolean;
}) {
  const state = useAsync(async () => {
    const members = await readAll((a, b) => supabase.from("tournament_category_players").select("player_id")
      .eq("organization_id", orgId).eq("competition_id", competitionId).eq("category_id", categoryId).order("player_id").range(a, b));
    const ids = members.map((m) => m.player_id);
    const rows = [];
    for (let i = 0; i < ids.length; i += 100) {
      rows.push(...must(await supabase.from("players").select("id,first_name,last_name,jersey_number,team_id")
        .eq("organization_id", orgId).in("id", ids.slice(i, i + 100))));
    }
    return rows.sort((a, b) => a.last_name.localeCompare(b.last_name, "es-MX"));
  }, [orgId, competitionId, categoryId]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={3} />;
  const players = state.data;
  if (!teams.length) return <p>Inscribe equipos para ver sus jugadores.</p>;
  return <div className="sk-stack">
    <p className="sk-help">{players.length} {players.length === 1 ? "jugador registrado" : "jugadores registrados"} en esta categoría.</p>
    {teams.map((team) => {
      const roster = players.filter((p) => p.team_id === team.id);
      const link = `/panel/${orgId}/jugadores?equipo=${team.id}&categoria=${categoryId}`;
      return <details key={team.id} className="category-team">
        <summary><span className="team-label"><Crest team={team} size="sm" />{team.name}</span> <small className="sk-muted">{roster.length}</small></summary>
        {roster.length ? <ul className="plain-list category-list">{roster.map((p) => <li key={p.id}>
          {p.jersey_number != null && <strong>{p.jersey_number} </strong>}{p.first_name} {p.last_name}
        </li>)}</ul> : <p className="sk-muted">Sin jugadores todavía.</p>}
        {writable && <Link className="sk-btn sk-btn--ghost" to={`${link}&herramienta=agregar`}>Agregar jugador</Link>}
      </details>;
    })}
  </div>;
}
