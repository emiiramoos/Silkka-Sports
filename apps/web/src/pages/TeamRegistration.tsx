import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { normalizeCurp, parseCurp } from "@silkka/shared";
import { Alert, Button, Card, Field, Skeleton } from "@silkka/ui";
import { Crest } from "../components/Scoreboard.tsx";
import { clearRegistration, rememberRegistration, rememberedRegistration } from "../lib/account-flow.ts";
import { PHOTO_BUCKET, preparePhoto } from "../lib/player-photos.ts";
import { useSession } from "../lib/session.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { LegalGate, ShortNoticeLink } from "./Legal.tsx";
import "./players.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Photo = Awaited<ReturnType<typeof preparePhoto>> & { filename: string };

export default function TeamRegistration() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("t") ?? rememberedRegistration();
  const { session, loading } = useSession();
  if (loading) return <Skeleton lines={3} />;
  if (!/^[0-9a-f]{64}$/.test(token)) return <div className="sk-container section"><Alert tone="warning">Abre el link completo que compartió tu equipo.</Alert></div>;
  return <RegistrationDetails key={token + (session?.user.id ?? "")} token={token} signedIn={!!session} />;
}

function RegistrationDetails({ token, signedIn }: { token: string; signedIn: boolean }) {
  const state = useAsync(async () => {
    const [preview, mine] = await Promise.all([
      supabase.rpc("preview_team_registration", { p_token: token }),
      signedIn ? supabase.rpc("my_player_registrations", { p_token: token }) : Promise.resolve({ data: [], error: null }),
    ]);
    const link = must(preview)[0];
    const full = link ? null : await supabase.rpc("registration_full_message", { p_token: token });
    if (full?.error) throw new Error(full.error.message);
    return { link, request: must(mine)[0], full: full?.data };
  }, [token, signedIn]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (signedIn && window.location.hash && rememberedRegistration() === token) clearRegistration();
  }, [signedIn, token]);
  const { link, request } = state.data ?? {};
  const team = link ?? request;
  async function cancel() {
    if (!request) return;
    setBusy(true);
    setError("");
    try {
      if (request.photo_path) {
        const removed = await supabase.storage.from(PHOTO_BUCKET).remove([request.photo_path]);
        if (removed.error) throw new Error(removed.error.message);
      }
      const result = await supabase.rpc("cancel_player_registration", { p_registration: request.id });
      if (result.error) throw new Error(friendlyError(result.error) ?? result.error.message);
      state.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos cancelar la solicitud.");
      state.reload();
    } finally { setBusy(false); }
  }
  const unavailable = <Alert tone="warning">{state.data?.full ?? "El link de inscripción venció o fue desactivado. Pide uno nuevo a tu equipo."}</Alert>;
  const login = <Link className="sk-btn sk-btn--ghost" to="/entrar" onClick={() => rememberRegistration(token)}>Ya tengo cuenta</Link>;
  return <section className="sk-container section sk-stack registration-page">
    <h1>Inscripción al equipo</h1>
    {state.error ? <><Alert tone="danger">{state.error}</Alert><Button onClick={state.reload}>Reintentar</Button></>
      : !state.data ? <BrandLoader /> : !team ? <>{unavailable}
        {!signedIn && <div><p>Si ya enviaste una solicitud, entra para consultar su estado.</p>{login}</div>}
      </> : <>
        <div className="sk-row"><Crest size="lg" team={{ name: team.team_name, logo_path: team.logo_path }} />
          <div><h2>{team.team_name}</h2><span>{team.league_name} · {team.organization_name}</span></div></div>
        {link && <p className="sk-help">{link.remaining} lugares disponibles · Vigente hasta el {new Date(link.expires_at).toLocaleDateString("es-MX")}</p>}
        {(link || request?.status === "pending") && request?.status !== "approved" && <p className="sk-help">Solo para mayores de 18 años. {team.organization_name} es responsable de tu inscripción. Pide su aviso antes de enviar tus datos. Consulta el <ShortNoticeLink /> de Silkka.</p>}
        {!signedIn ? <div className="sk-row">
          <Link className="sk-btn sk-btn--primary" to="/entrar?modo=registro" onClick={() => rememberRegistration(token)}>Crear cuenta</Link>
          {login}
        </div> : <LegalGate>
          {request?.status === "approved" ? <Card title="¡Aprobada!"><Link to="/mi-credencial">Mi credencial</Link></Card>
            : request?.status === "pending" ? <Card title={request.photo_path ? "Pendiente de aprobación" : "Completa tu solicitud con una foto"}>
              <div className="sk-stack">
                {request.photo_path ? <Button variant="ghost" onClick={state.reload}>Actualizar estado</Button>
                  : <RegistrationForm token={token} org={team.organization_id} existing={request.id} onSent={state.reload} />}
                <Button variant="ghost" disabled={busy} onClick={() => void cancel()}>Cancelar solicitud</Button>
              </div></Card>
            : <>
              {request?.status === "rejected" && <Alert tone="warning">Rechazada: {request.reject_reason}</Alert>}
              {request?.status === "cancelled" && <p role="status">Solicitud cancelada.</p>}
              {link ? <Card title="Datos de inscripción"><RegistrationForm token={token} org={link.organization_id} onSent={state.reload} /></Card> : unavailable}
            </>}
          {error && <Alert tone="danger">{error}</Alert>}
        </LegalGate>}
      </>}
  </section>;
}

