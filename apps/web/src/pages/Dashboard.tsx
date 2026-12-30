import { BackLink } from "../components/BackLink.tsx";
import { PaidOrdersBanner } from "../components/PaidOrdersBanner.tsx";
import { expiredOn } from "../lib/tournament-term.ts";
import { LetterView, loadLetters } from "../components/TournamentLetters.tsx";
import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ArrowRight, BadgeCheck, Bell, Building2, CalendarCheck, ClipboardCheck, FileCheck2, Award, IdCard, BookOpen, Shield, ShieldAlert, Trophy, UserRound, Users, type LucideIcon } from "lucide-react";
import { ROLE_LABELS, formatMXN, isWritable, type SubscriptionStatus } from "@silkka/shared";
import { Alert, Badge, Button, Card, EmptyState, GradientMeter, meterStatusFor } from "@silkka/ui";
import { CompetitionSlots, loadCompetitionSlots } from "../components/CompetitionSlots.tsx";
import { LeagueOverviewCard, ResultsCard, StatPills, TasksCard, TeamsCard, UpcomingCard, useOrgOverview } from "../components/OrgOverview.tsx";
import { OrganizationTeams } from "../components/OrganizationTeams.tsx";
import { WorkTeam } from "../components/WorkTeam.tsx";
import { OrgNoticesInbox, useUnreadNotices } from "../components/OrgNotices.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";
import { readAll } from "../lib/league-data.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { InstallNotice } from "../components/InstallNotice.tsx";
import { TrialNotice } from "../components/TrialNotice.tsx";
import { trialDaysLeft } from "../lib/trial.ts";
import { BrandLoader } from "../components/BrandLoader.tsx";

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trialing: "Periodo de prueba", active: "Activa", past_due: "Pago pendiente", grace: "Periodo de gracia", suspended: "Suspendida (solo lectura)", canceled: "Cancelada", incomplete: "Pendiente de pago",
};

