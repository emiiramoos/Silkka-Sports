import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Field, Skeleton } from "@silkka/ui";
import type { Database } from "@silkka/types";
import { registrationPath } from "../lib/account-flow.ts";
import { PHOTO_BUCKET } from "../lib/player-photos.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

type Applicant = Database["public"]["Functions"]["list_player_registrations"]["Returns"][number];
const date = (value: string) => new Date(value).toLocaleDateString("es-MX");

async function allRows<T>(page: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let start = 0; ; start += 1000) {
    const batch = must(await page(start, start + 999));
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

/** D-12: los links viven en la pestaña «Inscripción en línea»; las solicitudes solo aparecen si hay alguna. */
export function RegistrationPanel({ org, teams, refreshRoster, showLinks = true, scoped = false, linksOnly = false }: {
  org: string; teams: { id: string; name: string; league: string }[]; refreshRoster: () => void; showLinks?: boolean; scoped?: boolean; linksOnly?: boolean;
}) {
  const state = useAsync(async () => {
    const [links, requests, limit] = await Promise.all([
      allRows((start, end) => supabase.rpc("list_team_registration_links", { p_org: org }).is("revoked_at", null)
        .gt("expires_at", new Date().toISOString()).order("expires_at", { ascending: false }).order("id").range(start, end)),
      linksOnly ? [] : allRows((start, end) => supabase.rpc("list_player_registrations", { p_org: org }).range(start, end)),
      supabase.rpc("registration_max_per_link").then(must),
    ]);
    return { links, requests, limit };
  }, [org, linksOnly]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cleanup, setCleanup] = useState<string[]>([]);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    const result = await supabase.rpc("create_team_registration_link", {
      p_team: String(input.get("team")), p_days: Number(input.get("days")), p_max_uses: Number(input.get("places")),
    });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error) ?? result.error.message);
    setLink(new URL(registrationPath(result.data), window.location.origin).href);
    state.reload();
  }
  async function revoke(id: string) {
    setBusy(true);
    setError("");
    const result = await supabase.rpc("revoke_team_registration_link", { p_link: id });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error) ?? result.error.message);
    setLink("");
    setNotice("Link desactivado.");
    state.reload();
  }
  async function removePhoto(path: string) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([path]);
    setCleanup(current => error ? [...new Set([...current, path])] : current.filter(p => p !== path));
  }
  function reviewed(approved: boolean, photo?: string | null, credential?: boolean) {
    setNotice(!approved ? "Solicitud rechazada."
      : credential ? "Solicitud aprobada. El jugador ya está en la plantilla con su credencial activa."
      : "Solicitud aprobada. El jugador ya está en la plantilla; activa su credencial en Credenciales.");
    state.reload();
    if (approved) refreshRoster();
    if (photo) void removePhoto(photo);
  }

  const allowed = new Set(teams.map((t) => t.id));
  const requests = state.data?.requests.filter((r) => !scoped || allowed.has(r.team_id)) ?? [];
  const limit = state.data?.limit;
  return <>
    {showLinks && <Card title="Links de inscripción"><div className="sk-stack">
      {linksOnly && state.error && <Alert tone="danger">{state.error} <Button onClick={state.reload}>Reintentar</Button></Alert>}
      {teams.length > 0 && !limit && !state.error && <Skeleton lines={2} />}
      {teams.length > 0 && limit && <form className="add-player" onSubmit={create}>
        <Field label="Equipo del link" htmlFor="reg-link-team"><select className="sk-select" id="reg-link-team" name="team" required disabled={busy} onChange={() => { setLink(""); setNotice(""); }}>
          {teams.map(t => <option key={t.id} value={t.id}>{t.name} · {t.league}</option>)}</select></Field>
        <Field label="Vigencia (días)" htmlFor="reg-days"><input className="sk-input" id="reg-days" name="days" type="number" min={1} max={30} defaultValue={14} required /></Field>
        <Field label="Cupo" htmlFor="reg-places"><input className="sk-input" id="reg-places" name="places" type="number" min={1} key={limit} max={limit} defaultValue={limit} required /></Field>
        <div><Button disabled={busy} type="submit">Crear link</Button></div>
        <span className="sk-help">Al crear un link se desactiva el anterior de este equipo. Las solicitudes se conservan.</span>
      </form>}
      {link && <div className="sk-stack">
        <Field label="Link completo" htmlFor="created-registration-link" help="Solo se muestra una vez. Guárdalo para compartirlo con tu equipo.">
          <input className="sk-input" id="created-registration-link" value={link} readOnly onFocus={e => e.target.select()} /></Field>
        <div className="sk-row"><Button variant="secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setNotice("Link copiado."); }
          catch { setError("Selecciona y copia el link completo."); }
        }}>Copiar</Button><a className="sk-btn sk-btn--ghost" href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer">Compartir por WhatsApp</a></div>
      </div>}
      {state.data?.links.filter((l) => !scoped || allowed.has(l.team_id)).map(l =>
        <div key={l.id} className="registration-link-row">
          <span><strong>{l.team_name}</strong> · {l.uses}/{l.max_uses} lugares · vence el {date(l.expires_at)}</span>
          <Button variant="ghost" disabled={busy} onClick={() => void revoke(l.id)}>Desactivar</Button>
        </div>)}
      {notice && <p role="status">{notice}</p>}
      {error && <Alert tone="danger">{error}</Alert>}
    </div></Card>}
    {!linksOnly && (state.error || requests.length > 0 || cleanup.length > 0) && <Card title={`Solicitudes por aprobar (${requests.length})`}>
      <div className="sk-stack">
        {state.error ? <><Alert tone="danger">{state.error}</Alert><Button onClick={state.reload}>Reintentar</Button></>
          : !state.data ? <Skeleton lines={2} /> : requests.length === 0 ? <p className="sk-muted">No hay solicitudes pendientes.</p>
          : requests.map(r => <Review key={r.id} row={r} onReviewed={reviewed} />)}
        {cleanup.map(path => <div key={path} className="sk-row"><span>Quedó pendiente eliminar la foto rechazada.</span>
          <Button variant="ghost" onClick={() => void removePhoto(path)}>Reintentar borrado</Button></div>)}
        <div><Button variant="ghost" disabled={state.loading} onClick={state.reload}>Actualizar solicitudes</Button></div>
      </div>
    </Card>}
  </>;
}

