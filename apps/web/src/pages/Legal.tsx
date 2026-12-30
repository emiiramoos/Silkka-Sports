import "./legal.css";
import { readLocal, writeLocal } from "../lib/credentials.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { Alert, Button, Card } from "@silkka/ui";
import type { LegalDocumentKind } from "@silkka/types";
import { EMAILS, WEB_URL } from "../lib/contact.ts";
import { useSession } from "../lib/session.tsx";
import { supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

export const legalPages = {
  privacy_notice: { path: "/legal/privacidad", label: "Aviso de privacidad" },
  privacy_short: { path: "/legal/aviso-simplificado", label: "Aviso simplificado" },
  terms_organizer: { path: "/legal/terminos", label: "Términos para organizadores" },
  terms_user: { path: "/legal/terminos-usuarios", label: "Términos de uso" },
  payments: { path: "/legal/pagos", label: "Pagos y cancelaciones" },
  security_policy: { path: "/legal/seguridad", label: "Política de seguridad" },
  minors_image: { path: "/legal/menores", label: "Menores e imagen" },
  local_storage: { path: "/legal/almacenamiento", label: "Almacenamiento y cookies" },
} satisfies Record<LegalDocumentKind, { path: string; label: string }>;

export function ShortNoticeLink() {
  return <Link to={legalPages.privacy_short.path} target="_blank" rel="noopener">Aviso de privacidad simplificado</Link>;
}

/** Casillas marcadas al crear la cuenta: se registran como aceptación en el primer inicio de sesión. */
const SIGNUP_CONSENT = "silkka.signup-consent";
type SignupConsent = { email: string; organizer: boolean; at: number };
export function rememberSignupConsent(email: string, organizer: boolean) {
  writeLocal(SIGNUP_CONSENT, { email: email.trim().toLowerCase(), organizer, at: Date.now() });
}
function signupConsentFor(email: string | undefined, organizer: boolean, documents: { kind: LegalDocumentKind; published_at: string | null }[]) {
  const consent = readLocal<SignupConsent>(SIGNUP_CONSENT);
  if (!consent || !email || consent.email !== email.toLowerCase()) return false;
  const age = Date.now() - consent.at;
  if (!Number.isFinite(age) || age < 0 || age > 14 * 24 * 3600 * 1000) return false;
  if (!consent.organizer && (organizer || documents.some((d) => d.kind === "terms_organizer"))) return false;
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

// Solo se enlazan destinos propios conocidos. El resto, incluido cualquier HTML, es texto.
function inlineText(value: string) {
  return value.split(/(https:\/\/silkkasports\.com\/legal\/[a-z-]+|[a-z]+@silkkasports\.com\.mx)/g).map((part, index) => {
    const page = Object.values(legalPages).find(({ path }) => WEB_URL + path === part);
    if (page) return <Link key={index} to={page.path}>{page.label}</Link>;
    if (Object.values(EMAILS).some((address) => address === part)) return <a key={index} href={`mailto:${part}`}>{part}</a>;
    return part;
  });
}

export function DocumentBody({ body, nested = false, indexed = false }: { body: string; nested?: boolean; indexed?: boolean }) {
  const Heading = nested ? "h3" : "h2";
  const Subheading = nested ? "h4" : "h3";
  const blocks = body.split(/\n\s*\n/);
  const sections = indexed ? blocks.flatMap((block, index) => block.startsWith("## ")
    ? [{ index, title: block.split("\n", 1)[0]!.slice(3) }] : []) : [];
  const content = <div className="legal-body">
    {blocks.map((block, index) => {
      const [first = "", ...rest] = block.split("\n");
      if (first.startsWith("- ")) return <ul key={index}>{[first, ...rest].map((line, i) =>
        <li key={i}>{inlineText(line.replace(/^- /, ""))}</li>)}</ul>;
      if (first.startsWith("## ") || first.startsWith("### ")) {
        const Title = first.startsWith("### ") ? Subheading : Heading;
        const id = indexed && first.startsWith("## ") ? `apartado-${index}` : undefined;
        return <div key={index}><Title id={id} tabIndex={id ? -1 : undefined}>{first.replace(/^#{2,3} /, "")}</Title>
          {rest.length > 0 && <p>{inlineText(rest.join("\n"))}</p>}</div>;
      }
      return <p key={index}>{inlineText(block)}</p>;
    })}
  </div>;
  if (!sections.length) return content;
  return <div className="legal-reading">
    <nav aria-label="Índice del documento">
      <details open={globalThis.matchMedia?.("(min-width: 1000px)").matches}>
        <summary id="indice">Índice del documento</summary>
        {sections.map(({ index, title }) => <a key={index} href={`#apartado-${index}`}>{title}</a>)}
      </details>
    </nav>
    <div>{content}<a className="legal-back" href="#indice">Volver al índice</a></div>
  </div>;
}

function Version({ document }: { document: Tables<"legal_documents"> }) {
  return <p className="sk-muted">Versión {document.version}{document.published_at && ` · ${accountDate(document.published_at)}`}</p>;
}

export function LegalPage({ kind }: { kind: keyof typeof legalPages }) {
  const doc = useAsync(async () => must(await supabase.from("legal_documents").select("*").eq("kind", kind)
    .order("version", { ascending: false }).limit(1).single()), [kind]);
  const { hash } = useLocation();
  const pending = useRef("");
  useEffect(() => {
    if (!/^#apartado-\d+$/.test(hash)) return;
    if (doc.loading) {
      pending.current = hash;
      const cancel = () => { pending.current = ""; };
      document.addEventListener("focusin", cancel, { once: true });
      return () => document.removeEventListener("focusin", cancel);
    }
    if (pending.current === hash && document.activeElement === document.body) {
      document.getElementById(hash.slice(1))?.focus({ preventScroll: true });
    }
    pending.current = "";
  }, [hash, doc.loading]);
  return <section className="sk-container section legal-page legal-public">
    <h1>{doc.data?.kind === kind ? doc.data.title : legalPages[kind].label}</h1>
    {doc.loading ? <p role="status">Cargando documento…</p>
      : doc.error || !doc.data ? <Alert tone="danger">No pudimos abrir el documento. Intenta de nuevo.</Alert>
        : <><Version document={doc.data} /><DocumentBody body={doc.data.body} indexed /></>}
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
    // Sin señal no se espera al servidor: con la sesión vencida cada consulta tarda medio minuto en fallar.
    if (!navigator.onLine && offlineKey && readLocal<boolean>(offlineKey) === true) return { documents: [], cached: true };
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
    <p>Revisa las versiones vigentes. La aceptación no autoriza publicidad, cargos automáticos ni el uso de datos sensibles.</p>
    <div className="sk-stack">
      {pending.data.documents.map((document) => <Card key={document.id} title={document.title}>
        <Version document={document} />
        <details><summary>Leer {document.title}</summary><DocumentBody body={document.body} nested /></details>
      </Card>)}
      <p>¿Necesitas ayuda para concluir un periodo contratado o recuperar tus datos? <a href={`mailto:${EMAILS.support}`}>{EMAILS.support}</a></p>
      {message && <Alert tone="danger">{message}</Alert>}
      <Button size="lg" onClick={() => void accept()} disabled={busy}>Aceptar y continuar</Button>
    </div>
  </section></div>;
}
