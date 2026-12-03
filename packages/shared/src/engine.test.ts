import { describe, expect, it } from "vitest";
import {
  BYE,
  assignSlots,
  buildBracket,
  computeStandings,
  roundRobin,
  seedOrder,
  type MatchResult,
  type TeamRef,
} from "./index.ts";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);

describe("roundRobin", () => {
  it.each([2, 3, 4, 7, 20])("con %i equipos cada par juega exactamente una vez", (n) => {
    const fx = roundRobin(ids(n));
    expect(fx).toHaveLength((n * (n - 1)) / 2);
    const pairs = new Set(fx.map((f) => [f.home, f.away].sort().join("-")));
    expect(pairs.size).toBe(fx.length);
    expect(fx.some((f) => f.home === BYE || f.away === BYE)).toBe(false);
  });

  it("ningún equipo juega dos veces en la misma jornada", () => {
    const fx = roundRobin(ids(20));
    const rounds = new Map<number, string[]>();
    for (const f of fx) rounds.set(f.round, [...(rounds.get(f.round) ?? []), f.home, f.away]);
    expect(rounds.size).toBe(19);
    for (const teams of rounds.values()) expect(new Set(teams).size).toBe(teams.length);
  });

  it("con número impar cada equipo descansa exactamente una jornada", () => {
    const fx = roundRobin(ids(7));
    const rounds = new Set(fx.map((f) => f.round));
    expect(rounds.size).toBe(7);
    for (const t of ids(7)) {
      const played = new Set(fx.filter((f) => f.home === t || f.away === t).map((f) => f.round));
      expect(played.size).toBe(6);
    }
  });

  it("la localía está balanceada (diferencia máxima de 1 en ida)", () => {
    const fx = roundRobin(ids(20));
    for (const t of ids(20)) {
      const home = fx.filter((f) => f.home === t).length;
      const away = fx.filter((f) => f.away === t).length;
      expect(Math.abs(home - away)).toBeLessThanOrEqual(1);
    }
  });

  it("doble vuelta invierte localías y duplica jornadas", () => {
    const fx = roundRobin(ids(4), { doubleRound: true });
    expect(fx).toHaveLength(12);
    const directed = new Set(fx.map((f) => `${f.home}>${f.away}`));
    expect(directed.size).toBe(12);
  });

  it("es determinista con semilla", () => {
    expect(roundRobin(ids(10), { seed: 42 })).toEqual(roundRobin(ids(10), { seed: 42 }));
  });

  it("rechaza IDs duplicados", () => {
    expect(() => roundRobin(["A", "A"])).toThrow();
  });
});

describe("assignSlots", () => {
  it("asigna horarios y canchas sin traslapes", () => {
    const fx = roundRobin(ids(20));
    const s = assignSlots(fx, { firstDate: "2027-01-10", kickoffTimes: ["09:00", "11:00", "13:00", "15:00", "17:00"], venues: ["C1", "C2"] });
    const keys = s.map((x) => `${x.scheduledAt}|${x.venue}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(s[0]?.scheduledAt).toBe("2027-01-10T09:00:00-06:00");
    expect(s.find((x) => x.round === 2)?.scheduledAt.startsWith("2027-01-17")).toBe(true);
  });

  it("falla si una jornada no cabe en los espacios", () => {
    expect(() => assignSlots(roundRobin(ids(20)), { firstDate: "2027-01-10", kickoffTimes: ["09:00"], venues: ["C1"] })).toThrow(/espacios/);
  });
});

const m = (id: string, h: string, a: string, hs: number | null, as: number | null, status: MatchResult["status"] = "approved"): MatchResult => ({
  id, homeTeamId: h, awayTeamId: a, homeScore: hs, awayScore: as, status,
});
const teams: TeamRef[] = ["A", "B", "C", "D"].map((x) => ({ id: x, name: `Equipo ${x}` }));

describe("computeStandings", () => {
  it("calcula puntos, goles y orden básico", () => {
    const t = computeStandings(teams, [m("1", "A", "B", 2, 0), m("2", "C", "D", 1, 1), m("3", "A", "C", 0, 1)]);
    const byId = Object.fromEntries(t.map((r) => [r.teamId, r]));
    expect(byId.A).toMatchObject({ played: 2, won: 1, lost: 1, points: 3, goalsFor: 2, goalsAgainst: 1 });
    expect(byId.C).toMatchObject({ points: 4, position: 1 });
    expect(byId.B?.position).toBe(4);
  });

  it("ignora partidos no aprobados (capturados, suspendidos, programados)", () => {
    const t = computeStandings(teams, [m("1", "A", "B", 5, 0, "submitted"), m("2", "A", "C", 1, 0, "suspended"), m("3", "A", "D", null, null, "scheduled")]);
    expect(t.every((r) => r.played === 0)).toBe(true);
  });

  it("cuenta resultados administrativos (forfeit)", () => {
    const t = computeStandings(teams, [m("1", "A", "B", 3, 0, "forfeit")]);
    expect(t[0]).toMatchObject({ teamId: "A", points: 3 });
  });

  it("desempata por enfrentamiento directo antes que goles a favor cuando así se configura", () => {
    // A y B: 6 pts y DG +1; B tiene más goles a favor (5 vs 2), pero A le ganó a B.
    const matches = [m("1", "A", "B", 1, 0), m("2", "B", "C", 3, 2), m("3", "A", "C", 0, 1), m("4", "B", "D", 2, 1), m("5", "A", "D", 1, 0), m("6", "C", "D", 0, 0)];
    const h2h = computeStandings(teams, matches, { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["points", "head_to_head", "goals_for"] });
    const gf = computeStandings(teams, matches, { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["points", "goals_for"] });
    const pos = (t: typeof h2h, id: string) => t.find((r) => r.teamId === id)?.position ?? 0;
    expect(pos(h2h, "A")).toBeLessThan(pos(h2h, "B"));
    expect(pos(gf, "B")).toBeLessThan(pos(gf, "A"));
  });

  it("equipo retirado: se anulan sus partidos y queda al final", () => {
    const withdrawn = teams.map((t) => (t.id === "D" ? { ...t, withdrawn: true } : t));
    const t = computeStandings(withdrawn, [m("1", "A", "D", 3, 0), m("2", "B", "C", 1, 0)]);
    expect(t.find((r) => r.teamId === "A")?.points).toBe(0);
    expect(t.at(-1)).toMatchObject({ teamId: "D", withdrawn: true });
  });

  it("aplica deducción de puntos por sanción", () => {
    const t = computeStandings([{ id: "A", name: "A", pointsDeduction: 3 }, { id: "B", name: "B" }], [m("1", "A", "B", 1, 0)]);
    expect(t.find((r) => r.teamId === "A")?.points).toBe(0);
  });

  it("puntos configurables (p. ej. 2 por victoria)", () => {
    const t = computeStandings(teams, [m("1", "A", "B", 1, 0)], { points: { win: 2, draw: 1, loss: 0 }, tiebreakers: ["points"] });
    expect(t[0]?.points).toBe(2);
  });
});

describe("knockout", () => {
  it("seedOrder estándar de 8", () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it("6 equipos: cuadro de 8 con byes para sembrados 1 y 2", () => {
    const b = buildBracket(["S1", "S2", "S3", "S4", "S5", "S6"]);
    const r1 = b.filter((x) => x.round === 1);
    expect(r1).toHaveLength(4);
    expect(r1.filter((x) => x.isBye).map((x) => x.home).sort()).toEqual(["S1", "S2"]);
    expect(b.filter((x) => x.round === 3)).toHaveLength(1);
  });
});
