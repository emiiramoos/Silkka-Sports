import { expect, it } from "vitest";
import { expiredOn, overTerm } from "./tournament-term.ts";

it("cuenta meses naturales, incluidos bisiestos y límites configurados", () => {
  expect(overTerm("2027-06-30", "2028-02-29", 8)).toBe(false);
  expect(overTerm("2027-06-30", "2028-03-01", 8)).toBe(true);
  expect(overTerm("2027-01-31", "2027-02-28", 1)).toBe(false);
  expect(overTerm("2027-01-31", "2027-03-01", 1)).toBe(true);
  expect(overTerm("", "2027-03-01", 1)).toBe(false);
});

it("vence al cambiar el día local de la organización", () => {
  expect(expiredOn("2026-12-15", "America/Mexico_City", new Date("2026-12-16T05:59:59Z"))).toBe(false);
  expect(expiredOn("2026-12-15", "America/Mexico_City", new Date("2026-12-16T06:00:00Z"))).toBe(true);
});
