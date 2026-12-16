/**
 * Lee las credenciales del Supabase LOCAL vía `supabase status -o env`.
 * Nunca se versionan llaves; en CI se obtienen igual tras `supabase start`.
 */
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function loadEnv(): Record<string, string> {
  if (process.env.SUPABASE_API_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { API_URL: process.env.SUPABASE_API_URL, ANON_KEY: process.env.SUPABASE_ANON_KEY, SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY };
  }
  const out = execSync("npx supabase status -o env", { cwd: new URL("../..", import.meta.url).pathname, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return Object.fromEntries(
    out.split("\n").filter((l) => l.includes("=")).map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
  );
}

const env = loadEnv();
export const API_URL = env.API_URL as string;
export const ANON_KEY = env.ANON_KEY as string;
const SERVICE_ROLE_KEY = env.SERVICE_ROLE_KEY as string;
if (!API_URL.startsWith("http://127.0.0.1") && !API_URL.startsWith("http://localhost")) {
  throw new Error("Las pruebas de BD solo se ejecutan contra Supabase LOCAL");
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const anon = (): SupabaseClient => createClient(API_URL, ANON_KEY, opts);
/** Solo para preparar/inspeccionar escenarios. Nunca existe en el frontend. */
export const service = (): SupabaseClient => createClient(API_URL, SERVICE_ROLE_KEY, opts);

export const PASSWORD = "SilkkaDemo2026";
export async function signIn(email: string): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}

export const ORG = { valle: "liga-del-valle", cumbres: "academia-cumbres", alameda: "complejo-alameda" } as const;
export const email = (role: "owner" | "coordinador" | "entrenador" | "arbitro", org: string) => `${role}.${org}@demo.silkka.test`;

/** Prepara una cuenta confirmada ficticia para pruebas que empiezan después de Auth. */
export async function confirmedFixture(address: string, displayName = "Cuenta ficticia") {
  const { data, error } = await service().auth.admin.createUser({
    email: address, password: PASSWORD, email_confirm: true, user_metadata: { display_name: displayName },
  });
  if (error || !data.user) throw new Error(error?.message ?? "Falta la cuenta ficticia");
  return { id: data.user.id, client: await signIn(address) };
}

/** Inicia (y opcionalmente avanza) el reloj arbitral con horas en el pasado reciente. */
export async function playClock(client: SupabaseClient, match: string, phase: "first_half" | "halftime" | "second_half" | "finished" = "first_half") {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const rank = ["first_half", "halftime", "second_half", "finished"].indexOf(phase);
  const clock = {
    phase, half_minutes: 30, first_start: at(80), first_added: rank >= 1 ? 3 : null, first_end: rank >= 1 ? at(45) : null,
    second_start: rank >= 2 ? at(35) : null, second_added: rank >= 3 ? 5 : null, second_end: rank >= 3 ? at(1) : null,
  };
  // Un partido solo se inicia desde su hora programada: si la prueba usa uno futuro, se adelanta.
  const pending = await service().from("matches").update({ scheduled_at: at(90) }).eq("id", match).eq("status", "scheduled").or(`scheduled_at.is.null,scheduled_at.gt.${at(80)}`).select("id");
  if (pending.error) throw new Error(pending.error.message);
  const { data, error } = await client.rpc("referee_set_clock", { p_match: match, p_clock: clock });
  if (error) throw new Error(error.message);
  return data;
}

/** Contrato ficticio anterior a D-14. Los planes históricos no se venden por RPC. */
export async function legacyOrganization(client: SupabaseClient, args: { p_name: string; p_slug: string; p_plan_id: string }) {
  const result = await client.rpc("create_organization", { ...args, p_plan_id: "silkka_pro" });
  if (result.error) return result;
  const trial = args.p_plan_id === "organizador";
  const until = trial ? new Date(Date.now() + 30 * 86400000).toISOString() : null;
  const { error } = await service().from("subscriptions").update({
    plan_id: args.p_plan_id, status: trial ? "trialing" : "incomplete",
    trial_ends_at: until, current_period_start: trial ? new Date().toISOString() : null, current_period_end: until,
  }).eq("organization_id", result.data).select("id").single();
  if (error) throw error;
  return result;
}

/** Intervalo ficticio que admite jornadas pasadas y próximas. */
export const tournamentDates = {
  starts_on: new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10),
  ends_on: new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10),
};

