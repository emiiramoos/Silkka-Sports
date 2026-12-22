import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, MailPlus, Ticket } from "lucide-react";
import { Alert, Badge, Button, Card, Skeleton } from "@silkka/ui";
import type { Courtesy } from "@silkka/types";
import { useBillingInfo } from "../lib/billing.ts";
import { mailtoHref } from "../lib/contact.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

const STATUS: Record<Courtesy["status"], [string, "success" | "warning" | undefined]> = {
  open: ["Sin usar", "warning"], used: ["Activada", "success"], cancelled: ["Cancelada", undefined], expired: ["Vencida", undefined],
};
const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
const amounts = (c: Pick<Courtesy, "categories" | "credentials">) => [
  c.categories && `${c.categories} ${c.categories === 1 ? "categoría" : "categorías"}`,
  c.credentials && `${c.credentials} credenciales`,
].filter(Boolean).join(" y ");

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
  return <Card title={org ? "Licencias sin costo" : "Invitar una liga"}>
    <p className="sk-help" style={{ marginTop: 0 }}>{org
      ? "Agrega categorías o credenciales sin cobrarlas. Quedan en $0 y en la bitácora."
      : "Las compras en línea están cerradas. Solo quien invites aquí puede activar su liga, con una cuenta de ese mismo correo."}</p>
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
    {!!state.data?.length && <ul className="admin-courtesies" ref={list} tabIndex={-1} aria-label={org ? "Licencias sin costo entregadas" : "Invitaciones"}>{state.data.map((c) => {
      const [label, tone] = STATUS[c.status];
      return <li key={c.id}>
        <span className="admin-courtesies__who">
          <b>{c.email ? <a href={mailtoHref(c.email)}>{c.email}</a> : org ? amounts(c) : c.organization ?? "Correo borrado"}</b>
          <span className="sk-meta">{[!org && amounts(c), day(c.created_at), c.status === "open" && c.expires_at && `vence ${day(c.expires_at)}`, c.note].filter(Boolean).join(" · ")}</span>
        </span>
        {!org && <Badge tone={tone}>{label}</Badge>}
        {c.status === "open" && <Button type="button" variant="ghost" disabled={busy} aria-label={`Cancelar la invitación de ${c.email}`}
          onClick={() => void run(`¿Cancelar la invitación de ${c.email}?`, () => supabase.rpc("admin_cancel_invite", { p_id: c.id }), "Invitación cancelada.").then((ok) => { if (ok) list.current?.focus(); })}>Cancelar</Button>}
      </li>;
    })}</ul>}
  </Card>;
}
