import { expect, it } from "vitest";
import { trialDaysLeft } from "./trial.ts";

it("cuenta los días de prueba hasta el último minuto", () => {
  const now = Date.parse("2027-01-04T18:00:00Z");
  expect(trialDaysLeft(null, now)).toBeNull();
  expect(trialDaysLeft("2027-02-03T18:00:00Z", now)).toBe(30);
  expect(trialDaysLeft("2027-01-04T18:01:00Z", now)).toBe(1);
  expect(trialDaysLeft("2027-01-04T18:00:00Z", now)).toBe(0);
  expect(trialDaysLeft("2026-12-01T00:00:00Z", now)).toBe(0);
});
