import { describe, expect, it } from "vitest";
import { can } from "./permissions.ts";

describe("solicitudes de cotización", () => {
  it("permite solicitar cotizaciones a propietarios, administradores y finanzas", () => {
    for (const role of ["owner", "league_admin", "finance"] as const) {
      expect(can([role], "store.request_quote")).toBe(true);
    }
  });

  it("no permite solicitarlas con roles deportivos", () => {
    expect(can(["coordinator", "referee", "coach", "player"], "store.request_quote")).toBe(false);
  });
});
