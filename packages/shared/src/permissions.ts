/**
 * Matriz de permisos (espejo de docs/PERMISSIONS.md).
 * Se usa en la UI para mostrar/ocultar acciones. La AUTORIDAD es la base de
 * datos (RLS + RPC). Cualquier cambio aquí debe reflejarse en las políticas.
 */

export type OrgRole = "owner" | "league_admin" | "coordinator" | "referee" | "coach" | "player" | "finance";

export type Permission =
  | "org.update_branding"
  | "org.manage_members"
  | "org.view_billing"
  | "org.view_audit"
  | "league.create"
  | "league.update"
  | "league.delete"
  | "sports.manage" // temporadas, competiciones, equipos, jugadores, sedes, árbitros, calendario
  | "players.view_private"
  | "match.capture_result" // árbitro asignado o staff
  | "match.approve_result"
  | "store.request_quote"
  | "finance.view"
  | "finance.manage"
  | "sponsors.manage"
  | "announcements.publish";

const STAFF: OrgRole[] = ["owner", "league_admin", "coordinator"];
const FINANCE: OrgRole[] = ["owner", "league_admin"];

export const PERMISSION_MATRIX: Record<Permission, OrgRole[]> = {
  "org.update_branding": ["owner"],
  "org.manage_members": ["owner", "league_admin"],
  "org.view_billing": FINANCE,
  "org.view_audit": ["owner"],
  "league.create": FINANCE,
  "league.update": STAFF,
  "league.delete": ["owner"],
  "sports.manage": STAFF,
  "players.view_private": STAFF,
  "match.capture_result": [...STAFF, "referee"],
  "match.approve_result": STAFF,
  "store.request_quote": [...FINANCE, "finance"],
  "finance.view": FINANCE,
  "finance.manage": FINANCE,
  "sponsors.manage": FINANCE,
  "announcements.publish": STAFF,
};

export function can(roles: readonly OrgRole[], permission: Permission): boolean {
  const allowed = PERMISSION_MATRIX[permission];
  return roles.some((r) => allowed.includes(r));
}

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Propietario",
  finance: "Finanzas",
  league_admin: "Administrador de liga",
  coordinator: "Coordinador",
  referee: "Árbitro",
  coach: "Entrenador / Delegado",
  player: "Jugador",
};
