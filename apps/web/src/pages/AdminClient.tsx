import { ArrowLeft, CheckCircle2, CircleDashed, Eye, Flag, Layers, Shield, Trophy, UserRound, Users } from "lucide-react";
import { Link } from "react-router";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Card } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { mailtoHref } from "../lib/contact.ts";
import { AdminCourtesies } from "./AdminCourtesies.tsx";
import { AdminTrial } from "./AdminTrial.tsx";
import { trialDaysLeft } from "../lib/trial.ts";
import { AdminNoticeComposer } from "../components/OrgNotices.tsx";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Category = {
  id: string; name: string; paid_at: string | null; finished_at: string | null; price_cents: number | null;
  licensed: boolean; teams: number; players: number; matches: number; played: number;
};
type Tournament = {
  id: string; name: string; status: string; format: string; season: string;
  starts_on: string | null; ends_on: string | null; finished_at: string | null; categories: Category[];
};
type League = {
  id: string; name: string; status: string; is_public: boolean; modality: string; gender: string; city: string | null;
  teams: number; players: number; tournaments: Tournament[];
};
export type OrgOverview = {
  organization: { id: string; name: string; slug: string; city: string | null; status: string; contact_email: string | null; contact_phone: string | null; timezone: string | null; created_at: string };
  subscription: { plan_id: string; plan_name: string | null; status: string; trial_ends_at: string | null; current_period_end: string | null; grace_ends_at: string | null; free_until?: string | null; cancel_at_period_end: boolean } | null;
  staff: Array<{ role: string; name: string | null; email: string | null; league: string | null; since: string }>;
  totals: { leagues: number; teams: number; players: number; tournaments: number; categories: number; active_categories: number };
  leagues: League[];
  recent: Array<{ at: string; action: string; entity: string; by_platform: boolean }>;
};

const ROLE: Record<string, string> = { owner: "Dueño", league_admin: "Administrador de liga", coordinator: "Coordinador", finance: "Finanzas" };
export const SUBSCRIPTION: Record<string, string> = {
  trialing: "En prueba", active: "Activa", past_due: "Pago pendiente", grace: "Periodo de gracia",
  suspended: "Suspendida", canceled: "Cancelada", incomplete: "Incompleta",
};
const MODALITY: Record<string, string> = { f7: "Fútbol 7", f11: "Fútbol 11", rapido: "Fútbol rápido" };
const GENDER: Record<string, string> = { varonil: "Varonil", femenil: "Femenil", mixto: "Mixto" };
const FORMAT: Record<string, string> = { round_robin: "Todos contra todos", double_round_robin: "Ida y vuelta", groups: "Grupos", knockout: "Eliminación directa" };

const ENTITY: Record<string, string> = {
  players: "jugadores", teams: "equipos", matches: "partidos", match_events: "eventos de partido", player_credentials: "credenciales",
  finance_entries: "finanzas", referees: "árbitros", memberships: "equipo de trabajo", invitations: "invitaciones", leagues: "ligas",
  competitions: "torneos", tournament_categories: "categorías", category_licenses: "licencias", subscriptions: "suscripción",
  organizations: "organización", sanctions: "sanciones", venues: "canchas", seasons: "temporadas", legal_acceptances: "aceptaciones legales",
};
const VERB: Record<string, string> = { insert: "Alta en", update: "Cambio en", delete: "Baja en" };
function activity(action: string, entity: string) {
  const what = ENTITY[entity] ?? entity;
  if (VERB[action]) return `${VERB[action]} ${what}`;
  const special: Record<string, string> = {
    "competition.finish": "Torneo terminado", "player.archive": "Jugador archivado", "coach.redeemed": "Pase de Coach Pro canjeado",
    "payment.paid": "Pago confirmado", "payment.void": "Pago anulado", "payment.late": "Pago recibido fuera de tiempo",
    "payment.refunded": "Pago reembolsado", "payment.refund_partial": "Reembolso parcial", "payment.refund_failed": "Reembolso no completado",
    "payment.debt_settled": "Devolución resuelta por otro medio", "payment.delivery_removed": "Compra retirada por reembolso", "payment.delivery_kept": "Compra conservada tras un reembolso",
    "courtesy.grant": "Silkka agregó licencias o credenciales sin costo", "license.courtesy": "Liga activada con invitación",
    "trial.extend": "Silkka alargó la prueba gratis", "trial.activate": "Silkka dejó activa la liga después de la prueba",
    admin_set_subscription_status: "Silkka cambió el estado de la suscripción",
  };
  return special[action] ?? `${action} · ${what}`;
}