/** D-14d. Equivale a haber comprado la primera categoría sin dejar licencias sin asignar. */
export async function activatePro(org: string) {
  const { error } = await service().from("subscriptions").update({ status: "active" }).eq("organization_id", org).select("organization_id").single();
  if (error) throw error;
  return org;
}

/**
 * D-16b. Primero se paga la licencia y después se agregan equipos y jugadores.
 * Para pruebas que no son del cobro: deja una categoría pagada (ficticia) en la organización
 * e inscribe ahí los equipos indicados. Reutiliza la primera categoría pagada si ya existe.
 */
export async function licenseTeams(org: string, teams: string[] = [], competition?: string, past = false, league?: string) {
  const dates = tournamentDates;
  const svc = service();
  // 4400: la licencia cuenta por liga. Se usa la liga de los equipos (o la indicada).
  if (!league && teams.length) league = (await svc.from("teams").select("league_id").eq("id", teams[0]).single()).data?.league_id as string;
  const seasons = new Map(((await svc.from("seasons").select("id, league_id").eq("organization_id", org)).data ?? []).map((s) => [s.id as string, s.league_id as string]));
  const comps = new Map(((await svc.from("competitions").select("id, season_id").eq("organization_id", org)).data ?? []).map((c) => [c.id as string, seasons.get(c.season_id as string)]));
  let query = svc.from("tournament_categories").select("id, competition_id").eq("organization_id", org).not("paid_at", "is", null);
  if (competition) query = query.eq("competition_id", competition);
  const paid = ((await query.order("created_at")).data ?? []) as { id: string; competition_id: string }[];
  let category = paid.find((k) => !league || comps.get(k.competition_id) === league) ?? null;
  if (!category) {
    let comp = competition;
    if (!comp) comp = [...comps.entries()].find(([, l]) => !league || l === league)?.[0];
    if (!comp) {
      league ??= (await svc.from("leagues").select("id").eq("organization_id", org).limit(1).maybeSingle()).data?.id as string | undefined
        ?? (await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia de licencia", slug: `licencia-${Date.now().toString(36)}` }).select("id").single()).data?.id as string;
      const season = (await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia de licencia",
        starts_on: dates.starts_on, ends_on: dates.ends_on }).select("id").single());
      if (season.error) throw season.error;
      const created = await svc.from("competitions").insert({ organization_id: org, season_id: season.data.id, name: "Torneo ficticio de licencia",
        starts_on: dates.starts_on, ends_on: dates.ends_on }).select("id").single();
      if (created.error) throw created.error;
      comp = created.data.id as string;
    }
    const inserted = await svc.from("tournament_categories").insert({ organization_id: org, competition_id: comp, name: "Licencia ficticia",
      price_cents: 0, paid_at: new Date().toISOString() }).select("id, competition_id").single();
    if (inserted.error) throw inserted.error;
    category = inserted.data as { id: string; competition_id: string };
    // past: el torneo ya terminó y no ocupa el cupo de torneos en curso del plan.
    if (past) {
      const done = await svc.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", category.competition_id);
      if (done.error) throw done.error;
    }
  }
  if (teams.length) {
    const { error } = await svc.from("tournament_category_teams").upsert(teams.map((team_id) => ({
      organization_id: org, competition_id: category!.competition_id, category_id: category!.id, team_id,
    })), { ignoreDuplicates: true });
    if (error) throw error;
  }
  return category;
}
