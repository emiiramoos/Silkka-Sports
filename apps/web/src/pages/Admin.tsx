import { AdminTournaments } from "./AdminTournaments.tsx";
import { AdminCourtesies } from "./AdminCourtesies.tsx";
import { AdminContact } from "./AdminContact.tsx";
import { SystemStatus } from "../components/SystemStatus.tsx";
import { AdminPayments } from "./AdminPayments.tsx";
import { AdminClient, SUBSCRIPTION, SubscriptionBadge } from "./AdminClient.tsx";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import {
  BarChart3, Building2, ChevronRight, Search, CalendarClock, CircleDollarSign, Gift, Inbox, LifeBuoy, PauseCircle, Shield, Tags, TrendingUp, Trophy,
  CreditCard, UserRound, Zap, type LucideIcon,
} from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Card } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";
import { AdminStore } from "./AdminStore.tsx";
import { AdminPlans } from "./AdminPlans.tsx";
import { StepUpProvider } from "../lib/step-up.tsx";
import "./admin.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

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
  { key: "pagos", label: "Pagos", Icon: CreditCard },
  { key: "torneos", label: "Vigencia de torneos", Icon: CalendarClock },
  { key: "tienda", label: "Beneficios y tienda", Icon: Gift },
] as const;
type Section = (typeof ADMIN_SECTIONS)[number]["key"];
const sectionPath = (key: Section) => key === "negocio" ? "/admin" : `/admin/${key}`;

/** Panel de superadministración, una sección por página. La autorización real la aplica la BD. */
export function Admin() {
  const { isPlatformAdmin } = useSession();
  const { section: raw, orgId } = useParams();
  const section = (ADMIN_SECTIONS.some((s) => s.key === raw) ? raw : "negocio") as Section;
  const state = useAsync(async () => {
    const [metrics, orgs, plans, audit] = await Promise.all([
      supabase.rpc("platform_metrics"),
      supabase.from("organizations").select("id, name, slug, status, city, subscriptions(status, plan_id, free_until)").order("name"),
      supabase.from("plans").select("*").eq("is_public", true).eq("is_active", true).order("sort_order"),
      supabase.from("audit_log").select("id, action, entity, created_at, actor_is_platform_admin").eq("actor_is_platform_admin", true).neq("action", "admin_view_organization").order("created_at", { ascending: false }).limit(10),
    ]);
    return { metrics: must(metrics) as unknown as Metrics, orgs: must(orgs), plans: must(plans), audit: must(audit) };
  }, [isPlatformAdmin, section]);

  if (!isPlatformAdmin) return <div className="sk-container section"><Alert tone="danger">Acceso exclusivo para superadministradores de Silkka Sports.</Alert></div>;
  const m = state.data?.metrics;
  return (
    <StepUpProvider>
      <div className="sk-container section admin-shell">
        <AdminNav openTickets={m?.open_tickets ?? 0} section={section} />
        <div className="sk-stack admin-shell__main">
          {state.loading && !state.data ? <BrandLoader /> : state.error || !state.data || !m ? <Alert tone="danger">{state.error}</Alert> : <>
            {section === "negocio" && <Business metrics={m} audit={state.data.audit} />}
            {section === "mensajes" && <AdminContact openByKind={m.open_by_kind ?? {}} emailReady={Boolean(m.email_configured)} />}
            {section === "clientes" && (orgId ? <AdminClient orgId={orgId} /> : <Clients orgs={state.data.orgs} plans={state.data.plans} />)}
            {section === "planes" && <AdminPlans mrrByPlan={m.mrr_by_plan} />}
            {section === "pagos" && <AdminPayments />}
            {section === "torneos" && <AdminTournaments />}
            {section === "tienda" && <AdminStore organizations={new Map(state.data.orgs.map((o) => [o.id, o.name]))} />}
          </>}
        </div>
      </div>
    </StepUpProvider>
  );
}