const date = (iso: string | null) => iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "—";
export const subscriptionTone = (status?: string) =>
  status === "active" ? "success" as const : status === "suspended" || status === "canceled" ? "danger" as const : "warning" as const;

export function SubscriptionBadge({ status, until }: { status: string; until?: string | null }) {
  const left = status === "active" ? trialDaysLeft(until) : null;
  return left === null ? <Badge tone={subscriptionTone(status)}>{SUBSCRIPTION[status] ?? status}</Badge>
    : <Badge tone={left ? "warning" : "danger"}>{left ? `En prueba · ${left === 1 ? "1 día" : `${left} días`}` : "Prueba terminada"}</Badge>;
}

/** Una organización por dentro, solo lectura. La BD registra cada consulta en la bitácora. */
export function AdminClient({ orgId }: { orgId: string }) {
  const state = useAsync(async () => must(await supabase.rpc("admin_org_overview", { p_org: orgId })) as unknown as OrgOverview, [orgId]);
  const back = <Link to="/admin/clientes" className="admin-back"><ArrowLeft size={16} aria-hidden /> Clientes</Link>;
  if (state.loading && !state.data) return <>{back}<BrandLoader /></>;
  if (state.error || !state.data) return <>{back}<Alert tone="danger">No se pudo abrir esta organización.</Alert></>;
  const { organization: org, subscription: sub, staff, totals, leagues, recent } = state.data;

  return <div className="sk-stack admin-client">
    {back}
    <header className="admin-client__head">
      <div>
        <h1 style={{ margin: 0 }}>{org.name}</h1>
        <p className="sk-muted" style={{ margin: 0 }}>{[org.city, `cliente desde ${date(org.created_at)}`].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="sk-row">
        <Badge tone={org.status === "active" ? "success" : "danger"}>{org.status === "active" ? "Organización activa" : org.status === "suspended" ? "Organización suspendida" : "Archivada"}</Badge>
        <span className="admin-readonly"><Eye size={15} aria-hidden /> Solo lectura</span>
      </div>
    </header>
    <p className="sk-help" style={{ margin: 0 }}>Ves lo mismo que la liga, sin poder cambiar nada (solo mandarle avisos, agregarle licencias sin costo o manejar su prueba gratis). Cada vez que abres esta vista queda registrada. De los jugadores solo se muestran cantidades.</p>

    <div className="kpis">
      <Stat icon={Trophy} label="Ligas" value={totals.leagues} />
      <Stat icon={Flag} label="Torneos" value={totals.tournaments} />
      <Stat icon={Layers} label="Categorías activas" value={`${totals.active_categories} / ${totals.categories}`} hint="pagadas y en juego / total" />
      <Stat icon={Shield} label="Equipos" value={totals.teams} />
      <Stat icon={UserRound} label="Jugadores" value={totals.players.toLocaleString("es-MX")} />
    </div>

    <div className="admin-client__grid">
      <Card title="Suscripción">
        {sub ? <dl className="admin-facts">
          <div><dt>Plan</dt><dd>{sub.plan_name ?? sub.plan_id}</dd></div>
          <div><dt>Estado</dt><dd><SubscriptionBadge status={sub.status} until={sub.free_until} /></dd></div>
          {sub.status === "trialing" && <div><dt>Prueba termina</dt><dd>{date(sub.trial_ends_at)}</dd></div>}
          {sub.status === "grace" && <div><dt>Gracia termina</dt><dd>{date(sub.grace_ends_at)}</dd></div>}
          <div><dt>Periodo actual hasta</dt><dd>{date(sub.current_period_end)}{sub.cancel_at_period_end ? " · se cancela al terminar" : ""}</dd></div>
        </dl> : <p className="sk-muted">Sin suscripción registrada.</p>}
      </Card>
      <Card title="Contacto de la organización">
        <dl className="admin-facts">
          <div><dt>Correo</dt><dd>{org.contact_email ? <a href={mailtoHref(org.contact_email)}>{org.contact_email}</a> : "—"}</dd></div>
          <div><dt>Teléfono</dt><dd>{org.contact_phone || "—"}</dd></div>
          <div><dt>Zona horaria</dt><dd>{org.timezone ?? "—"}</dd></div>
        </dl>
      </Card>
    </div>

    <Card title="Equipo de trabajo">
      {staff.length === 0 ? <p className="sk-muted">Sin personas con acceso de administración.</p> :
        <div className="sk-table-wrap"><table className="sk-table admin-stack">
          <thead><tr><th>Persona</th><th>Rol</th><th>Correo</th><th>Desde</th></tr></thead>
          <tbody>{staff.map((s, i) => <tr key={`${s.email}-${s.role}-${i}`}>
            <th scope="row">{s.name ?? "—"}</th>
            <td data-label="Rol">{ROLE[s.role] ?? s.role}{s.league ? ` · ${s.league}` : ""}</td>
            <td data-label="Correo">{s.email ? <a href={mailtoHref(s.email)}>{s.email}</a> : "—"}</td>
            <td data-label="Desde">{date(s.since)}</td>
          </tr>)}</tbody>
        </table></div>}
    </Card>

    {sub?.free_until && <AdminTrial key={sub.free_until} org={org.id} name={org.name} until={sub.free_until} onChanged={state.reload} />}
    {sub?.plan_id === "silkka_pro" && sub.status === "active" && <AdminCourtesies org={org.id} name={org.name} />}

    <AdminNoticeComposer orgId={org.id} orgName={org.name} />

    {leagues.length === 0 && <Card title="Ligas"><p className="sk-muted">Todavía no ha creado ligas.</p></Card>}
    {leagues.map((league) => <section key={league.id} className="sk-card admin-league" aria-labelledby={`liga-${league.id}`}>
      <header className="admin-league__head">
        <h2 id={`liga-${league.id}`} className="sk-card__title"><Trophy size={18} aria-hidden /> {league.name}</h2>
        <div className="sk-row">
          <Badge>{MODALITY[league.modality] ?? league.modality}</Badge>
          <Badge>{GENDER[league.gender] ?? league.gender}</Badge>
          <Badge tone={league.is_public ? "info" : undefined}>{league.is_public ? "Portal público" : "Privada"}</Badge>
          {league.status !== "active" && <Badge tone="warning">Archivada</Badge>}
        </div>
        <p className="sk-meta" style={{ margin: 0 }}><Users size={14} aria-hidden /> {league.teams} equipos · {league.players.toLocaleString("es-MX")} jugadores</p>
      </header>
      {league.tournaments.length === 0 ? <p className="sk-muted">Sin torneos.</p> : league.tournaments.map((t) => {
        const done = Boolean(t.finished_at) || t.status === "archived";
        return <div key={t.id} className="admin-tournament">
          <div className="admin-tournament__head">
            <h3>{t.name}</h3>
            <Badge tone={done ? undefined : "success"}>{done ? "Terminado" : "En curso"}</Badge>
            <span className="sk-meta">{t.season} · {FORMAT[t.format] ?? t.format} · {date(t.starts_on)} – {date(t.ends_on)}</span>
          </div>
          {t.categories.length === 0 ? <p className="sk-muted">Sin categorías.</p> :
            <div className="sk-table-wrap"><table className="sk-table admin-stack">
              <thead><tr><th>Categoría</th><th>Licencia</th><th className="num">Equipos</th><th className="num">Jugadores</th><th className="num">Partidos jugados</th><th>Estado</th></tr></thead>
              <tbody>{t.categories.map((c) => <tr key={c.id}>
                <th scope="row">{c.name}</th>
                <td data-label="Licencia">{c.paid_at
                  ? <span className="admin-ok"><CheckCircle2 size={15} aria-hidden /> {c.price_cents ? `Pagada · ${formatMXN(c.price_cents)}` : "Sin costo"}</span>
                  : <span className="admin-pending"><CircleDashed size={15} aria-hidden /> Sin pagar</span>}</td>
                <td data-label="Equipos" className="num">{c.teams}</td>
                <td data-label="Jugadores" className="num">{c.players}</td>
                <td data-label="Partidos jugados" className="num">{c.played} / {c.matches}</td>
                <td data-label="Estado">{c.finished_at ? "Terminada" : c.paid_at ? "En juego" : "En preparación"}</td>
              </tr>)}</tbody>
            </table></div>}
        </div>;
      })}
    </section>)}

    <Card title="Actividad reciente de la liga">
      {recent.length === 0 ? <p className="sk-muted">Sin movimientos registrados.</p> :
        <ul className="plain-list">{recent.map((r, i) => <li key={`${r.at}-${i}`}>
          <span className="sk-meta">{new Date(r.at).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</span> · {activity(r.action, r.entity)}{r.by_platform ? " · por Silkka" : ""}
        </li>)}</ul>}
    </Card>
  </div>;
}

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string | number; hint?: string; icon: typeof Trophy }) {
  return <div className="kpi">
    <span className="kpi__icon"><Icon size={18} aria-hidden /></span>
    <span className="sk-meta">{label}</span>
    <span className="kpi__value">{value}</span>
    {hint && <span className="sk-help">{hint}</span>}
  </div>;
}
