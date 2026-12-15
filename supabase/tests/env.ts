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