function AdminNav({ openTickets, section }: { openTickets: number; section: Section }) {
  const nav = useRef<HTMLElement>(null);
  // En el celular el menú se desliza: que la sección abierta quede a la vista.
  useEffect(() => {
    const show = () => {
      const active = nav.current?.querySelector<HTMLElement>(".admin-nav__link.active");
      if (nav.current && active) nav.current.scrollLeft = active.offsetLeft - nav.current.offsetLeft - 24;
    };
    show();
    window.addEventListener("resize", show);
    return () => window.removeEventListener("resize", show);
  }, [section]);
  return <nav ref={nav} className="admin-nav" aria-label="Secciones de superadmin">
    <p className="admin-nav__title"><Shield size={16} aria-hidden /> Superadmin</p>
    {ADMIN_SECTIONS.map(({ key, label, Icon }) =>
      <NavLink key={key} to={sectionPath(key)} end={key === "negocio"} className="admin-nav__link">
        <Icon size={17} aria-hidden /> <span>{label}</span>
        {key === "mensajes" && openTickets > 0 && <span className="admin-nav__count" aria-label={`${openTickets} abiertos`}>{openTickets}</span>}
      </NavLink>)}
    <NavLink to="/admin/player-plus" className="admin-nav__link"><Zap size={17} aria-hidden /> <span>Player Plus</span></NavLink>
  </nav>;
}

function Business({ metrics: m, audit }: { metrics: Metrics; audit: Array<{ id: number | string; action: string; entity: string; created_at: string }> }) {
  return <>
    <h1 style={{ margin: 0 }}>Negocio</h1>
    <SystemStatus />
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

type Org = { id: string; name: string; slug: string; status: string; city: string | null; subscriptions: unknown };
function Clients({ orgs, plans }: { orgs: Org[]; plans: Array<{ id: string; name: string }> }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const planName = new Map(plans.map((p) => [p.id, p.name]));
  const sub = (o: Org) => (Array.isArray(o.subscriptions) ? o.subscriptions[0] : o.subscriptions) as { status: string; plan_id: string; free_until: string | null } | null;
  const needle = query.trim().toLocaleLowerCase("es-MX");
  const shown = orgs.filter((o) => (!needle || `${o.name} ${o.city ?? ""} ${o.slug}`.toLocaleLowerCase("es-MX").includes(needle))
    && (!status || sub(o)?.status === status));
  const statuses = [...new Set(orgs.map((o) => sub(o)?.status).filter(Boolean))] as string[];
  return <>
    <h1 style={{ margin: 0 }}>Clientes</h1>
    <p className="sk-help">Cada fila es una organización (el cliente que paga). Dale clic para verla por dentro: ligas, torneos, categorías y equipo de trabajo, en solo lectura.</p>
    <AdminCourtesies />
    <div className="admin-filters">
      <label className="sk-field admin-search">
        <span className="sk-visually-hidden">Buscar organización</span>
        <Search size={16} aria-hidden />
        <input className="sk-input" type="search" placeholder="Buscar por nombre o ciudad" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="chip-tabs admin-chips" role="group" aria-label="Estado de la suscripción">
        <button type="button" className="chip-tab" aria-pressed={!status} onClick={() => setStatus("")}>Todas <span className="chip-tab__count">{orgs.length}</span></button>
        {statuses.map((s) => <button key={s} type="button" className="chip-tab" aria-pressed={status === s} onClick={() => setStatus(s)}>
          {SUBSCRIPTION[s] ?? s} <span className="chip-tab__count">{orgs.filter((o) => sub(o)?.status === s).length}</span>
        </button>)}
      </div>
    </div>
    <Card title={`Organizaciones (${shown.length})`}>
      {shown.length === 0 ? <p className="sk-muted">Ninguna organización coincide.</p> : <ul className="admin-orgs">
        {shown.map((o) => {
          const s = sub(o);
          return <li key={o.id}><Link to={`/admin/clientes/${o.id}`} className="admin-org">
            <span className="admin-org__name">{o.name}{o.city && <span className="sk-meta"> · {o.city}</span>}</span>
            <span className="admin-org__plan sk-meta">{s ? planName.get(s.plan_id) ?? s.plan_id : "Sin plan"}</span>
            {s && <SubscriptionBadge status={s.status} until={s.free_until} />}
            <ChevronRight size={18} aria-hidden />
          </Link></li>;
        })}
      </ul>}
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
