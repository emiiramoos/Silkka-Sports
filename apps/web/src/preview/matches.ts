/** Partidos ficticios para la vista previa de "Partidos". Nada se guarda. */
const day = 24 * 60 * 60 * 1000;
const at = (days: number, hour: number) => {
  const date = new Date(Date.now() + days * day);
  date.setUTCHours(hour + 6, 0, 0, 0);
  return date.toISOString();
};

export function demoMatches() {
  return {
    timezone: "America/Mexico_City",
    canEdit: true,
    canAssign: true,
    referees: [{ id: "arbitro-1", display_name: "Árbitro Ficticio Uno" }],
    venues: [{ id: "sede-norte", name: "Cancha Ficticia Norte", fields_count: 2 }, { id: "sede-sur", name: "Unidad Deportiva Ficticia Sur", fields_count: 1 }],
    matches: [
      { id: "p-1", round: 6, stage: "regular", status: "submitted" as const, scheduled_at: at(-1, 10), venue_id: "sede-norte", field_number: 1,
        home_score: 2, away_score: 1, result_note: null, competition: "Torneo Apertura", home: "Club Cima Ficticio", away: "Club Brisa Ficticio", changes: 0 },
      { id: "p-2", round: 7, stage: "regular", status: "scheduled" as const, scheduled_at: at(5, 9), venue_id: "sede-norte", field_number: 2,
        home_score: null, away_score: null, result_note: null, competition: "Torneo Apertura", home: "Club Brisa Ficticio", away: "Club Roble Ficticio", changes: 0 },
      { id: "p-3", round: 7, stage: "regular", status: "scheduled" as const, scheduled_at: at(5, 11), venue_id: "sede-sur", field_number: 1,
        home_score: null, away_score: null, result_note: null, competition: "Torneo Apertura", home: "Club Cima Ficticio", away: "Club Delta Ficticio", changes: 0 },
      { id: "p-4", round: 5, stage: "regular", status: "suspended" as const, scheduled_at: at(-8, 10), venue_id: "sede-sur", field_number: 1,
        home_score: null, away_score: null, result_note: "Lluvia ficticia", competition: "Torneo Apertura", home: "Club Delta Ficticio", away: "Club Roble Ficticio", changes: 0 },
      { id: "p-5", round: 5, stage: "regular", status: "approved" as const, scheduled_at: at(-8, 12), venue_id: "sede-norte", field_number: 1,
        home_score: 0, away_score: 3, result_note: null, competition: "Torneo Apertura", home: "Club Brisa Ficticio", away: "Club Cima Ficticio", changes: 1 },
    ].map((match) => ({ ...match, competition_id: "apertura-ficticia" })),
  };
}

/** Las tarjetas del panel leen las mismas muestras que las pantallas de partidos y jugadores. */
export async function demoOverview() {
  const { demoRoster } = await import("./players.ts");
  const { credentialDirectory, myDemoCredentials } = await import("./credentials.ts");
  const { matches, venues } = demoMatches();
  const rows = matches.map((m) => ({
    ...m, home: { name: m.home }, away: { name: m.away }, playoff_round: null,
    venue: venues.find((v) => v.id === m.venue_id)?.name ?? null,
  }));
  const group = (status: string) => {
    const list = rows.filter((m) => m.status === status);
    return { count: list.length, rows: list };
  };
  const players = demoRoster.players.map((p) => ({
    ...p, photo_path: null, team: demoRoster.teams.find((t) => t.id === p.team_id)?.name ?? null,
  }));
  const credential = myDemoCredentials[0]!;
  const player = players.find((p) => p.id === credential.player_id)!;
  return {
    teams: demoRoster.teams, players, matches: matches.length,
    board: { upcoming: group("scheduled"), live: group("in_progress"), review: group("submitted"), played: group("approved") },
    progress: null, credentials: credentialDirectory.players.filter((p) => p.until).length,
    credential: { expires: credential.valid_until, player: { ...player, credential_token: credential.credential_token, team: { name: credential.team_name } } },
  };
}
