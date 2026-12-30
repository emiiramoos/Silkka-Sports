import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { clearInvitation, clearTrial, clearPlan, clearRegistration, rememberPlan, rememberedRegistration, registrationPath } from "../lib/account-flow.ts";
import { legalPages, rememberSignupConsent, ShortNoticeLink } from "./Legal.tsx";
import { Captcha, CAPTCHA_ERROR, captchaEnabled, type CaptchaHandle } from "../components/Captcha.tsx";

const passwordHelp = "Mínimo 10 caracteres, con letras y números.";
const invalidPassword = (password: string) => password.length < 10 || !/[a-z]/i.test(password) || !/[0-9]/.test(password);
const callbackUrl = (path: string) => new URL(path, window.location.origin).href;

// Solo el regreso de un pago propio se retoma después de entrar.
const PAYMENT_RETURN = /^\/pago\/(?:listo|cancelado)\?orden=[0-9a-f-]{36}$/i;

export function Auth() {
  const [params] = useSearchParams();
  const { state } = useLocation();
  return <div className="sk-container auth sk-stack">
    {state?.passwordReset && <p role="status">Contraseña actualizada. Entra con tu nueva contraseña.</p>}
    <AuthForm primary key={params.toString()} initialMode={params.get("modo") === "registro" ? "registro" : "login"} plan={params.get("plan") ?? ""} playerIntent={params.get("destino") === "player-plus"}
      payment={PAYMENT_RETURN.test(state?.payment ?? "") ? state.payment : undefined} />
  </div>;
}

export function AuthForm({ initialMode, primary = false, prefill = "", plan = "", invited = false, organizer = false, playerIntent = false, payment }: {
  initialMode: "login" | "registro"; primary?: boolean; prefill?: string; plan?: string; invited?: boolean; organizer?: boolean; playerIntent?: boolean; payment?: string;
}) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState(prefill);
  const [confirming, setConfirming] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const step = confirming ? "confirmar" : mode;
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current !== step) title.current?.focus();
    previous.current = step;
  }, [step]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const captchaRef = useRef<CaptchaHandle>(null);
  const waiting = captchaEnabled && !captcha;
  const captchaToken = captchaEnabled ? captcha : undefined;
  const nav = useNavigate();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (import.meta.env.VITE_PREVIEW === "1") return;
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    if (mode === "registro" && invalidPassword(password)) return setError(passwordHelp);
    if (waiting) return;
    if (!invited && (mode === "registro" || plan || playerIntent)) {
      clearInvitation();
      clearPlan();
      clearTrial();
      if (plan) rememberPlan(plan);
    }
    if (plan || playerIntent || invited) clearRegistration();
    if (mode === "registro") rememberSignupConsent(email, Boolean(plan || organizer));
    setBusy(true);
    setError(null);
    const result = mode === "login"
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } })
      : await supabase.auth.signUp({ email: email.trim(), password, options: {
        emailRedirectTo: callbackUrl("/inicio"), data: { display_name: String(f.get("name") ?? "").trim() }, captchaToken,
      } });
    captchaRef.current?.reset();
    setBusy(false);
    if (result.error) {
      if (result.error.code === "email_not_confirmed") return setConfirming(true);
      return setError(friendlyError(result.error));
    }
    if (!result.data.session) return setConfirming(true);
    const registration = rememberedRegistration();
    if (payment && mode === "login") nav(payment, { replace: true });
    else if (!invited && registration) nav(registrationPath(registration), { replace: true });
    else if (!invited) nav(playerIntent ? "/inicio?destino=player-plus" : "/inicio", { replace: true });
  }

  async function resend() {
    if (waiting) return;
    setBusy(true);
    setMessage("");
    const { error: failed } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: callbackUrl("/inicio"), captchaToken } });
    captchaRef.current?.reset();
    setBusy(false);
    setMessage(failed && /captcha/i.test(failed.message) ? CAPTCHA_ERROR : "Si tu cuenta requiere confirmación, recibirás otro correo. Sale uno por minuto como máximo.");
  }

  if (confirming) return <Card titleAs={primary ? "h1" : "h2"} titleRef={title} title="Revisa tu correo para confirmar tu cuenta">
    <div className="sk-stack">
      <p className="sk-row"><Mail size={20} aria-hidden="true" /> Abre el enlace del correo para continuar.</p>
      <p className="sk-help">Lo mandamos a <strong style={{ overflowWrap: "anywhere" }}>{email.trim()}</strong>. Puede tardar unos minutos; si no lo ves, revisa Spam.</p>
      <Captcha ref={captchaRef} action="auth" onToken={setCaptcha} onError={() => setMessage(CAPTCHA_ERROR)} />
      <Button onClick={() => void resend()} disabled={busy || waiting}>{waiting ? "Verificando…" : "Reenviar correo"}</Button>
      {message && <p role="status">{message}</p>}
      <Button variant="ghost" onClick={() => { setConfirming(false); setMode("login"); }}>Volver a iniciar sesión</Button>
    </div>
  </Card>;

  return <Card titleAs={primary ? "h1" : "h2"} titleRef={title} title={mode === "login" ? "Entrar a Silkka" : "Crea tu cuenta"}>
    <form className="sk-stack" onSubmit={submit}>
      {mode === "registro" && <p className="sk-help">Antes de ingresar tus datos, consulta el <ShortNoticeLink />.</p>}
      {mode === "registro" && <Field label="Nombre" htmlFor="name">
        <input id="name" name="name" className="sk-input" required maxLength={120} autoComplete="name" />
      </Field>}
      <Field label="Correo electrónico" htmlFor="email">
        <input id="email" type="email" className="sk-input" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Contraseña" htmlFor="password" help={mode === "registro" ? passwordHelp : undefined}>
        <input id="password" name="password" type="password" className="sk-input" required
          minLength={mode === "registro" ? 10 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} />
      </Field>
      {mode === "registro" && <div className="sk-stack">
        <label className="account-check"><input type="checkbox" required />
          <span>Acepto el <Link to={legalPages.privacy_notice.path} target="_blank">Aviso de privacidad</Link> y los <Link to={legalPages.terms_user.path} target="_blank">Términos de uso</Link></span>
        </label>
        {(plan || organizer) && <label className="account-check"><input type="checkbox" required />
          <span>Acepto los <Link to={legalPages.terms_organizer.path} target="_blank">Términos para organizadores</Link></span>
        </label>}
      </div>}
      {import.meta.env.VITE_PREVIEW === "1" && <Alert>Vista previa: aquí no se envía nada</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Captcha ref={captchaRef} action="auth" onToken={setCaptcha} onError={() => setError(CAPTCHA_ERROR)} />
      <Button type="submit" size="lg" block disabled={busy || waiting}>{busy ? "Procesando…" : waiting ? "Verificando…" : mode === "login" ? "Entrar" : "Crear cuenta"}</Button>
    </form>
    <div className="account-links">
      {mode === "login" && <Link to="/recuperar">¿Olvidaste tu contraseña?</Link>}
      <button className="link-btn" onClick={() => { setError(null); setMode(mode === "login" ? "registro" : "login"); }}>
        {mode === "login" ? "Crear cuenta" : "Ya tengo cuenta"}
      </button>
    </div>
  </Card>;
}

