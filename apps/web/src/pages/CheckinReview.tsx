import { BackLink } from "../components/BackLink.tsx";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { Alert, Button, Card } from "@silkka/ui";
import { fmtDate } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./credentials.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";

export function CheckinReview() {
  const { orgId = "" } = useParams();
  return <ReviewQueue key={orgId} orgId={orgId} />;
}

function ReviewQueue({ orgId }: { orgId: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const state = useAsync(async () => {
    if (preview) return { items: (await import("../preview/credentials.ts")).pendingDemoCheckins, more: false };
    const permissions = must(await supabase.rpc("my_permissions", { p_org: orgId }));
    if (!permissions.includes("results.manage")) throw new Error("No tienes permiso para revisar registros.");
    const rows = must(await supabase.from("match_checkins").select(`
      id, method, suspension_conflict, checked_in_at,
      player:players!match_checkins_organization_id_player_id_fkey(first_name, last_name),
      match:matches!match_checkins_organization_id_match_id_fkey(round, scheduled_at,
        home:teams!matches_organization_id_home_team_id_fkey(name), away:teams!matches_organization_id_away_team_id_fkey(name))
    `).eq("organization_id", orgId).eq("review_status", "pending").order("checked_in_at").order("id").range(page * 25, page * 25 + 25));
    return { more: rows.length > 25, items: rows.slice(0, 25).map((row) => ({
      id: row.id, player: row.player ? `${row.player.first_name} ${row.player.last_name}` : "Jugador",
      match: `Jornada ${row.match?.round ?? "—"} · ${row.match?.home?.name ?? "Local"} vs ${row.match?.away?.name ?? "Visitante"} · ${fmtDate(row.match?.scheduled_at ?? null)}`,
      reason: [row.method === "manual" && "Registro sin QR", row.suspension_conflict && "Suspensión"].filter(Boolean).join(" · "),
      at: row.checked_in_at,
    })) };
  }, [orgId, page]);

  async function review(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!button) return;
    const approve = button.value === "approve";
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await supabase.rpc("review_match_checkin", { p_checkin: id, p_approve: approve, p_note: note || undefined });
      if (result.error) throw new Error(friendlyError(result.error) ?? result.error.message);
      setMessage(approve ? "Registro aprobado." : "Registro rechazado.");
      if (page > 0 && state.data?.items.length === 1) setPage(page - 1);
      else state.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo revisar el registro.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="sk-container section sk-stack credentials">
    <BackLink fallback={`/panel/${orgId}/partidos`} />
    <h1>Registros por revisar</h1>
    <Alert tone="warning">Si rechazas, revisa el acta: los eventos de ese jugador siguen registrados.</Alert>
    <div aria-live="polite">{message && <Alert>{message}</Alert>}</div>
    {error && <div role="alert"><Alert tone="danger">{error}</Alert></div>}
    {state.loading ? <BrandLoader /> : state.error ? <Alert tone="danger">{state.error}</Alert> : <>
      {!state.data?.items.length && <p>No hay registros pendientes.</p>}
      {state.data?.items.map((item) => <Card key={item.id} title={item.player}>
        <p>{item.match}</p>
        <p>{item.reason} · <time dateTime={item.at}>{new Date(item.at).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</time></p>
        <form className="sk-stack" onSubmit={(event) => void review(event, item.id)}>
          <label className="sk-stack">Nota para el registro<textarea className="sk-input" name="note" rows={2} maxLength={2000} /></label>
          <div className="sk-row">
            <Button type="submit" value="approve" disabled={preview || busy}>Aprobar</Button>
            <Button type="submit" value="reject" disabled={preview || busy}>Rechazar</Button>
          </div>
        </form>
      </Card>)}
      {(page > 0 || state.data?.more) && <div className="sk-row">
        <Button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button disabled={!state.data?.more} onClick={() => setPage(page + 1)}>Siguiente</Button>
      </div>}
    </>}
  </div>;
}
