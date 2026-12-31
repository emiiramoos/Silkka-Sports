import { MyCoachCodes, RedeemCoachCode } from "../components/CoachPasses.tsx";
import { ArrowRight, Building2, ChevronRight, Flag, MailOpen, Trophy, UserRound } from "lucide-react";
import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { accountDestination, ROLE_LABELS, rolePath } from "@silkka/shared";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { rememberedRegistration, registrationPath, clearInvitation, invitationPath, invitationToken, rememberedInvitation, rememberedTrial, trialPath, rememberedPlan, rememberInvitation } from "../lib/account-flow.ts";
import { inStoreApp, openedAsApp, signedOutPath } from "../lib/install.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { openHelp } from "../help/open.ts";
import { ProfileAvatar } from "./AccountPages.tsx";
import { AuthForm, PasswordForm } from "./Auth.tsx";
import { EMAILS } from "../lib/contact.ts";
import { LegalGate, legalPages } from "./Legal.tsx";
import { BrandLoader } from "../components/BrandLoader.tsx";

function accountAppPath(path: string) {
  return path === "/player-plus" ? "/player-plus?app=1" : path;
}

export function AccountHome() {
  const { isPlatformAdmin, isReferee, memberships } = useSession();
  const [params] = useSearchParams();
  const token = import.meta.env.VITE_PREVIEW === "1" ? null : rememberedInvitation();
  const plan = import.meta.env.VITE_PREVIEW === "1" ? null : rememberedPlan();
  const trial = import.meta.env.VITE_PREVIEW === "1" ? null : rememberedTrial();
  const registration = import.meta.env.VITE_PREVIEW !== "1" && rememberedRegistration();
  if (registration) return <Navigate to={registrationPath(registration)} replace />;
  if (token) return <Navigate to={invitationPath(token)} replace />;
  if (trial) return <Navigate to={trialPath(trial)} replace />;
  if (plan) return <Navigate to={`/onboarding?plan=${encodeURIComponent(plan)}`} replace />;
  const destination = accountDestination(isPlatformAdmin, memberships, isReferee);
  if (destination.kind === "redirect") {
    if (params.get("espacios") !== "1") return <Navigate to={accountAppPath(destination.path)} replace />;
    const membership = memberships[0];
    const role = membership?.roles[0];
    const label = isPlatformAdmin ? "Superadmin" : role ? ROLE_LABELS[role] : "Árbitro";
    return <section className="sk-container section account-page">
      <h1>Inicio</h1>
      <div className="account-choices">
        <Link className="sk-card choice-tile" to={accountAppPath(destination.path)}>
          <span className="choice-tile__icon"><Building2 size={20} aria-hidden /></span>
          <strong>{membership?.organizationName ?? "Silkka Sports"}</strong>
          <span>{label}</span>
          <ArrowRight className="choice-tile__go" size={18} aria-hidden />
        </Link>
      </div>
    </section>;
  }
  if (destination.kind === "intent" && params.get("destino") === "player-plus") return <Navigate to="/player-plus?app=1" replace />;
  return <section className="sk-container section account-page">
    {destination.kind === "intent" ? <>
      <h1>¿Qué quieres hacer en Silkka?</h1>
      <div className="account-choices">
        <Link className="sk-card choice-tile" to="/onboarding"><span className="choice-tile__icon"><Trophy size={20} aria-hidden /></span><strong>Organizar una liga</strong><ArrowRight className="choice-tile__go" size={18} aria-hidden /></Link>
        <Link className="sk-card choice-tile" to="/invitacion"><span className="choice-tile__icon"><MailOpen size={20} aria-hidden /></span><strong>Me invitaron</strong><ArrowRight className="choice-tile__go" size={18} aria-hidden /></Link>
        <Link className="sk-card choice-tile" to="/player-plus?app=1"><span className="choice-tile__icon"><UserRound size={20} aria-hidden /></span><strong>Soy jugador</strong><ArrowRight className="choice-tile__go" size={18} aria-hidden /></Link>
      </div>
    </> : <>
      <h1>Elige dónde continuar</h1>
      <div className="account-choices">{destination.choices.map(({ organizationId, role, path }) =>
        <Link className="sk-card choice-tile" to={accountAppPath(path)} key={`${organizationId}:${role}`}>
          <span className="choice-tile__icon">{role === "referee" ? <Flag size={20} aria-hidden /> : role === "player" ? <UserRound size={20} aria-hidden /> : <Building2 size={20} aria-hidden />}</span>
          <strong>{memberships.find((m) => m.organizationId === organizationId)?.organizationName || "Silkka Sports"}</strong>
          <span>{ROLE_LABELS[role]}</span>
          <span className="sk-muted">Ir a {role === "referee" ? "Arbitraje" : role === "player" ? "Player Plus" : "Mi panel"}</span>
          <ArrowRight className="choice-tile__go" size={18} aria-hidden />
        </Link>)}</div>
    </>}
  </section>;
}

