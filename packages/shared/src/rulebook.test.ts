import { describe, expect, it } from "vitest";
import { resolveRulebook, RULEBOOK_DEFAULTS, rulebookChanges, ruleText } from "./rulebook.ts";

describe("Reglamento", () => {
  it("el torneo manda sobre la liga y la liga sobre la regla inicial", () => {
    const league = { play_minutes: 90, rulebook: { substitutions: 3, offside: false } };
    const { rules, origin } = resolveRulebook("f11", league, { rulebook: { substitutions: 7 }, play_minutes: 70 });
    expect(rules).toMatchObject({ players: 11, substitutions: 7, offside: false, play_minutes: 70 });
    expect(origin).toMatchObject({ players: "default", substitutions: "competition", offside: "league", play_minutes: "competition" });
  });
  it("una liga sin tiempo guardado sigue en 60 minutos y los valores de otro tipo se ignoran", () => {
    const { rules, origin } = resolveRulebook("f11", { rulebook: { players: "11", notes: "x", offside: 1 } }, null);
    expect(rules).toEqual({ ...RULEBOOK_DEFAULTS.f11, play_minutes: 60 });
    expect(origin.play_minutes).toBe("league");
  });
  it("solo manda lo que cambia; la liga siempre manda tiempo y tarjetas", () => {
    const base = RULEBOOK_DEFAULTS.f7;
    expect(rulebookChanges({ ...base, offside: true }, base, "competition")).toEqual({ offside: true });
    expect(rulebookChanges({ ...base, notes: ["Sin barridas"] }, base, "league")).toEqual({
      notes: ["Sin barridas"], play_minutes: 60, red_card_matches: 1, double_yellow_matches: 1, yellow_cards_for_suspension: 5, yellow_suspension_matches: 1,
    });
  });
  it("dice las reglas en palabras", () => {
    const { f11, f7 } = RULEBOOK_DEFAULTS;
    expect(ruleText(f11, "play_minutes")).toBe("2 tiempos de 45 minutos");
    expect(ruleText(f11, "substitutions")).toBe("5 cambios por equipo");
    expect(ruleText(f7, "substitutions")).toBe("Sin límite");
    expect(ruleText({ ...f7, yellow_cards_for_suspension: 0 }, "yellow_cards_for_suspension")).toBe("No se acumulan");
    expect(ruleText(f7, "red_card_matches")).toBe("1 partido");
  });
});
