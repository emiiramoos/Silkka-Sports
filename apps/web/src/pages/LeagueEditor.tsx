import { TournamentCategories } from "../components/TournamentCategories.tsx";
import { TournamentDates } from "../components/TournamentDates.tsx";
import { expiredOn, shortDate } from "../lib/tournament-term.ts";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Button, Skeleton } from "@silkka/ui";
import {
  calendarRules, checkSaved, generateCalendar, leagueSettings, newTeam, newVenue, schedulePayload, validateTimezone,
  type BuilderData, type Calendar, type Competition, type League, type Season, type Team, type Venue,
} from "../lib/league-builder.ts";
import { supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { readAll } from "../lib/league-data.ts";
import { Crest } from "../components/Scoreboard.tsx";
import { removeTeamLogo, uploadTeamLogo } from "../lib/team-logos.ts";
import { BuilderPage } from "./LeagueBuilder.tsx";
import {
  CalendarPreview, CalendarRulesFields, Check, CompetitionFields, EditorSection, TimeZoneField, KnockoutPreview, LeagueFields,
  SeasonFields, Select, TeamFields, validateVenue, VenueFields,
} from "./LeagueBuilderFields.tsx";

function SaveForm({ children, label = "Guardar cambios", save }: { children: ReactNode; label?: string; save: () => Promise<void> }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setStatus("");
    setError("");
    setBusy(true);
    try {
      await save();
      setStatus("Cambios guardados.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron guardar los cambios.");
    } finally { setBusy(false); }
  }
  return <form className="sk-stack" onSubmit={submit} onChange={() => setStatus("")}>
    {children}
    {error && <Alert tone="danger">{error}</Alert>}
    {status && <p role="status">{status}</p>}
    <Button type="submit" disabled={busy}>{busy ? "Guardando…" : label}</Button>
  </form>;
}

export function LeagueEditor() {
  const { leagueId = "" } = useParams();
  return <BuilderPage title="Editar liga">{(data, reload) =>
    <EditableLeague key={leagueId} data={data} leagueId={leagueId} reloadBuilder={reload} />
  }</BuilderPage>;
}

