import type { OrgRole } from "./permissions.ts";

export function rolePath(role: OrgRole, organizationId: string) {
  if (role === "referee") return "/arbitro";
  if (role === "player") return "/player-plus";
  return `/panel/${organizationId}`;
}

export function accountDestination(
  isPlatformAdmin: boolean,
  memberships: readonly { organizationId: string; roles: readonly OrgRole[] }[],
  isReferee = false,
) {
  if (isPlatformAdmin) return { kind: "redirect", path: "/admin" } as const;
  const choices = memberships.flatMap(({ organizationId, roles }) =>
    [...new Set(roles)].map((role) => ({ organizationId, role, path: rolePath(role, organizationId) })),
  );
  if (isReferee && !choices.some(({ role }) => role === "referee")) {
    choices.push({ organizationId: "", role: "referee", path: "/arbitro" });
  }
  if (choices.length === 0) return { kind: "intent" } as const;
  if (choices.length === 1) return { kind: "redirect", path: choices[0]!.path } as const;
  return { kind: "select", choices } as const;
}
