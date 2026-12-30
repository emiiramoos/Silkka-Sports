import { useRef, useState } from "react";
import { Link } from "react-router";
import { Alert, Button } from "@silkka/ui";
import { Captcha, CAPTCHA_ERROR, captchaEnabled, type CaptchaHandle } from "../components/Captcha.tsx";
import { EMAILS } from "../lib/contact.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";

/** L10 · Pedir que se elimine la cuenta. Google Play exige esta página pública y el acceso desde la app. */
export function DeleteAccount() {
  const { session } = useSession();
  const email = session?.user.email;
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const captcha = useRef<CaptchaHandle>(null);

  async function ask() {
    if (!email) return;
    setStatus("sending");
    setError("");
    const result = await supabase.rpc("submit_contact_message", {
      p_name: String(session.user.user_metadata?.display_name || email).slice(0, 100), p_email: email, p_kind: "privacy",
      p_message: `Solicitud para eliminar la cuenta.\nCuenta: ${session.user.id}\nEnviada desde la sesión iniciada de esa cuenta.`,
      ...(captchaEnabled ? { p_captcha_token: token } : {}),
    });
    captcha.current?.reset();
    if (!result.error && result.data === "ok") return setStatus("sent");
    setStatus("idle");
    setError(!result.error ? CAPTCHA_ERROR : ["22023", "P0001"].includes(result.error.code) ? result.error.message : "No pudimos enviar tu solicitud. Intenta de nuevo.");
  }

  if (status === "sent") return <div className="sk-container auth sk-stack">
    <h1 tabIndex={-1}>Recibimos tu solicitud</h1>
    <p>Te responderemos a <strong>{email}</strong> en un máximo de 20 días hábiles. Tu cuenta sigue activa hasta entonces.</p>
    <Link className="sk-btn sk-btn--primary" to="/cuenta">Volver a Mi cuenta</Link>
  </div>;

  return <div className="sk-container auth sk-stack">
    <h1 tabIndex={-1}>Eliminar mi cuenta</h1>
    <p>Aquí pides que borremos tu cuenta de Silkka Sports.</p>
    <h2>Qué se borra</h2>
    <p>Tu acceso, nombre, teléfono, foto de perfil y preferencias.</p>
    <h2>Qué se puede conservar</h2>
    <p>Los comprobantes y registros que pida la ley, por el tiempo que marque. Tu ficha de jugador, tus actas y tus estadísticas las administra tu liga: pídele a ella que las borre, o dinos cuál es y te ayudamos. Si administras una liga, antes de borrar te escribimos para acordar qué pasa con ella.</p>
    <p className="sk-help">Respondemos en un máximo de 20 días hábiles. Si procede, se borra dentro de los 15 días hábiles siguientes. Más detalles en el <Link to="/legal/privacidad">aviso de privacidad</Link>.</p>
    {email ? <>
      <p>Cuenta que se eliminará: <strong>{email}</strong></p>
      <label className="account-check"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} /> <span>Entiendo que no se puede deshacer</span></label>
      {captchaEnabled && <Captcha ref={captcha} action="contact" onToken={setToken} />}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button variant="danger" disabled={!sure || status === "sending" || (captchaEnabled && !token)} onClick={() => void ask()}>{status === "sending" ? "Enviando…" : "Pedir que eliminen mi cuenta"}</Button>
    </> : <>
      <Link className="sk-btn sk-btn--primary" to="/entrar">Entrar para pedirlo</Link>
      <p>¿No puedes entrar? Escribe desde el correo de tu cuenta a <a href={`mailto:${EMAILS.privacy}?subject=Eliminar%20mi%20cuenta`}>{EMAILS.privacy}</a>.</p>
    </>}
  </div>;
}
