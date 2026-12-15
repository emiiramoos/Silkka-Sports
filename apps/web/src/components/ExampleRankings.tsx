import { RankingsPoster } from "./RankingsPoster.tsx";

const teams = ["Deportivo Norte", "Real Unión", "Atlético Maya", "Club Brisa", "FC Cancún"].map((name, i) => ({ name, id: String(i) }));
const standings = teams.map(({ name, id }, i) => {
  const won = [5, 4, 4, 3, 2][i] ?? 0;
  const drawn = i === 2 ? 0 : 1;
  const goalsFor = 16 - i * 2, goalsAgainst = 4 + i;
  return { teamId: id, teamName: name, position: i + 1, played: 6, won, drawn, lost: 6 - won - drawn,
    points: won * 3 + drawn, goalsFor, goalsAgainst, goalDifference: goalsFor - goalsAgainst,
    withdrawn: false, unresolvedTie: false, tieGroup: null };
});
const scorers = ["Iván Robles", "Leo Gámez", "Saúl Méndez"].map((name, i) => ({
  name, playerId: String(i), team: teams[i]?.name ?? "", goals: 9 - i, assists: 5 - i,
}));

export function ExampleRankings({ title = "Clausura · Jornada 6" }: { title?: string }) {
  return <RankingsPoster org="Liga ficticia" title={title} teams={teams} standings={standings}
    scorers={scorers} assists={scorers[0]} teamAssists={new Map([["0", 12]])} />;
}
