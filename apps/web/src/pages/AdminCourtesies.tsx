import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Link2, MailPlus, Ticket } from "lucide-react";
import { Alert, Badge, Button, Card, Skeleton } from "@silkka/ui";
import type { Courtesy } from "@silkka/types";
import { trialPath } from "../lib/account-flow.ts";
import { useBillingInfo } from "../lib/billing.ts";
import { mailtoHref } from "../lib/contact.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const STATUS: Record<Courtesy["status"], [string, "success" | "warning" | undefined]> = {
  open: ["Sin usar", "warning"], claimed: ["Falta que active", "warning"], used: ["Activada", "success"], cancelled: ["Cancelada", undefined], expired: ["Vencida", undefined],
};
const live = (c: Courtesy) => c.status === "open" || c.status === "claimed";
const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
const amounts = (c: Pick<Courtesy, "categories" | "credentials">) => [
  c.categories && `${c.categories} ${c.categories === 1 ? "categoría" : "categorías"}`,
  c.credentials && `${c.credentials} credenciales`,
].filter(Boolean).join(" y ");

/** L8 · Link de prueba gratis: único, de un solo uso y cancelable. La BD solo guarda su huella, así que el link
 *  completo se muestra una vez, al crearlo. */
function TrialLinks({ onCreated }: { onCreated: () => void }) {
  const confirm = useStepUp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ link: string; note: string; days: number; expires: string }>();
  const [copied, setCopied] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const values = { p_credentials: Number(data.get("credentials")), p_days: Number(data.get("days")), p_note: String(data.get("note")).trim() };
    setError(null); setCreated(undefined); setCopied("");
    setBusy(true);
    try {
      if (!(await confirm(`¿Crear un link para ${values.p_note} con ${amounts({ categories: 1, credentials: values.p_credentials })}, gratis por ${values.p_days} días? Sirve una sola vez.`))) return;
      const result = await supabase.rpc("admin_create_trial_link", values);
      if (result.error) return setError(friendlyError(result.error));
      setCreated({ link: new URL(trialPath(result.data.token), location.origin).href, note: values.p_note, days: values.p_days, expires: result.data.expires_at });
      form.reset();
      onCreated();
    } finally { setBusy(false); }
  }

  return <Card title="Link de prueba gratis">
    <p className="sk-help" style={{ marginTop: 0 }}>Un link por liga. Sirve una sola vez, vence en 15 días si nadie lo usa y lo puedes cancelar. Incluye un torneo de una categoría.</p>
    <form className="sk-stack" onSubmit={(event) => void submit(event)}>
      <div className="admin-form-grid">
        <label className="sk-field" htmlFor="prueba-note"><span className="sk-label">¿Para quién es?</span>
          <input className="sk-input" id="prueba-note" name="note" required minLength={3} maxLength={300} pattern="[^@]*" title="No escribas correos" placeholder="Ej. Liga del parque" autoComplete="off" /></label>
        <label className="sk-field" htmlFor="prueba-credentials"><span className="sk-label">Credenciales</span>
          <input className="sk-input" id="prueba-credentials" name="credentials" type="number" inputMode="numeric" required min={0} max={1000} defaultValue={200} /></label>
        <label className="sk-field" htmlFor="prueba-days"><span className="sk-label">Días de prueba</span>
          <input className="sk-input" id="prueba-days" name="days" type="number" inputMode="numeric" required min={1} max={90} defaultValue={30} /></label>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="sk-row"><Button type="submit" variant="accent" disabled={busy}><Link2 size={16} aria-hidden /> {busy ? "Creando…" : "Crear link"}</Button></div>
    </form>
    {created && <div className="sk-stack admin-link">
      <label className="sk-field" htmlFor="prueba-link"><span className="sk-label">Link para {created.note}</span>
        <input className="sk-input" id="prueba-link" readOnly value={created.link} onFocus={(event) => event.currentTarget.select()} /></label>
      <p className="sk-help">Cópialo ahora: por seguridad no se vuelve a mostrar. Si lo pierdes, cancélalo abajo y crea otro. Vence el {day(created.expires)}.</p>
      <div className="sk-row">
        <Button type="button" onClick={() => void navigator.clipboard.writeText(created.link).then(() => setCopied("Link copiado."), () => setCopied("No se pudo copiar. Selecciona el texto del link."))}>Copiar link</Button>
        <a className="sk-btn sk-btn--ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Prueba Silkka Sports gratis ${created.days} días con tu liga. Este link es solo para ti y sirve una sola vez: ${created.link}`)}`}>Mandar por WhatsApp</a>
      </div>
      <p role="status" style={{ margin: 0 }}>{copied}</p>
    </div>}
  </Card>;
}

/** L1 · Licencias sin cobro. Sin `org`: invitar una liga nueva por correo. Con `org`: agregarle categorías
 *  o credenciales. La BD exige superadmin y el código por correo, y deja todo en la bitácora. */
