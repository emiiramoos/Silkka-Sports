import { useState, type FormEvent } from "react";
import { Archive, CheckCircle2, CircleDot, Mail, RotateCcw, Send } from "lucide-react";
import { useSearchParams } from "react-router";
import { Alert, Badge, Button } from "@silkka/ui";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { CONTACT_KINDS } from "./Contact.tsx";
import { mailtoHref } from "../lib/contact.ts";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Kind = keyof typeof CONTACT_KINDS;
type Status = "new" | "answered" | "archived";
const STATUS_TABS: ReadonlyArray<readonly [Status, string]> = [["new", "Abiertos"], ["answered", "Atendidos"], ["archived", "Archivados"]];
const DELIVERY: Record<string, string> = { sent: "Enviada por correo", manual: "Enviada desde Gmail", failed: "No se pudo enviar" };
const PAGE_SIZE = 20;
const SUBJECT = "Respuesta a tu mensaje · Silkka Sports";

const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

/** Gmail con la respuesta ya escrita, para cuando todavía no hay servicio de envío. */
function gmailLink(message: Tables<"contact_messages">, body: string) {
  const text = `Hola ${message.name}:\n\n${body}\n\nEquipo de Silkka Sports`;
  const params = new URLSearchParams({ view: "cm", fs: "1", to: message.email, su: SUBJECT, body: text });
  return `https://mail.google.com/mail/?${params}`;
}

/** Bandeja de contacto del superadmin: un apartado por tipo de consulta. */
export function AdminContact({ openByKind, emailReady }: { openByKind: Partial<Record<string, number>>; emailReady: boolean }) {
  const [params, setParams] = useSearchParams();
  const kind = (params.get("tipo") ?? "") as Kind | "";
  const status = (params.get("estado") ?? "new") as Status;
  const [page, setPage] = useState(0);
  const state = useAsync(async () => {
    let query = supabase.from("contact_messages").select("*").eq("status", status);
    if (kind) query = query.eq("kind", kind);
    const messages = must(await query.order("created_at", { ascending: false }).order("id")
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE));
    const ids = messages.map((m) => m.id);
    const replies = ids.length ? must(await supabase.from("contact_replies").select("*").in("message_id", ids).order("created_at")) : [];
    return { messages, replies };
  }, [kind, status, page]);

  function go(next: { tipo?: string; estado?: string }) {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value); else merged.delete(key);
    }
    setPage(0);
    setParams(merged, { replace: true });
  }

  const totalOpen = Object.values(openByKind).reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return <section className="sk-stack admin-inbox" aria-labelledby="admin-inbox-title">
    <h2 id="admin-inbox-title" className="sk-card__title">Mensajes de contacto</h2>
    <nav className="chip-tabs admin-inbox__kinds" aria-label="Tipo de consulta">
      <button type="button" className="chip-tab" aria-pressed={!kind} onClick={() => go({ tipo: "" })}>
        Todos {totalOpen > 0 && <span className="chip-tab__count">{totalOpen}</span>}
      </button>
      {(Object.entries(CONTACT_KINDS) as Array<[Kind, string]>).map(([key, label]) =>
        <button key={key} type="button" className="chip-tab" aria-pressed={kind === key} onClick={() => go({ tipo: key })}>
          {label} {(openByKind[key] ?? 0) > 0 && <span className="chip-tab__count">{openByKind[key]}</span>}
        </button>)}
    </nav>
    <div className="chip-tabs" role="group" aria-label="Estado">
      {STATUS_TABS.map(([key, label]) =>
        <button key={key} type="button" className="chip-tab" aria-pressed={status === key} onClick={() => go({ estado: key === "new" ? "" : key })}>{label}</button>)}
    </div>
    <p className="sk-help admin-inbox__how"><Mail size={14} aria-hidden /> {emailReady
      ? "Las respuestas salen por correo desde el buzón de cada tipo (privacidad@, facturacion@, soporte@, ventas@ o contacto@) y le llegan a la persona."
      : "Mientras se conecta el envío automático, al responder se abre Gmail con la respuesta lista; el mensaje queda como atendido."}</p>

    {state.loading && !state.data ? <BrandLoader /> : state.error ? <Alert tone="danger">No se pudieron cargar los mensajes.</Alert> : <>
      {!state.data?.messages.length && <p className="sk-muted">
        {status === "new" ? "No hay mensajes abiertos" : status === "answered" ? "No hay mensajes atendidos" : "No hay mensajes archivados"}
        {kind ? ` de «${CONTACT_KINDS[kind]}».` : "."}
      </p>}
      {state.data?.messages.slice(0, PAGE_SIZE).map((message) =>
        <ContactMessage key={message.id} message={message} reload={state.reload} emailReady={emailReady}
          replies={state.data!.replies.filter((r) => r.message_id === message.id)} />)}
      <div className="sk-row">
        {page > 0 && <Button variant="ghost" onClick={() => setPage(page - 1)}>Anterior</Button>}
        {(state.data?.messages.length ?? 0) > PAGE_SIZE && <Button variant="ghost" onClick={() => setPage(page + 1)}>Siguiente</Button>}
      </div>
    </>}
  </section>;
}

