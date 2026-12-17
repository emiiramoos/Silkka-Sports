import { AdminTournaments } from "./AdminTournaments.tsx";
import { AdminContact } from "./AdminContact.tsx";
import { Link, NavLink, useParams } from "react-router";
import {
  BarChart3, Building2, CalendarClock, CircleDollarSign, Gift, Inbox, LifeBuoy, PauseCircle, Shield, Tags, TrendingUp, Trophy,
  UserRound, Zap, type LucideIcon,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Card, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";
import { AdminStore } from "./AdminStore.tsx";
import "./admin.css";

export interface Metrics {
  organizations_total: number;
  organizations_active: number;
  organizations_suspended: number;
  leagues_total: number;
  teams_total: number;
  players_total: number;
  subscriptions_by_status: Record<string, number>;
  mrr_cents: number;
  arr_cents: number;
  mrr_by_plan: Record<string, number>;
  canceled_total: number;
  open_tickets: number;
  open_by_kind: Record<string, number>;
  email_configured: boolean;
}

export const ADMIN_SECTIONS = [
  { key: "negocio", label: "Negocio", Icon: BarChart3 },
  { key: "mensajes", label: "Mensajes", Icon: Inbox },
  { key: "clientes", label: "Clientes", Icon: Building2 },
  { key: "planes", label: "Planes", Icon: Tags },
  { key: "torneos", label: "Vigencia de torneos", Icon: CalendarClock },
  { key: "tienda", label: "Beneficios y tienda", Icon: Gift },
] as const;
type Section = (typeof ADMIN_SECTIONS)[number]["key"];
const sectionPath = (key: Section) => key === "negocio" ? "/admin" : `/admin/${key}`;

/** Panel de superadministración, una sección por página. La autorización real la aplica la BD. */
export function Admin() {
  const { isPlatformAdmin } = useSession();
  const { section: raw } = useParams();
  const section = (ADMIN_SECTIONS.some((s) => s.key === raw) ? raw : "negocio") as Section;
  const state = useAsync(async () => {
    const [metrics, orgs, plans, audit] = await Promise.all([
      supabase.rpc("platform_metrics"),
      supabase.from("organizations").select("id, name, slug, status, subscriptions(status, plan_id)").order("created_at"),
      supabase.from("plans").select("*").eq("is_public", true).eq("is_active", true).order("sort_order"),
      supabase.from("audit_log").select("id, action, entity, created_at, actor_is_platform_admin").eq("actor_is_platform_admin", true).order("created_at", { ascending: false }).limit(10),
    ]);
    return { metrics: must(metrics) as unknown as Metrics, orgs: must(orgs), plans: must(plans), audit: must(audit) };
  }, [isPlatformAdmin, section]);

  if (!isPlatformAdmin) return <div className="sk-container section"><Alert tone="danger">Acceso exclusivo para superadministradores de Silkka Sports.</Alert></div>;
  const m = state.data?.metrics;
  return (
    <div className="sk-container section admin-shell">
      <AdminNav openTickets={m?.open_tickets ?? 0} />
      <div className="sk-stack admin-shell__main">
        {state.loading && !state.data ? <Skeleton lines={8} /> : state.error || !state.data || !m ? <Alert tone="danger">{state.error}</Alert> : <>
          {section === "negocio" && <Business metrics={m} audit={state.data.audit} />}
          {section === "mensajes" && <AdminContact openByKind={m.open_by_kind ?? {}} emailReady={Boolean(m.email_configured)} />}
          {section === "clientes" && <Clients orgs={state.data.orgs} />}
          {section === "planes" && <Plans plans={state.data.plans} mrrByPlan={m.mrr_by_plan} />}
          {section === "torneos" && <AdminTournaments />}
          {section === "tienda" && <AdminStore organizations={new Map(state.data.orgs.map((o) => [o.id, o.name]))} />}
        </>}
      </div>
    </div>
  );
}

function AdminNav({ openTickets }: { openTickets: number }) {
  return <nav className="admin-nav" aria-label="Secciones de superadmin">
    <p className="admin-nav__title"><Shield size={16} aria-hidden /> Superadmin</p>
    {ADMIN_SECTIONS.map(({ key, label, Icon }) =>
      <NavLink key={key} to={sectionPath(key)} end className="admin-nav__link">
        <Icon size={17} aria-hidden /> <span>{label}</span>
        {key === "mensajes" && openTickets > 0 && <span className="admin-nav__count" aria-label={`${openTickets} abiertos`}>{openTickets}</span>}
      </NavLink>)}
    <NavLink to="/admin/player-plus" className="admin-nav__link"><Zap size={17} aria-hidden /> <span>Player Plus</span></NavLink>
  </nav>;
}

function Business({ metrics: m, audit }: { metrics: Metrics; audit: Array<{ id: number | string; action: string; entity: string; created_at: string }> }) {
  return <>
    <h1 style={{ margin: 0 }}>Negocio</h1>
    <div className="kpis">
      <Kpi icon={TrendingUp} label="MRR" value={formatMXN(m.mrr_cents)} />
      <Kpi icon={CircleDollarSign} label="ARR" value={formatMXN(m.arr_cents)} />
      <Kpi icon={Building2} label="Organizaciones" value={`${m.organizations_active} / ${m.organizations_total}`} hint="activas / total" />
      <Kpi icon={PauseCircle} label="Suspendidas" value={m.organizations_suspended} />
      <Kpi icon={Trophy} label="Ligas" value={m.leagues_total} />
      <Kpi icon={Shield} label="Equipos" value={m.teams_total} />
      <Kpi icon={UserRound} label="Jugadores" value={m.players_total.toLocaleString("es-MX")} />
      <Link to="/admin/mensajes" className="kpi kpi--link">
        <span className="kpi__icon"><LifeBuoy size={18} aria-hidden /></span>
        <span className="sk-meta">Tickets abiertos</span>
        <span className="kpi__value">{m.open_tickets}</span>
        <span className="sk-help">mensajes sin atender · ver</span>
      </Link>
    </div>
    <p className="sk-help">MRR a precio de lista de suscripciones activas/en gracia/pago pendiente. Se excluyen los periodos de prueba. Reserva de comisiones (5%) no descontada.</p>
    <Card title="Intervenciones administrativas recientes (auditoría)">
      {audit.length === 0 ? <p className="sk-muted">Sin intervenciones registradas.</p> : (
        <ul className="plain-list">{audit.map((a) => <li key={a.id}>{new Date(a.created_at).toLocaleString("es-MX")} · {a.action} · {a.entity}</li>)}</ul>
      )}
    </Card>
  </>;
}

type Org = { id: string; name: string; slug: string; status: string; subscriptions: unknown };
function Clients({ orgs }: { orgs: Org[] }) {
  return <>
    <h1 style={{ margin: 0 }}>Clientes</h1>
    <p className="sk-help">Cada fila es una organización (el cliente que paga). Dentro puede tener una o varias ligas.</p>
    <Card title="Organizaciones">
      <div className="sk-table-wrap">
        <table className="sk-table">
          <thead><tr><th>Organización</th><th>Plan</th><th>Suscripción</th></tr></thead>
          <tbody>
            {orgs.map((o) => {
              const s = o.subscriptions as { status: string; plan_id: string } | null;
              return <tr key={o.id}><th scope="row">{o.name}</th><td>{s?.plan_id}</td><td><Badge tone={s?.status === "active" ? "success" : s?.status === "suspended" ? "danger" : "warning"}>{s?.status}</Badge></td></tr>;
            })}
          </tbody>
        </table>
      </div>
    </Card>
  </>;
}

type Plan = { id: string; name: string; category_price_cents: number; max_active_competitions: number | null; max_teams: number; max_players: number };
function Plans({ plans, mrrByPlan }: { plans: Plan[]; mrrByPlan: Record<string, number> }) {
  return <>
    <h1 style={{ margin: 0 }}>Planes</h1>
    <Card title="Planes vigentes">
      <div className="sk-table-wrap">
        <table className="sk-table">
          <thead><tr><th>Plan</th><th className="num">Precio</th><th className="num">Torneos a la vez</th><th className="num">Equipos</th><th className="num">Jugadores</th><th className="num">MRR</th></tr></thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id}><th scope="row">{p.name}</th><td className="num">{formatMXN(p.category_price_cents)} por categoría</td><td className="num">{p.max_active_competitions ?? "—"}</td><td className="num">{p.max_teams}</td><td className="num">{p.max_players}</td><td className="num">{formatMXN(mrrByPlan[p.id] ?? 0)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  </>;
}

function Kpi({ label, value, hint, icon: Icon }: { label: string; value: string | number; hint?: string; icon?: LucideIcon }) {
  return (
    <div className="kpi">
      {Icon && <span className="kpi__icon"><Icon size={18} aria-hidden /></span>}
      <span className="sk-meta">{label}</span>
      <span className="kpi__value">{value}</span>
      {hint && <span className="sk-help">{hint}</span>}
    </div>
  );
}
