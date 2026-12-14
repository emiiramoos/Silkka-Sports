import { useState, type FormEvent } from "react";
import { Alert, Button, Card } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { TeamLabel } from "./Scoreboard.tsx";
import { must, useAsync } from "../lib/useAsync.ts";

export function OrganizationTeams({ orgId, editable }: { orgId: string; editable: boolean }) {
  const pageSize = 25;
  const [page, setPage] = useState(0);
  const teams = useAsync(async () => must(await supabase.from("teams").select("id, name, logo_path")
    .eq("organization_id", orgId).order("name").order("id").range(page * pageSize, (page + 1) * pageSize)), [orgId, page]);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name) return setError("Escribe el nombre del equipo.");
    setBusy(true);
    setError(null);
    const result = await supabase.from("teams").update({ name })
      .eq("organization_id", orgId).eq("id", id).select("id").maybeSingle();
    setBusy(false);
    if (result.error || !result.data) return setError(friendlyError(result.error) ?? "Ya no puedes editar este equipo.");
    setEditing(undefined);
    teams.reload();
  }

  return <Card title="Lista de equipos">
    {!editable && <p className="sk-help">Puedes consultar equipos. La edición requiere permiso de operación deportiva y una suscripción activa.</p>}
    {teams.loading && <p role="status">Cargando equipos…</p>}
    {(error || teams.error) && <Alert tone="danger">{error ?? teams.error}</Alert>}
    {page === 0 && teams.data?.length === 0 && <p>No hay equipos registrados.</p>}
    {teams.data && <ul className="account-list">
      {teams.data.slice(0, pageSize).map(({ id, name, logo_path }) => <li key={id}>
        <strong><TeamLabel team={{ name, logo_path }} /></strong>
        {editable && (editing === id ? <form className="sk-stack" onSubmit={(event) => void save(event, id)}>
          <label className="sk-field">Nombre del equipo<input className="sk-input" name="name" defaultValue={name} required /></label>
          <Button type="submit" disabled={busy}>Guardar nombre</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar</Button>
        </form> : <Button variant="ghost" disabled={busy} onClick={() => setEditing(id)}>Editar equipo</Button>)}
      </li>)}
    </ul>}
    {teams.data && (page > 0 || teams.data.length > pageSize) && <div className="sk-row">
      <Button variant="ghost" disabled={busy || teams.loading || page === 0} onClick={() => setPage(page - 1)}>Equipos anteriores</Button>
      <Button variant="ghost" disabled={busy || teams.loading || teams.data.length <= pageSize} onClick={() => setPage(page + 1)}>Más equipos</Button>
    </div>}
  </Card>;
}
