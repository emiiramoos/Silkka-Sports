import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Alert, Button, Card, Skeleton } from "@silkka/ui";
import { formatMXN, WELLNESS_CATEGORIES, WELLNESS_POSITIONS, WELLNESS_REFERENCES } from "@silkka/shared";
import type { Tables } from "../lib/supabase.ts";
import { supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";
import "./player-plus.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Content = Tables<"wellness_content">;
type Document = Tables<"wellness_documents">;
const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const formatDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });

export function AdminPlayerPlus() {
  const { isPlatformAdmin } = useSession();
  if (!isPlatformAdmin) return <div className="sk-container section"><Alert tone="danger">Acceso exclusivo para superadministradores.</Alert></div>;
  return <PlayerPlusManagement />;
}

function PlayerPlusManagement() {
  const [contentId, setContentId] = useState<string>();
  const [documentId, setDocumentId] = useState<string>();
  const [membershipPage, setMembershipPage] = useState(0);
  const state = useAsync(async () => {
    const [content, documents] = await Promise.all([
      supabase.from("wellness_content").select("*").order("slug"),
      supabase.from("wellness_documents").select("*").order("version", { ascending: false }),
    ]);
    return { content: must(content), documents: must(documents) };
  }, []);
  const memberships = useAsync(async () => {
    const size = 25;
    const result = await supabase.from("player_plus_memberships")
      .select("id, user_id, status, price_cents, current_period_end", { count: "exact" })
      .order("started_at", { ascending: false }).order("id")
      .range(membershipPage * size, (membershipPage + 1) * size - 1);
    return { rows: must(result), more: (result.count ?? 0) > (membershipPage + 1) * size };
  }, [membershipPage]);

  const content = state.data?.content.find((row) => row.id === contentId);
  const document = state.data?.documents.find((row) => row.id === documentId);

  function refresh(nextContent?: string, nextDocument?: string) {
    setContentId(nextContent);
    setDocumentId(nextDocument);
    state.reload();
  }

  return (
    <div className="pp-theme">
      <div className="sk-container section sk-stack pp-page pp-admin">
        <Link to="/admin">Volver a superadministración</Link>
        <h1>Administrar Player Plus</h1>
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.loading ? <BrandLoader /> : state.data && <>
          <Card title="Contenido del plan">
            <div className="sk-stack">
              <div className="pp-editor-list">
                <Button variant="ghost" onClick={() => setContentId(undefined)}>Nueva pieza</Button>
                {state.data.content.map((row) => (
                  <Button variant="ghost" aria-pressed={row.id === contentId} key={row.id} onClick={() => setContentId(row.id)}>{row.title}</Button>
                ))}
              </div>
              <ContentEditor key={content?.id ?? "new-content"} row={content} onSave={(id) => refresh(id, documentId)} />
            </div>
          </Card>
          <Card title="Versiones de los términos">
            <div className="sk-stack">
              <div className="pp-editor-list">
                <Button variant="ghost" onClick={() => setDocumentId(undefined)}>Nueva versión</Button>
                {state.data.documents.map((row) => (
                  <Button variant="ghost" aria-pressed={row.id === documentId} key={row.id} onClick={() => setDocumentId(row.id)}>Versión {row.version}</Button>
                ))}
              </div>
              <DocumentEditor key={document?.id ?? "new-document"} row={document}
                nextVersion={(state.data.documents[0]?.version ?? 0) + 1} onSave={(id) => refresh(contentId, id)} />
            </div>
          </Card>
        </>}
        <Card title="Membresías">
          <div className="sk-stack">
            {memberships.error && <Alert tone="danger">{memberships.error}</Alert>}
            {memberships.loading ? <Skeleton lines={3} /> : memberships.data && <>
              {memberships.data.rows.length === 0 && <p>Aún no hay membresías en esta página.</p>}
              <ul className="sk-stack">
                {memberships.data.rows.map((row) => {
                  const expired = row.status === "active" && Date.parse(row.current_period_end) < Date.now();
                  const status = expired || row.status === "expired" ? "Vencida" : row.status === "active" ? "Activa" : "Cancelada";
                  return <li key={row.id}><strong>{status}</strong> · {formatMXN(row.price_cents)} · Fin del periodo {formatDate.format(new Date(row.current_period_end))}<br />Cuenta {row.user_id}</li>;
                })}
              </ul>
              <div className="pp-editor-list">
                <Button disabled={membershipPage === 0} onClick={() => setMembershipPage((page) => page - 1)}>Anterior</Button>
                <Button disabled={!memberships.data.more} onClick={() => setMembershipPage((page) => page + 1)}>Siguiente</Button>
              </div>
            </>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function EditorForm({ children, onSubmit, onDelete, title }: {
  children: ReactNode;
  onSubmit: (form: FormData) => Promise<void>;
  onDelete?: () => Promise<void>;
  title: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => onSubmit(form));
  }

  return (
    <form className="sk-stack" onSubmit={submit}>
      <h3>{title}</h3>
      {children}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="pp-editor-list">
        <Button type="submit" disabled={busy} variant="accent">Guardar</Button>
        {onDelete && <Button type="button" disabled={busy} variant="ghost"
          onClick={() => { if (window.confirm("¿Eliminar este registro?")) void run(onDelete); }}>Eliminar</Button>}
      </div>
    </form>
  );
}

function ContentEditor({ row, onSave }: { row?: Content; onSave: (id?: string) => void }) {
  const [approved, setApproved] = useState(row?.review_status === "approved");

  async function save(form: FormData) {
    const references = form.getAll("references").map(Number);
    if (!references.length) throw new Error("Selecciona al menos una referencia.");
    const positions = form.getAll("positions").map(String);
    const values = {
      slug: read(form, "slug"), title: read(form, "title"), category: read(form, "category"),
      day_from: Number(form.get("day_from")), day_to: Number(form.get("day_to")),
      positions: positions.length ? positions : null, audience: read(form, "audience"),
      instructions: read(form, "instructions"), rationale: read(form, "rationale"), references,
      precautions: read(form, "precautions"), review_status: approved ? "approved" : "draft",
      reviewer_name: approved ? read(form, "reviewer_name") : null,
      reviewer_license: approved ? read(form, "reviewer_license") : null,
      reviewed_at: approved ? new Date().toISOString() : null,
      version: Number(form.get("version")), is_active: form.has("active"),
    };
    const query = row ? supabase.from("wellness_content").update(values).eq("id", row.id)
      : supabase.from("wellness_content").insert(values);
    onSave(must(await query.select("id").single()).id);
  }

  async function remove() {
    if (!row) return;
    must(await supabase.from("wellness_content").delete().eq("id", row.id).select("id").single());
    onSave();
  }

  return (
    <EditorForm title={row ? "Editar pieza" : "Nueva pieza"} onSubmit={save} onDelete={row ? remove : undefined}>
      <label className="sk-field">Identificador <input name="slug" className="sk-input" defaultValue={row?.slug} required /></label>
      <label className="sk-field">Título <input name="title" className="sk-input" defaultValue={row?.title} required /></label>
      <label className="sk-field">Categoría
        <select name="category" className="sk-select" defaultValue={row?.category}>
          {Object.entries(WELLNESS_CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      <label className="sk-field">Desde (días respecto al partido) <input name="day_from" className="sk-input" type="number" min="-5" max="2" defaultValue={row?.day_from ?? 0} required /></label>
      <label className="sk-field">Hasta (días respecto al partido) <input name="day_to" className="sk-input" type="number" min="-5" max="2" defaultValue={row?.day_to ?? 0} required /></label>
      <fieldset className="pp-question"><legend>Posiciones (sin selección aplica a todas)</legend>
        {WELLNESS_POSITIONS.map((position) => <label key={position}><input name="positions" type="checkbox" value={position} defaultChecked={row?.positions?.includes(position)} /> {position}</label>)}
      </fieldset>
      <label className="sk-field">Audiencia
        <select name="audience" className="sk-select" defaultValue={row?.audience}>
          <option value="adult">Adultos</option><option value="minor">Menores (reservado)</option>
        </select>
      </label>
      <label className="sk-field">Instrucciones <textarea name="instructions" className="sk-input" defaultValue={row?.instructions} required /></label>
      <label className="sk-field">Por qué <textarea name="rationale" className="sk-input" defaultValue={row?.rationale} required /></label>
      <fieldset className="pp-question"><legend>Fundamento</legend>
        {Object.entries(WELLNESS_REFERENCES).map(([id, citation]) => (
          <div key={id}><label><input name="references" type="checkbox" value={id} defaultChecked={Array.isArray(row?.references) && row.references.includes(Number(id))} /> {citation}</label></div>
        ))}
      </fieldset>
      <label className="sk-field">Precauciones <textarea name="precautions" className="sk-input" defaultValue={row?.precautions} required /></label>
      <label className="sk-field">Versión <input name="version" className="sk-input" type="number" min="1" defaultValue={row?.version ?? 1} required /></label>
      <label className="pp-choice"><input name="active" type="checkbox" defaultChecked={row?.is_active ?? true} /> Activo</label>
      <label className="pp-choice"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> Aprobar contenido</label>
      {approved && <>
        <label className="sk-field">Nombre del revisor <input name="reviewer_name" className="sk-input" required defaultValue={row?.reviewer_name ?? ""} /></label>
        <label className="sk-field">Cédula profesional <input name="reviewer_license" className="sk-input" required defaultValue={row?.reviewer_license ?? ""} /></label>
      </>}
    </EditorForm>
  );
}

function DocumentEditor({ row, nextVersion, onSave }: {
  row?: Document;
  nextVersion: number;
  onSave: (id?: string) => void;
}) {
  const [approved, setApproved] = useState(row?.status === "approved");
  if (row?.published_at && Date.parse(row.published_at) <= Date.now()) return (
    <div className="sk-stack">
      <h3>{row.title}</h3>
      <p>Versión {row.version} · {row.status === "approved" ? "Aprobada" : "Borrador pendiente de revisión legal"}</p>
      <p>Publicación {formatDate.format(new Date(row.published_at))}</p>
      <div className="pp-document">{row.body}</div>
      <p>Para cambiar estos términos, crea y publica una nueva versión.</p>
    </div>
  );

  async function save(form: FormData) {
    const values = {
      version: Number(form.get("version")), title: read(form, "title"), body: read(form, "body"),
      status: approved ? "approved" : "draft", legal_review_pending: !approved,
      published_at: form.has("publish") ? new Date().toISOString() : null,
    };
    const query = row ? supabase.from("wellness_documents").update(values).eq("id", row.id)
      : supabase.from("wellness_documents").insert(values);
    onSave(must(await query.select("id").single()).id);
  }

  async function remove() {
    if (!row) return;
    must(await supabase.from("wellness_documents").delete().eq("id", row.id).select("id").single());
    onSave();
  }

  return (
    <EditorForm title={row ? "Editar versión" : "Nueva versión"} onSubmit={save} onDelete={row ? remove : undefined}>
      <label className="sk-field">Versión <input name="version" className="sk-input" type="number" min="1" defaultValue={row?.version ?? nextVersion} required /></label>
      <label className="sk-field">Título <input name="title" className="sk-input" defaultValue={row?.title} required /></label>
      <label className="sk-field">Texto completo <textarea name="body" className="sk-input" defaultValue={row?.body} required /></label>
      <label className="pp-choice"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> Aprobado tras revisión legal</label>
      <label className="pp-choice"><input name="publish" type="checkbox" /> Publicar ahora</label>
      {!approved && <p className="sk-muted">Borrador pendiente de revisión legal</p>}
    </EditorForm>
  );
}
