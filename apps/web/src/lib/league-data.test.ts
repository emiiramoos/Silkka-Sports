import { DEFAULT_STANDINGS_CONFIG } from "@silkka/shared";
import { describe, expect, it } from "vitest";
import { portalSelection, type LeagueBundle } from "./league-data.ts";

/** Las dos finales ficticias ocupan el mismo cruce. */
function fixture() {
  const categories = ["a", "b"].map((id) => ({
    id, name: `Categoría ficticia ${id}`, seeds: [id + "1", id + "2"], champion: id + "1",
    matchIds: new Set([id + "-regular", id + "-final"]),
  }));
  return {
    competitions: [{ id: "copa", seeds: null, champion: null, categories }],
    teams: categories.flatMap((c) => c.seeds.map((id) => ({ id, name: id, status: "active" }))),
    matches: categories.flatMap((c) => [...c.matchIds].map((id, i) => ({
      id, competition_id: "copa", playoff_round: i || null, playoff_slot: i || null,
      home_team_id: c.seeds[0], away_team_id: c.seeds[1], home_score: 1, away_score: 0, status: "approved",
    }))),
    events: [], config: DEFAULT_STANDINGS_CONFIG,
  } as unknown as LeagueBundle;
}

describe("Portal de liguilla", () => {
  it("cambia campeón, cuadro y tabla juntos y conserva intacta la otra categoría", () => {
    const data = fixture();
    for (const id of ["b", "a"]) {
      const { competition, scoped, view } = portalSelection(data, "copa", id);
      expect(competition?.champion).toBe(id + "1");
      expect(competition?.seeds).toEqual([id + "1", id + "2"]);
      expect(scoped.matches.map((m) => m.id)).toEqual([id + "-regular", id + "-final"]);
      expect(view.standings.map((r) => [r.teamId, r.played])).toEqual([[id + "1", 1], [id + "2", 1]]);
    }
    expect(data.matches).toHaveLength(4);
  });

  it("conserva la siembra y el campeón globales de un cuadro histórico", () => {
    const data = fixture();
    data.competitions[0] = { ...data.competitions[0]!, categories: [], seeds: ["a1", "b1"], champion: "a1" };
    const { competition, category } = portalSelection(data, "copa", "b");
    expect(category).toBeUndefined();
    expect(competition).toMatchObject({ seeds: ["a1", "b1"], champion: "a1" });
  });
});
