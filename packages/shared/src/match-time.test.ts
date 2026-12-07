import { describe, expect, it } from "vitest";
import { isoToZonedInput, zonedInputToIso } from "./match-time.ts";

describe("hora local de la organización", () => {
  it("convierte la hora de Ciudad de México (UTC-6, sin horario de verano)", () => {
    expect(zonedInputToIso("2027-02-06T10:30", "America/Mexico_City")).toBe("2027-02-06T16:30:00.000Z");
    expect(isoToZonedInput("2027-02-06T16:30:00.000Z", "America/Mexico_City")).toBe("2027-02-06T10:30");
  });

  it("respeta zonas con horario de verano", () => {
    expect(zonedInputToIso("2027-07-10T18:00", "America/Tijuana")).toBe("2027-07-11T01:00:00.000Z");
    expect(zonedInputToIso("2027-01-10T18:00", "America/Tijuana")).toBe("2027-01-11T02:00:00.000Z");
    expect(isoToZonedInput("2027-07-11T01:00:00.000Z", "America/Tijuana")).toBe("2027-07-10T18:00");
  });

  it("rechaza valores incompletos", () => {
    expect(zonedInputToIso("2027-02-06", "America/Mexico_City")).toBeUndefined();
    expect(isoToZonedInput(null, "America/Mexico_City")).toBe("");
  });
});
