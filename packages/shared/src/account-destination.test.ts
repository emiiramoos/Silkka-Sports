import { describe, expect, it } from "vitest";
import { accountDestination } from "./account-destination.ts";
import type { OrgRole } from "./permissions.ts";

const org = (organizationId: string, ...roles: OrgRole[]) => ({ organizationId, roles });

describe("Destino de cuenta", () => {
  it("prioriza el panel de superadmin", () => {
    expect(accountDestination(true, [org("a", "owner", "referee")])).toEqual({ kind: "redirect", path: "/admin" });
  });
  it("envía a su pantalla a quien solo tiene un rol", () => {
    expect(accountDestination(false, [org("a", "finance")])).toEqual({ kind: "redirect", path: "/panel/a" });
    expect(accountDestination(false, [org("a", "referee")])).toEqual({ kind: "redirect", path: "/arbitro" });
    expect(accountDestination(false, [org("a", "player", "player")])).toEqual({ kind: "redirect", path: "/player-plus" });
    expect(accountDestination(false, [], true)).toEqual({ kind: "redirect", path: "/arbitro" });
  });
  it("ofrece selección para varios roles o varias organizaciones", () => {
    expect(accountDestination(false, [org("a", "referee", "player")]).kind).toBe("select");
    expect(accountDestination(false, [org("a", "owner"), org("b", "owner")]).kind).toBe("select");
  });
  it("pregunta la intención cuando no hay roles", () => {
    expect(accountDestination(false, [])).toEqual({ kind: "intent" });
  });
});
