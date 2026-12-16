import {
  assignSlots, competitionFixtures, DEFAULT_PLAY_MINUTES, DEFAULT_STANDINGS_CONFIG,
  type AvailabilityWindow, type BracketMatch, type FieldFixture, type ScheduleBooking, type StandingsConfig,
} from "@silkka/shared";
import type { Json } from "@silkka/types";
import { friendlyError, supabase, type Tables } from "./supabase.ts";
import { must } from "./useAsync.ts";

export type League = Pick<Tables<"leagues">, "id" | "name" | "modality" | "gender" | "is_public"> & {
  settings: StandingsConfig & { result_approval: string; yellow_cards_for_suspension: number; play_minutes: number };
};
export type Season = Pick<Tables<"seasons">, "name" | "starts_on" | "ends_on">;
export type Rules = {
  match_duration_minutes: number;
  /** Tiempo de juego del torneo; sin valor usa el de la liga. */
  play_minutes?: number | null;
  days_between_rounds: number;
  blackout_dates: string[];
  kickoff_slots: string[];
  qualifiers: number;
  group_count: number;
  bracket?: BracketMatch[];
};
export type Competition = Pick<Tables<"competitions">, "name" | "category" | "format"> & { rules: Rules };
export type Venue = Pick<Tables<"venues">, "id" | "name" | "address" | "fields_count"> & { availability: AvailabilityWindow[] };
export type Team = Pick<Tables<"teams">, "id" | "name" | "short_name" | "primary_color">;
export type Draft = League & {
  season: Season;
  competition: Competition;
  teams: Team[];
  teamList: string;
  timezone?: string;
  venues: Venue[];
  selected: string[];
  step: number;
  seed: number;
};

export const calendarRules = (modality: League["modality"], saved?: Json): Rules => ({
  match_duration_minutes: modality === "f7" ? DEFAULT_PLAY_MINUTES + 10 : 105,
  days_between_rounds: 7,
  blackout_dates: [],
  kickoff_slots: [],
  qualifiers: 0,
  group_count: 2,
  ...saved as Partial<Rules> | undefined,
});

export const leagueSettings = (saved?: Json): League["settings"] => ({
  ...DEFAULT_STANDINGS_CONFIG,
  result_approval: "required",
  yellow_cards_for_suspension: 5,
  play_minutes: DEFAULT_PLAY_MINUTES,
  ...saved as Partial<League["settings"]> | undefined,
});

export function newDraft(timezone: string): Draft {
  const date = new Date().toLocaleDateString("sv-SE", { timeZone: timezone });
  const end = new Date(Date.parse(date + "T00:00:00Z") + 120 * 86400000).toISOString().slice(0, 10);
  return {
    id: crypto.randomUUID(), name: "", modality: "f7", gender: "mixto", is_public: true,
    settings: leagueSettings(), season: { name: "", starts_on: date, ends_on: end },
    competition: { name: "", category: "", format: "round_robin", rules: calendarRules("f7") },
    teams: [], teamList: "", venues: [], selected: [], step: 0, seed: 1,
  };
}

export const newVenue = (): Venue => ({ id: crypto.randomUUID(), name: "", address: "", fields_count: 1, availability: [] });

export const teamColors = [
  ["Verde", "#176E46"], ["Azul", "#1559A7"], ["Rojo", "#A63331"], ["Morado", "#6B4294"],
  ["Naranja", "#EF7216"], ["Turquesa", "#167A90"], ["Amarillo", "#FACA15"], ["Negro", "#191C20"],
  ["Blanco", "#FFFFFF"], ["Rosa", "#D93486"],
] as const;
export function teamAbbreviation(name: string) {
  const words = name.toLocaleUpperCase("es-MX").match(/\p{L}+/gu) ?? [];
  return (words.length > 1 ? words.map((word) => word[0]).join("") : words[0] ?? "").slice(0, 5);
}
export function newTeam(name = "", index = 0): Team {
  return { id: crypto.randomUUID(), name, short_name: teamAbbreviation(name), primary_color: teamColors[index % teamColors.length]![1] };
}

export async function loadBuilder(orgId: string) {
  const userId = (await supabase.auth.getSession()).data.session?.user.id;
  if (!userId) throw new Error("Inicia sesión para gestionar tu liga.");
  const [permissions, membership, writable, org, limit, active, venues, windows, leagues, terms, months] = await Promise.all([
    supabase.rpc("my_permissions", { p_org: orgId }),
    supabase.from("memberships").select("role, permissions").eq("user_id", userId).eq("organization_id", orgId).is("league_id", null).is("team_id", null),
    supabase.rpc("can_edit_teams", { p_org: orgId }),
    supabase.from("organizations").select("id, slug, timezone").eq("id", orgId).single(),
    supabase.rpc("league_builder_team_limit", { p_org: orgId }),
    supabase.from("teams").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "active"),
    supabase.from("venues").select("*").eq("organization_id", orgId).order("name"),
    supabase.from("venue_availability").select("*").eq("organization_id", orgId).order("weekday").order("starts_at"),
    supabase.from("leagues").select("id,name,gender,modality,seasons(id)").eq("organization_id", orgId).eq("status", "active").limit(1),
    supabase.rpc("tournament_terms", { p_org: orgId }), supabase.rpc("tournament_months"),
  ]);
  if (active.error) throw new Error(active.error.message);
  const admin = must(membership).some((item) => item.role === "owner" || (item.role === "league_admin" && item.permissions?.includes("sports.manage")));
  if (!admin || !must(permissions).includes("sports.manage") || !must(writable)) {
    throw new Error("Necesitas permiso de Deporte y una suscripción que permita cambios.");
  }
  const windowList = must(windows);
  return {
    org: must(org), months: must(months),
    firstLeague: must(leagues)[0],
    license: must(terms).find((term) => term.requires_license),
    maxTeams: must(limit),
    activeTeams: active.count ?? 0,
    venues: must(venues).map((venue): Venue => ({ ...venue, availability: windowList.filter((window) => window.venue_id === venue.id) })),
  };
}

