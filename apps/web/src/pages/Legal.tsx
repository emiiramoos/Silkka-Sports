import { readLocal, writeLocal } from "../lib/credentials.ts";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Alert, Button, Card } from "@silkka/ui";
import { EMAILS } from "../lib/contact.ts";
import { useSession } from "../lib/session.tsx";
import { supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

export const legalPages = {
  privacy_notice: { path: "/legal/privacidad", label: "Aviso de privacidad" },
  terms_organizer: { path: "/legal/terminos", label: "Términos para organizadores" },
  terms_user: { path: "/legal/terminos-usuarios", label: "Términos de uso" },
};

/** Casillas marcadas al crear la cuenta: se registran como aceptación en el primer inicio de sesión. */
const SIGNUP_CONSENT = "silkka.signup-consent";
type SignupConsent = { email: string; organizer: boolean; at: number };
export function rememberSignupConsent(email: string, organizer: boolean) {
  writeLocal(SIGNUP_CONSENT, { email: email.trim().toLowerCase(), organizer, at: Date.now() });
}
function signupConsentFor(email: string | undefined, organizer: boolean, documents: { published_at: string | null }[]) {
  const consent = readLocal<SignupConsent>(SIGNUP_CONSENT);
  if (!consent || !email || consent.email !== email.toLowerCase()) return false;
  if (Date.now() - consent.at > 14 * 24 * 3600 * 1000 || (organizer && !consent.organizer)) return false;
  // Solo cubre las versiones que estaban publicadas cuando marcó las casillas.
  return documents.every((d) => d.published_at != null && new Date(d.published_at).getTime() <= consent.at);
}

export const accountDate = (value: string) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" }).format(new Date(value));

export function LegalLinks() {
  return <nav aria-label="Documentos legales" className="account-links">
    {Object.values(legalPages).map(({ path, label }) => <Link key={path} to={path}>{label}</Link>)}
  </nav>;
}

function DocumentBody({ body }: { body: string }) {
  return <div className="legal-body">
    {body.split(/\n\s*\n/).flatMap((block, index) => {
      if (!block.startsWith("## ")) return <p key={index}>{block}</p>;
      const [heading, ...paragraph] = block.slice(3).split("\n");
      return [<h3 key={`${index}-title`}>{heading}</h3>, <p key={index}>{paragraph.join("\n")}</p>];
    })}
  </div>;
}

function Version({ document }: { document: Tables<"legal_documents"> }) {
  return <p className="sk-muted">Versión {document.version}{document.published_at && ` · ${accountDate(document.published_at)}`}</p>;
}

export function LegalPage({ kind }: { kind: keyof typeof legalPages }) {
  const doc = useAsync(async () => must(await supabase.from("legal_documents").select("*").eq("kind", kind)
    .lte("published_at", new Date().toISOString()).order("version", { ascending: false }).limit(1).single()), [kind]);
  return <section className="sk-container section legal-page">
    <h1>{doc.data?.kind === kind ? doc.data.title : legalPages[kind].label}</h1>
    {doc.loading ? <p role="status">Cargando documento…</p>
      : doc.error || !doc.data ? <Alert tone="danger">No pudimos abrir el documento. Intenta de nuevo.</Alert>
        : <><Version document={doc.data} /><DocumentBody body={doc.data.body} /></>}
    <p className="legal-contact">¿Dudas sobre tus datos o este documento? Escríbenos a <a href={`mailto:${EMAILS.privacy}`}>{EMAILS.privacy}</a>.</p>
  </section>;
}

export function LegalGate({ children, organizer = false, offline = false }: { children: ReactNode; organizer?: boolean; offline?: boolean }) {
  const { session } = useSession();
  if (import.meta.env.VITE_PREVIEW === "1" || !session) return children;
  return <SignedInLegalGate key={`${session.user.id}:${organizer}`} email={session.user.email} organizer={organizer} offlineKey={offline ? `silkka.legal-verified.${session.user.id}.${organizer}` : undefined}>{children}</SignedInLegalGate>;
}

function SignedInLegalGate({ children, organizer, offlineKey, email }: { children: ReactNode; organizer: boolean; offlineKey?: string; email?: string }) {
  const pending = useAsync(async () => {
    const result = await supabase.rpc("my_pending_legal", { p_organizer: organizer });
    if (result.error && result.status === 0 && offlineKey && readLocal<boolean>(offlineKey) === true) return { documents: [], cached: true };
    let documents = must(result);
    if (documents.length && signupConsentFor(email, organizer, documents)) {
      const accepted = await supabase.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: documents.map(({ id }) => id) });
      if (!accepted.error) {
        documents = [];
        if (organizer || !readLocal<SignupConsent>(SIGNUP_CONSENT)?.organizer) localStorage.removeItem(SIGNUP_CONSENT);
      }
    }
    if (offlineKey) writeLocal(offlineKey, documents.length === 0);
    return { documents, cached: false };
  }, [organizer, offlineKey]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pending.data?.cached) return;
    const refresh = () => pending.reload();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.data?.cached]);

  async function accept() {
    if (!pending.data || busy) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("accept_current_legal", {
      p_organizer: organizer, p_document_ids: pending.data.documents.map(({ id }) => id),
    });
    setBusy(false);
    if (error) setMessage(error.message);
    pending.reload();
  }

  if (pending.loading) return <p className="sk-container section" role="status">Consultando documentos…</p>;
  if (pending.error) return <div className="sk-container auth"><Alert tone="danger">No pudimos consultar los documentos.</Alert><Button onClick={pending.reload}>Reintentar</Button></div>;
  if (!pending.data?.documents.length) return children;
  return <div className="account-theme"><section className="sk-container section legal-page">
    <h1>Revisa y acepta los documentos</h1>
    <p>Para continuar, acepta las versiones vigentes.</p>
    <div className="sk-stack">
      {pending.data.documents.map((document) => <Card key={document.id} title={document.title}>
        <Version document={document} />
        <details><summary>Leer {document.title}</summary><DocumentBody body={document.body} /></details>
      </Card>)}
      {message && <Alert tone="danger">{message}</Alert>}
      <Button size="lg" onClick={() => void accept()} disabled={busy}>Aceptar y continuar</Button>
    </div>
  </section></div>;
}