function EditableLeague({ data, leagueId, reloadBuilder }: { data: BuilderData; leagueId: string; reloadBuilder: () => void }) {
  const orgId = data.org.id;
  const [params, setParams] = useSearchParams();
  const state = useAsync(async () => {
    const league = must(await supabase.from("leagues").select("*").eq("organization_id", orgId).eq("id", leagueId).single());
    const [seasonRows, teamRows, disabled] = await Promise.all([
      supabase.from("seasons").select("*").eq("organization_id", orgId).eq("league_id", leagueId).order("starts_on", { ascending: false }),
      supabase.from("teams").select("*").eq("organization_id", orgId).eq("league_id", leagueId).order("name"),
      readAll((a, b) => supabase.from("tournament_letters").select("competition_id,category_id").eq("organization_id", orgId)
        .order("id").range(a, b)),
    ]);
    const seasons = must(seasonRows);
    const competitions = seasons.length ? must(await supabase.from("competitions").select("*")
      .eq("organization_id", orgId).in("season_id", seasons.map((season) => season.id)).order("name")) : [];
    return { league, seasons, competitions, disabled, teams: must(teamRows) };
  }, [orgId, leagueId]);
  const [seasonId, setSeason] = useState("");
  const competitionId = params.get("competicion") ?? "";
  function setCompetition(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("competicion", id); else next.delete("competicion");
    setParams(next, { replace: true });
  }
  const [venueId, setVenue] = useState("");
  const teamId = params.get("equipo") ?? "";
  function setTeam(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("equipo", id); else next.delete("equipo");
    setParams(next, { replace: true });
  }
  const [calendarId, setCalendar] = useState("");
  const refresh = () => { state.reload(); reloadBuilder(); };

  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={6} />;
  const { league, seasons, competitions, teams } = state.data;
  const season = seasons.find((item) => item.id === seasonId);
  const competition = competitions.find((item) => item.id === competitionId);
  const blocked = new Set(state.data.disabled.filter((row) => row.competition_id === competitionId).map((row) => row.category_id));
  const venue = data.venues.find((item) => item.id === venueId);
  const team = teams.find((item) => item.id === teamId);
  const calendarCompetition = competitions.find((item) => item.id === calendarId);
  const calendarSeason = seasons.find((item) => item.id === calendarCompetition?.season_id);
  const calendarKey = calendarCompetition && JSON.stringify([
    calendarCompetition.id, calendarCompetition.format, calendarSeason, teams, data.venues, data.org.timezone,
    { ...calendarRules(league.modality, calendarCompetition.rules), bracket: undefined },
  ]);

  return <>
    <div className="sk-row">
      <h2>{league.name}</h2>
      {league.is_public && <Link className="sk-btn sk-btn--ghost" to={`/l/${data.org.slug}/${league.slug}`}>Portal público</Link>}
    </div>
    <EditorSection section="datos" title="Datos y reglas de la liga"><LeagueForm record={league} onSaved={state.reload} /></EditorSection>
    <EditorSection section="temporadas" title="Temporadas">
      <Select label="Temporada a editar" value={seasonId} onChange={(e) => setSeason(e.target.value)}>
        <option value="">Nueva temporada</option>
        {seasons.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
      <SeasonForm key={season?.id ?? "new"} orgId={orgId} leagueId={leagueId} record={season}
        onSaved={(id) => { setSeason(id); state.reload(); }} />
    </EditorSection>
    <EditorSection section="competiciones" title="Competiciones">
      {seasons.length ? <>
        <Select label="Competición a editar" value={competitionId} onChange={(e) => setCompetition(e.target.value)}>
          <option value="">Nueva competición</option>
          {competitions.map((item) => <option key={item.id} value={item.id}>{item.name} · {seasons.find((s) => s.id === item.season_id)?.name}</option>)}
        </Select>
        {competition && (blocked.has(null) || expiredOn(competition.ends_on, data.org.timezone))
          ? <Link to={`/panel/${orgId}/torneos/${competition.id}`}>Torneo en solo lectura · Ver historial</Link>
          : <CompetitionForm months={data.months} key={competition?.id ?? "new"} orgId={orgId} record={competition} seasons={seasons} modality={league.modality} leaguePlayMinutes={leagueSettings(league.settings).play_minutes}
          onSaved={(id) => { setCompetition(id); state.reload(); }} />}
        {competition && params.get("seccion") === "competiciones" && <TournamentCategories key={competition.id}
          org={orgId} competition={competition.id} league={leagueId} blocked={blocked}
          expired={expiredOn(competition.ends_on, data.org.timezone)}
          open={competition.status === "active" && !competition.finished_at && !competition.champion_team_id &&
            !blocked.has(null) && !expiredOn(competition.ends_on, data.org.timezone)} />}
      </> : <p>Agrega una temporada para crear su primera competición.</p>}
    </EditorSection>
    <EditorSection section="sedes" title="Sedes de la organización">
      <TimeZoneForm data={data} onSaved={reloadBuilder} />
      <Select label="Sede a editar" value={venueId} onChange={(e) => setVenue(e.target.value)}>
        <option value="">Nueva sede</option>
        {data.venues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
      <VenueForm key={venue?.id ?? "new"} orgId={orgId} record={venue}
        onSaved={(id) => { setVenue(id); reloadBuilder(); }} />
    </EditorSection>
    <EditorSection section="equipos" title="Equipos">
      <p>{data.activeTeams} de {data.maxTeams} equipos de tu plan</p>
      <Select label="Equipo a editar" value={teamId} onChange={(e) => setTeam(e.target.value)}>
        <option value="">Nuevo equipo</option>
        {teams.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === "withdrawn" ? " (baja)" : ""}</option>)}
      </Select>
      <TeamForm key={team?.id ?? "new"} orgId={orgId} leagueId={leagueId} record={team}
        onSaved={(id) => { setTeam(id); refresh(); }} />
      <TeamLogoEditor key={team?.id ?? "unsaved"} orgId={orgId} team={team} onSaved={state.reload} />
    </EditorSection>
    <EditorSection section="calendario" title="Calendario">
      <Select label="Competición para el calendario" value={calendarId} onChange={(e) => setCalendar(e.target.value)}>
        <option value="">Elige una competición</option>
        {competitions.map((item) => <option key={item.id} value={item.id}>{item.name} · {seasons.find((s) => s.id === item.season_id)?.name}</option>)}
      </Select>
      {calendarCompetition && calendarSeason &&
        <Regenerate key={calendarKey}
          competition={calendarCompetition} season={{ ...calendarSeason, starts_on: calendarCompetition.starts_on, ends_on: calendarCompetition.ends_on }} teams={teams.filter((item) => item.status === "active")}
          data={data} modality={league.modality} onSaved={state.reload} />}
    </EditorSection>
  </>;
}

