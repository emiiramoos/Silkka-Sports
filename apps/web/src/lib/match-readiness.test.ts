import { describe, expect, it } from "vitest";
import { CHECKIN_OPENS_MINUTES, checkinReadiness } from "./match-readiness.ts";

describe("checkinReadiness", () => {
  const kickoff = "2026-12-19T15:00:00.000Z";
  const at = (iso: string) => new Date(iso).getTime();

  it("abre el registro 20 minutos antes del partido", () => {
    expect(CHECKIN_OPENS_MINUTES).toBe(20);
    expect(checkinReadiness(kickoff, at("2026-12-19T14:39:59.000Z"))).toEqual({ state: "early", opensAt: new Date("2026-12-19T14:40:00.000Z") });
    expect(checkinReadiness(kickoff, at("2026-12-19T14:40:00.000Z"))).toEqual({ state: "open" });
    expect(checkinReadiness(kickoff, at("2026-12-19T16:00:00.000Z"))).toEqual({ state: "open" });
  });

  it("sin fecha no abre; una copia vieja sin la hora no se bloquea", () => {
    expect(checkinReadiness(null, Date.now())).toEqual({ state: "unscheduled" });
    expect(checkinReadiness(undefined, Date.now())).toEqual({ state: "open" });
  });
});
