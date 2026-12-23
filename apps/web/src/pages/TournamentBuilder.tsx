import { BackLink } from "../components/BackLink.tsx";
import { TournamentDates } from "../components/TournamentDates.tsx";
import { shortDate } from "../lib/tournament-term.ts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowRight, ImagePlus, Trophy } from "lucide-react";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { extraPrice, loadCompetitionSlots } from "../components/CompetitionSlots.tsx";
import { readAll } from "../lib/league-data.ts";
import { prepareLogo } from "../lib/team-logos.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./tournaments.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

async function loadOptions(org: string) {
  const [leagues, seasons, terms, slots, months] = await Promise.all([
    readAll((a, b) => supabase.from("leagues").select("id,name,is_public").eq("organization_id", org).eq("status", "active").order("name").order("id").range(a, b)),
    readAll((a, b) => supabase.from("seasons").select("id,name,league_id").eq("organization_id", org).eq("status", "active").order("starts_on", { ascending: false }).order("id").range(a, b)),
    supabase.rpc("tournament_terms", { p_org: org }).then(must),
    loadCompetitionSlots(org), supabase.rpc("tournament_months").then(must),
  ]);
  const rates = terms[0];
  if (!rates?.writable || !slots) throw new Error("Necesitas permiso de Deporte y un plan activo para crear torneos.");
  return { org, leagues, seasons, rates, months, full: slots.max_active != null && slots.regular_active >= slots.max_active, ready: slots.extras_available };
}

export function TournamentBuilder() {
  const { orgId = "" } = useParams();
  const state = useAsync(() => loadOptions(orgId), [orgId]);
  return <div className="sk-container section sk-stack tournament-builder">
    <BackLink fallback={`/panel/${orgId}/torneos`} />
    {state.error ? <Alert tone="danger">{state.error}</Alert> : state.data?.org === orgId
      ? <Wizard key={orgId} options={state.data} /> : <BrandLoader />}
  </div>;
}