function RecordStatus({ value, onChange }: { value: Tables<"leagues">["status"]; onChange: (value: Tables<"leagues">["status"]) => void }) {
  return <Select label="Estado" value={value} onChange={(e) => onChange(e.target.value === "active" ? "active" : "archived")}>
    <option value="active">Activo</option><option value="archived">Archivado</option>
  </Select>;
}

function LeagueForm({ record, onSaved }: { record: Tables<"leagues">; onSaved: () => void }) {
  const [value, setValue] = useState<League>({ ...record, settings: leagueSettings(record.settings) });
  const [status, setStatus] = useState(record.status);
  return <SaveForm save={async () => {
    if (value.name.trim().length < 2) throw new Error("Indica el nombre de la liga.");
    const { name, modality, gender, is_public, settings } = value;
    checkSaved(await supabase.from("leagues").update({ name: name.trim(), modality, gender, is_public, settings: { ...settings }, status })
      .eq("organization_id", record.organization_id).eq("id", record.id).select("id").single());
    onSaved();
  }}>
    <LeagueFields value={value} onChange={setValue} /><RecordStatus value={status} onChange={setStatus} />
  </SaveForm>;
}

function SeasonForm({ orgId, leagueId, record, onSaved }: {
  orgId: string; leagueId: string; record?: Tables<"seasons">; onSaved: (id: string) => void;
}) {
  const [value, setValue] = useState<Season>(record ?? { name: "", starts_on: null, ends_on: null });
  const [status, setStatus] = useState(record?.status ?? "active");
  return <SaveForm save={async () => {
    if (!value.name.trim()) throw new Error("Indica el nombre de la temporada.");
    const fields = { name: value.name.trim(), starts_on: value.starts_on, ends_on: value.ends_on, status };
    const query = record
      ? supabase.from("seasons").update(fields).eq("id", record.id).eq("organization_id", orgId)
      : supabase.from("seasons").insert({ ...fields, league_id: leagueId, organization_id: orgId });
    const result = await query.select("id").single();
    checkSaved(result);
    onSaved(must(result).id);
  }}>
    <SeasonFields value={value} onChange={setValue} requireDates={false} /><RecordStatus value={status} onChange={setStatus} />
  </SaveForm>;
}

function competitionValue(modality: League["modality"], record?: Tables<"competitions">): Competition {
  return {
    name: record?.name ?? "", category: record?.category ?? "",
    format: record?.format ?? "round_robin", rules: calendarRules(modality, record?.rules),
  };
}

