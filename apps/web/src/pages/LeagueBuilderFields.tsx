import { useSearchParams } from "react-router";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@silkka/ui";
import { PLAY_FORMATS, playFormatLabel, type BracketMatch, type Tiebreaker } from "@silkka/shared";
import {
  newTeam, teamAbbreviation, teamColors, type Calendar, type Competition, type League, type Rules, type Season, type Team, type Venue,
} from "../lib/league-builder.ts";
import { Crest, ScoreRow } from "../components/Scoreboard.tsx";

export function Input({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return <label className="sk-field"><span className="sk-label">{label}</span><input {...props} className="sk-input" /></label>;
}

export function Select({ label, children, ...props }: ComponentProps<"select"> & { label: string }) {
  return <label className="sk-field"><span className="sk-label">{label}</span><select {...props} className="sk-select">{children}</select></label>;
}

export function Check({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return <label className="builder-check"><input {...props} type="checkbox" />{label}</label>;
}

export const TIEBREAKERS: Record<Tiebreaker, string> = {
  points: "Puntos", goal_difference: "Diferencia de goles", goals_for: "Goles a favor",
  goals_against: "Goles en contra", wins: "Victorias", head_to_head: "Enfrentamiento directo", fair_play: "Juego limpio",
};
export const POINTS = { win: "Victoria", draw: "Empate", loss: "Derrota" } as const;
export function LeagueFields({ value, onChange }: { value: League; onChange: (value: League) => void }) {
  const { settings } = value;
  function changeSettings(patch: Partial<League["settings"]>) {
    onChange({ ...value, settings: { ...settings, ...patch } });
  }
  return <>
    <Input label="Nombre de la liga" required minLength={2} maxLength={120} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
    <div className="builder-grid">
      <Select label="Modalidad" value={value.modality} onChange={(e) => {
        const modality = e.target.value as League["modality"];
        // Al cambiar de modalidad se sugiere el tiempo más común: 1 hora en Fut 7, 90 minutos en Fut 11.
        const play = settings.play_minutes === (value.modality === "f7" ? 60 : 90) ? (modality === "f7" ? 60 : 90) : settings.play_minutes;
        onChange({ ...value, modality, settings: { ...settings, play_minutes: play } });
      }}>
        <option value="f7">Fútbol 7</option><option value="f11">Fútbol 11</option><option value="rapido">Fútbol rápido</option>
      </Select>
      <Select label="Rama" value={value.gender} onChange={(e) => onChange({ ...value, gender: e.target.value as League["gender"] })}>
        <option value="mixto">Mixta</option><option value="varonil">Varonil</option><option value="femenil">Femenil</option>
      </Select>
    </div>
    <PlayMinutesSelect label="Tiempo de juego" value={settings.play_minutes} onChange={(play_minutes) => changeSettings({ play_minutes: play_minutes ?? 60 })} />
    <p className="sk-help">Lo usa el reloj del árbitro: avisa 2 minutos antes de cada final de tiempo para el tiempo agregado. Cada torneo puede tener el suyo.</p>
    <Check label="Liga pública" checked={value.is_public} onChange={(e) => onChange({ ...value, is_public: e.target.checked })} />
    <fieldset className="builder-box sk-stack">
      <legend>Puntos por resultado</legend>
      <div className="builder-grid">
        {(Object.keys(POINTS) as (keyof typeof POINTS)[]).map((key) => <Input key={key} label={POINTS[key]} type="number" min={-99} max={99}
          value={settings.points[key]} required onChange={(e) => changeSettings({ points: { ...settings.points, [key]: Number(e.target.value) } })} />)}
      </div>
    </fieldset>
    <fieldset className="builder-box sk-stack">
      <legend>Desempate en orden de prioridad</legend>
      <span className="sk-help">Los puntos se comparan primero.</span>
      {settings.tiebreakers.filter((key) => key !== "points").map((key, index) =>
        <div key={key} className="sk-row">
          <span>{index + 1}. {TIEBREAKERS[key]}</span>
          {index > 0 && <Button type="button" variant="ghost" aria-label={`Subir ${TIEBREAKERS[key]}`} onClick={() => {
            const criteria = settings.tiebreakers.filter((item) => item !== "points");
            [criteria[index - 1], criteria[index]] = [criteria[index]!, criteria[index - 1]!];
            changeSettings({ tiebreakers: ["points", ...criteria] });
          }}>Subir</Button>}
          <Button type="button" variant="ghost" aria-label={`Quitar ${TIEBREAKERS[key]}`}
            onClick={() => changeSettings({ tiebreakers: settings.tiebreakers.filter((item) => item !== key) })}>Quitar</Button>
        </div>)}
      <Select label="Agregar criterio" value="" onChange={(e) => {
        if (e.target.value) changeSettings({ tiebreakers: [...settings.tiebreakers, e.target.value as Tiebreaker] });
      }}>
        <option value="">Elige un criterio</option>
        {(Object.keys(TIEBREAKERS) as Tiebreaker[]).filter((key) => key !== "points" && !settings.tiebreakers.includes(key))
          .map((key) => <option value={key} key={key}>{TIEBREAKERS[key]}</option>)}
      </Select>
    </fieldset>
    <div className="builder-grid">
      <Select label="Aprobación de resultados" value={settings.result_approval} onChange={(e) => changeSettings({ result_approval: e.target.value })}>
        <option value="required">Revisión del organizador</option><option value="auto">Automática al recibir el acta</option>
      </Select>
      <Input label="Amarillas para suspensión" type="number" min={1} max={99} value={settings.yellow_cards_for_suspension} required
        onChange={(e) => changeSettings({ yellow_cards_for_suspension: Number(e.target.value) })} />
    </div>
  </>;
}

export function SeasonFields({ value, onChange, requireDates = true }: { value: Season; onChange: (value: Season) => void; requireDates?: boolean }) {
  return <>
    <Input label="Nombre de la temporada" maxLength={120} required value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
    <div className="builder-grid">
      <Input label="Fecha de inicio" type="date" required={requireDates} value={value.starts_on ?? ""} onChange={(e) => onChange({ ...value, starts_on: e.target.value || null })} />
      <Input label="Fecha de término" type="date" min={value.starts_on ?? undefined} required={requireDates} value={value.ends_on ?? ""} onChange={(e) => onChange({ ...value, ends_on: e.target.value || null })} />
    </div>
  </>;
}

export const FORMATS = {
  round_robin: { name: "Todos contra todos", help: "Cada equipo enfrenta una vez a los demás." },
  double_round_robin: { name: "Ida y vuelta", help: "Cada pareja juega dos veces, alternando localía." },
  groups: { name: "Grupos", help: "Los equipos se reparten en serpentina y juegan todos contra todos dentro de su grupo." },
  knockout: { name: "Eliminatoria", help: "El cuadro muestra las plazas pendientes. Se programan los partidos que ya tienen dos equipos." },
};

export function PlayMinutesSelect({ label, value, onChange, inherit }: {
  label: string; value: number | null | undefined; onChange: (value: number | null) => void; inherit?: number;
}) {
  const options = PLAY_FORMATS.some((f) => f.minutes === value) || !value ? PLAY_FORMATS : [...PLAY_FORMATS, { minutes: value, label: playFormatLabel(value) }];
  return <Select label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
    {inherit !== undefined && <option value="">Igual que la liga · {playFormatLabel(inherit)}</option>}
    {options.map((f) => <option key={f.minutes} value={f.minutes}>{f.label}</option>)}
  </Select>;
}

export function CompetitionFields({ value, onChange, leaguePlayMinutes }: { value: Competition; onChange: (value: Competition) => void; leaguePlayMinutes?: number }) {
  return <>
    <Input label="Nombre de la competición" required maxLength={120} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
    {value.category && <p className="sk-help">Categoría anterior · {value.category}</p>}
    <Select label="Formato" value={value.format} onChange={(e) => onChange({ ...value, format: e.target.value as Competition["format"] })}>
      {Object.entries(FORMATS).map(([key, format]) => <option key={key} value={key}>{format.name}</option>)}
    </Select>
    <p className="sk-help">{FORMATS[value.format].help}</p>
    {value.format === "groups" && <Input label="Número de grupos" type="number" min={2} max={50} required value={value.rules.group_count}
      onChange={(e) => onChange({ ...value, rules: { ...value.rules, group_count: Number(e.target.value) } })} />}
    <Input label="Equipos que clasifican a liguilla" type="number" min={0} required value={value.rules.qualifiers}
      onChange={(e) => onChange({ ...value, rules: { ...value.rules, qualifiers: Number(e.target.value) } })} />
    <PlayMinutesSelect label="Tiempo de juego del torneo" value={value.rules.play_minutes} inherit={leaguePlayMinutes ?? 60}
      onChange={(play_minutes) => onChange({ ...value, rules: {
        ...value.rules, play_minutes,
        // El espacio reservado en la cancha debe alcanzar para el partido y el medio tiempo.
        match_duration_minutes: Math.max(value.rules.match_duration_minutes, (play_minutes ?? leaguePlayMinutes ?? 60) + 10),
      } })} />
  </>;
}

export function CalendarRulesFields({ value, onChange }: { value: Rules; onChange: (value: Rules) => void }) {
  return <>
    <div className="builder-grid">
      <Input label="Tiempo reservado de cancha por partido (minutos)" title="Incluye el tiempo de juego, el medio tiempo y el cambio de equipos." type="number" min={1} max={720} value={value.match_duration_minutes} required
        onChange={(e) => onChange({ ...value, match_duration_minutes: Number(e.target.value) })} />
      <Input label="Días entre jornadas" type="number" min={1} max={365} value={value.days_between_rounds} required
        onChange={(e) => onChange({ ...value, days_between_rounds: Number(e.target.value) })} />
    </div>
    {(["blackout_dates", "kickoff_slots"] as const).map((key) => {
      const date = key === "blackout_dates";
      const label = date ? "Fecha bloqueada" : "Hora de inicio";
      return <fieldset key={key} className="builder-box sk-stack">
        <legend>{date ? "Fechas sin partidos" : "Horas de inicio fijas"}</legend>
        {!date && <p className="sk-help">Si dejas la lista vacía, se usan espacios consecutivos desde la apertura de la sede.</p>}
        {value[key].map((entry, index) => <div key={index} className="builder-grid">
          <Input label={`${label} ${index + 1}`} required type={date ? "date" : "time"} value={entry}
            onChange={(e) => onChange({ ...value, [key]: value[key].map((item, i) => i === index ? e.target.value : item) })} />
          <Button type="button" variant="ghost" aria-label={`Quitar ${label.toLowerCase()} ${index + 1}`}
            onClick={() => onChange({ ...value, [key]: value[key].filter((_, i) => i !== index) })}>Quitar</Button>
        </div>)}
        <Button type="button" variant="ghost" onClick={() => onChange({ ...value, [key]: [...value[key], date ? "" : "09:00"] })}>
          Agregar {label.toLowerCase()}
        </Button>
      </fieldset>;
    })}
  </>;
}

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export function VenueFields({ value, onChange }: { value: Venue; onChange: (value: Venue) => void }) {
  return <>
    <Input label="Nombre de la sede" required maxLength={120} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
    <Input label="Dirección (opcional)" maxLength={200} value={value.address ?? ""} onChange={(e) => onChange({ ...value, address: e.target.value })} />
    <Input label="Número de canchas" required type="number" min={1} max={50} value={value.fields_count} onChange={(e) => onChange({ ...value, fields_count: Number(e.target.value) })} />
    {value.availability.map((window, index) => {
      function change(patch: Partial<typeof window>) {
        onChange({ ...value, availability: value.availability.map((item, i) => i === index ? { ...item, ...patch } : item) });
      }
      return <fieldset className="builder-box sk-stack" key={index}>
        <legend>Horario {index + 1}</legend>
        <Select label="Día de la semana" value={window.weekday} onChange={(e) => change({ weekday: Number(e.target.value) })}>
          {WEEKDAYS.map((weekday, day) => <option value={day} key={weekday}>{weekday}</option>)}
        </Select>
        <div className="builder-grid">
          <Input label="Desde" type="time" required value={window.starts_at.slice(0, 5)} onChange={(e) => change({ starts_at: e.target.value })} />
          <Input label="Hasta" type="time" required value={window.ends_at.slice(0, 5)} onChange={(e) => change({ ends_at: e.target.value })} />
        </div>
        <Button type="button" variant="ghost" aria-label={`Quitar horario ${index + 1}`}
          onClick={() => onChange({ ...value, availability: value.availability.filter((_, i) => i !== index) })}>Quitar horario</Button>
      </fieldset>;
    })}
    <Button type="button" variant="ghost" onClick={() => onChange({
      ...value, availability: [...value.availability, { weekday: 6, starts_at: "09:00", ends_at: "13:00" }],
    })}>Agregar horario</Button>
  </>;
}

export function validateVenue(value: Venue) {
  if (!value.name.trim()) throw new Error("Indica el nombre de la sede.");
  const windows = value.availability.map((window) => {
    const normalize = (time: string) => time.length === 5 ? `${time}:00` : time;
    return { ...window, starts_at: normalize(window.starts_at), ends_at: normalize(window.ends_at) };
  });
  const unique = new Set(windows.map((window) => `${window.weekday} ${window.starts_at} ${window.ends_at}`));
  if (windows.some((window) => !window.starts_at || window.ends_at <= window.starts_at) || unique.size !== windows.length) {
    throw new Error(`Revisa los horarios de ${value.name}: la hora final debe ser posterior a la inicial y cada horario debe ser distinto.`);
  }
}

const zones = [
  ["America/Mexico_City", "Centro de México (CDMX, Guadalajara, Monterrey)"],
  ["America/Mazatlan", "Pacífico (Sinaloa, Baja California Sur)"],
  ["America/Hermosillo", "Pacífico (Sonora)"],
  ["America/Tijuana", "Noroeste (Tijuana)"],
  ["America/Cancun", "Sureste (Quintana Roo)"],
] as const;

export function TimeZoneField({ value, onChange }: { value: string; onChange: (zone: string) => void }) {
  const [custom, setCustom] = useState(!zones.some(([id]) => id === value));
  return <>
    <Select label="Zona horaria de la organización" value={custom ? "" : value} onChange={(e) => {
      setCustom(!e.target.value);
      onChange(e.target.value);
    }}>
      {zones.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      <option value="">Otra…</option>
    </Select>
    {custom && <Input label="Otra zona horaria (IANA)" placeholder="America/Ciudad_Juarez" required value={value}
      onChange={(e) => onChange(e.target.value)} />}
  </>;
}

export function TeamFields({ value, onChange }: { value: Team; onChange: (value: Team) => void }) {
  const help = useId();
  const [manual, setManual] = useState(!!value.short_name && value.short_name !== teamAbbreviation(value.name));
  const [draft, setDraft] = useState(value.primary_color ?? teamColors[0][1]);
  const [custom, setCustom] = useState(false);
  const confirmed = value.primary_color?.toUpperCase();
  return <>
    <div className="builder-grid team-names">
      <Input label="Nombre del equipo" required minLength={2} maxLength={80} value={value.name} onChange={(e) => {
        const name = e.target.value;
        onChange({ ...value, name, short_name: manual ? value.short_name : teamAbbreviation(name) });
      }} />
      <div>
        <Input label="Nombre corto" aria-describedby={help} maxLength={5} value={value.short_name ?? ""} onChange={(e) => {
          setManual(!!e.target.value);
          onChange({ ...value, short_name: e.target.value.toLocaleUpperCase("es-MX").slice(0, 5) });
        }} />
        <small className="sk-help" id={help}>Abreviatura de hasta 5 letras que sale en el marcador y en las tarjetas (ej. ATL)</small>
      </div>
    </div>
    <fieldset className="team-color">
      <legend>Color del equipo</legend>
      <div className="sk-row">
        {teamColors.map(([name, hex]) => <button type="button" key={hex} className="team-swatch" aria-label={name}
          aria-pressed={!custom && draft.toUpperCase() === hex} title={name} onClick={() => { setDraft(hex); setCustom(false); }}>
          <span style={{ backgroundColor: hex }} />
        </button>)}
        <Button type="button" variant="ghost" aria-expanded={custom} onClick={() => setCustom(!custom)}>Otro color</Button>
        {custom && <input aria-label="Color personalizado" type="color" value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)} onChange={(e) => setDraft(e.target.value)} />}
      </div>
      <div className="sk-row">
        <Button type="button" variant="secondary" disabled={draft.toUpperCase() === confirmed}
          onClick={() => { onChange({ ...value, primary_color: draft }); setCustom(false); }}>Confirmar color</Button>
        <span role="status" className="sk-help">Color actual · {confirmed ?? "Sin definir"}</span>
      </div>
    </fieldset>
  </>;
}

/** Escudo elegido en el armado: se sube a Storage después de publicar la liga. */
export function LogoPick({ team, index, file, onLogo }: { team: Team; index: number; file?: File; onLogo: (file: File | null) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <div className="team-logo-pick">
    {url ? <img className="team-logo-pick__img" src={url} alt="" /> : <Crest size="md" team={{ name: team.name || "Equipo", short_name: team.short_name, primary_color: team.primary_color }} />}
    <label className="sk-btn sk-btn--ghost team-logo-pick__btn">
      {file ? "Cambiar escudo" : "Elegir escudo"}
      <input className="sk-visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Escudo del equipo ${index + 1}`}
        onChange={(e) => { onLogo(e.target.files?.[0] ?? null); e.target.value = ""; }} />
    </label>
    {file && <Button type="button" variant="ghost" aria-label={`Quitar escudo del equipo ${index + 1}`} onClick={() => onLogo(null)}>Quitar</Button>}
    <span className="sk-help">PNG, JPG o WebP. Opcional; también puedes subirlo después en Editar liga.</span>
  </div>;
}

export function BulkTeams({ teams, list, onChange, onListChange, logos, onLogo }: {
  teams: Team[]; list: string; onChange: (value: Team[]) => void; onListChange: (value: string) => void;
  logos?: ReadonlyMap<string, File>; onLogo?: (teamId: string, file: File | null) => void;
}) {
  return <>
    <label className="sk-field"><span className="sk-label">Lista de equipos (uno por renglón)</span>
      <textarea className="sk-input builder-textarea" value={list} rows={4} onChange={(e) => onListChange(e.target.value)} />
    </label>
    <Button type="button" variant="ghost" disabled={!list.trim()} onClick={() => {
      const names = list.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
      onChange([...teams, ...names.map((name, i) => newTeam(name, i + teams.length))]);
      onListChange("");
    }}>Agregar equipos</Button>
    {teams.map((team, index) => <fieldset className="builder-box sk-stack" key={team.id}>
      <legend>Equipo {index + 1}</legend>
      <TeamFields value={team} onChange={(value) => onChange(teams.map((item) => item.id === value.id ? value : item))} />
      {onLogo && <LogoPick team={team} index={index} file={logos?.get(team.id)} onLogo={(file) => onLogo(team.id, file)} />}
      <Button type="button" variant="ghost" aria-label={`Quitar equipo ${index + 1}`} onClick={() => onChange(teams.filter((item) => item.id !== team.id))}>Quitar equipo</Button>
    </fieldset>)}
  </>;
}

export function CalendarPreview({ calendar, teams, venues, timezone }: { calendar: Calendar; teams: Team[]; venues: Venue[]; timezone: string }) {
  const format = new Intl.DateTimeFormat("es-MX", { timeZone: timezone, dateStyle: "full", timeStyle: "short" });
  const names = new Map(teams.map((team) => [team.id, team]));
  const sites = new Map(venues.map((venue) => [venue.id, venue.name]));
  const rounds = [...new Set(calendar.matches.map((match) => match.round))];
  return <div className="sk-stack">
    <p>{calendar.matches.length} partidos · {timezone}</p>
    {rounds.map((round) => <details key={round} className="builder-box" open={round === rounds[0]}>
      <summary>Jornada {round}</summary>
      <ul className="plain-list sk-stack">
        {calendar.matches.filter((match) => match.round === round).map((match) => <li key={`${match.home}-${match.away}`} className="match-glass">
          <ScoreRow status="scheduled" home={names.get(match.home) ?? { name: "Local" }} away={names.get(match.away) ?? { name: "Visitante" }}
            side={format.format(new Date(match.scheduledAt))}
            meta={<>{sites.get(match.venue)} · Cancha {match.fieldNumber}{match.stage.startsWith("group_") && ` · Grupo ${match.stage.slice(6)}`}</>} />
        </li>)}
      </ul>
    </details>)}
    {calendar.bracket && <KnockoutPreview bracket={calendar.bracket} teams={teams} />}
  </div>;
}

export function KnockoutPreview({ bracket, teams }: { bracket: BracketMatch[]; teams: Team[] }) {
  const names = new Map(teams.map((team) => [team.id, team.name]));
  return <details className="builder-box">
    <summary>Cuadro de eliminatoria</summary>
    <ul className="plain-list sk-stack">{bracket.map((match) => <li key={`${match.round}-${match.slot}`} className={match.isBye ? undefined : "bracket__match match-glass"}>
      Ronda {match.round}, cruce {match.slot} · {match.isBye
        ? `${names.get(match.home ?? match.away ?? "") ?? "Equipo"} avanza por descanso`
        : `${names.get(match.home ?? "") ?? "Por definir"} vs. ${names.get(match.away ?? "") ?? "Por definir"}`}
    </li>)}</ul>
  </details>;
}


export function EditorSection({ title, section, children }: { title: string; section: string; children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const open = params.get("seccion") === section;
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "start" });
  }, [open]);
  return <details ref={ref} className="builder-box sk-card" open={open}>
    <summary onClick={(event) => {
      event.preventDefault();
      const next = new URLSearchParams(params);
      if (open) next.delete("seccion"); else next.set("seccion", section);
      setParams(next);
    }}>{title}</summary>
    <div className="sk-stack">{children}</div>
  </details>;
}
