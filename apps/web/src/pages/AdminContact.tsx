import { useState } from "react";
import { Alert, Button, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { CONTACT_KINDS } from "./Contact.tsx";

const STATUS_LABELS = { new: "Nuevo", read: "Leído", archived: "Archivado" } as const;
const PAGE_SIZE = 20;

export function AdminContact() {
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const state = useAsync(async () => must(await supabase.from("contact_messages").select("*")
    .order("created_at", { ascending: false }).order("id").range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)), [page]);

  async function changeStatus(id: string, status: keyof typeof STATUS_LABELS) {
    setPending(true);
    setError("");
    const result = await supabase.from("contact_messages").update({ status }).eq("id", id).select("id").single();
    if (result.error) setError("No se pudo actualizar el mensaje.");
    else state.reload();
    setPending(false);
  }

  return <section className="sk-card sk-stack" aria-labelledby="contact-inbox">
    <h2 id="contact-inbox" className="sk-card__title">Mensajes de contacto</h2>
    {error && <Alert tone="danger">{error}</Alert>}
    {state.loading ? <Skeleton /> : state.error ? <Alert tone="danger">No se pudieron cargar los mensajes.</Alert> : <>
      {!state.data?.length && <p className="sk-muted">Sin mensajes.</p>}
      {state.data?.slice(0, PAGE_SIZE).map((message) => <article className="sk-card contact-inbox" key={message.id}>
          <h3 className="sk-card__title">{message.name}</h3>
          <p>{message.email}{message.phone && ` · ${message.phone}`}</p>
          <p className="sk-muted">{CONTACT_KINDS[message.kind as keyof typeof CONTACT_KINDS]} · {new Date(message.created_at).toLocaleString("es-MX")}</p>
          <p className="contact-inbox__message">{message.message}</p>
          <label className="sk-field">
            <span className="sk-label">Estado del mensaje</span>
            <select className="sk-select" value={message.status} disabled={pending} onChange={(event) => void changeStatus(message.id, event.target.value as keyof typeof STATUS_LABELS)}>
              {Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
      </article>)}
      <div className="sk-row">
        {page > 0 && <Button variant="ghost" onClick={() => setPage(page - 1)}>Anterior</Button>}
        {(state.data?.length ?? 0) > PAGE_SIZE && <Button variant="ghost" onClick={() => setPage(page + 1)}>Siguiente</Button>}
      </div>
    </>}
  </section>;
}
