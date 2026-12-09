import { DEFAULT_STANDINGS_CONFIG } from "@silkka/shared";
import { describe, expect, it } from "vitest";
import type { LeagueBundle, PublicMatch } from "./league-data.ts";
import { matchdayRounds, matchdaySummary } from "./matchday.ts";

const team = (id: string, name: string) => ({ id, name, status: "active" }) as LeagueBundle["teams"][number];
let n = 0;
const match = (round: number | null, home: string, away: string, status: PublicMatch["status"], hs: number | null = null, as: number | null = null, playoff: number | null = null): PublicMatch => ({
  id: `m${++n}`, competition_id: "c1", playoff_round: playoff, playoff_slot: null, shootout_home: null, shootout_away: null,
  round, stage: "regular", home_team_id: home, away_team_id: away, venue_id: null, field_number: null, scheduled_at: null,
  status, home_score: hs, away_score: as, is_administrative_result: status === "forfeit",
});

function bundle(matches: PublicMatch[], goals: [string, string, string][] = []): LeagueBundle {
  return {
    teams: [team("a", "Águilas Ficticias"), team("b", "Búhos Ficticios"), team("c", "Cóndores Ficticios"), team("d", "Delfines Ficticios")],
    matches,
    events: goals.map(([matchId, teamId, playerId], i) => ({ clientEventId: `e${i}`, matchId, type: "goal", teamId, playerId })),
    config: DEFAULT_STANDINGS_CONFIG,
  } as unknown as LeagueBundle;
}

describe("imágenes de jornada", () => {
  const j1a = match(1, "a", "b", "approved", 2, 1);
  const j1b = match(1, "c", "d", "forfeit", 3, 0);
  const j2a = match(2, "a", "c", "approved", 0, 0);
  const j2b = match(2, "b", "d", "scheduled");
  const j3a = match(3, "a", "d", "scheduled");
  const final = match(null, "a", "c", "approved", 1, 0, 1);
  const d = bundle([j1a, j1b, j2a, j2b, j3a, final], [[j1a.id, "a", "p1"], [j1a.id, "a", "p1"], [j1a.id, "b", "p2"], [j2a.id, "a", "p9"]]);

  it("lista solo jornadas regulares con algún resultado, la más reciente primero", () => {
    expect(matchdayRounds(d.matches)).toEqual([2, 1]);
  });

  it("la tabla y el goleo se cortan en la jornada elegida", () => {
    const j1 = matchdaySummary(d, "c1", 1);
    expect(j1.complete).toBe(true);
    expect(j1.results.map((r) => r.state)).toEqual(["final", "forfeit"]);
    expect(j1.standings[0]).toMatchObject({ teamName: "Cóndores Ficticios", points: 3, goalDifference: 3 });
    expect(j1.standings.map((r) => r.played)).toEqual([1, 1, 1, 1]);
    expect(j1.scorers).toEqual([{ playerId: "p1", team: "Águilas Ficticias", goals: 2 }, { playerId: "p2", team: "Búhos Ficticios", goals: 1 }]);
  });

  it("una jornada con partidos sin jugar sale como parcial y la liguilla no cuenta", () => {
    const j2 = matchdaySummary(d, "c1", 2);
    expect(j2.complete).toBe(false);
    expect(j2.results.map((r) => r.state)).toEqual(["final", "pending"]);
    expect(j2.standings.find((r) => r.teamId === "a")).toMatchObject({ played: 2, points: 4 });
    expect(j2.scorers.map((s) => s.playerId)).toContain("p9");
  });
});
