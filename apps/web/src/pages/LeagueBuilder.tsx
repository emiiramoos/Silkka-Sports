import { CategoryActions } from "../components/TournamentCategories.tsx";
import { BackLink } from "../components/BackLink.tsx";
import { TermNotice } from "../components/TournamentDates.tsx";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { extraPrice } from "../components/CompetitionSlots.tsx";
import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Button, Card } from "@silkka/ui";
import {
  checkSaved, generateCalendar, loadBuilder, newDraft, newVenue, schedulePayload, validateTimezone,
  type BuilderData, type Calendar, type Draft,
} from "../lib/league-builder.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { uploadTeamLogo } from "../lib/team-logos.ts";
import {
  BulkTeams, CalendarPreview, CalendarRulesFields, Check, CompetitionFields, FORMATS,
  TimeZoneField, LeagueFields, SeasonFields, validateVenue, VenueFields,
} from "./LeagueBuilderFields.tsx";
import "./league-builder.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const STEPS = ["Liga", "Temporada", "Competición", "Sedes y horarios", "Equipos", "Calendario", "Revisión y publicación"];

export function BuilderPage({ title, back, children }: { title: string; back?: string; children: (data: BuilderData, reload: () => void) => ReactNode }) {
  const { orgId = "" } = useParams();
  const [params] = useSearchParams();
  const parent = params.get("seccion") === "equipos" ? "equipos" : "torneos";
  const state = useAsync(() => loadBuilder(orgId), [orgId]);
  return <section className="sk-container section sk-stack builder">
    <BackLink className="builder__back" fallback={back ?? `/panel/${orgId}/${parent}`} />
    <h1>{title}</h1>
    {state.error ? <Alert tone="danger">{state.error}</Alert>
      : state.data?.org.id === orgId ? children(state.data, state.reload) : <BrandLoader />}
  </section>;
}

export function LeagueBuilder() {
  const { session } = useSession();
  return <BuilderPage title="Configurar primera liga">{(data) => data.firstLeague && (data.firstLeague.seasons.length || data.activeTeams)
    ? <Link to={`/panel/${data.org.id}/torneos/nuevo`}>Armar torneo</Link> : <Wizard key={`${session?.user.id}:${data.org.id}`} data={data}
    storageKey={`silkka:league-builder:v1:${session?.user.id}:${data.org.id}`} />}</BuilderPage>;
}

function readDraft(key: string, timezone: string, first: BuilderData["firstLeague"]): Draft {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const draft = JSON.parse(raw) as Draft;
      if (draft.id && draft.competition && draft.season && Array.isArray(draft.selected) && STEPS[draft.step]) {
        return { ...draft, teamList: draft.teamList ?? "" };
      }
    }
  } catch { /* El asistente puede continuar si el almacenamiento está deshabilitado. */ }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const preferred = zone && zone !== "UTC" ? zone : timezone || "America/Mexico_City";
  const draft = newDraft(preferred);
  if (preferred !== timezone) draft.timezone = preferred;
  if (first) {
    const { id, name, modality, gender } = first;
    Object.assign(draft, { id, name, modality, gender });
    draft.competition.rules.match_duration_minutes = modality === "f7" ? 60 : 105;
  }
  return draft;
}

