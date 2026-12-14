import { useState, type FormEvent, type ReactNode } from "react";
import { ROLE_LABELS, type OrgRole } from "@silkka/shared";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { PermissionPicker } from "./PermissionPicker.tsx";
import "./work-team.css";
import { invitationPath } from "../lib/account-flow.ts";
import { useSession } from "../lib/session.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { accountDate } from "../pages/Legal.tsx";

const delegatedRoles: OrgRole[] = ["coordinator", "referee", "coach", "player"];
const ownerRoles: OrgRole[] = ["finance", ...delegatedRoles];

const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

/** D-12: cada persona en su propia tarjeta (avatar, nombre, rol y acciones). */
function PersonCard({ name, role, detail, pending, children }: {
  name: string; role: string; detail: string; pending?: boolean; children?: ReactNode;
}) {
  return <li className={pending ? "person-card is-pending" : "person-card"}>
    <span className="person-card__avatar" aria-hidden="true">{initials(name)}</span>
    <div className="person-card__who">
      <strong>{name}</strong>
      <span className="person-card__role">{role}</span>
      <span className="person-card__detail">{detail}</span>
    </div>
    {children && <div className="person-card__actions">{children}</div>}
  </li>;
}

export function WorkTeam({ orgId, owner, scoped, writable, administrator, canManage, permissions, maxAdmins, heading = true }: {
  orgId: string; owner: boolean; scoped: boolean; writable: boolean; administrator: boolean;
  canManage: boolean; permissions: string[]; maxAdmins?: number | undefined; heading?: boolean;
}) {
  const { refresh, session } = useSession();
  const [role, setRole] = useState<OrgRole>("coordinator");
  const [team, setTeam] = useState("");
  const [created, setCreated] = useState<{ link: string; email: string }>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string>();
  const [inviting, setInviting] = useState(false);
  const isAdminInvite = role === "league_admin";
  const roles = owner ? ownerRoles : delegatedRoles;
  const teamRole = role === "coach" || role === "player";
  const leagueRole = role === "league_admin" || role === "coordinator" || role === "referee";

  const teamData = useAsync(async () => {
    if (import.meta.env.VITE_PREVIEW === "1") return (await import("../preview/data.ts")).workTeam;
    const [membershipResult, invitationResult, scopeResult, catalogResult, adminResult] = await Promise.all([
      supabase.rpc("work_team_members", { p_org: orgId }),
      supabase.rpc("list_pending_invitations", { p_org: orgId }),
      supabase.rpc("invitation_scopes", { p_org: orgId }),
      owner || administrator ? supabase.from("permission_catalog").select("*").order("sort_order").order("key") : { data: [], error: null },
      owner ? supabase.from("memberships").select("id, user_id, permissions").eq("organization_id", orgId).eq("role", "league_admin")
        : { data: [], error: null },
    ]);
    const scopes = must(scopeResult);
    const leagues = [...new Map(scopes.map((row) => [row.league_id, row.league_name])).entries()];
    const teams = scopes.flatMap(({ team_id, team_name, league_name }) =>
      team_id && team_name ? [{ id: team_id, name: team_name, leagueName: league_name }] : []);
    return { members: must(membershipResult), pending: must(invitationResult), leagues, teams, catalog: must(catalogResult), adminPermissions: must(adminResult) };
  }, [orgId, owner, administrator, canManage]);

  const players = useAsync(async () => role === "player" && team
    ? must(await supabase.rpc("invitation_players", { p_org: orgId, p_team: team }))
    : [], [orgId, role, team]);

  function scope(leagueId: string | null, teamId: string | null) {
    if (teamId) return teamData.data?.teams.find(({ id }) => id === teamId)?.name ?? "Equipo";
    if (leagueId) return teamData.data?.leagues.find(([id]) => id === leagueId)?.[1] ?? "Liga";
    return "Toda la organización";
  }

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "").trim().toLowerCase();
    const league = String(fields.get("league") ?? "");
    const player = String(fields.get("player") ?? "");
    setBusy(true);
    setError(null);
    setMessage("");
    const result = await supabase.rpc("create_invitation", {
      p_org: orgId, p_role: role, p_email: email,
      p_permissions: isAdminInvite ? selected : undefined,
      p_league: league || undefined, p_team: teamRole && team ? team : undefined, p_player: player || undefined,
    });
    setBusy(false);
    if (result.error || !result.data) return setError(result.error?.message ?? "No pudimos crear la invitación.");
    setCreated({ link: new URL(invitationPath(result.data), location.origin).href, email });
    teamData.reload();
    form.reset();
    setRole("coordinator");
    setInviting(false);
    setTeam("");
  }

  async function savePermissions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !window.confirm("¿Aplicar los nuevos permisos ahora?")) return;
    setBusy(true);
    setError(null);
    setMessage("");
    const result = await supabase.rpc("set_admin_permissions", { p_membership: editing, p_permissions: selected });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error));
    setEditing(undefined);
    setMessage("Permisos actualizados.");
    teamData.reload();
  }

  async function change(action: "revoke" | "remove", id: string, email?: string) {
    if (action === "remove" && !window.confirm("¿Quitar el acceso de este miembro?")) return;
    setBusy(true);
    setError(null);
    setMessage("");
    const result = action === "revoke"
      ? await supabase.rpc("revoke_invitation", { p_id: id })
      : await supabase.rpc("remove_team_member", { p_id: id, p_org: orgId });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error));
    if (action === "remove") await refresh();
    if (action === "revoke" && email === created?.email) setCreated(undefined);
    setMessage(action === "revoke" ? "Invitación revocada." : "Acceso retirado.");
    teamData.reload();
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Enlace copiado.");
    } catch {
      setMessage("Selecciona el enlace y cópialo manualmente.");
    }
  }

  const data = teamData.data;
  const administrators = data?.members.filter(({ role }) => role === "league_admin") ?? [];
  const adminInvitations = data?.pending.filter(({ role }) => role === "league_admin") ?? [];
  const occupied = administrators.length + adminInvitations.length;
  const available = maxAdmins === undefined ? 0 : Math.max(0, maxAdmins - occupied);

  return <section className="work-team sk-stack" aria-labelledby={heading ? "work-team" : undefined} aria-label={heading ? undefined : "Equipo de trabajo"}>
    {heading && <h2 id="work-team">Equipo de trabajo</h2>}
    {teamData.loading && <p role="status">Cargando equipo…</p>}
    {teamData.error && <Alert tone="danger">No pudimos cargar el equipo. <button className="link-btn" onClick={teamData.reload}>Reintentar</button></Alert>}
    {administrator && data && <Card title="Tus permisos">
      {scoped && <p className="sk-help">La gestión delegada de miembros se limita a tus ligas asignadas.</p>}
      {data.catalog.some(({ key }) => permissions.includes(key)) ? <ul className="account-list">
        {data.catalog.filter(({ key }) => permissions.includes(key)).map(({ key, label, description }) =>
          <li key={key}><strong>{label}</strong><span>{description}</span></li>)}
      </ul> : <p>No tienes funciones de escritura delegadas.</p>}
      {!canManage && <p className="sk-help">El propietario puede habilitarte la gestión de invitaciones y miembros.</p>}
    </Card>}
    {canManage && teamData.data && <section className="work-team__block" aria-labelledby="work-team-members">
      <div className="work-team__head">
        <h3 id="work-team-members">Miembros</h3>
        {writable && !inviting && <Button onClick={() => { setInviting(true); setRole("coordinator"); }}>Invitar a alguien</Button>}
      </div>
      <ul className="person-grid">{teamData.data.members.filter((m) => !owner || m.role !== "league_admin").map((m) =>
        <PersonCard key={m.id} name={m.display_name} role={ROLE_LABELS[m.role]} detail={scope(m.league_id, m.team_id)}>
          {writable && m.removable && <Button variant="ghost" disabled={busy} onClick={() => void change("remove", m.id)}>Quitar miembro</Button>}
        </PersonCard>)}</ul>
    </section>}
    {owner && data && maxAdmins !== undefined && <section className="work-team__block" aria-labelledby="work-team-admins">
      <div className="work-team__head">
        <h3 id="work-team-admins">Administradores ({occupied} de {maxAdmins})</h3>
      </div>
      <ul className="person-grid">
        {administrators.map((member) => {
          const admin = data.adminPermissions.find(({ id }) => id === member.id);
          return <PersonCard key={member.id} name={member.display_name} role="Administrador" detail={scope(member.league_id, member.team_id)}>
            {(writable || import.meta.env.VITE_PREVIEW === "1") && <>
              {admin && admin.user_id !== session?.user.id && <Button variant="ghost" disabled={busy || !writable}
                onClick={() => { setEditing(member.id); setSelected(admin.permissions ?? []); setRole("coordinator"); }}>
                Editar permisos
              </Button>}
              {member.removable && <Button variant="ghost" disabled={busy || !writable}
                onClick={() => void change("remove", member.id)}>Quitar administrador</Button>}
            </>}
            {writable && editing === member.id && <form className="sk-stack person-card__form" onSubmit={savePermissions}>
              <PermissionPicker catalog={data.catalog} selected={selected} onChange={setSelected} />
              <Button type="submit" disabled={busy}>Guardar permisos</Button>
              <Button variant="ghost" type="button" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar edición</Button>
            </form>}
          </PersonCard>;
        })}
        {adminInvitations.map((invitation) => <PersonCard key={invitation.id} pending name={invitation.email} role="Administrador · invitación pendiente"
          detail={`Caduca el ${accountDate(invitation.expires_at)}`}>
          {writable && <Button variant="ghost" disabled={busy} onClick={() => void change("revoke", invitation.id, invitation.email)}>Revocar</Button>}
        </PersonCard>)}
        {available > 0 && <li className="person-card person-card--slot">
          <span className="person-card__avatar" aria-hidden="true">+</span>
          <div className="person-card__who">
            <strong>{available === 1 ? "1 lugar libre" : `${available} lugares libres`}</strong>
            <span className="person-card__detail">Un administrador te ayuda con lo que tú le permitas.</span>
          </div>
          <div className="person-card__actions">
            <Button variant="ghost" disabled={busy || !writable} onClick={() => {
              setEditing(undefined);
              setRole("league_admin");
              setTeam("");
              setInviting(true);
              if (!isAdminInvite) setSelected(data.catalog.map(({ key }) => key));
              requestAnimationFrame(() => document.getElementById("invite-email")?.focus());
            }}>Invitar administrador</Button>
          </div>
        </li>}
      </ul>
      {!writable && <p className="sk-help">Tu suscripción está en solo lectura.</p>}
    </section>}
    {canManage && teamData.data && teamData.data.pending.some((i) => !owner || i.role !== "league_admin") && <section className="work-team__block" aria-labelledby="work-team-pending">
      <div className="work-team__head"><h3 id="work-team-pending">Invitaciones pendientes</h3></div>
      <ul className="person-grid">{teamData.data.pending.filter((i) => !owner || i.role !== "league_admin").map((i) =>
        <PersonCard key={i.id} pending name={i.email} role={ROLE_LABELS[i.role]} detail={`${scope(i.league_id, i.team_id)} · Caduca el ${accountDate(i.expires_at)}`}>
          {writable && <Button variant="ghost" disabled={busy} onClick={() => void change("revoke", i.id, i.email)}>Revocar</Button>}
        </PersonCard>)}</ul>
    </section>}
    {writable && canManage && teamData.data && (inviting || isAdminInvite) && <Card title={isAdminInvite ? "Invitar administrador" : "Invitar a alguien"} className="work-team__invite">
      <form className="sk-stack" onSubmit={invite}>
        <Field label="Correo de la persona invitada" htmlFor="invite-email">
          <input id="invite-email" name="email" type="email" className="sk-input" required maxLength={254} />
        </Field>
        {isAdminInvite ? <>
          <PermissionPicker catalog={teamData.data.catalog} selected={selected} onChange={setSelected} />
          <Button variant="ghost" type="button" onClick={() => setRole("coordinator")} disabled={busy}>Cancelar invitación de administrador</Button>
        </> : <Field label="Rol" htmlFor="invite-role">
          <select id="invite-role" className="sk-input" value={role} onChange={(e) => { setRole(e.target.value as OrgRole); setTeam(""); }}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </Field>}
        {leagueRole && <Field label="Liga" htmlFor="invite-league">
          <select id="invite-league" name="league" className="sk-input" required={scoped}>
            <option value="">{scoped ? "Elige una liga" : "Toda la organización"}</option>
            {teamData.data.leagues.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>}
        {teamRole && <Field label="Equipo" htmlFor="invite-team">
          <select id="invite-team" className="sk-input" value={team} onChange={(e) => setTeam(e.target.value)} required>
            <option value="">Elige un equipo</option>
            {teamData.data.teams.map(({ id, name, leagueName }) => <option key={id} value={id}>{name} · {leagueName}</option>)}
          </select>
        </Field>}
        {role === "player" && team && <Field label="Perfil de jugador" htmlFor="invite-player">
          <select key={team} id="invite-player" name="player" className="sk-input" disabled={players.loading || !!players.error}>
            <option value="">Sin vincular un perfil</option>
            {players.data?.map(({ id, first_name, last_name }) => <option key={id} value={id}>{first_name} {last_name}</option>)}
          </select>
        </Field>}
        {role === "player" && team && players.error && <Alert tone="danger">No pudimos cargar los perfiles de este equipo.</Alert>}
        <Button variant="ghost" type="button" disabled={busy} onClick={() => { setInviting(false); setRole("coordinator"); }}>Cerrar</Button>
        <Button size="lg" type="submit" disabled={busy || (isAdminInvite && available === 0) || (role === "player" && !!team && (players.loading || !!players.error))}>Crear enlace de invitación</Button>
      </form>
    </Card>}
    {created && <Card title="Comparte la invitación">
      <div className="sk-stack">
        <Field label="Enlace de un solo uso" htmlFor="generated-invite">
          <input id="generated-invite" readOnly value={created.link} className="sk-input" onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <div className="account-links">
          <Button onClick={() => void copy(created.link)}>Copiar</Button>
          <a className="sk-btn sk-btn--ghost" href={`https://wa.me/?text=${encodeURIComponent(`Te invitaron a Silkka Sports: ${created.link}`)}`} target="_blank" rel="noreferrer">Compartir por WhatsApp</a>
        </div>
      </div>
    </Card>}
    {error && <Alert tone="danger">{error}</Alert>}
    {message && <p role="status">{message}</p>}
  </section>;
}
