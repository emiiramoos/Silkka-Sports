import { createClient } from "@supabase/supabase-js";
import type { Database } from "@silkka/types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = import.meta.env.VITE_PREVIEW === "1" || Boolean(url && anonKey);

/**
 * Cliente con la llave PÚBLICA (anon). Toda la seguridad se aplica en la base de
 * datos con RLS. Nunca usar service_role en el frontend.
 */
export const supabase = import.meta.env.VITE_PREVIEW === "1" ? undefined as never : createClient<Database>(url ?? "http://127.0.0.1:54321", anonKey ?? "missing-anon-key", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Views<T extends keyof Database["public"]["Views"]> = Database["public"]["Views"][T]["Row"];

/** Traduce errores de Postgres/RLS a mensajes comprensibles. */
export function friendlyError(err: { code?: string; message?: string; hint?: string; reasons?: string[] } | null | undefined): string | null {
  if (!err) return null;
  if (err.hint === "subscription_not_writable") return "La prueba gratis terminó o la suscripción está suspendida: puedes consultar y exportar tu información, pero no hacer cambios.";
  if (err.hint === "plan_limit_competitions") return `${err.message} desde tu panel, o cambia de plan.`;
  if (err.hint?.startsWith("plan_limit")) return `${err.message}. Cambia de plan para ampliar el límite.`;
  if (err.hint?.startsWith("curp_") || err.hint?.startsWith("registration_") || err.hint === "guardian_consent_required") return err.message ?? "Revisa el CURP y el consentimiento.";
  if (err.hint === "email_not_confirmed") return "Confirma tu correo desde el enlace que te enviamos para continuar.";
  if (err.code === "email_address_invalid" || /Email address .* is invalid/i.test(err.message ?? ""))
    return "No pudimos enviar el correo de confirmación a esa dirección. Revisa que esté bien escrita o usa otra.";
  if (err.code === "over_email_send_rate_limit") return "Enviamos muchos correos en poco tiempo. Espera unos minutos e inténtalo de nuevo.";
  if (err.code === "captcha_failed" || /captcha/i.test(err.message ?? ""))
    return "No pudimos comprobar que eres una persona. Espera la verificación e intenta de nuevo.";
  if (err.code === "reauthentication_not_valid") return "Ese código no es correcto o ya venció. Pide otro.";
  if (err.code === "same_password") return "Esa ya es tu contraseña. Elige una distinta.";
  if (err.code === "weak_password" && err.reasons?.includes("pwned")) return "Esa contraseña ya se filtró en internet y es fácil de adivinar. Elige otra.";
  if (err.code === "weak_password") return "Usa al menos 10 caracteres, con letras y números.";
  if (err.code === "user_already_exists") return "Ya hay una cuenta con ese correo. Entra con tu contraseña.";
  if (err.hint === "verificacion_requerida") return "Por seguridad, confirma el cambio con el código que te enviamos por correo y vuelve a guardar.";
  if (err.code === "42501") return "No tienes permiso para realizar esta acción.";
  if (err.code === "23505") return "Ya existe un registro con esos datos.";
  if (err.message?.includes("Invalid login credentials")) return "Correo o contraseña incorrectos.";
  return err.message ?? "Ocurrió un error inesperado.";
}
