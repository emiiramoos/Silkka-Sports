import { buildBracket, type BracketMatch } from "./knockout.ts";
import { groupRoundRobin, roundRobin, shuffle, type Fixture } from "./scheduler.ts";

export type CompetitionFormat = "round_robin" | "double_round_robin" | "groups" | "knockout";
export interface CompetitionFixture extends Fixture {
  stage: string;
}

export function competitionFixtures(
  teams: readonly string[],
  format: CompetitionFormat,
  seed: number,
  groupCount = 2,
): { fixtures: CompetitionFixture[]; bracket?: BracketMatch[] } {
  if (format === "groups") {
    return { fixtures: groupRoundRobin(teams, groupCount, seed).flatMap((group) =>
      group.fixtures.map((match) => ({ ...match, stage: `group_${group.number}` }))) };
  }
  if (format === "knockout") {
    const bracket = buildBracket(shuffle(teams, seed));
    const byes = new Map(bracket.filter((match) => match.isBye).map((match) => [match.slot, match.home ?? match.away]));
    for (const match of bracket) {
      if (match.round === 2) {
        match.home = byes.get(match.slot * 2 - 1) ?? null;
        match.away = byes.get(match.slot * 2) ?? null;
      }
    }
    return {
      bracket,
      fixtures: bracket.flatMap((match) => match.home && match.away
        ? [{ round: match.round, home: match.home, away: match.away, stage: `knockout_${match.slot}` }]
        : []),
    };
  }
  return { fixtures: roundRobin(teams, { seed, doubleRound: format === "double_round_robin" })
    .map((match) => ({ ...match, stage: "regular" })) };
}