export function RecoverPassword() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState("");
  const captchaRef = useRef<CaptchaHandle>(null);
  const waiting = captchaEnabled && !captcha;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (waiting) return;
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true);
    setError(null);
    const { error: failed } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: callbackUrl("/restablecer"), captchaToken: captchaEnabled ? captcha : undefined,
    });
    captchaRef.current?.reset();
    setBusy(false);
    // Por privacidad no se revela si la cuenta existe; solo se avisa si falló la verificación anti-bots.
    if (failed && /captcha/i.test(failed.message)) return setError(CAPTCHA_ERROR);
    setSent(true);
  }
  return <div className="sk-container auth"><Card titleAs="h1" title="Recupera tu contraseña">
    {sent ? <p role="status">Si hay una cuenta con ese correo, recibirás un enlace para restablecer tu contraseña.</p>
      : <form className="sk-stack" onSubmit={submit}>
        <Field label="Correo electrónico" htmlFor="email"><input id="email" name="email" type="email" className="sk-input" required autoComplete="email" /></Field>
        {error && <Alert tone="danger">{error}</Alert>}
        <Captcha ref={captchaRef} action="auth" onToken={setCaptcha} onError={() => setError(CAPTCHA_ERROR)} />
        <Button size="lg" type="submit" disabled={busy || waiting}>{waiting ? "Verificando…" : "Enviar enlace"}</Button>
      </form>}
    <div className="account-links"><Link to="/entrar">Volver a entrar</Link></div>
  </Card></div>;
}

export function PasswordForm({ onSaved }: { onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Con una sesión de más de un día, el servidor pide un código por correo antes de aceptar el cambio.
  const [askCode, setAskCode] = useState(false);
  async function sendCode() {
    const { error } = await supabase.auth.reauthenticate();
    if (error) return setError(friendlyError(error));
    setAskCode(true);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const password = String(values.get("password"));
    const nonce = String(values.get("code") ?? "").trim();
    if (invalidPassword(password)) return setError(passwordHelp);
    setError(null);
    setBusy(true);
    const result = await supabase.auth.updateUser(nonce ? { password, nonce } : { password });
    if (result.error?.code === "reauthentication_needed") await sendCode();
    setBusy(false);
    if (result.error?.code === "reauthentication_needed") return;
    if (result.error) return setError(friendlyError(result.error));
    form.reset();
    setAskCode(false);
    onSaved();
  }
  return <form className="sk-stack" onSubmit={submit}>
    <Field label="Nueva contraseña" htmlFor="new-password" help={passwordHelp}>
      <input id="new-password" name="password" className="sk-input" type="password" minLength={10} required autoComplete="new-password" />
    </Field>
    {askCode && <Field label="Código de tu correo" htmlFor="password-code" help="Te lo acabamos de enviar para confirmar que eres tú.">
      <input id="password-code" name="code" className="sk-input" inputMode="numeric" autoComplete="one-time-code" required autoFocus />
    </Field>}
    {askCode && <Button type="button" variant="ghost" disabled={busy} onClick={() => void sendCode()}>Enviar otro código</Button>}
    {error && <Alert tone="danger">{error}</Alert>}
    <Button type="submit" size="lg" disabled={busy}>Guardar contraseña</Button>
  </form>;
}
