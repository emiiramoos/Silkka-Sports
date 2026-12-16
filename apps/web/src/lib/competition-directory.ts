import { readAll } from "./league-data.ts";
import { supabase } from "./supabase.ts";

export async function competitionDirectory(org: string) {
  const rows = await readAll((a, b) => supabase.rpc("competition_directory", { p_org: org })
    .order("competition_id").order("category_id").range(a, b));
  const competitions = new Map(rows.map((r) => [r.competition_id, {
    id: r.competition_id, name: r.competition_name, active: r.active,
  }]));
  const categories = rows.flatMap((r) => r.category_id ? [{
    id: r.category_id, name: r.category_name!, competition_id: r.competition_id, ids: new Set(r.team_ids),
  }] : []);
  return {
    competitions: [...competitions.values()].sort((a, b) => a.name.localeCompare(b.name, "es-MX")),
    categories: categories.sort((a, b) => a.name.localeCompare(b.name, "es-MX")),
  };
}
