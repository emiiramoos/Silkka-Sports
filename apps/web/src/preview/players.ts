/** Plantillas ficticias para la vista previa de "Jugadores". Nada se guarda. */
export const demoRoster = {
  teams: [
    { id: "cima", name: "Club Cima Ficticio", league: "Libre Ficticia", leagueId: "libre" },
    { id: "brisa", name: "Club Brisa Ficticio", league: "Libre Ficticia", leagueId: "libre" },
    { id: "olmo", name: "Club Olmo Ficticio", league: "Veteranos Ficticia", leagueId: "veteranos" },
  ],
  players: [
    { id: "cima-1", team_id: "cima", first_name: "Camila", last_name: "Ficticia", sport_name: null, jersey_number: 1, position: "POR", athlete_id: "a-camila" },
    { id: "olmo-1", team_id: "olmo", first_name: "Camila", last_name: "Ficticia", sport_name: null, jersey_number: 12, position: "POR", athlete_id: "a-camila" },
    { id: "cima-2", team_id: "cima", first_name: "Renata", last_name: "Ficticia", sport_name: "Rena", jersey_number: 2, position: "DEF" },
    { id: "brisa-3", team_id: "brisa", first_name: "Valeria", last_name: "Ficticia", sport_name: null, jersey_number: 3, position: "MED" },
  ],
};
