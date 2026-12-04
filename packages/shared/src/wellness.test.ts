import { describe, expect, it } from "vitest";
import { buildWeeklyPlan, type WellnessPiece } from "./wellness.ts";

const allDays = { day_from: -5, day_to: 2, positions: null, audience: "adult", is_active: true };
const content = [
  { ...allDays, id: "training", category: "training" },
  { ...allDays, id: "recovery", category: "recovery" },
  { ...allDays, id: "goalkeeper", category: "training", positions: ["POR"] },
  { ...allDays, id: "defender", category: "training", positions: ["DEF"] },
  { ...allDays, id: "minor", category: "nutrition", audience: "minor" },
  { ...allDays, id: "inactive", category: "hydration", is_active: false },
  { ...allDays, id: "match-sleep", category: "sleep", day_from: 0, day_to: 0 },
] satisfies (WellnessPiece & { id: string })[];

function plan(dates: string[], position: string | null = "POR") {
  return buildWeeklyPlan({ today: "2027-01-10", matches: dates.map((date) => ({ date })), position, content });
}

describe("Player Plus · plan semanal", () => {
  it("entrega siete fechas de calendario y días relativos al partido más cercano", () => {
    const days = plan(["2027-01-13"]);
    expect(days.map(({ date }) => date)).toEqual(Array.from({ length: 7 }, (_, day) => `2027-01-${10 + day}`));
    expect(days.map(({ label }) => label)).toEqual(["MD-3", "MD-2", "MD-1", "MD", "MD+1", "MD+2", "MD+3"]);
    expect(days[2]?.pieces.sleep).toEqual([]);
    expect(days[3]?.pieces.sleep.map(({ id }) => id)).toEqual(["match-sleep"]);
  });

  it("el día posterior al partido manda sobre la preparación, incluido el empate de distancias", () => {
    const days = plan(["2027-01-09", "2027-01-11"]);
    expect(days[0]).toMatchObject({ label: "MD+1", pieces: { training: [], recovery: [{ id: "recovery" }] } });
    expect(days[1]?.label).toBe("MD");
  });

  it("prioriza la recuperación entre partidos separados por tres días", () => {
    const days = plan(["2027-01-12", "2027-01-09"]);
    expect(days[1]).toMatchObject({ label: "MD+2", pieces: { training: [], recovery: [{ id: "recovery" }] } });
    expect(days[2]?.label).toBe("MD");
  });

  it("mantiene la preparación cuando hay más de tres días entre partidos", () => {
    const days = plan(["2027-01-09", "2027-01-13"]);
    expect(days[1]?.pieces.training.map(({ id }) => id)).toEqual(["training", "goalkeeper"]);
    expect(days[2]?.label).toBe("MD-1");
  });

  it("aplica mantenimiento y filtra por posición, actividad y audiencia", () => {
    const days = plan([], "DEF");
    expect(days.every((day) => day.offset === null)).toBe(true);
    expect(days[0]?.pieces).toMatchObject({
      training: [{ id: "training" }, { id: "defender" }], nutrition: [], hydration: [],
    });
    expect(plan([], null)[0]?.pieces.training.map(({ id }) => id)).toEqual(["training"]);
  });

  it("usa la posición del equipo que juega el partido", () => {
    const days = buildWeeklyPlan({ today: "2027-01-10", matches: [{ date: "2027-01-12", position: "DEF" }], position: "POR", content });
    expect(days[2]?.pieces.training.map(({ id }) => id)).toEqual(["training", "defender"]);
  });
});