export function Invitation() {
  const { hash } = useLocation();
  const { session, loading } = useSession();
  const token = invitationToken(`/invitacion${hash}`);
  if (!token) return <PasteInvitation />;
  if (loading) return <BrandLoader />;
  return <InvitationDetails key={`${token}:${session?.user.id ?? "public"}`} token={token} />;
}

function PasteInvitation() {
  const [invalid, setInvalid] = useState(false);
  const nav = useNavigate();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = invitationToken(String(new FormData(e.currentTarget).get("link")));
    if (!token) return setInvalid(true);
    nav(invitationPath(token));
  }
  return <div className="sk-container auth"><Card titleAs="h1" title="Abre tu invitación">
    <form className="sk-stack" onSubmit={submit}>
      <Field label="Enlace de invitación" htmlFor="invite-link">
        <input id="invite-link" className="sk-input" name="link" required autoComplete="off" />
      </Field>
      {invalid && <Alert tone="danger">Revisa que hayas pegado el enlace completo.</Alert>}
      <Button type="submit" size="lg">Abrir invitación</Button>
    </form>
  </Card></div>;
}

function InvitationDetails({ token }: { token: string }) {
  const { session, refresh } = useSession();
  const nav = useNavigate();
  const details = useAsync(async () => must(await supabase.rpc("preview_invitation", { p_token: token })), [token]);
  const [mode, setMode] = useState<"login" | "registro" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const invite = details.data?.[0];

  async function accept() {
    setBusy(true);
    setError("");
    const result = await supabase.rpc("accept_invitation", { p_token: token });
    if (result.error || !result.data?.[0]) {
      setBusy(false);
      setError(result.error?.message ?? "La invitación ya no está disponible.");
      return;
    }
    const { role, organization_id } = result.data[0];
    clearInvitation();
    await refresh();
    nav(accountAppPath(rolePath(role, organization_id)), { replace: true });
  }

  if (details.loading) return <BrandLoader />;
  if (!invite) return <div className="sk-container auth">
    <h1>Invitación</h1>
    <Alert tone="danger">La invitación ya no está disponible.</Alert>
    <Link className="sk-btn" to="/inicio" onClick={clearInvitation}>Continuar sin invitación</Link>
  </div>;

  if (invite.guardian_required) return <div className="sk-container auth">
    <h1>Invitación</h1>
    <Alert tone="warning">Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente).</Alert>
  </div>;
  const content = <div className="sk-container auth sk-stack">
    <Card titleAs="h1" title={invite.organization_name}>
      <p>{ROLE_LABELS[invite.role]} · {invite.scope_name}</p>
      {session ? <div className="sk-stack">
        {invite.email_matches ? <Button size="lg" disabled={busy} onClick={() => void accept()}>Aceptar invitación</Button>
          : <>
            <Alert tone="warning">Tu correo no coincide. Entra con la cuenta confirmada que recibió la invitación.</Alert>
            <Button size="lg" onClick={async () => { await supabase.auth.signOut({ scope: "local" }); }}>Usar otra cuenta</Button>
          </>}
        {error && <Alert tone="danger">{error}</Alert>}
      </div> : !mode && <div className="account-links">
        <Button onClick={() => { rememberInvitation(token); setMode("registro"); }}>Crear cuenta</Button>
        <Button variant="ghost" onClick={() => { rememberInvitation(token); setMode("login"); }}>Ya tengo cuenta</Button>
      </div>}
    </Card>
    {!session && mode && <AuthForm initialMode={mode} prefill={invite.email ?? ""} invited organizer={invite.role === "owner"} />}
    {session && <Link className="sk-btn sk-btn--ghost" to="/inicio" onClick={clearInvitation}>Continuar sin invitación</Link>}
  </div>;
  return invite.email_matches ? <LegalGate organizer={invite.role === "owner"}>{content}</LegalGate> : content;
}