export function AdminCourtesies({ org, name }: { org?: string; name?: string }) {
  const billing = useBillingInfo();
  const visible = org ? true : billing.closed;
  const state = useAsync(async () => visible ? must(await supabase.rpc("admin_courtesies", { p_org: org })) : [], [org, visible]);
  const confirm = useStepUp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const list = useRef<HTMLUListElement>(null);

  async function run(question: string, task: () => PromiseLike<{ error: { message: string } | null }>, message: string) {
    setError(null); setDone("");
    // Desde la pregunta: así no se envía dos veces mientras llega el código.
    setBusy(true);
    let result: { error: { message: string } | null };
    try {
      if (!(await confirm(question))) return false;
      result = await task();
    } finally { setBusy(false); }
    if (result.error) { setError(friendlyError(result.error)); return false; }
    setDone(message);
    state.reload();
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const values = { p_categories: Number(data.get("categories")), p_credentials: Number(data.get("credentials")), p_note: String(data.get("note")).trim() };
    const what = amounts({ categories: values.p_categories, credentials: values.p_credentials });
    // Reintentar lo mismo, aun recargando la página, usa el mismo identificador: si la primera vez sí se guardó, la BD
    // no lo entrega de nuevo.
    const pending = `silkka.cortesia.${JSON.stringify([org, values])}`;
    const requestId = sessionStorage.getItem(pending) ?? crypto.randomUUID();
    if (org) sessionStorage.setItem(pending, requestId);
    const replaces = state.data?.some((c) => c.status === "open" && c.email === email.toLowerCase());
    const ok = org
      ? await run(`¿Agregar ${what || "esto"} a ${name ?? "esta organización"} sin cobrarlo?`,
        () => supabase.rpc("admin_grant_courtesy", { p_org: org, ...values, p_request: requestId }), "Listo. La organización ya lo tiene disponible.")
      : await run(`¿Invitar a ${email} con ${what}? Podrá activar su liga sin pagar.${replaces ? " Sustituye la invitación que ya tenía abierta." : ""}`, () => supabase.rpc("admin_invite_league", { p_email: email, ...values }),
        `Invitación lista. Pídele que cree su cuenta con ${email}; vence en 60 días.`);
    if (ok) { sessionStorage.removeItem(pending); form.reset(); }
  }

  if (!visible) return null;
  const id = org ? "cortesia" : "invitar";
  return <>{!org && <TrialLinks onCreated={state.reload} />}<Card title={org ? "Licencias sin costo" : "Invitar por correo"}>
    <p className="sk-help" style={{ marginTop: 0 }}>{org
      ? "Agrega categorías o credenciales sin cobrarlas. Quedan en $0 y en la bitácora."
      : "Sin fecha de fin: para ligas que ya pagaron o que regalas completas. Solo se activa con una cuenta de ese mismo correo."}</p>
    <form className="sk-stack" onSubmit={(event) => void submit(event)}>
      <div className="admin-form-grid">
        {!org && <label className="sk-field" htmlFor={`${id}-email`}><span className="sk-label">Correo del dueño de la liga</span>
          <input className="sk-input" id={`${id}-email`} name="email" type="email" required maxLength={254} autoComplete="off" /></label>}
        <label className="sk-field" htmlFor={`${id}-categories`}><span className="sk-label">Categorías</span>
          <input className="sk-input" id={`${id}-categories`} name="categories" type="number" inputMode="numeric" required min={org ? 0 : 1} max={100} defaultValue={1} /></label>
        <label className="sk-field" htmlFor={`${id}-credentials`}><span className="sk-label">Credenciales</span>
          <input className="sk-input" id={`${id}-credentials`} name="credentials" type="number" inputMode="numeric" required min={0} max={5000} defaultValue={0} /></label>
        <label className="sk-field" htmlFor={`${id}-note`}><span className="sk-label">Motivo</span>
          <input className="sk-input" id={`${id}-note`} name="note" required minLength={3} maxLength={300} pattern="[^@]*" title="No escribas correos en el motivo" placeholder="Ej. Liga piloto" /></label>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {done && <p role="status" className="admin-message__notice"><CheckCircle2 size={16} aria-hidden /> {done}</p>}
      <div className="sk-row"><Button type="submit" variant="accent" disabled={busy}>
        {org ? <Ticket size={16} aria-hidden /> : <MailPlus size={16} aria-hidden />} {busy ? "Guardando…" : org ? "Agregar sin costo" : "Invitar liga"}</Button></div>
    </form>
    {state.loading && !state.data && <Skeleton lines={2} />}
    {state.error && <Alert tone="danger">{state.error}</Alert>}
    {!org && !!state.data?.length && <h3 className="sk-label">Links e invitaciones</h3>}
    {!!state.data?.length && <ul className="admin-courtesies" ref={list} tabIndex={-1} aria-label={org ? "Licencias sin costo entregadas" : "Links e invitaciones"}>{state.data.map((c) => {
      const [label, tone] = STATUS[c.status];
      return <li key={c.id}>
        <span className="admin-courtesies__who">
          <b>{c.email ? <a href={mailtoHref(c.email)}>{c.email}</a> : org ? amounts(c) : c.organization ?? (c.link ? c.note : "Correo borrado")}</b>
          <span className="sk-meta">{[c.link && "Link de prueba", c.trial_days && `${c.trial_days} días`, !org && amounts(c), day(c.created_at), live(c) && c.expires_at && `vence ${day(c.expires_at)}`, c.note].filter(Boolean).join(" · ")}</span>
        </span>
        {!org && <Badge tone={tone}>{label}</Badge>}
        {live(c) && <Button type="button" variant="ghost" disabled={busy} aria-label={`Cancelar ${c.link ? "el link" : "la invitación"} de ${c.email ?? c.note}`}
          onClick={() => void run(`¿Cancelar ${c.link ? "el link" : "la invitación"} de ${c.email ?? c.note}? Ya no podrá usarse.`, () => supabase.rpc("admin_cancel_invite", { p_id: c.id }), c.link ? "Link cancelado." : "Invitación cancelada.").then((ok) => { if (ok) list.current?.focus(); })}>Cancelar</Button>}
      </li>;
    })}</ul>}
  </Card></>;
}
