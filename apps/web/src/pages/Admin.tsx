import { AdminTournaments } from "./AdminTournaments.tsx";
import { AdminContact } from "./AdminContact.tsx";
import { Link } from "react-router";
import { Building2, CircleDollarSign, LifeBuoy, PauseCircle, Shield, TrendingUp, Trophy, UserRound, type LucideIcon } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Card, Skeleton } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";
import { AdminStore } from "./AdminStore.tsx";

interface Metrics {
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
}

/** Panel de superadministración. La autorización real la aplica la BD (platform_metrics). */
export function Admin() {
  const { isPlatformAdmin } = useSession();
  const state = useAsync(async () => {
    const [metrics, orgs, plans, audit] = await Promise.all([
      supabase.rpc("platform_metrics"),
      supabase.from("organizations").select("id, name, slug, status, subscriptions(status, plan_id)").order("created_at"),
      supabase.from("plans").select("*").eq("is_public", true).eq("is_active", true).order("sort_order"),
      supabase.from("audit_log").select("id, action, entity, created_at, actor_is_platform_admin").eq("actor_is_platform_admin", true).order("created_at", { ascending: false }).limit(10),
    ]);
    return { metrics: must(metrics) as unknown as Metrics, orgs: must(orgs), plans: must(plans), audit: must(audit) };
  }, [isPlatformAdmin]);

  if (!isPlatformAdmin) return <div className="sk-container section"><Alert tone="danger">Acceso exclusivo para superadministradores de Silkka Sports.</Alert></div>;
  if (state.loading) return <div className="sk-container section"><Skeleton lines={8} /></div>;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  const { metrics: m, orgs, plans, audit } = state.data;

  return (
    <div className="sk-container section sk-stack">
      <h1 style={{ margin: 0 }}>Negocio</h1>
      <div><a className="sk-btn sk-btn--ghost" href="#contact-inbox">Mensajes de contacto</a></div>
      <div className="kpis">
        <Kpi icon={TrendingUp} label="MRR" value={formatMXN(m.mrr_cents)} />
        <Kpi icon={CircleDollarSign} label="ARR" value={formatMXN(m.arr_cents)} />
        <Kpi icon={Building2} label="Organizaciones" value={`${m.organizations_active} / ${m.organizations_total}`} hint="activas / total" />
        <Kpi icon={PauseCircle} label="Suspendidas" value={m.organizations_suspended} />
        <Kpi icon={Trophy} label="Ligas" value={m.leagues_total} />
        <Kpi icon={Shield} label="Equipos" value={m.teams_total} />
        <Kpi icon={UserRound} label="Jugadores" value={m.players_total.toLocaleString("es-MX")} />
        <Kpi icon={LifeBuoy} label="Tickets abiertos" value={m.open_tickets} />
      </div>
      <p className="sk-help">MRR a precio de lista de suscripciones activas/en gracia/pago pendiente. Se excluyen los periodos de prueba. Reserva de comisiones (5%) no descontada.</p>
      <AdminTournaments />
      <AdminContact />

      <Card title="Clientes">
        <div className="sk-table-wrap">
          <table className="sk-table">
            <thead><tr><th>Organización</th><th>Plan</th><th>Suscripción</th></tr></thead>
            <tbody>
              {orgs.map((o) => {
                const s = (o.subscriptions as unknown as { status: string; plan_id: string } | null);
                return <tr key={o.id}><th scope="row">{o.name}</th><td>{s?.plan_id}</td><td><Badge tone={s?.status === "active" ? "success" : s?.status === "suspended" ? "danger" : "warning"}>{s?.status}</Badge></td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Planes (editables sin cambiar código)">
        <div className="sk-table-wrap">
          <table className="sk-table">
            <thead><tr><th>Plan</th><th className="num">Precio</th><th className="num">Torneos a la vez</th><th className="num">Equipos</th><th className="num">Jugadores</th><th className="num">MRR</th></tr></thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}><th scope="row">{p.name}</th><td className="num">{formatMXN(p.category_price_cents)} por categoría</td><td className="num">{p.max_active_competitions ?? "—"}</td><td className="num">{p.max_teams}</td><td className="num">{p.max_players}</td><td className="num">{formatMXN(m.mrr_by_plan[p.id] ?? 0)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <AdminStore organizations={new Map(orgs.map((o) => [o.id, o.name]))} />

      <Card title="Intervenciones administrativas recientes (auditoría)">
        {audit.length === 0 ? <p className="sk-muted">Sin intervenciones registradas.</p> : (
          <ul className="plain-list">{audit.map((a) => <li key={a.id}>{new Date(a.created_at).toLocaleString("es-MX")} · {a.action} · {a.entity}</li>)}</ul>
        )}
      </Card>
    </div>
  );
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