function RegistrationForm({ token, org, existing, onSent }: { token: string; org: string; existing?: string; onSent: () => void }) {
  const [registration, setRegistration] = useState(existing);
  const [curp, setCurp] = useState("");
  const parsed = curp ? parseCurp(curp) : null;
  const [photo, setPhoto] = useState<Photo>();
  const [preview, setPreview] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const attempt = useRef(0);
  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo.blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function choose(file?: File) {
    if (!file) return;
    const seq = ++attempt.current;
    setPreparing(true);
    setError("");
    setPhoto(undefined);
    try {
      const result = await preparePhoto(file);
      if (seq === attempt.current) setPhoto({ ...result, filename: crypto.randomUUID() + "." + result.ext });
    } catch (e) {
      if (seq === attempt.current) setError(e instanceof Error ? e.message : "No pudimos preparar la foto.");
    } finally { if (seq === attempt.current) setPreparing(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || preparing) return setError("Selecciona una foto para tu solicitud.");
    const fields = new FormData(event.currentTarget);
    let id = registration;
    setBusy(true);
    setError("");
    try {
      if (!id) {
        if (!parsed?.ok) throw new Error(parsed?.reason ?? "Escribe tu CURP.");
        const result = await supabase.rpc("submit_player_registration", { p_token: token, p_data: {
          first_name: String(fields.get("first")), last_name: String(fields.get("last")), curp, birthdate: parsed.birthdate,
          sport_name: String(fields.get("nickname") ?? ""), position: String(fields.get("position") ?? ""),
          jersey_number: String(fields.get("jersey") ?? ""), phone: String(fields.get("phone") ?? ""), curp_consent: fields.has("consent"),
        } });
        if (result.error) {
          const full = await supabase.rpc("registration_full_message", { p_token: token });
          throw new Error(full.data ?? friendlyError(result.error) ?? result.error.message);
        }
        id = result.data;
        setRegistration(id);
        setCurp("");
      }
      const path = `reg/${org}/${id}/${photo.filename}`;
      const bucket = supabase.storage.from(PHOTO_BUCKET);
      const uploaded = await bucket.upload(path, photo.blob, { contentType: photo.blob.type });
      // La ruta se conserva en el reintento: si Storage recibió la foto antes de un corte,
      // la RPC puede confirmarla aunque el segundo upload devuelva «ya existe».

      const saved = await supabase.rpc("set_registration_photo", { p_registration: id, p_path: path });
      if (saved.error) {
        // Un error de red puede ocurrir después del COMMIT. Verifica antes de borrar la foto.
        const check = await supabase.from("player_registrations").select("photo_path").eq("id", id).single();
        if (check.error || check.data.photo_path !== path) {
          if (!check.error) await bucket.remove([path]);
          throw new Error(uploaded.error ? "No se pudo subir tu foto. Puedes reintentar aquí."
            : "No pudimos confirmar tu foto. Vuelve a intentarlo.");
        }
      }
      onSent();
    } catch (e) { setError(e instanceof Error ? e.message : "No pudimos enviar la solicitud."); }
    finally { setBusy(false); }
  }
  return <form className="sk-stack" onSubmit={submit}>
    {!registration && <div className="add-player">
      <Field label="Nombre(s)" htmlFor="reg-first"><input className="sk-input" id="reg-first" name="first" autoComplete="given-name" required maxLength={80} /></Field>
      <Field label="Apellidos" htmlFor="reg-last"><input className="sk-input" id="reg-last" name="last" autoComplete="family-name" required maxLength={80} /></Field>
      <Field label="CURP" htmlFor="reg-curp"><input className="sk-input" id="reg-curp" required autoComplete="off" spellCheck={false}
        value={curp} aria-invalid={parsed?.ok === false} onChange={e => setCurp(normalizeCurp(e.target.value))} aria-describedby="reg-curp-help" />
        <span className="sk-help" aria-live="polite" id="reg-curp-help">{parsed?.ok ? "CURP válido." : parsed?.reason}</span></Field>
      <Field label="Fecha de nacimiento" htmlFor="reg-birth"><input id="reg-birth" className="sk-input" type="date" readOnly value={parsed?.ok ? parsed.birthdate : ""} /></Field>
      <Field label="Apodo (opcional)" htmlFor="reg-nick"><input className="sk-input" id="reg-nick" name="nickname" maxLength={40} /></Field>
      <Field label="Posición" htmlFor="reg-position"><select className="sk-select" id="reg-position" name="position">
        <option value="">Sin definir</option><option value="POR">Portero</option><option value="DEF">Defensa</option>
        <option value="MED">Medio</option><option value="DEL">Delantero</option></select></Field>
      <Field label="Número deseado (opcional)" htmlFor="reg-jersey"><input className="sk-input" type="number" min={0} max={99} id="reg-jersey" name="jersey" /></Field>
      <Field label="Teléfono (opcional)" htmlFor="reg-phone"><input className="sk-input" type="tel" maxLength={30} id="reg-phone" name="phone" /></Field>
    </div>}
    <fieldset className="registration-photo sk-stack"><legend>Foto obligatoria</legend>
      <span className="sk-help">Muestra la cara de frente, sin lentes oscuros ni gorra.</span>
      {preview && <img src={preview} width="160" height="160" alt="Vista previa de tu foto" />}
      <div className="sk-row">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => camera.current?.click()}>Tomar foto</Button>
        <input hidden ref={camera} type="file" accept="image/*" capture="user" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        <Button type="button" variant="ghost" disabled={busy} onClick={() => gallery.current?.click()}>Elegir de la galería</Button>
        <input hidden ref={gallery} type="file" accept="image/*" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </fieldset>
    {!registration && <label><input type="checkbox" name="consent" required /> Acepto que Silkka use mi CURP y guarde una huella criptográfica y una versión parcialmente oculta para identificarme y evitar duplicados entre ligas.</label>}
    {error && <Alert tone="danger">{error}</Alert>}
    <Button type="submit" disabled={busy || preparing}>{busy ? "Enviando…" : preparing ? "Preparando foto…" : registration ? "Enviar foto" : "Enviar solicitud"}</Button>
  </form>;
}