function ContactMessage({ message, replies, reload, emailReady }: {
  message: Tables<"contact_messages">; replies: Tables<"contact_replies">[]; reload: () => void; emailReady: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [writing, setWriting] = useState(false);
  const answered = message.status === "answered";

  async function setStatus(next: Status) {
    setBusy(true);
    setError("");
    const result = await supabase.from("contact_messages").update({ status: next }).eq("id", message.id).select("id").single();
    setBusy(false);
    if (result.error) setError("No se pudo actualizar el mensaje.");
    else reload();
  }

  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get("reply") ?? "").trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    // Sin servicio de envío, Gmail se abre antes de esperar al servidor para que el navegador no lo bloquee.
    const gmail = emailReady ? null : window.open("", "_blank");
    const { data, error: failed } = await supabase.rpc("reply_contact_message", { p_message: message.id, p_body: body });
    setBusy(false);
    if (failed) { gmail?.close(); setError(friendlyError(failed) ?? "No se pudo guardar la respuesta."); return; }
    if (data === "manual") {
      if (gmail) gmail.location.href = gmailLink(message, body);
      setNotice("Se abrió Gmail con la respuesta. Envíala desde ahí; el mensaje ya quedó como atendido.");
    } else {
      gmail?.close();
      if (data === "failed") { setError("La respuesta se guardó, pero el correo no salió. Revisa el servicio de envío e intenta otra vez."); reload(); return; }
      setNotice("Respuesta enviada por correo.");
    }
    form.reset();
    setWriting(false);
    reload();
  }

  return <article className={`sk-card admin-message${answered ? " admin-message--answered" : ""}`}>
    <header className="admin-message__head">
      <Badge tone="info">{CONTACT_KINDS[message.kind as Kind] ?? message.kind}</Badge>
      <span className="admin-message__when"><span>{day(message.created_at)}</span><span>{time(message.created_at)}</span></span>
      {answered
        ? <span className="admin-message__state admin-message__state--ok"><CheckCircle2 size={18} aria-hidden /> Atendido</span>
        : message.status === "archived"
          ? <span className="admin-message__state"><Archive size={18} aria-hidden /> Archivado</span>
          : <span className="admin-message__state admin-message__state--open"><CircleDot size={18} aria-hidden /> Abierto</span>}
    </header>
    <dl className="admin-message__who">
      <div><dt>Nombre</dt><dd>{message.name}</dd></div>
      <div><dt>Correo</dt><dd><a href={mailtoHref(message.email)}>{message.email}</a></dd></div>
      {message.phone && <div><dt>Teléfono</dt><dd>{message.phone}</dd></div>}
    </dl>
    <div className="admin-message__body">
      <h3 className="sk-meta">Mensaje</h3>
      <p>{message.message}</p>
    </div>
    {replies.length > 0 && <ol className="admin-message__replies" aria-label="Respuestas">
      {replies.map((r) => <li key={r.id} className={`admin-reply admin-reply--${r.delivery}`}>
        <span className="sk-meta">{day(r.created_at)} · {time(r.created_at)} · desde {r.from_address} · {DELIVERY[r.delivery] ?? r.delivery}</span>
        <p>{r.body}</p>
        {r.delivery === "failed" && r.error && <p className="sk-help">Motivo: {r.error}</p>}
      </li>)}
    </ol>}
    {error && <Alert tone="danger">{error}</Alert>}
    {notice && <p role="status" className="admin-message__notice"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
    {message.status !== "archived" && writing && <form className="sk-stack admin-message__reply" onSubmit={(event) => void reply(event)}>
      <label className="sk-field">
        <span className="sk-label">Respuesta para {message.email}{emailReady ? ` · sale desde ${mailboxFor(message.kind)}` : ""}</span>
        <textarea className="sk-input" name="reply" rows={5} maxLength={5000} required autoFocus placeholder="Escribe tu respuesta. El saludo y la firma se agregan solos." />
      </label>
      <div className="sk-row admin-message__actions">
        <Button type="submit" variant="accent" disabled={busy}><Send size={16} aria-hidden /> Enviar respuesta</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setWriting(false)}>Cancelar</Button>
      </div>
    </form>}
    {message.status !== "archived" && !writing && <div className="sk-row admin-message__actions">
      <Button type="button" variant="accent" disabled={busy} onClick={() => { setWriting(true); setNotice(""); }}><Send size={16} aria-hidden /> {answered ? "Responder otra vez" : "Responder"}</Button>
      {!answered && <Button type="button" variant="ghost" disabled={busy} onClick={() => void setStatus("answered")}><CheckCircle2 size={16} aria-hidden /> Marcar como atendido</Button>}
      {answered && <Button type="button" variant="ghost" disabled={busy} onClick={() => void setStatus("new")}><RotateCcw size={16} aria-hidden /> Reabrir</Button>}
      <Button type="button" variant="ghost" disabled={busy} onClick={() => void setStatus("archived")}><Archive size={16} aria-hidden /> Archivar</Button>
    </div>}
    {message.status === "archived" && <div className="sk-row"><Button variant="ghost" disabled={busy} onClick={() => void setStatus("new")}><RotateCcw size={16} aria-hidden /> Sacar del archivo</Button></div>}
  </article>;
}

function mailboxFor(kind: string) {
  const box = { privacy: "privacidad", billing: "facturacion", support: "soporte", organizer: "ventas", partnership: "ventas" }[kind] ?? "contacto";
  return `${box}@silkkasports.com.mx`;
}
