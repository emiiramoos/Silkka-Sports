export interface SavedMatch { id: string; name: string; at: string | null }

/** Partidos que el árbitro ya abrió en este teléfono: son los que puede seguir capturando sin señal. */
export function savedMatches(userId: string, storage: Pick<Storage, "length" | "key" | "getItem"> = localStorage): SavedMatch[] {
  const prefix = `silkka.match.${userId}.`;
  const found: SavedMatch[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    const id = key?.startsWith(prefix) ? key.slice(prefix.length) : "";
    // `<partido>.checkins`, `.outcomes` y `.ready` acompañan a la copia, no son otro partido.
    if (!key || !id || id.includes(".")) continue;
    try {
      const { match, teams } = JSON.parse(storage.getItem(key) ?? "") as {
        match: { home_team_id: string | null; away_team_id: string | null; scheduled_at?: string | null }; teams: { id: string; name: string }[];
      };
      const team = (wanted: string | null, fallback: string) => teams.find((item) => item.id === wanted)?.name ?? fallback;
      found.push({ id, name: `${team(match.home_team_id, "Local")} vs ${team(match.away_team_id, "Visitante")}`, at: match.scheduled_at ?? null });
    } catch { /* copia dañada: no se ofrece */ }
  }
  return found.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 6);
}