export function DashboardIndex() {
  const { memberships, loading } = useSession();
  if (loading) return <BrandLoader />;
  if (memberships.length === 1) return <Navigate to={`/panel/${memberships[0]?.organizationId}`} replace />;
  return (
    <div className="sk-container section sk-stack">
      <h1>Mis organizaciones</h1>
      <PaidOrdersBanner />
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

export function OrgDashboard({ view = "panel" }: { view?: "panel" | "team" | "teams" | "notices" }) {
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

  const noticeReader = owner || roles.includes("league_admin");
  const unreadNotices = useUnreadNotices(orgId, noticeReader && view === "panel");

  const managesPlayers = permissions.includes("sports.manage");
  const applications = useAsync(async () => {
    if (!managesPlayers || import.meta.env.VITE_PREVIEW === "1") return 0;
    const result = await supabase.from("player_registrations").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("status", "pending");
    if (result.error) throw new Error(result.error.message);
    return result.count ?? 0;
  }, [orgId, managesPlayers]);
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
    const [org, sub, leagues, teams, players, pending, finance, competitions, letters, playoffCategories] = await Promise.all([
      supabase.from("organizations").select("*").eq("id", orgId).single(),
      supabase.from("subscriptions").select("status, free_until, trial_ends_at, current_period_end, plans(name, max_admins, max_teams, max_players)").eq("organization_id", orgId).maybeSingle(),
      readAll((a, b) => supabase.from("leagues").select("id, slug, name, status, is_public").eq("organization_id", orgId).order("name").order("id").range(a, b)),
      supabase.from("teams").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("players").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("matches").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "submitted"),
      canReadFinance ? readAll((a, b) => supabase.from("finance_entries").select("kind, status, amount_cents")
        .eq("organization_id", orgId).order("id").range(a, b)) : [],
      readAll((a, b) => supabase.from("competitions").select("id, name, status, ends_on, champion_team_id, playoff_seeds, finished_at, extra_id, season:seasons!competitions_organization_id_season_id_fkey(name, league_id, starts_on)")
        .eq("organization_id", orgId).order("created_at", { ascending: false }).order("id").range(a, b)),
      loadLetters(orgId),
      readAll((a, b) => supabase.from("tournament_categories").select("competition_id")
        .eq("organization_id", orgId).not("playoff_seeds", "is", null).order("id").range(a, b)),
    ]);
    const withPlayoffs = new Set(playoffCategories.map((c) => c.competition_id));
    const disabled = new Set(letters.filter((l) => !l.category_id).map((l) => l.competition_id));
    const organization = must(org);
    const slots = await loadCompetitionSlots(orgId);
    const sum = (k: string, s: string) => finance.filter((f) => f.kind === k && f.status === s).reduce((a, f) => a + Number(f.amount_cents), 0);
    return {
      orgId,
      org: organization, letters,
      sub: sub.data,
      leagues,
      competitions: competitions.map((c) => ({
        id: c.id, name: c.name, season: c.season?.name ?? "", league: c.season?.league_id ?? "", extra: c.extra_id != null,
        phase: disabled.has(c.id) ? "Deshabilitado por Silkka" : c.status === "archived" ? "Archivado" : c.finished_at || c.champion_team_id ? "Terminado" : expiredOn(c.ends_on, organization.timezone) ? "Solo lectura" : c.playoff_seeds || withPlayoffs.has(c.id) ? "Liguilla" : "Fase regular",
      })),
      slots,
      teams: teams.count ?? 0,
      players: players.count ?? 0,
      pending: pending.count ?? 0,
      finance: { incomePaid: sum("income", "paid"), incomePending: sum("income", "pending"), expensePaid: sum("expense", "paid"), expensePending: sum("expense", "pending") },
    };
  }, [orgId, canReadFinance]);

  const current = state.data?.orgId === orgId ? state.data.competitions.find((c) => c.phase === "Fase regular" || c.phase === "Liguilla") : undefined;
  const overview = useOrgOverview(orgId, current, viewCredentials, view === "panel" && state.data?.orgId === orgId);
  if (access.error) return <div className="sk-container section"><Alert tone="danger">{access.error}</Alert></div>;
  if (!orgAccess || (state.loading && state.data?.orgId !== orgId)) return <BrandLoader />;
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
  const freeUntil = d.sub && "free_until" in d.sub ? d.sub.free_until : null;
  const trialLeft = trialDaysLeft(freeUntil);
  const canBuild = orgAccess.editTeams && (owner || orgAccess.organizationAdmin.includes("sports.manage"));
  const tournaments = owner || orgAccess.organizationAdmin.includes("sports.manage") || import.meta.env.VITE_PREVIEW === "1";
  const showTeams = import.meta.env.VITE_PREVIEW !== "1" && (owner || orgRoles.includes("league_admin") || orgRoles.includes("coordinator"));

  const teamPage = `/panel/${orgId}/equipo-de-trabajo`;
  const teamsPage = `/panel/${orgId}/equipos`;
  if (view !== "panel") return <div className="sk-container section sk-stack org-dash org-subpage">
    <BackLink fallback={`/panel/${orgId}`} />
    <header className="org-subpage__head">
      <h1>{view === "team" ? "Equipo de trabajo" : view === "notices" ? "Avisos de Silkka" : "Equipos"}</h1>
      <p className="sk-muted">{view === "team" ? `Quién ayuda a organizar ${d.org.name} y qué puede hacer cada quien.`
        : view === "notices" ? `Recordatorios y avisos del equipo de Silkka para ${d.org.name}.` : `Los ${d.teams} equipos de ${d.org.name}.`}</p>
    </header>
    {view === "team" && (manageTeam || administrator) && <WorkTeam key={orgId} orgId={orgId}
      owner={owner} maxAdmins={plan?.max_admins} scoped={scopedTeam} writable={orgAccess.writable}
      administrator={administrator} canManage={manageTeam}
      permissions={permissions.filter((key) => key !== "finance.view" || canReadFinance)} heading={false} />}
    {view === "notices" && (noticeReader ? <OrgNoticesInbox orgId={orgId} />
      : <Alert tone="warning">Los avisos de Silkka solo los ven el dueño y los administradores de liga.</Alert>)}
    {view === "teams" && <OrganizationTeams key={orgId} orgId={orgId} editable={orgAccess.editTeams} canBuild={canBuild} onChanged={state.reload}
      leagues={d.leagues} competitions={d.competitions} blocked={new Set("letters" in d ? d.letters.flatMap(l => l.category_id ? [l.category_id] : []) : [])} />}
  </div>;

  return (
    <div className="sk-container section sk-stack org-dash">
      <header className="org-welcome">
        <span className="org-welcome__shield" aria-hidden><Shield size={24} /></span>
        <div className="org-welcome__title">
          <p className="org-hero__eyebrow">Panel de organización</p>
          <h1 id="org-hero-title">{d.org.name}</h1>
        </div>
        <div className="org-hero__badges">{roles.map((role) => <Badge key={role}>{ROLE_LABELS[role]}</Badge>)}
        {status && <Badge tone={!isWritable(status) || trialLeft === 0 ? "danger" : status === "active" && trialLeft === null ? "success" : "warning"}>{plan?.name} · {trialLeft === null || status !== "active" ? STATUS_LABEL[status] : trialLeft ? "Prueba gratis" : "Prueba terminada"}</Badge>}</div>
        {canBuild && <Link className="sk-btn sk-btn--accent" to={`/panel/${orgId}/torneos/nuevo`}>Armar torneo <ArrowRight size={17} aria-hidden /></Link>}
      </header>
      <PaidOrdersBanner />
      <InstallNotice />
      <StatPills items={[
        { icon: Trophy, value: d.leagues.length, label: d.leagues.length === 1 ? "Liga" : "Ligas" },
        { icon: Users, value: d.teams, label: "Equipos", ...usage(d.teams, plan?.max_teams) },
        { icon: UserRound, value: d.players, label: "Jugadores", ...usage(d.players, plan?.max_players) },
        ...(viewCredentials ? [{ icon: IdCard, value: overview.data?.credentials ?? null, label: "Credenciales",
          ...(overview.data?.credentials != null && d.players > 0 ? { badge: `${Math.round(overview.data.credentials / d.players * 100)}%` } : {}) }] : []),
        { icon: CalendarCheck, value: overview.data?.matches ?? null, label: "Partidos" },
      ]} />
      {"letters" in d && d.letters.map((l) => <LetterView key={l.id} letter={l} />)}
      {status === "incomplete" && <ActivateSubscription orgId={orgId as string} planName={plan?.name ?? ""} isOwner={roles.includes("owner")} onPaid={() => location.reload()} />}
      {status && status !== "incomplete" && !isWritable(status) && <Alert tone="danger">Tu suscripción está {STATUS_LABEL[status].toLowerCase()}. Tus datos están a salvo: puedes consultarlos y exportarlos.</Alert>}

      {status === "active" && <TrialNotice until={freeUntil} />}

      {unreadNotices.data ? <Link className="org-notice-banner" to={`/panel/${orgId}/avisos`}>
        <span className="org-notice-banner__icon" aria-hidden><Bell size={18} /></span>
        <span>{unreadNotices.data === 1 ? "Tienes 1 aviso nuevo de Silkka" : `Tienes ${unreadNotices.data} avisos nuevos de Silkka`}</span>
        <ArrowRight size={17} aria-hidden />
      </Link> : null}

      <nav className="org-actions" aria-label="Acciones de la organización">
        {(permissions.includes("results.manage") || import.meta.env.VITE_PREVIEW === "1") && <Link to={`/panel/${orgId}/partidos`} aria-label={d.pending > 0 ? `Partidos (${d.pending} por aprobar)` : undefined}>
          <span className="org-actions__icon"><CalendarCheck size={19} aria-hidden /></span>
          <span>Partidos{d.pending > 0 && <span className="org-actions__count"><span className="sk-visually-hidden"> (</span>{d.pending}<span className="sk-visually-hidden"> por aprobar)</span></span>}</span>
        </Link>}
        {showTeams && <Link to={teamsPage}><span className="org-actions__icon"><Shield size={19} aria-hidden /></span><span>Equipos</span></Link>}
        {(canBuild || import.meta.env.VITE_PREVIEW === "1") && <Link to={`/panel/${orgId}/jugadores`}><span className="org-actions__icon"><Users size={19} aria-hidden /></span><span>Jugadores</span></Link>}
        {viewCredentials && <Link to={`/panel/${orgId}/credenciales`}><span className="org-actions__icon"><IdCard size={19} aria-hidden /></span><span>Credenciales</span></Link>}
        {(reviewRegistrations || permissions.includes("sports.manage")) && <Link to={`/panel/${orgId}/sanciones`}><span className="org-actions__icon"><ShieldAlert size={19} aria-hidden /></span><span>Sanciones</span></Link>}
        {(reviewRegistrations || permissions.includes("sports.manage")) && <Link to={`/panel/${orgId}/reglas`}><span className="org-actions__icon"><BookOpen size={19} aria-hidden /></span><span>Reglas</span></Link>}
        {reviewRegistrations && <Link to={`/panel/${orgId}/registros-por-revisar`} aria-label={checkins.data != null && !checkins.loading ? `Registros por revisar (${checkins.data})` : undefined}>
          <span className="org-actions__icon"><ClipboardCheck size={19} aria-hidden /></span>
          <span>Registros por revisar{checkins.data != null && !checkins.loading && <span className="org-actions__count"><span className="sk-visually-hidden"> (</span>{checkins.data}<span className="sk-visually-hidden">)</span></span>}</span>
        </Link>}
        {(manageTeam || administrator) && <Link to={teamPage}><span className="org-actions__icon"><BadgeCheck size={19} aria-hidden /></span><span>Equipo de trabajo</span></Link>}
        {noticeReader && import.meta.env.VITE_PREVIEW !== "1" && <Link to={`/panel/${orgId}/avisos`} aria-label={unreadNotices.data ? `Avisos de Silkka (${unreadNotices.data} sin leer)` : undefined}>
          <span className="org-actions__icon"><Bell size={19} aria-hidden /></span>
          <span>Avisos de Silkka{unreadNotices.data ? <span className="org-actions__count"><span className="sk-visually-hidden"> (</span>{unreadNotices.data}<span className="sk-visually-hidden"> sin leer)</span></span> : null}</span>
        </Link>}
        {tournaments && <Link to={`/panel/${orgId}/torneos`}><span className="org-actions__icon"><Trophy size={19} aria-hidden /></span><span>Torneos</span></Link>}
        {tournaments && <Link to={`/panel/${orgId}/rankings`}><span className="org-actions__icon"><Award size={19} aria-hidden /></span><span>Rankings</span></Link>}
      </nav>

      {overview.error && <Alert tone="danger">No se pudo cargar el resumen. <Button variant="ghost" onClick={overview.reload}>Reintentar</Button></Alert>}
      <div className="org-bento-grid">
        <LeagueOverviewCard competition={current} data={overview.data ?? null} league={d.leagues.find((l) => l.id === current?.league)?.name} />
        <TasksCard tasks={[
          ...(unreadNotices.data ? [{ label: "Avisos de Silkka sin leer", count: unreadNotices.data, to: `/panel/${orgId}/avisos` }] : []),
          ...(managesPlayers && !applications.loading && applications.data ? [{ label: "Solicitudes de inscripción", count: applications.data, to: `/panel/${orgId}/jugadores` }] : []),
          ...(permissions.includes("results.manage") ? [{ label: "Aprobar actas", count: d.pending, to: `/panel/${orgId}/partidos` }] : []),
          ...(reviewRegistrations ? [{ label: "Revisar registros", count: checkins.data ?? 0, to: `/panel/${orgId}/registros-por-revisar` }] : []),
          ...(viewCredentials && overview.data?.credentials != null ? [{ label: "Activar credenciales", count: Math.max(0, d.players - overview.data.credentials), to: `/panel/${orgId}/credenciales` }] : []),
        ]} />
        {(!overview.error || overview.data) && <>
          <UpcomingCard timezone={d.org.timezone} data={overview.data ?? null} to={`/panel/${orgId}/partidos`} />
          <ResultsCard timezone={d.org.timezone} data={overview.data ?? null} to={`/panel/${orgId}/partidos`} />
          <TeamsCard data={overview.data ?? null} total={d.teams} to={showTeams ? teamsPage : "#ligas-organizacion"} />
        </>}
      </div>

      <div id="ligas-organizacion" className="sk-stack">
        {d.slots && <CompetitionSlots orgId={orgId} slots={d.slots} writable={orgAccess.writable}
          canBuy={owner || permissions.includes("finance.manage")} onChanged={state.reload} />}

        <Card title="Torneos por liga">
          {tournaments && <div className="sk-row">
            <Link className="sk-btn sk-btn--ghost" to={`/panel/${orgId}/torneos`}>Ver todos los torneos</Link>
            <Link className="sk-btn sk-btn--ghost" to={`/panel/${orgId}/rankings`}>Ver rankings</Link>
          </div>}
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

    </div>
  );
}

function usage(value: number, max?: number) {
  if (!max) return {};
  const status = meterStatusFor(value, max);
  const label = { available: "Disponible", near: "Próximo al límite", limit: "Límite alcanzado" }[status];
  return { badge: `${Math.round(value / max * 100)}%`, tone: status === "available" ? undefined : status,
    hint: `${value.toLocaleString("es-MX")} de ${max.toLocaleString("es-MX")} en tu plan · ${label}` };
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

/** Contratos anteriores pendientes: la organización se activa con el primer pago. */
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