function CompetitionForm({ months, orgId, record, seasons, modality, leaguePlayMinutes, onSaved }: {
  months: number; orgId: string; record?: Tables<"competitions">; seasons: Tables<"seasons">[]; modality: League["modality"]; leaguePlayMinutes: number; onSaved: (id: string) => void;
}) {
  const [dates, setDates] = useState({ starts_on: "", ends_on: "" });
  const [value, setValue] = useState(() => competitionValue(modality, record));
  const [seasonId, setSeason] = useState(record?.season_id ?? seasons[0]?.id ?? "");
  const [status, setStatus] = useState(record?.status ?? "active");
  return <SaveForm save={async () => {
    if (!value.name.trim()) throw new Error("Indica el nombre de la competición.");
    const { bracket: _previewBracket, ...rules } = value.rules;
    const bracket = value.format === "knockout" ? calendarRules(modality, record?.rules).bracket : undefined;
    const fields = { ...value, name: value.name.trim(), category: value.category?.trim() || null, status,
      rules: { ...rules, bracket: bracket?.map((match) => ({ ...match })) } };
    const query = record
      ? supabase.from("competitions").update(fields).eq("id", record.id).eq("organization_id", orgId)
      : supabase.from("competitions").insert({ ...fields, ...dates, season_id: seasonId, organization_id: orgId });
    const result = await query.select("id").single();
    checkSaved(result);
    onSaved(must(result).id);
  }}>
    {!record && <Select label="Temporada de la competición" value={seasonId} required onChange={(e) => setSeason(e.target.value)}>
      {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
    </Select>}
    {record ? <p>Vigencia del {shortDate(record.starts_on)} al {shortDate(record.ends_on)}</p>
      : <TournamentDates value={dates} onChange={setDates} months={months} />}
    <CompetitionFields value={value} onChange={setValue} leaguePlayMinutes={leaguePlayMinutes} />
    <CalendarRulesFields value={value.rules} onChange={(rules) => setValue({ ...value, rules })} />
    <RecordStatus value={status} onChange={setStatus} />
  </SaveForm>;
}

function VenueForm({ orgId, record, onSaved }: { orgId: string; record?: Venue; onSaved: (id: string) => void }) {
  const [value, setValue] = useState(() => record ?? newVenue());
  return <SaveForm save={async () => {
    validateVenue(value);
    const { availability, ...venue } = value;
    const result = await supabase.rpc("save_league_venue", {
      p_org: orgId, p_venue: venue, p_availability: availability.map((window) => ({ ...window })),
    });
    checkSaved(result);
    onSaved(must(result));
  }}><VenueFields value={value} onChange={setValue} /></SaveForm>;
}

function TeamForm({ orgId, leagueId, record, onSaved }: {
  orgId: string; leagueId: string; record?: Tables<"teams">; onSaved: (id: string) => void;
}) {
  const [value, setValue] = useState<Team>(() => record ?? newTeam());
  const [withdrawn, setWithdrawn] = useState(record?.status === "withdrawn");
  return <SaveForm save={async () => {
    if (value.name.trim().length < 2) throw new Error("Indica el nombre del equipo.");
    const fields = { name: value.name.trim(), short_name: value.short_name?.trim() || null, primary_color: value.primary_color,
      status: withdrawn ? "withdrawn" as const : "active" as const,
      withdrawn_at: withdrawn ? record?.withdrawn_at ?? new Date().toISOString() : null };
    const query = record
      ? supabase.from("teams").update(fields).eq("id", record.id).eq("organization_id", orgId)
      : supabase.from("teams").insert({ ...fields, id: value.id, league_id: leagueId, organization_id: orgId });
    const result = await query.select("id").single();
    checkSaved(result);
    onSaved(must(result).id);
  }}>
    <TeamFields value={value} onChange={setValue} />
    {record && <Check label="Dar de baja al equipo" checked={withdrawn} onChange={(e) => setWithdrawn(e.target.checked)} />}
  </SaveForm>;
}

function TeamLogoEditor({ orgId, team, onSaved }: {
  orgId: string; team?: Tables<"teams">; onSaved: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [logoPath, setLogoPath] = useState(team?.logo_path ?? null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function change(file: File | null) {
    if (!team || working) return;
    setWorking(true);
    setError("");
    try {
      if (file) setLogoPath(await uploadTeamLogo(orgId, team.id, file, logoPath));
      else {
        await removeTeamLogo(team.id, logoPath);
        setLogoPath(null);
      }
      onSaved();
    } catch {
      setError(file ? "No se pudo subir el escudo. Elige un PNG, JPG o WebP de hasta 8 MB e intenta de nuevo."
        : "No se pudo quitar el escudo. Intenta de nuevo.");
    } finally {
      setWorking(false);
    }
  }

  return <div className="team-logo-editor">
    <Crest size="lg" team={{ name: team?.name ?? "", short_name: team?.short_name, logo_path: logoPath }} />
    <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp" disabled={!team || working}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void change(file);
      }} />
    <Button type="button" variant="ghost" disabled={!team || working} onClick={() => fileInput.current?.click()}>
      {logoPath ? "Cambiar escudo" : "Subir escudo"}
    </Button>
    <Button type="button" variant="danger" disabled={!team || !logoPath || working} onClick={() => void change(null)}>Quitar escudo</Button>
    {error && <Alert tone="danger">{error}</Alert>}
  </div>;
}

function TimeZoneForm({ data, onSaved }: { data: BuilderData; onSaved: () => void }) {
  const [timezone, setTimezone] = useState(data.org.timezone);
  return <SaveForm label="Guardar zona horaria" save={async () => {
    const name = timezone.trim();
    validateTimezone(name);
    checkSaved(await supabase.rpc("set_league_timezone", { p_org: data.org.id, p_timezone: name }));
    onSaved();
  }}>
    <TimeZoneField value={timezone} onChange={setTimezone} />
    <p className="sk-help">Se usa para mostrar las horas del portal y generar los próximos calendarios.</p>
  </SaveForm>;
}

function Regenerate({ competition, season, teams: leagueTeams, data, modality, onSaved }: {
  competition: Tables<"competitions">; season: Season; teams: Team[]; data: BuilderData; modality: League["modality"]; onSaved: () => void;
}) {
  const state = useAsync(async () => {
    const letters = must(await supabase.from("tournament_letters").select("category_id")
      .eq("organization_id", data.org.id).eq("competition_id", competition.id));
    const blocked = new Set(letters.map((l) => l.category_id));
    const readOnly = blocked.has(null) || expiredOn(competition.ends_on, data.org.timezone);
    const allowed = must(await supabase.rpc("league_can_regenerate", { p_competition: competition.id }));
    const enrolled = data.license ? await readAll((a, b) => supabase.from("tournament_category_teams")
      .select("team_id,category_id").eq("organization_id", data.org.id).eq("competition_id", competition.id)
      .order("category_id").order("team_id").range(a, b)) : null;
    return { allowed, readOnly, ids: enrolled && new Set(enrolled.filter((t) => !blocked.has(t.category_id)).map((t) => t.team_id)) };
  }, [competition.id, data.org.id, data.license]);
  const teams = leagueTeams.filter((t) => !state.data?.ids || state.data.ids.has(t.id));
  const [selected, setSelected] = useState(data.venues.filter((venue) => venue.availability.length).map((venue) => venue.id));
  const savedRules = competitionValue(modality, competition).rules;
  const [bracket, setBracket] = useState(savedRules.bracket);
  const [calendar, setCalendar] = useState<Calendar>();
  const [error, setError] = useState("");
  const [seed, setSeed] = useState(1);
  const [saved, setSaved] = useState<number>();
  const [checking, setChecking] = useState(false);
  const venues = data.venues.filter((item) => selected.includes(item.id));
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.loading) return <Skeleton />;
  if (state.data?.readOnly) return <p>Torneo en solo lectura. El calendario se conserva para consulta.</p>;
  const savedBracket = competition.format === "knockout" && bracket && <KnockoutPreview bracket={bracket} teams={teams} />;
  if (!state.data?.allowed) return <>
    <p>El calendario contiene partidos iniciados, con resultado o con eventos.</p>
    {savedBracket}
  </>;
  return <div className="sk-stack">
    {data.license && <Link to={`/panel/${data.org.id}/torneos/${competition.id}`}>{teams.length} equipos inscritos · Gestionar categorías</Link>}
    {!calendar && savedBracket}
    <p>Guardar el calendario sustituye los partidos programados de esta competición.</p>
    {data.venues.filter((venue) => venue.availability.length).map((venue) => <Check key={venue.id} label={venue.name}
      checked={selected.includes(venue.id)} disabled={checking} onChange={(e) => {
        setSelected(e.target.checked ? [...selected, venue.id] : selected.filter((id) => id !== venue.id));
        setCalendar(undefined);
        setSaved(undefined);
        setError("");
      }} />)}
    <Button type="button" variant="ghost" disabled={checking} onClick={async () => {
      setError("");
      setSaved(undefined);
      setCalendar(undefined);
      setChecking(true);
      try {
        setCalendar(await generateCalendar({
          competition: competitionValue(modality, competition), season, teams, venues, timezone: data.org.timezone, seed,
          orgId: data.org.id, replacing: competition.id,
        }));
        setSeed(seed + 1);
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
      finally { setChecking(false); }
    }}>{checking ? "Preparando calendario…" : "Regenerar calendario"}</Button>
    {error && <Alert tone="danger">{error}</Alert>}
    {saved !== undefined && <p role="status">{saved} partidos guardados.</p>}
    {calendar && <>
      <CalendarPreview calendar={calendar} teams={teams} venues={venues} timezone={data.org.timezone} />
      <SaveForm label="Guardar calendario" save={async () => {
        const result = await supabase.rpc("regenerate_league_schedule", {
          p_competition: competition.id, p_fixtures: schedulePayload(calendar),
          p_bracket: calendar.bracket?.map((match) => ({ ...match })) ?? null,
        });
        checkSaved(result);
        setSaved(must(result));
        setBracket(calendar.bracket);
        setCalendar(undefined);
        onSaved();
      }}>{null}</SaveForm>
    </>}
  </div>;
}