function Wizard({ options }: { options: Awaited<ReturnType<typeof loadOptions>> }) {
  const { org, leagues, seasons, rates, full, ready } = options;
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [dates, setDates] = useState({ starts_on: "", ends_on: "" });
  const [league, setLeague] = useState(leagues[0]?.id ?? "");
  const [season, setSeason] = useState("");
  const [newName, setNewName] = useState("");
  const [modality, setModality] = useState<"f7" | "f11">("f7");
  const [cover, setCover] = useState<Blob>();
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = leagues.find((l) => l.id === league);
  const back = `/panel/${org}#ligas-organizacion`;
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (!cover) { setSrc(""); return; }
    const url = URL.createObjectURL(cover);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  async function choose(file: File) {
    setBusy(true);
    setError("");
    setCover(undefined);
    try { setCover((await prepareLogo(file)).blob); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo preparar la imagen."); }
    finally { setBusy(false); }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (name.trim().length < 2) return setError("Escribe al menos dos caracteres.");
    if (step < 3) { setStep(step + 1); return; }
    if (!league && newName.trim().length < 2) return setError("Escribe el nombre de la liga.");
    setBusy(true);
    let id = created;
    try {
      if (!id) {
        const result = await supabase.rpc("create_tournament", {
          p_org: org, p_name: name.trim(), p_starts_on: dates.starts_on, p_ends_on: dates.ends_on, ...(league ? { p_league: league, p_season: season || undefined }
            : { p_league_name: newName.trim(), p_modality: modality }),
        });
        if (result.error) return setError(friendlyError(result.error) ?? "No se pudo crear el torneo.");
        id = result.data;
        setCreated(id);
      }
      if (cover) {
        const upload = await supabase.storage.from("tournament-covers").upload(`${org}/${id}/cover`, cover, { contentType: cover.type, upsert: true });
        if (upload.error) throw upload.error;
      }
      void navigate(`/panel/${org}/torneos/${id}`, { replace: true });
    } catch {
      setError(id ? "Torneo creado. No se pudo subir la imagen." : "No pudimos confirmar el alta. Revisa tus torneos antes de repetirla.");
    } finally { setBusy(false); }
  }

  if (full && !ready) return <Card title="Torneos en curso"><p>Para abrir otro torneo, termina uno o usa un torneo extra.</p>
    <Link className="sk-btn sk-btn--accent" to={back}>Ver torneos</Link></Card>;
  return <form className="sk-card sk-stack tournament-wizard silkka-watermark" onSubmit={submit}>
    <div className="wizard-progress"><Trophy size={22} aria-hidden />Paso {step} de 3
      {[1, 2, 3].map((i) => <i key={i} data-active={i <= step} />)}</div>
    <h1 ref={heading} tabIndex={-1}>{step === 1 ? "Nuevo torneo" : step === 2 ? "Foto o logo" : name.trim()}</h1>
    {step === 1 && (!leagues.length || (rates.available_credits > 0 && !seasons.length)) && <Link to={`/panel/${org}/armar-liga`}>Configurar primera liga con equipos y calendario</Link>}
    {step === 1 && <Field label="Nombre del torneo" htmlFor="tournament-name">
      <input className="sk-input" id="tournament-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
    </Field>}
    {step === 1 && <TournamentDates value={dates} onChange={setDates} months={options.months} />}
    {step >= 2 && src && <img width="100" height="100" className="tournament-cover" src={src} alt="Vista previa del torneo" />}
    {step === 2 && <>
      <label className="cover-pick"><ImagePlus aria-hidden />{cover ? "Cambiar imagen" : "Elegir imagen"}
        <input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void choose(file);
          e.target.value = "";
        }} /></label>
      <span className="sk-help">Opcional · PNG, JPG o WebP de hasta 8 MB. Solo se ve en el panel.</span>
      {cover && <Button type="button" variant="ghost" disabled={busy} onClick={() => setCover(undefined)}>Quitar imagen</Button>}
    </>}
    {step === 3 && !created && <>
      {leagues.length > 0 && <Field label="Liga" htmlFor="tournament-league">
        <select id="tournament-league" className="sk-select" value={league} disabled={busy} onChange={(e) => { setLeague(e.target.value); setSeason(""); }}>
          {leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></Field>}
      {league ? <Field label="Temporada" htmlFor="tournament-season" help={selected?.is_public ? "El torneo aparecerá en el portal público." : undefined}>
        <select className="sk-select" id="tournament-season" value={season} disabled={busy} onChange={(e) => setSeason(e.target.value)}>
          <option value="">Nueva con las fechas del torneo</option>
          {seasons.filter((s) => s.league_id === league).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></Field> : <>
        <Field label="Nombre de la liga privada" htmlFor="league-name" help="Rama mixta y temporada con las fechas del torneo.">
          <input id="league-name" required minLength={2} maxLength={120} className="sk-input" value={newName} disabled={busy} onChange={(e) => setNewName(e.target.value)} />
        </Field>
        <Field label="Modalidad" htmlFor="tournament-mode"><select className="sk-select" id="tournament-mode" disabled={busy}
          value={modality} onChange={(e) => setModality(e.target.value === "f7" ? "f7" : "f11")}>
          <option value="f7">Fútbol 7</option><option value="f11">Fútbol 11</option>
        </select></Field>
      </>}
      <div className="wizard-rates"><strong>{full ? "Usarás tu torneo extra disponible" : "Armar el torneo no tiene costo"}</strong>
        <span>Vigencia del {shortDate(dates.starts_on)} al {shortDate(dates.ends_on)}. Las fechas quedan fijas al crear el torneo.</span>
        {rates.included_categories > 0 && <span>Categorías incluidas · {rates.included_categories}</span>}
        <span>Categoría {extraPrice(rates.category_price_cents)} · Credencial {extraPrice(rates.credential_price_cents)} MXN</span>
        <span>Activa cada categoría antes de inscribir equipos. Una licencia por categoría.</span></div>
    </>}
    {error && <Alert tone="danger">{error}</Alert>}
    <div className="sk-row">
      {created ? <Link to={`/panel/${org}/torneos/${created}`}>Abrir torneo</Link>
        : step > 1 && <Button variant="ghost" type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Atrás</Button>}
      <Button type="submit" disabled={busy}>{busy ? "Procesando…" : created ? "Reintentar imagen" : step === 3 ? "Crear torneo" : step === 2 && !cover ? "Omitir" : "Continuar"}<ArrowRight size={17} aria-hidden /></Button>
    </div>
  </form>;
}
