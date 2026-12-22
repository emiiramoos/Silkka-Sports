import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Award, BadgeCheck, CalendarCheck, ClipboardCheck, Hammer, IdCard, BookOpen, Shield, ShieldAlert, Trophy, Users } from "lucide-react";
import { supabase } from "./supabase.ts";
import { useSession } from "./session.tsx";
import { must, useAsync } from "./useAsync.ts";

const preview = import.meta.env.VITE_PREVIEW === "1";

/** Permisos efectivos del usuario en una organización (la BD decide; esto solo arma la navegación). */
export function useOrgAccess(orgId: string | undefined, refreshKey?: string) {
  const { memberships, session } = useSession();
  const membership = memberships.find((m) => m.organizationId === orgId);
  const roles = membership?.roles ?? [];
  const orgRoles = membership?.organizationRoles ?? [];
  const owner = orgRoles.includes("owner");
  const administrator = roles.includes("league_admin");
  const userId = session?.user.id;
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const access = useAsync(async () => {
    if (!orgId || !membership) return null;
    if (preview) return {
      orgId, userId, permissions: ["members.manage", "sports.manage", "results.manage"], writable: false, editTeams: false, organizationAdmin: [] as string[],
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
      orgId, userId, permissions: must(permissionResult) as string[], writable: must(teamResult) as boolean, editTeams: must(sportsResult) as boolean,
      organizationAdmin: (adminResult.data?.permissions ?? []) as string[],
    };
  }, [orgId, version, administrator, userId, Boolean(membership)]);
  const data = access.data?.orgId === orgId && access.data?.userId === userId ? access.data : undefined;
  const permissions = data?.permissions ?? [];
  const results = permissions.includes("results.manage");
  const counts = useAsync(async () => {
    if (!orgId || !results) return { pending: 0, checkins: null as number | null };
    if (preview) return { pending: 0, checkins: (await import("../preview/credentials.ts")).pendingDemoCheckins.length };
    const [pending, checkins] = await Promise.all([
      supabase.from("matches").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "submitted"),
      supabase.from("match_checkins").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("review_status", "pending"),
    ]);
    if (pending.error) throw new Error(pending.error.message);
    if (checkins.error) throw new Error(checkins.error.message);
    return { pending: pending.count ?? 0, checkins: checkins.count };
  }, [orgId, results, version, refreshKey]);
  return { access, data, roles, orgRoles, owner, administrator, permissions, counts };
}

export type OrgLink = { key: string; to: string; label: string; count?: number | null; Icon: LucideIcon; primary?: boolean };

/** Los accesos de una organización: los mismos en la barra lateral (laptop) y en el panel (celular). */
export function orgLinks(orgId: string, o: ReturnType<typeof useOrgAccess>, pendingOverride?: number): OrgLink[] {
  const { data, permissions, owner, administrator } = o;
  if (!data) return [];
  const manageTeam = permissions.includes("members.manage");
  const results = permissions.includes("results.manage");
  const canBuild = data.editTeams && (owner || data.organizationAdmin.includes("sports.manage"));
  const tournaments = preview || owner || data.organizationAdmin.includes("sports.manage");
  const viewCredentials = permissions.includes("sports.manage") || permissions.includes("finance.view");
  const pending = pendingOverride ?? o.counts.data?.pending ?? 0;
  const base = `/panel/${orgId}`;
  const links: (OrgLink | false)[] = [
    (results || preview) && { key: "partidos", to: `${base}/partidos`, label: pending > 0 ? `Partidos (${pending} por aprobar)` : "Partidos", Icon: CalendarCheck },
    !preview && (owner || o.orgRoles.includes("league_admin") || o.orgRoles.includes("coordinator")) &&
      { key: "equipos", to: `${base}/equipos`, label: "Equipos", Icon: Shield },
    (canBuild || preview) && { key: "jugadores", to: `${base}/jugadores`, label: "Jugadores", Icon: Users },
    viewCredentials && { key: "credenciales", to: `${base}/credenciales`, label: "Credenciales", Icon: IdCard },
    (results || permissions.includes("sports.manage")) && { key: "sanciones", to: `${base}/sanciones`, label: "Sanciones", Icon: ShieldAlert },
    (results || permissions.includes("sports.manage")) && { key: "reglas", to: `${base}/reglas`, label: "Reglas", Icon: BookOpen },
    results && { key: "registros", to: `${base}/registros-por-revisar`, label: "Registros por revisar",
      count: o.counts.loading ? null : o.counts.data?.checkins ?? null, Icon: ClipboardCheck },
    (manageTeam || administrator) && { key: "equipo", to: `${base}/equipo-de-trabajo`, label: "Equipo de trabajo", Icon: BadgeCheck },
    tournaments && { key: "ligas", to: `${base}/torneos`, label: "Torneos", Icon: Trophy },
    tournaments && { key: "rankings", to: `${base}/rankings`, label: "Rankings", Icon: Award },
    canBuild && { key: "armar", to: `${base}/torneos/nuevo`, label: "Armar torneo", Icon: Hammer, primary: true },
  ];
  return links.filter((link): link is OrgLink => Boolean(link));
}
