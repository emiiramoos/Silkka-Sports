import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { CalendarDays, IdCard, Trophy } from "lucide-react";
import { Alert, Button, Card } from "@silkka/ui";
import { BrandLoader } from "../components/BrandLoader.tsx";
import { clearTrial, rememberedTrial, rememberTrial, trialToken } from "../lib/account-flow.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { AuthForm } from "./Auth.tsx";

const CLOSED: Record<"used" | "cancelled" | "expired" | "invalid", [string, string]> = {
  used: ["Este link ya se usó", "Cada link sirve una sola vez. Si tú lo usaste, entra con esa misma cuenta. Si no, pide uno nuevo a Silkka."],
  cancelled: ["Este link se canceló", "Pide uno nuevo a Silkka."],
  expired: ["Este link venció", "Pide uno nuevo a Silkka."],
  invalid: ["Este link no es válido", "Revisa que lo hayas abierto completo o pide uno nuevo a Silkka."],
};

/** L8 · Lo que abre quien recibe un link de prueba. Verlo no lo gasta: se gasta al usarlo con una cuenta confirmada. */
export function TrialLink() {
  const { hash } = useLocation();
  const { session, loading } = useSession();
  const token = trialToken(hash) || rememberedTrial();
  if (loading) return <BrandLoader />;
  return <Details key={`${token}:${session?.user.id ?? "public"}`} token={token} />;
}

function Details({ token }: { token: string }) {
  const { session } = useSession();
  const nav = useNavigate();
  const state = useAsync(async () => must(await supabase.rpc("trial_link", { p_token: token })), [token]);
  const [mode, setMode] = useState<"login" | "registro" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; hint?: string }>();
  const link = state.data;
  const closed = Boolean(link && link.status in CLOSED);
  useEffect(() => { if (closed) clearTrial(); }, [closed]);

  async function use() {
    setBusy(true);
    setError(undefined);
    const result = await supabase.rpc("claim_trial_link", { p_token: token });
    if (result.error) {
      setBusy(false);
      if (result.error.hint?.startsWith("link_")) state.reload();
      return setError(result.error);
    }
    clearTrial();
    nav("/onboarding", { replace: true });
  }

  if (state.loading && !link) return <BrandLoader />;
  if (state.error || !link) return <div className="sk-container auth sk-stack"><h1 tabIndex={-1}>Prueba gratis</h1>
    <Alert tone="danger">No pudimos revisar tu link. Intenta de nuevo.</Alert><Button onClick={state.reload}>Reintentar</Button></div>;
  if (link.status !== "open" && link.status !== "mine") return <div className="sk-container auth"><Card titleAs="h1" title={CLOSED[link.status][0]}>
    <div className="sk-stack"><p>{CLOSED[link.status][1]}</p>
      <div className="account-links"><Link className="sk-btn sk-btn--primary" to={session ? "/inicio" : "/entrar"}>{session ? "Ir a mi cuenta" : "Entrar"}</Link>
        <Link className="sk-btn sk-btn--ghost" to="/contacto">Escríbenos</Link></div></div>
  </Card></div>;

  const start = (next: "login" | "registro") => { rememberTrial(token); setMode(next); };
  return <div className="sk-container auth sk-stack">
    <Card titleAs="h1" title={`Prueba Silkka gratis ${link.days} días`}>
      <div className="sk-stack">
        <ul className="trial-list">
          <li><Trophy size={18} aria-hidden /> Tu liga y un torneo de una categoría</li>
          {!!link.credentials && <li><IdCard size={18} aria-hidden /> {link.credentials} credenciales para jugadores</li>}
          <li><CalendarDays size={18} aria-hidden /> Los {link.days} días cuentan desde que activas tu liga</li>
        </ul>
        <p className="sk-help">Sin pagos ni tarjeta. Al terminar, tu información queda guardada en solo lectura.</p>
        {session ? <>
          <p>Este link sirve <strong>una sola vez</strong>. Quedará ligado a tu cuenta:<br /><strong style={{ overflowWrap: "anywhere" }}>{session.user.email}</strong></p>
          {error && <Alert tone="danger">{error.message} {error.hint === "invite_ready" && <Link to="/onboarding">Activar mi liga</Link>}</Alert>}
          <Button size="lg" disabled={busy} onClick={() => link.status === "mine" ? nav("/onboarding") : void use()}>
            {busy ? "Un momento…" : link.status === "mine" ? "Activar mi liga" : "Usar mi link"}</Button>
          {link.status !== "mine" && <Button variant="ghost" disabled={busy} onClick={async () => { rememberTrial(token); await supabase.auth.signOut({ scope: "local" }); }}>Usar otra cuenta</Button>}
        </> : !mode && <div className="account-links">
          <Button onClick={() => start("registro")}>Crear cuenta</Button>
          <Button variant="ghost" onClick={() => start("login")}>Ya tengo cuenta</Button>
        </div>}
      </div>
    </Card>
    {!session && mode && <AuthForm key={mode} initialMode={mode} invited organizer />}
  </div>;
}
