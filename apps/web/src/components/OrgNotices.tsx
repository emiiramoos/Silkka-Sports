import { useState, type FormEvent } from "react";
import "./org-notices.css";
import { Bell, CheckCircle2, Mail, MailCheck, MailWarning, Send } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { useAsync } from "../lib/useAsync.ts";
import { BrandLoader } from "./BrandLoader.tsx";

/** Tipos de aviso de Silkka (mismos valores que el check de `org_notices.kind`). */
export const NOTICE_KIND: Record<string, { label: string; tone?: "warning" | "danger" | "info" }> = {
  reminder: { label: "Recordatorio", tone: "info" },
  billing: { label: "Cobro", tone: "warning" },
  plan_ending: { label: "Fin de plan", tone: "warning" },
  conduct: { label: "Malas prácticas", tone: "danger" },
  general: { label: "Aviso" },
};
const EMAIL: Record<string, string> = {
  sent: "También se envió por correo",
  partial: "Algunos correos no salieron",
  failed: "No se pudo enviar el correo",
  not_configured: "Solo en el panel (correo sin configurar)",
  no_recipients: "Solo en el panel (sin correos registrados)",
};

type Notice = { id: string; kind: string; title: string; body: string; created_at: string; emailed_count: number; email_status: string };
const when = (iso: string) => new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });

async function loadNotices(orgId: string) {
  const [notices, reads] = await Promise.all([
    supabase.from("org_notices").select("id, kind, title, body, created_at, emailed_count, email_status")
      .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100),
    supabase.from("org_notice_reads").select("notice_id").eq("organization_id", orgId),
  ]);
  if (notices.error) throw new Error(notices.error.message);
  if (reads.error) throw new Error(reads.error.message);
  return { notices: (notices.data ?? []) as Notice[], read: new Set((reads.data ?? []).map((r) => r.notice_id)) };
}

/** Cuántos avisos no ha leído la persona (para el contador del panel). */
export function useUnreadNotices(orgId: string, enabled: boolean) {
  return useAsync(async () => {
    if (!enabled || import.meta.env.VITE_PREVIEW === "1") return 0;
    const { notices, read } = await loadNotices(orgId);
    return notices.filter((n) => !read.has(n.id)).length;
  }, [orgId, enabled]);
}

function NoticeItem({ notice, unread, children }: { notice: Notice; unread?: boolean; children?: React.ReactNode }) {
  const kind = NOTICE_KIND[notice.kind] ?? NOTICE_KIND.general!;
  return <li className={`org-notice${unread ? " org-notice--unread" : ""}`}>
    <div className="org-notice__head">
      <Badge tone={kind.tone}>{kind.label}</Badge>
      {unread && <span className="org-notice__dot">Nuevo</span>}
      <span className="sk-meta">{when(notice.created_at)}</span>
    </div>
    <h3 className="org-notice__title">{notice.title}</h3>
    <p className="org-notice__body">{notice.body}</p>
    {children}
  </li>;
}

/** Panel de la liga: avisos que Silkka mandó a la organización. Abrir la página los marca como leídos. */
export function OrgNoticesInbox({ orgId }: { orgId: string }) {
  const [justRead, setJustRead] = useState<Set<string>>(new Set());
  const state = useAsync(async () => {
    const data = await loadNotices(orgId);
    const pending = data.notices.filter((n) => !data.read.has(n.id));
    // Se marcan en segundo plano; en esta visita se siguen mostrando como «Nuevo».
    await Promise.all(pending.map((n) => supabase.rpc("mark_org_notice_read", { p_notice: n.id })));
    setJustRead(new Set(pending.map((n) => n.id)));
    return data;
  }, [orgId]);
  if (state.loading && !state.data) return <BrandLoader />;
  if (state.error || !state.data) return <Alert tone="danger">No se pudieron cargar los avisos.</Alert>;
  if (state.data.notices.length === 0) return <EmptyState icon={<Bell size={28} aria-hidden />} title="Sin avisos por ahora">
    Aquí verás los recordatorios y avisos que te mande el equipo de Silkka, por ejemplo cuando tu plan esté por terminar.
  </EmptyState>;
  return <ul className="org-notices" aria-label="Avisos de Silkka">
    {state.data.notices.map((n) => <NoticeItem key={n.id} notice={n} unread={justRead.has(n.id)} />)}
  </ul>;
}

