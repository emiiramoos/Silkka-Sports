import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MatchEvent, StandingRow } from "@silkka/shared";
import { nameRankings, rankingStats } from "../lib/rankings.ts";
import { teamLogoUrl } from "../lib/team-logos.ts";
import { RankingsPoster } from "./RankingsPoster.tsx";

const goal: MatchEvent = { matchId: "regular", clientEventId: "1", playerId: "demo", teamId: "club", type: "goal", relatedPlayerId: "pase" };
const regular = new Set(["regular"]);
const named = (id: string) => ({ name: `Demo ${id}`, team: "Club ficticio" });

describe("rankings D-13 con datos ficticios", () => {
  it("cuenta al asistente sin goles y separa liguilla, duplicados y jugadas anuladas", () => {
    const stats = rankingStats([goal, goal, { ...goal, matchId: "final" }, { ...goal, clientEventId: "2", voided: true }], regular);
    expect(stats.teamAssists.get("club")).toBe(1);
    expect(stats.assists).toMatchObject({ playerId: "pase", assists: 2, goals: 0 });
    expect(stats.scorers).toHaveLength(1);
  });

  it("muestra tres medallas y cinco equipos, sin rutas ni fotos privadas en el portal", () => {
    const stats = rankingStats(Array.from({ length: 16 }, (_, i) => ({ ...goal, clientEventId: String(i), playerId: String(i) })), regular);
    const standings = Array.from({ length: 6 }, (_, i) => ({ teamId: String(i), teamName: `Club ficticio ${i}`, position: i + 1,
      points: 18 - i, played: 6, goalsFor: 12, goalsAgainst: 3 })) as StandingRow[];
    const html = renderToStaticMarkup(<RankingsPoster org="Demo" title="Liga ficticia" teams={[]} standings={standings} {...nameRankings(stats, named)} />);
    expect(html.match(/class="rank-medal"/g)).toHaveLength(3);
    expect(html).toContain("Demo pase");
    expect(html).not.toContain("Club ficticio 5");
    expect(html).not.toMatch(/<img|player-photos|credential_token|photo_path/);
  });

  it("no presenta un podio inventado ni acepta escudos remotos disfrazados de rutas locales", () => {
    const html = renderToStaticMarkup(<RankingsPoster org="Demo" title="Liga ficticia" teams={[]} standings={[]} {...nameRankings(rankingStats([], regular), named)} />);
    expect(html).toContain("primer partido");
    expect(teamLogoUrl("//example.invalid/escudo")).toBeNull();
    expect(teamLogoUrl("/\\example.invalid/escudo")).toBeNull();
  });
});
