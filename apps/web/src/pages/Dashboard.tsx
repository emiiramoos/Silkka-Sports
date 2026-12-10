import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ArrowRight, BadgeCheck, Building2, CalendarCheck, ClipboardCheck, FileCheck2, Hammer, IdCard, Shield, ShieldAlert, Trophy, UserRound, Users, type LucideIcon } from "lucide-react";
import { ROLE_LABELS, formatMXN, isWritable, type SubscriptionStatus } from "@silkka/shared";
import { Alert, Badge, Button, Card, EmptyState, GradientMeter, Skeleton, meterStatusFor } from "@silkka/ui";
import { CompetitionSlots, loadCompetitionSlots } from "../components/CompetitionSlots.tsx";
import { OrganizationTeams } from "../components/OrganizationTeams.tsx";
import { WorkTeam } from "../components/WorkTeam.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Periodo de prueba", active: "Activa", past_due: "Pago pendiente", grace: "Periodo de gracia", suspended: "Suspendida (solo lectura)", canceled: "Cancelada", incomplete: "Pendiente de pago",
};

export function DashboardIndex() {
  const { memberships, loading } = useSession();
  if (loading) return <div className="sk-container section"><Skeleton /></div>;
  if (memberships.length === 1) return <Navigate to={`/panel/${memberships[0]?.organizationId}`} replace />;
  return (
    <div className="sk-container section sk-stack">
      <h1>Mis organizaciones</h1>
      {memberships.length === 0 ? (
        <EmptyState icon={<Building2 size={28} aria-hidden />} title="Aún no perteneces a ninguna organización"><Link to="/onboarding" className="sk-btn sk-btn--primary">Crear organización</Link></EmptyState>
      ) : (
        <div className="sk-grid">
          {memberships.map((m) => (
            <Link key={m.organizationId} to={`/panel/${m.organizationId}`} className="sk-card card-link choice-tile">
              <span className="choice-tile__icon"><Building2 size={20} aria-hidden /></span>
              <strong>{m.organizationName}</strong>
              <div className="sk-row" style={{ marginTop: 4 }}>{m.roles.map((r) => <Badge key={r}>{ROLE_LABELS[r]}</Badge>)}</div>
              <ArrowRight className="choice-tile__go" size={18} aria-hidden />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrgDashboard() {
  const { orgId = "" } = useParams();
  const { memberships, session } = useSession();
  const membership = memberships.find((m) => m.organizationId === orgId);
  const roles = membership?.roles ?? [];
  const orgRoles = membership?.organizationRoles ?? [];
  const owner = orgRoles.includes("owner");
  const administrator = roles.includes("league_admin");
  const userId = session?.user.id;
  const [accessVersion, setAccessVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setAccessVersion((version) => version + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const access = useAsync(async () => {
    if (import.meta.env.VITE_PREVIEW === "1") return {
      orgId, userId, permissions: ["members.manage", "sports.manage", "results.manage"], writable: false, editTeams: false, organizationAdmin: [],
    };
    const [permissionResult, teamResult, sportsResult, adminResult] = await Promise.all([
      supabase.rpc("my_permissions", { p_org: orgId }),
      supabase.rpc("can_manage_team", { p_org: orgId }),
      supabase.rpc("can_edit_teams", { p_org: orgId }),
      administrator && userId ? supabase.from("memberships").select("permissions")
        .eq("organization_id", orgId).eq("user_id", userId).eq("role", "league_admin").is("league_id", null).maybeSingle()
        : { data: null, error: null },
    ]);
    if (adminResult.error) throw new Error(adminResult.error.message);
    return {
      orgId, userId, permissions: must(permissionResult), writable: must(teamResult), editTeams: must(sportsResult),
      organizationAdmin: adminResult.data?.permissions ?? [],
    };
  }, [orgId, accessVersion, administrator, userId]);
  const orgAccess = access.data?.orgId === orgId && access.data.userId === userId ? access.data : undefined;
  const permissions = orgAccess?.permissions ?? [];
  const manageTeam = permissions.includes("members.manage");
  const scopedTeam = administrator && !owner && !orgAccess?.organizationAdmin.includes("members.manage")
    && (manageTeam || !orgRoles.length);
  const canReadFinance = owner || orgAccess?.organizationAdmin.includes("finance.view") === true;

  const reviewRegistrations = permissions.includes("results.manage");
  const viewCredentials = permissions.includes("sports.manage") || permissions.includes("finance.view");
  const checkins = useAsync(async () => {
    if (!reviewRegistrations) return null;
    if (import.meta.env.VITE_PREVIEW === "1") return (await import("../preview/credentials.ts")).pendingDemoCheckins.length;
    const result = await supabase.from("match_checkins").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("review_status", "pending");
    if (result.error) throw new Error(result.error.message);
    return result.count;
  }, [orgId, reviewRegistrations]);
  const state = useAsync(async () => {
    if (import.meta.env.VITE_PREVIEW === "1") return (await import("../preview/data.ts")).dashboard(orgId);
    const [org, sub, leagues, teams, players, pending, finance, competitions] = await Promise.all([
      supabase.from("organizations").select("*").eq("id", orgId).single(),
      supabase.from("subscriptions").select("status, trial_ends_at, current_period_end, plans(name, max_admins, max_teams, max_players)").eq("organization_id", orgId).maybeSingle(),
      supabase.from("leagues").select("id, slug, name, status, is_public").eq("organization_id", orgId),
      supabase.from("teams").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("players").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("matches").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "submitted"),
      canReadFinance ? supabase.from("finance_entries").select("kind, status, amount_cents").eq("organization_id", orgId) : Promise.resolve({ data: [], error: null }),
      supabase.from("competitions").select("id, name, status, champion_team_id, playoff_seeds, finished_at, extra_id, season:seasons!competitions_organization_id_season_id_fkey(name, league_id, starts_on)")
        .eq("organization_id", orgId).order("created_at", { ascending: false }),
    ]);
    const slots = await loadCompetitionSlots(orgId);
    const fin = must(finance) ?? [];
    const sum = (k: string, s: string) => fin.filter((f) => f.kind === k && f.status === s).reduce((a, f) => a + Number(f.amount_cents), 0);
    return {
      orgId,
      org: must(org),
      sub: sub.data,
      leagues: must(leagues),
      competitions: (competitions.data ?? []).map((c) => ({
        id: c.id, name: c.name, season: c.season?.name ?? "", league: c.season?.league_id ?? "", extra: c.extra_id != null,
        phase: c.status === "archived" ? "Archivado" : c.finished_at || c.champion_team_id ? "Terminado" : c.playoff_seeds ? "Liguilla" : "Fase regular",
      })),
      slots,
      teams: teams.count ?? 0,
      players: players.count ?? 0,
      pending: pending.count ?? 0,
      finance: { incomePaid: sum("income", "paid"), incomePending: sum("income", "pending"), expensePaid: sum("expense", "paid"), expensePending: sum("expense", "pending") },
    };
  }, [orgId, canReadFinance]);

  if (access.error) return <div className="sk-container section"><Alert tone="danger">{access.error}</Alert></div>;
  if (!orgAccess || (state.loading && state.data?.orgId !== orgId)) return <div className="sk-container section"><Skeleton lines={6} /></div>;
  if (membership && !orgRoles.length && (state.error || !state.data)) return <section className="sk-container section sk-stack">
    <h1>{membership.organizationName}</h1>
    <p>{roles.map((role) => ROLE_LABELS[role]).join(" · ")}</p>
    {administrator ? <WorkTeam key={orgId} orgId={orgId} owner={false} scoped writable={orgAccess.writable} administrator={administrator} canManage={manageTeam} permissions={permissions} />
      : <p>Las herramientas de tu liga o equipo estarán disponibles próximamente.</p>}
    <Link to="/inicio">Volver a inicio</Link>
  </section>;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  const d = state.data;
  const plan = d.sub?.plans as unknown as { name: string; max_admins: number; max_teams: number; max_players: number } | null;
  const status = d.sub?.status as SubscriptionStatus | undefined;
  const canBuild = orgAccess.editTeams && (owner || orgAccess.organizationAdmin.includes("sports.manage"));

  return (
    <div className="sk-container section sk-stack">
      <section className="org-hero" aria-labelledby="org-hero-title">
        <div className="org-hero__top">
          <div>
            <p className="org-hero__eyebrow">Panel de la organización</p>
            <h1 id="org-hero-title">{d.org.name}</h1>
          </div>
          <div className="org-hero__badges">{roles.map((role) => <Badge key={role}>{ROLE_LABELS[role]}</Badge>)}
          {status && <Badge tone={isWritable(status) ? (status === "active" ? "success" : "warning") : "danger"}>{plan?.name} · {STATUS_LABEL[status]}</Badge>}</div>
        </div>
        <div className="kpis org-bento">
          <Kpi icon={Trophy} label="Torneos en curso" value={d.slots?.regular_active ?? 0} max={d.slots?.max_active ?? undefined} />
          <Kpi icon={Shield} label="Equipos" value={d.teams} max={plan?.max_teams} />
          <Kpi icon={UserRound} label="Jugadores" value={d.players} max={plan?.max_players} />
          <article className={`org-feature${d.pending > 0 ? " has-pending" : ""}`}>
            <span className="org-feature__icon"><FileCheck2 size={20} aria-hidden /></span>
            <span className="sk-meta">Resultados por aprobar</span>
            <strong className="kpi__value">{d.pending.toLocaleString("es-MX")}</strong>
            <span className="org-feature__detail">{d.pending > 0 ? "Actas pendientes de revisión" : "Todo al día"}</span>
          </article>
        </div>
      </section>
      {status === "incomplete" && <ActivateSubscription orgId={orgId as string} planName={plan?.name ?? ""} isOwner={roles.includes("owner")} onPaid={() => location.reload()} />}
      {status && status !== "incomplete" && !isWritable(status) && <Alert tone="danger">Tu suscripción está {STATUS_LABEL[status].toLowerCase()}. Tus datos están a salvo: puedes consultarlos y exportarlos.</Alert>}

      <nav className="org-actions" aria-label="Acciones de la organización">
        {(permissions.includes("results.manage") || import.meta.env.VITE_PREVIEW === "1") && <Link to={`/panel/${orgId}/partidos`} aria-label={d.pending > 0 ? `Partidos (${d.pending} por aprobar)` : undefined}>
          <span className="org-actions__icon"><CalendarCheck size={19} aria-hidden /></span>
          <span>Partidos{d.pending > 0 && <span className="org-actions__count"><span className="sk-visually-hidden"> (</span>{d.pending}<span className="sk-visually-hidden"> por aprobar)</span></span>}</span>
        </Link>}
        {(canBuild || import.meta.env.VITE_PREVIEW === "1") && <Link to={`/panel/${orgId}/jugadores`}><span className="org-actions__icon"><Users size={19} aria-hidden /></span><span>Jugadores</span></Link>}
        {viewCredentials && <Link to={`/panel/${orgId}/credenciales`}><span className="org-actions__icon"><IdCard size={19} aria-hidden /></span><span>Credenciales</span></Link>}
        {(reviewRegistrations || permissions.includes("sports.manage")) && <Link to={`/panel/${orgId}/sanciones`}><span className="org-actions__icon"><ShieldAlert size={19} aria-hidden /></span><span>Sanciones</span></Link>}
        {reviewRegistrations && <Link to={`/panel/${orgId}/registros-por-revisar`} aria-label={checkins.data != null && !checkins.loading ? `Registros por revisar (${checkins.data})` : undefined}>
          <span className="org-actions__icon"><ClipboardCheck size={19} aria-hidden /></span>
          <span>Registros por revisar{checkins.data != null && !checkins.loading && <span className="org-actions__count"><span className="sk-visually-hidden"> (</span>{checkins.data}<span className="sk-visually-hidden">)</span></span>}</span>
        </Link>}
        {(manageTeam || administrator) && <Link to="#equipo-de-trabajo"><span className="org-actions__icon"><BadgeCheck size={19} aria-hidden /></span><span>Equipo de trabajo</span></Link>}
        <Link to="#ligas-organizacion"><span className="org-actions__icon"><Trophy size={19} aria-hidden /></span><span>Ver ligas</span></Link>
        {canBuild && <Link className="org-actions--primary" to={`/panel/${orgId}/armar-liga`}><span className="org-actions__icon"><Hammer size={19} aria-hidden /></span><span>Armar liga</span></Link>}
      </nav>

      {d.slots && <CompetitionSlots orgId={orgId} slots={d.slots} writable={orgAccess.writable}
        canBuy={owner || permissions.includes("finance.manage")} onChanged={state.reload} />}

      {canReadFinance && d.sub && !state.loading && (
        <Card title="Finanzas de la organización">
          <div className="kpis">
            <Kpi label="Ingresos cobrados" value={formatMXN(d.finance.incomePaid)} />
            <Kpi label="Por cobrar (adeudos)" value={formatMXN(d.finance.incomePending)} />
            <Kpi label="Gastos pagados" value={formatMXN(d.finance.expensePaid)} />
            <Kpi label="Balance" value={formatMXN(d.finance.incomePaid - d.finance.expensePaid)} />
          </div>
          <p className="sk-help">Registro de pagos realizados externamente. Silkka no custodia fondos.</p>
        </Card>
      )}

      <div id="ligas-organizacion">
        <Card title="Ligas">
          {d.leagues.length === 0 ? <EmptyState title="Crea tu primera liga" /> : (
            <ul className="plain-list">
              {d.leagues.map((l) => (
                <li key={l.id} className="sk-stack league-row">
                  <div className="sk-row" style={{ justifyContent: "space-between" }}>
                    <strong>{l.name}</strong>
                    <span className="sk-row">
                      {canBuild && <Link className="sk-btn sk-btn--ghost" to={`/panel/${orgId}/ligas/${l.id}`}>Editar liga<span className="sk-visually-hidden"> {l.name}</span></Link>}
                      {l.is_public && <Link className="sk-btn sk-btn--ghost" to={`/l/${d.org.slug}/${l.slug}`}>Portal público</Link>}
                    </span>
                  </div>
                  {(d.competitions ?? []).filter((c) => c.league === l.id).map((c) => <Link key={c.id} className="tournament-link" to={`/panel/${orgId}/torneos/${c.id}`}>
                    <span>{c.name} <span className="sk-muted">· {c.season}</span></span><span className="sk-row">{c.extra && <Badge>Extra</Badge>}<Badge tone={c.phase === "Terminado" ? "success" : c.phase === "Liguilla" ? "warning" : undefined}>{c.phase}</Badge></span>
                  </Link>)}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {(manageTeam || administrator) && <div id="equipo-de-trabajo"><WorkTeam key={orgId} orgId={orgId}
        owner={owner} maxAdmins={plan?.max_admins} scoped={scopedTeam} writable={orgAccess.writable}
        administrator={administrator} canManage={manageTeam}
        permissions={permissions.filter((key) => key !== "finance.view" || canReadFinance)} /></div>}
      {import.meta.env.VITE_PREVIEW === "1" ? null : (owner || orgRoles.includes("league_admin") || orgRoles.includes("coordinator"))
        && <OrganizationTeams key={orgId} orgId={orgId} editable={orgAccess.editTeams} />}
    </div>
  );
}

function Kpi({ label, value, max, icon: Icon }: { label: string; value: number | string; max?: number; icon?: LucideIcon }) {
  return (
    <div className="kpi">
      {Icon && <span className="kpi__icon"><Icon size={18} aria-hidden /></span>}
      <span className="sk-meta">{label}</span>
      <span className="kpi__value">{typeof value === "number" ? value.toLocaleString("es-MX") : value}</span>
      {max !== undefined && typeof value === "number" && <>
        <span className="sk-help">{value.toLocaleString("es-MX")} de {max.toLocaleString("es-MX")} en tu plan</span>
        {max > 0 && <GradientMeter label={`Uso del plan: ${label}`} value={value} max={max} status={meterStatusFor(value, max)}
          text={`${value} de ${max} en tu plan`} from="0" to={max.toLocaleString("es-MX")} />}
      </>}
    </div>
  );
}

/** Planes sin prueba (Pro y Elite): la organización se activa con el primer pago. */
function ActivateSubscription({ orgId, planName, isOwner, onPaid }: { orgId: string; planName: string; isOwner: boolean; onPaid: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pay() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("simulate_first_payment", { p_org: orgId });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    onPaid();
  }
  return (
    <Card title={`Activa tu plan ${planName}`}>
      <p>El plan {planName} no incluye periodo de prueba: tu organización se activa con el primer pago. Mientras tanto puedes consultarla, pero no hacer cambios.</p>
      {isOwner ? (
        <>
          <Alert tone="warning">Modo de desarrollo: el pago es simulado y no se cobra nada.</Alert>
          {error && <Alert tone="danger">{error}</Alert>}
          <Button onClick={pay} disabled={busy}>{busy ? "Activando…" : "Pagar y activar (simulado)"}</Button>
        </>
      ) : <p className="sk-muted">Solo el propietario de la organización puede activarla.</p>}
    </Card>
  );
}