function Wizard({ data, storageKey }: { data: BuilderData; storageKey: string }) {
  const [draft, setDraft] = useState(() => readDraft(storageKey, data.org.timezone, data.firstLeague));
  const [saved, setSaved] = useState<string>();
  const [category, setCategory] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [preview, setPreview] = useState<Calendar>();
  const [checking, setChecking] = useState(false);
  const [logos, setLogos] = useState<Map<string, File>>(() => new Map());
  const [logoWarning, setLogoWarning] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const { step } = draft;
  const needsCalendar = step >= 5;
  const timezone = draft.timezone?.trim() ?? data.org.timezone;
  const totalTeams = data.activeTeams + draft.teams.length;
  const allVenues = new Map(data.venues.map((venue) => [venue.id, venue]));
  draft.venues.forEach((venue) => allVenues.set(venue.id, venue));
  const selected = [...allVenues.values()].filter((venue) => draft.selected.includes(venue.id));

  useEffect(() => {
    try {
      if (saved) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch { setStorageAvailable(false); }
  }, [draft, saved, storageKey]);
  useEffect(() => { heading.current?.focus(); }, [step]);

  function patch(changes: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...changes }));
    setError("");
  }
  function calendar(seed: number) {
    return generateCalendar({ ...draft, seed, venues: selected, timezone, orgId: data.org.id });
  }
  // El paso guardado puede abrirse después de recargar el navegador.
  useEffect(() => {
    if (!needsCalendar || saved) return;
    let current = true;
    setChecking(true);
    setPreview(undefined);
    async function prepare() {
      const existing = await supabase.from("leagues").select("slug,seasons(id)").eq("organization_id", data.org.id).eq("id", draft.id).maybeSingle();
      checkSaved(existing);
      if (existing.data?.seasons.length) {
        if (current) setSaved(existing.data.slug);
      } else {
        const result = await calendar(draft.seed);
        if (current) setPreview(result);
      }
    }
    prepare().catch((e: unknown) => {
      if (current) setError(e instanceof Error ? e.message : "No se pudo generar el calendario.");
    }).finally(() => {
      if (current) setChecking(false);
    });
    return () => { current = false; };
  }, [needsCalendar, draft.seed, saved]); // La configuración solo se edita en los pasos anteriores.

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || saved) return;
    setError("");
    try {
      if (step === 0 && draft.name.trim().length < 2) throw new Error("Indica el nombre de la liga.");
      if (step === 1 && !draft.season.name.trim()) throw new Error("Indica el nombre de la temporada.");
      if (step === 2 && !draft.competition.name.trim()) throw new Error("Indica el nombre de la competición.");
      if (step === 3) {
        validateTimezone(timezone);
        if (!selected.length) throw new Error("Elige o agrega al menos una sede.");
        for (const venue of selected) {
          validateVenue(venue);
          if (!venue.availability.length) throw new Error(`Agrega un horario para ${venue.name}.`);
        }
      }
      if (step === 4) {
        if (draft.teamList.trim()) throw new Error("Pulsa Agregar equipos para guardar la lista antes de continuar.");
        const names = draft.teams.map((team) => team.name.trim().toLocaleLowerCase("es-MX"));
        if (names.length < 2 || names.some((name) => name.length < 2) || new Set(names).size !== names.length) {
          throw new Error("Agrega al menos dos equipos y verifica que los nombres sean distintos.");
        }
        if (data.license && draft.teams.length > data.license.max_category_teams) throw new Error(`La primera categoría admite hasta ${data.license.max_category_teams} equipos.`);
        if (totalTeams > data.maxTeams) throw new Error(`${totalTeams} de ${data.maxTeams} equipos de tu plan. Reduce la lista para continuar.`);
        if (draft.competition.format === "groups" && draft.competition.rules.group_count * 2 > names.length) {
          throw new Error("Cada grupo necesita al menos dos equipos.");
        }
        if (draft.competition.rules.qualifiers > names.length) throw new Error("Hay más plazas de liguilla que equipos.");
      }
      if (step === 5 && !preview) throw new Error("Genera un calendario válido para continuar.");
      if (step < STEPS.length - 1) {
        patch({ step: step + 1 });
        return;
      }
      if (!preview) throw new Error("Genera un calendario válido para publicar.");
      const result = preview;
      setBusy(true);
      const { selected: _, step: _step, seed: _seed, teamList: _teamList, ...payload } = draft;
      const publication = await supabase.rpc("publish_league", {
        p_org: data.org.id,
        p_draft: {
          ...payload,
          license_cents: data.license?.available_credits ? 0 : data.license?.category_price_cents,
          settings: { ...payload.settings },
          timezone: draft.timezone === undefined ? undefined : timezone,
          venues: payload.venues.filter((venue) => draft.selected.includes(venue.id))
            .map((venue) => ({ ...venue, availability: venue.availability.map((window) => ({ ...window })) })),
          competition: { ...draft.competition, rules: {
            ...draft.competition.rules, bracket: result.bracket?.map((match) => ({ ...match })),
          } },
        },
        p_fixtures: schedulePayload(result),
      });
      checkSaved(publication);
      const slug = must(publication);
      if (data.license && draft.teams[0]) {
        // publish_league devuelve el slug. El primer equipo recién creado identifica su categoría.
        const enrollment = await supabase.from("tournament_category_teams").select("category_id")
          .eq("organization_id", data.org.id).eq("team_id", draft.teams[0].id).single();
        setCategory(enrollment.data?.category_id);
      }
      const failed: string[] = [];
      for (const team of draft.teams) {
        const file = logos.get(team.id);
        if (!file) continue;
        try { await uploadTeamLogo(data.org.id, team.id, file, null); } catch { failed.push(team.name); }
      }
      if (failed.length) setLogoWarning(`No se pudo subir el escudo de ${failed.join(", ")}; puedes subirlo desde Editar liga.`);
      setSaved(slug);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la liga.");
    } finally { setBusy(false); }
  }

  if (saved) return <Card title="Liga creada">
    <div className="sk-stack">
      <p role="status">{draft.name} y su calendario están listos.</p>
      {category && <CategoryActions org={data.org.id} id={category} />}
      {logoWarning && <Alert tone="warning">{logoWarning}</Alert>}
      {draft.is_public && <Link className="sk-btn sk-btn--primary" to={`/l/${data.org.slug}/${saved}`}>Abrir portal público</Link>}
      <Link className="sk-btn sk-btn--ghost" to={`/panel/${data.org.id}/ligas/${draft.id}`}>Editar liga</Link>
    </div>
  </Card>;

  return <Card>
    <form className="sk-stack" onSubmit={advance}>
      <h2 ref={heading} tabIndex={-1}>{STEPS[step]}</h2>
      <label className="sk-field">Paso {step + 1} de {STEPS.length}
        <progress className="builder-progress" value={step + 1} max={STEPS.length} />
      </label>
      {!storageAvailable && <Alert tone="warning">El navegador no puede guardar tu borrador. Mantén abierta esta página.</Alert>}
      {step === 0 && <LeagueFields value={draft} onChange={(league) => patch({
        ...league,
        competition: league.modality === draft.modality && league.settings.play_minutes === draft.settings.play_minutes ? draft.competition : {
          ...draft.competition, rules: { ...draft.competition.rules, match_duration_minutes: Math.max(
            league.modality === draft.modality ? draft.competition.rules.match_duration_minutes : league.modality === "f7" ? 60 : 105,
            league.settings.play_minutes + 10) },
        },
      })} />}
      {step === 1 && <SeasonFields value={draft.season} onChange={(season) => patch({ season })} />}
      {step === 1 && <TermNotice starts_on={draft.season.starts_on ?? ""} ends_on={draft.season.ends_on ?? ""} months={data.months} />}
      {step === 2 && <CompetitionFields value={draft.competition} leaguePlayMinutes={draft.settings.play_minutes} onChange={(competition) => patch({ competition })} />}
      {step === 3 && <>
        <TimeZoneField value={draft.timezone ?? data.org.timezone} onChange={(timezone) => patch({ timezone })} />
        <p className="sk-help">La zona se guarda al crear la liga.</p>
        {[...allVenues.values()].map((venue) => {
          const edited = draft.venues.some((item) => item.id === venue.id);
          const checked = draft.selected.includes(venue.id);
          return <fieldset className="builder-box sk-stack" key={venue.id}>
            <legend>{venue.name || "Sede nueva"}</legend>
            <Check label={`Usar ${venue.name || "sede nueva"}`} checked={checked}
              onChange={(e) => patch({ selected: e.target.checked ? [...draft.selected, venue.id] : draft.selected.filter((id) => id !== venue.id) })} />
            {checked && edited && <VenueFields value={venue} onChange={(value) => patch({
              venues: draft.venues.map((item) => item.id === value.id ? value : item),
            })} />}
            {checked && !edited && <>
              <p>{venue.fields_count} canchas · {venue.availability.length} horarios</p>
              <Button type="button" variant="ghost" onClick={() => patch({ venues: [...draft.venues, venue] })}>Configurar sede</Button>
            </>}
            {edited && <Button type="button" variant="ghost" onClick={() => patch({
              venues: draft.venues.filter((item) => item.id !== venue.id),
              selected: draft.selected.filter((id) => id !== venue.id),
            })}>Quitar del borrador</Button>}
          </fieldset>;
        })}
        <Button type="button" variant="ghost" onClick={() => {
          const venue = newVenue();
          patch({ venues: [...draft.venues, venue], selected: [...draft.selected, venue.id] });
        }}>Agregar sede</Button>
        <CalendarRulesFields value={draft.competition.rules} onChange={(rules) => patch({ competition: { ...draft.competition, rules } })} />
      </>}
      {step === 4 && <>
        <p role="status">{totalTeams} de {data.maxTeams} equipos de tu plan · {draft.teams.length} en esta liga</p>
        <BulkTeams teams={draft.teams} list={draft.teamList} onChange={(teams) => patch({ teams })}
          onListChange={(teamList) => patch({ teamList })} logos={logos}
          onLogo={(teamId, file) => setLogos((current) => {
            const next = new Map(current);
            if (file) next.set(teamId, file); else next.delete(teamId);
            return next;
          })} />
      </>}
      {needsCalendar && checking && <p role="status">Consultando horarios y preparando el calendario…</p>}
      {step === 5 && <>
        <Button type="button" variant="ghost" disabled={checking} onClick={() => {
          setPreview(undefined);
          patch({ seed: draft.seed + 1 });
        }}>Regenerar</Button>
        {preview && <CalendarPreview calendar={preview} teams={draft.teams} venues={selected} timezone={timezone} />}
      </>}
      {step === 6 && <dl>
        <dt>Liga</dt><dd>{draft.name} · {draft.modality === "rapido" ? "Fútbol rápido" : draft.modality === "f7" ? "Fútbol 7" : "Fútbol 11"} · {draft.is_public ? "Pública" : "Privada"}</dd>
        <dt>Temporada</dt><dd>{draft.season.name} · {draft.season.starts_on} a {draft.season.ends_on}</dd>
        <dt>Competición</dt><dd>{draft.competition.name} · {FORMATS[draft.competition.format].name}</dd>
        <dt>Sedes</dt><dd>{selected.map((venue) => venue.name).join(", ")}</dd>
        <dt>Calendario</dt><dd>{draft.teams.length} equipos · {preview?.matches.length ?? 0} partidos</dd>
      </dl>}
      {step === 6 && data.license && <Check required label={data.license.available_credits ? "Usar una licencia disponible para la primera categoría de este torneo." : `Confirmo la licencia de ${extraPrice(data.license.category_price_cents)} MXN para ${draft.competition.category?.trim() || "Libre"} para inscribir estos equipos durante el torneo.`} />}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="sk-row">
        {step > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={() => {
          if (step === 5) setPreview(undefined);
          patch({ step: step - 1 });
        }}>Atrás</Button>}
        <Button type="submit" disabled={busy || (step >= 5 && !preview)}>
          {busy ? "Guardando…" : step < STEPS.length - 1 ? "Siguiente" : draft.is_public ? "Publicar liga" : "Crear liga privada"}
        </Button>
      </div>
    </form>
  </Card>;
}