/** Superadmin: escribir un aviso a una organización y ver los que ya se mandaron. */
export function AdminNoticeComposer({ orgId, orgName }: { orgId: string; orgName: string }) {
  const state = useAsync(() => loadNotices(orgId), [orgId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setError(null); setSent("");
    const result = await supabase.rpc("admin_send_org_notice", {
      p_org: orgId, p_kind: String(data.get("kind")), p_title: String(data.get("title")), p_body: String(data.get("body")),
    });
    setBusy(false);
    if (result.error) { setError(friendlyError(result.error)); return; }
    const out = result.data as { emailed: number; email_status: string };
    setSent(out.email_status === "sent" ? `Aviso enviado. Les llegó por correo a ${out.emailed} ${out.emailed === 1 ? "persona" : "personas"}.`
      : `Aviso enviado. ${{
        partial: "Quedó en su panel, pero algunos correos no salieron.",
        failed: "Quedó en su panel, pero el correo no salió.",
        no_recipients: "Quedó en su panel (no hay correos registrados).",
      }[out.email_status] ?? "Quedó en su panel (el correo no está configurado)."}`);
    form.reset();
    state.reload();
  }

  return <Card title="Avisos a la liga">
    <p className="sk-help" style={{ marginTop: 0 }}>Lo verán el dueño y los administradores de {orgName} en su panel, y también les llega por correo.</p>
    <form className="sk-stack admin-notice-form" onSubmit={(event) => void send(event)}>
      <div className="admin-notice-form__row">
        <label className="sk-field">
          <span className="sk-label">Tipo</span>
          <select className="sk-input" name="kind" defaultValue="reminder" required>
            {Object.entries(NOTICE_KIND).map(([value, k]) => <option key={value} value={value}>{k.label}</option>)}
          </select>
        </label>
        <label className="sk-field admin-notice-form__title">
          <span className="sk-label">Título</span>
          <input className="sk-input" name="title" required minLength={3} maxLength={120} placeholder="Ej. Tu plan termina el 31 de enero" />
        </label>
      </div>
      <label className="sk-field">
        <span className="sk-label">Mensaje</span>
        <textarea className="sk-input" name="body" rows={4} required maxLength={4000} placeholder="Escribe el aviso. El saludo y la firma de Silkka se agregan solos en el correo." />
      </label>
      {error && <Alert tone="danger">{error}</Alert>}
      {sent && <p role="status" className="admin-message__notice"><CheckCircle2 size={16} aria-hidden /> {sent}</p>}
      <div className="sk-row"><Button type="submit" variant="accent" disabled={busy}><Send size={16} aria-hidden /> {busy ? "Enviando…" : "Enviar aviso"}</Button></div>
    </form>
    {state.data && state.data.notices.length > 0 && <>
      <h3 className="sk-meta" style={{ margin: "var(--sk-space-5, 1.25rem) 0 .5rem" }}>Enviados</h3>
      <ul className="org-notices">
        {state.data.notices.map((n) => <NoticeItem key={n.id} notice={n}>
          <p className="sk-meta org-notice__foot">
            {n.email_status === "sent" ? <MailCheck size={14} aria-hidden /> : n.email_status === "partial" || n.email_status === "failed" ? <MailWarning size={14} aria-hidden /> : <Mail size={14} aria-hidden />}
            {" "}{EMAIL[n.email_status] ?? n.email_status}{n.emailed_count > 0 ? ` (${n.emailed_count})` : ""}
            {" · "}{state.data!.read.has(n.id) ? "Ya lo leyeron en el panel" : "Sin leer en el panel"}
          </p>
        </NoticeItem>)}
      </ul>
    </>}
  </Card>;
}
