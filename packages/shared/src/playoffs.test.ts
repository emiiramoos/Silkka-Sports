import { describe, expect, it } from "vitest";
import { buildBracket, playoffRoundName, playoffWinner } from "./knockout.ts";

describe("liguilla", () => {
  it("nombra las rondas según los clasificados", () => {
    expect(playoffRoundName(1, 8)).toBe("Cuartos de final");
    expect(playoffRoundName(2, 8)).toBe("Semifinal");
    expect(playoffRoundName(3, 8)).toBe("Final");
    expect(playoffRoundName(1, 6)).toBe("Cuartos de final");
    expect(playoffRoundName(1, 4)).toBe("Semifinal");
    expect(playoffRoundName(1, 2)).toBe("Final");
  });

  it("la siembra coincide con la de la base de datos (1v4, 2v3; 3 equipos: descansa el 1.º)", () => {
    expect(buildBracket(["a", "b", "c", "d"]).filter((m) => m.round === 1).map((m) => [m.home, m.away])).toEqual([["a", "d"], ["b", "c"]]);
    expect(buildBracket(["a", "b", "c"]).filter((m) => m.round === 1).map((m) => [m.home, m.away, m.isBye])).toEqual([["a", null, true], ["b", "c", false]]);
  });

  it("decide por marcador y, si hay empate, por penales", () => {
    const base = { homeTeamId: "h", awayTeamId: "a" };
    expect(playoffWinner({ ...base, homeScore: 2, awayScore: 1 })).toBe("h");
    expect(playoffWinner({ ...base, homeScore: 1, awayScore: 1 })).toBeNull();
    expect(playoffWinner({ ...base, homeScore: 1, awayScore: 1, shootoutHome: 3, shootoutAway: 5 })).toBe("a");
    expect(playoffWinner({ ...base, homeScore: null, awayScore: null })).toBeNull();
  });
});