export type BuilderData = Awaited<ReturnType<typeof loadBuilder>>;
export type Calendar = { matches: (FieldFixture & { stage: string })[]; bracket?: BracketMatch[] };

/** Lo que se va a sustituir: una competición y, si aplica, solo una de sus categorías. */
export type Replacing = { competition: string; category?: string | null };

async function readBookings(orgId: string, first: string, last: string, replacing?: Replacing): Promise<ScheduleBooking[]> {
  const from = new Date(Date.parse(first + "T00:00:00Z") - 2 * 86400000).toISOString();
  const until = new Date(Date.parse(last + "T00:00:00Z") + 2 * 86400000).toISOString();
  const booked: ScheduleBooking[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("matches")
      .select("scheduled_at, duration_minutes, venue_id, field_number, home_team_id, away_team_id, competitions(seasons(leagues(modality)))")
      .eq("organization_id", orgId).neq("status", "cancelled").gte("scheduled_at", from).lt("scheduled_at", until);
    // Solo se liberan los partidos programados de la categoría que se reemplaza.
    if (replacing) query = query.or(replacing.category
      ? `competition_id.neq.${replacing.competition},category_id.is.null,category_id.neq.${replacing.category},status.neq.scheduled`
      : `competition_id.neq.${replacing.competition},category_id.not.is.null,status.neq.scheduled`);
    const rows = must(await query.order("scheduled_at").order("id").range(offset, offset + pageSize - 1));
    for (const row of rows) {
      if (!row.scheduled_at) continue;
      booked.push({
        scheduledAt: row.scheduled_at, durationMinutes: row.duration_minutes ?? (row.competitions?.seasons?.leagues?.modality === "f11" ? 105 : 60),
        venue: row.venue_id, fieldNumber: row.field_number, home: row.home_team_id, away: row.away_team_id,
      });
    }
    if (rows.length < pageSize) return booked;
  }
}

export async function generateCalendar({ teams, competition, season, venues, timezone, seed, orgId, replacing }: {
  teams: Team[]; competition: Competition; season: Season; venues: Venue[]; timezone: string; seed: number; orgId: string; replacing?: Replacing;
}): Promise<Calendar> {
  const ids = teams.map((team) => team.id);
  if (ids.length < 2) throw new Error("Agrega al menos dos equipos activos.");
  if (!season.starts_on || !season.ends_on) throw new Error("Primero indica las fechas de la temporada.");
  const { rules, format } = competition;
  const { fixtures, bracket } = competitionFixtures(ids, format, seed, rules.group_count);
  const stages = new Map(fixtures.map((match) => [`${match.round}:${match.home}:${match.away}`, match.stage]));
  const matches = assignSlots(fixtures, {
    firstDate: season.starts_on, lastDate: season.ends_on, timezone, venues,
    daysBetweenRounds: rules.days_between_rounds, durationMinutes: rules.match_duration_minutes,
    blackoutDates: rules.blackout_dates, kickoffTimes: rules.kickoff_slots,
    bookings: await readBookings(orgId, season.starts_on, season.ends_on, replacing),
  });
  return { matches: matches.map((match) => ({ ...match, stage: stages.get(`${match.round}:${match.home}:${match.away}`)! })), bracket };
}

export function schedulePayload(calendar: Calendar) {
  return calendar.matches.map((match) => ({
    round: match.round, stage: match.stage, home_team_id: match.home, away_team_id: match.away,
    scheduled_at: match.scheduledAt, venue_id: match.venue, field_number: match.fieldNumber,
  }));
}

export function validateTimezone(timezone: string) {
  try { new Intl.DateTimeFormat("es-MX", { timeZone: timezone }); }
  catch { throw new Error("Escribe una zona horaria IANA válida."); }
}

export function checkSaved(result: { error: Parameters<typeof friendlyError>[0] }) {
  if (result.error?.code === "23503") throw new Error("Algún registro relacionado cambió. Actualiza la página e inténtalo de nuevo.");
  if (result.error) throw new Error(friendlyError(result.error) ?? "No se pudieron guardar los cambios.");
}