export function ResetPassword() {
  const { session, recovery, loading } = useSession();
  const nav = useNavigate();
  if (loading) return <p className="sk-container section" role="status">Verificando enlace…</p>;
  return <div className="sk-container auth"><Card titleAs="h1" title="Restablece tu contraseña">
    {session && recovery ? <PasswordForm onSaved={async () => {
      await supabase.auth.signOut({ scope: "local" });
      nav("/entrar", { replace: true, state: { passwordReset: true } });
    }} /> : <div className="sk-stack">
      <p>Abre el enlace del correo de recuperación para continuar.</p>
      <Link to="/recuperar">Solicitar otro enlace</Link>
    </div>}
  </Card></div>;
}

export function MyAccount() {
  const { session } = useSession();
  const id = session?.user.id;
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const profile = useAsync(async () => {
    const [row, contact] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", id ?? "").single(),
      supabase.from("profile_contacts").select("avatar_path").eq("user_id", id ?? "").maybeSingle(),
    ]);
    return { ...must(row), avatar_path: contact.data?.avatar_path ?? null };
  }, [id]);
  const name = profile.data?.display_name ?? "";
  const row = (to: string, label: string) => <Link className="settings-row" to={to}>
    <span className="settings-row__text">{label}</span><ChevronRight className="settings-row__chev" size={18} aria-hidden />
  </Link>;

  return <section className="sk-container section settings sk-stack">
    <h1>Mi cuenta</h1>
    {profile.error && <Alert tone="danger">No pudimos cargar tu nombre.</Alert>}

    <div className="settings-group settings-profile">
      <Link className="settings-row" to="/cuenta/perfil" aria-label={`Mi perfil: ${name || "Tu nombre"}`}>
        <ProfileAvatar className="settings-avatar" path={profile.data?.avatar_path} name={name || session?.user.email || ""} />
        <span className="settings-row__text"><strong>{name || "Tu nombre"}</strong><small>{session?.user.email}</small></span>
        <ChevronRight className="settings-row__chev" size={18} aria-hidden />
      </Link>
    </div>

    <div className="settings-group">
      <h2 className="settings-group__title">Cuenta</h2>
      {row("/cuenta/seguridad", "Contraseña y seguridad")}
      {row("/inicio?espacios=1", "Mis espacios")}
    </div>

    {!inStoreApp() && <div className="settings-group">
      <h2 className="settings-group__title">Coach Pro</h2>
      <details>
        <summary className="settings-row"><span className="settings-row__text">Mis códigos para regalar</span><ChevronRight className="settings-row__chev" size={18} aria-hidden /></summary>
        <div className="settings-panel"><MyCoachCodes /></div>
      </details>
      <details>
        <summary className="settings-row"><span className="settings-row__text">Tengo un código</span><ChevronRight className="settings-row__chev" size={18} aria-hidden /></summary>
        <div className="settings-panel"><RedeemCoachCode /></div>
      </details>
    </div>}

    <div className="settings-group">
      <h2 className="settings-group__title">Privacidad y datos</h2>
      {Object.values(legalPages).map(({ path, label }) => <Fragment key={path}>{row(path, label)}</Fragment>)}
      {row("/cuenta/documentos", "Documentos que aceptaste")}
      <a className="settings-row" href={`mailto:${EMAILS.privacy}`}>
        <span className="settings-row__text">Pedir mis datos o borrarlos</span><ChevronRight className="settings-row__chev" size={18} aria-hidden />
      </a>
      {row("/eliminar-cuenta", "Eliminar mi cuenta")}
    </div>

    <div className="settings-group">
      <h2 className="settings-group__title">Ayuda</h2>
      <button type="button" className="settings-row" aria-haspopup="dialog" onClick={openHelp}>
        <span className="settings-row__text">Ayuda y soporte</span><ChevronRight className="settings-row__chev" size={18} aria-hidden />
      </button>
      {!openedAsApp() && row("/instalar", "Instalar app")}
      {!inStoreApp() && row("/", "Sitio público de Silkka")}
    </div>

    <div className="settings-group">
      <button type="button" className="settings-row settings-row--danger" disabled={busy} onClick={() => { setBusy(true); void supabase.auth.signOut().then(() => { clearInvitation(); nav(signedOutPath()); }); }}>
        <span className="settings-row__text">Cerrar sesión</span>
      </button>
    </div>
    <p className="settings__foot">© Silkka Sports</p>
  </section>;
}