function Review({ row, onReviewed }: { row: Applicant; onReviewed: (approved: boolean, photo?: string | null, credential?: boolean) => void }) {
  const photo = useAsync(async () => {
    if (!row.photo_path) return null;
    const result = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(row.photo_path, 600);
    return must(result).signedUrl;
  }, [row.photo_path]);
  const [jersey, setJersey] = useState(row.jersey_number?.toString() ?? "");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (rejecting) {
        const result = await supabase.rpc("reject_player_registration", { p_registration: row.id, p_reason: reason });
        if (result.error) throw new Error(friendlyError(result.error) ?? result.error.message);
        onReviewed(false, result.data);
      } else {
        const result = await supabase.rpc("approve_player_registration", { p_registration: row.id, ...(jersey ? { p_jersey: Number(jersey) } : {}) });
        if (result.error) throw new Error(friendlyError(result.error) ?? result.error.message);
        const credential = await supabase.from("player_credentials").select("id", { count: "exact", head: true }).eq("player_id", result.data);
        onReviewed(true, null, (credential.count ?? 0) > 0);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "No pudimos revisar la solicitud."); setBusy(false); }
  }
  return <article className="registration-review">
    {photo.data ? <img src={photo.data} width="144" height="144" alt={`Foto de ${row.first_name} ${row.last_name}`} />
      : photo.error ? <Button variant="ghost" onClick={photo.reload}>Reintentar carga de foto</Button>
      : <span className="sk-muted">{row.photo_path ? "Cargando foto…" : "Falta la foto"}</span>}
    <div className="sk-stack">
      <div><h3>{row.first_name} {row.last_name}</h3>
        {row.sport_name && <span>«{row.sport_name}» · </span>}{row.age} años · {row.curp_masked}
        <p>{row.team_name} · {row.league_name} · Número deseado {row.jersey_number ?? "sin definir"}</p></div>
      {row.existing_curp && <Alert tone="warning">Este CURP ya tiene historial en la organización.</Alert>}
      {row.duplicate_name && <Alert tone="warning">Hay un jugador con el mismo nombre en esta liga.</Alert>}
      <form className="sk-stack" onSubmit={submit}>
        {rejecting ? <Field label="Motivo del rechazo" htmlFor={`reason-${row.id}`}>
          <textarea className="sk-input" id={`reason-${row.id}`} required minLength={3} maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></Field>
          : <Field label="Número para la plantilla" htmlFor={`number-${row.id}`}>
            <input type="number" min={0} max={99} required={row.jersey_number != null} className="sk-input" id={`number-${row.id}`} value={jersey} onChange={e => setJersey(e.target.value)} /></Field>}
        <div className="sk-row">
          <Button type="submit" disabled={busy || (!rejecting && !photo.data)} variant={rejecting ? "danger" : "primary"}>{rejecting ? "Confirmar rechazo" : "Aprobar"}</Button>
          <Button type="button" disabled={busy} variant="ghost" onClick={() => { setRejecting(!rejecting); setError(""); }}>{rejecting ? "Cancelar" : "Rechazar"}</Button>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </div>
  </article>;
}
