/** Casos de la revisión independiente 001 (M12, M13, L16). */
import { describe, expect, it } from "vitest";
import { assignSlots, buildBracket, computeStandings, qualifiers, roundRobin, type MatchResult } from "./index.ts";

const ids = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

describe("[M13] localía balanceada con número impar de equipos", () => {
  for (const n of [3, 5, 7, 9, 11, 21]) {
    it(`${n} equipos: cada uno es local exactamente (n-1)/2 veces`, () => {
      const fx = roundRobin(ids(n), { seed: n });
      const home = new Map<string, number>();
      for (const f of fx) home.set(f.home, (home.get(f.home) ?? 0) + 1);
      for (const t of ids(n)) expect(home.get(t) ?? 0, t).toBe((n - 1) / 2);
      // Y sigue siendo un round-robin completo sin repeticiones.
      expect(new Set(fx.map((f) => [f.home, f.away].sort().join("-"))).size).toBe((n * (n - 1)) / 2);
    });
  }
  it("el caso A, B, C señalado por la revisión queda 1-1-1", () => {
    const home = roundRobin(["A", "B", "C"]).map((f) => f.home).sort();
    expect(home).toEqual(["A", "B", "C"]);
  });
});

describe("[L16] contrato de entrada del cuadro", () => {
  it("rechaza equipos duplicados", () => {
    expect(() => buildBracket(["A", "B", "A", "C"])).toThrow(/duplicados/);
  });
});

describe("[M12] empates sin resolver y corte de liguilla", () => {
  const teams = ids(4).map((id) => ({ id, name: `Equipo ${id}` }));
  const m = (id: string, h: string, a: string, hs: number | null, as: number | null, status: MatchResult["status"] = "approved"): MatchResult =>
    ({ id, homeTeamId: h, awayTeamId: a, homeScore: hs, awayScore: as, status });

  it("un empate total no se decide por nombre: la plaza queda pendiente", () => {
    // B y C idénticos en todo; A gana todo; D pierde todo.
    const matches = [
      m("1", "A", "B", 1, 0), m("2", "A", "C", 1, 0), m("3", "A", "D", 1, 0),
      m("4", "B", "C", 1, 1), m("5", "B", "D", 1, 0), m("6", "C", "D", 1, 0),
    ];
    const table = computeStandings(teams, matches, { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["points", "goal_difference", "goals_for"] });
    const b = table.find((r) => r.teamId === "B");
    const c = table.find((r) => r.teamId === "C");
    expect(b?.unresolvedTie && c?.unresolvedTie).toBe(true);
    expect(b?.tieGroup).toBe(c?.tieGroup);
    expect(qualifiers(table, 2)).toEqual({ qualified: ["A"], pending: ["B", "C"], openSpots: 1 });
    // Si el corte no parte el empate, no hay pendientes.
    expect(qualifiers(table, 3)).toEqual({ qualified: ["A", "B", "C"], pending: [], openSpots: 0 });
  });

  it("el enfrentamiento directo no decide si falta un partido entre los empatados", () => {
    // A y B empatan a puntos; el A-B de vuelta está programado (no jugado).
    const matches = [
      m("1", "A", "B", 2, 0), m("2", "B", "A", null, null, "scheduled"),
      m("3", "A", "C", 0, 1), m("4", "B", "C", 1, 0),
    ];
    const t = computeStandings(teams.slice(0, 3), matches, { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["points", "head_to_head"] });
    const a = t.find((r) => r.teamId === "A");
    expect(a?.points).toBe(3);
    expect(a?.unresolvedTie).toBe(true);
  });
});

describe("[002-11, 002-14] re-revisión 002: contratos del motor", () => {
  const m = (id: string, h: string, a: string, hs: number, as: number): MatchResult =>
    ({ id, homeTeamId: h, awayTeamId: a, homeScore: hs, awayScore: as, status: "approved" });

  it("ida y vuelta esperada: el enfrentamiento directo no decide con la vuelta ausente", () => {
    const teams = ["A", "B", "C"].map((id) => ({ id, name: id }));
    // A y B empatan a 3 puntos; solo existe la ida A–B (la vuelta aún no se genera).
    const matches = [m("1", "A", "B", 1, 0), m("2", "B", "C", 1, 0), m("3", "C", "A", 1, 0)];
    const base = { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["points", "head_to_head"] as const };
    const one = computeStandings(teams, matches, { ...base, tiebreakers: [...base.tiebreakers] });
    const two = computeStandings(teams, matches, { ...base, tiebreakers: [...base.tiebreakers], headToHeadMeetings: 2 });
    expect(one.every((r) => r.unresolvedTie)).toBe(true); // triple empate circular, sin desempate posible
    expect(two.every((r) => r.unresolvedTie)).toBe(true);
    const ab = [m("1", "A", "B", 2, 0), m("2", "C", "A", 1, 0), m("3", "B", "C", 1, 0), m("4", "C", "B", 0, 0)];
    // A: 3 pts; B: 4; C: 4 → B y C empatados, se enfrentaron 2 veces (1-0 B y 0-0).
    const t2 = computeStandings(teams, ab, { ...base, tiebreakers: [...base.tiebreakers], headToHeadMeetings: 2 });
    expect(t2[0]?.teamId).toBe("B");
    expect(t2[0]?.unresolvedTie).toBe(false);
    const t1 = computeStandings(teams, ab.slice(0, 3), { ...base, tiebreakers: [...base.tiebreakers], headToHeadMeetings: 2 });
    // Sin la vuelta B–C, A, B y C quedan a 3 y el criterio no decide.
    expect(t1.every((r) => r.unresolvedTie)).toBe(true);
  });
  it("qualifiers valida n y reporta vacantes", () => {
    const rows = ["A", "B"].map((teamId) => ({ teamId, withdrawn: false, tieGroup: null }));
    expect(() => qualifiers(rows, 1.5)).toThrow();
    expect(qualifiers(rows, 3)).toEqual({ qualified: ["A", "B"], pending: [], openSpots: 1 });
  });
  it("roundRobin rechaza el identificador reservado del descanso", () => {
    expect(() => roundRobin(["A", "__BYE__", "C"])).toThrow(/reservado/);
  });
  it("assignSlots rechaza horarios o canchas duplicados", () => {
    const fx = roundRobin(["A", "B", "C", "D"]);
    expect(() => assignSlots(fx, { firstDate: "2027-01-10", kickoffTimes: ["09:00", "09:00"], venues: ["C1"] })).toThrow(/Horarios/);
    expect(() => assignSlots(fx, { firstDate: "2027-01-10", kickoffTimes: ["09:00"], venues: ["C1", "C1"] })).toThrow(/Canchas/);
  });
});
