/** Sanciones ficticias para la vista previa. Nada se guarda. */
export const demoSanctions = {
  sanctions: [
    {
      id: "s-1", player_id: "cima-2", player_name: "Renata Ficticia", sport_name: "Rena", jersey_number: 2, team_name: "Club Cima Ficticio",
      reason: "Tarjeta roja", source: "red_card" as const, matches_suspended: 2, served: 1, remaining: 1,
      match_label: "Club Cima Ficticio vs Club Brisa Ficticio", created_at: "2026-11-29T18:00:00Z", cancelled_at: null as string | null,
    },
    {
      id: "s-2", player_id: "brisa-3", player_name: "Valeria Ficticia", sport_name: null, jersey_number: 3, team_name: "Club Brisa Ficticio",
      reason: "Acumulación de 5 amarillas", source: "yellow_accumulation" as const, matches_suspended: 1, served: 0, remaining: 1,
      match_label: "Club Brisa Ficticio vs Club Cima Ficticio", created_at: "2026-12-06T18:00:00Z", cancelled_at: null as string | null,
    },
  ],
  rules: [{
    competition_id: "torneo", competition_name: "Torneo Apertura", league_name: "Liga Apertura Ficticia",
    red_card_matches: 1, double_yellow_matches: 1, yellow_cards_for_suspension: 5, yellow_suspension_matches: 1,
  }],
  players: [
    { id: "cima-1", name: "Camila Ficticia", team: "Club Cima Ficticio", number: 1 },
    { id: "cima-2", name: "Renata Ficticia", team: "Club Cima Ficticio", number: 2 },
    { id: "brisa-3", name: "Valeria Ficticia", team: "Club Brisa Ficticio", number: 3 },
  ],
};
