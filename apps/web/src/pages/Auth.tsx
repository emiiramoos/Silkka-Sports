import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { useSession } from "../lib/session.tsx";

export function Auth() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"login" | "registro">(params.get("modo") === "registro" ? "registro" : "login");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const { refresh } = useSession();
  const plan = params.get("plan") ?? "organizador";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    setBusy(true);
    setError(null);
    const res =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { data: { display_name: String(f.get("name") ?? "").trim() } } });
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    await refresh();
    if (mode === "login" && params.get("destino") === "player-plus") {
      nav("/player-plus");
    } else {
      nav(mode === "registro" ? `/onboarding?plan=${plan}` : "/panel");
    }
  }

  return (
    <div className="sk-container auth">
      <Card title={mode === "login" ? "Entrar a Silkka" : "Crea tu cuenta"}>
        <form className="sk-stack" onSubmit={submit} noValidate={false}>
          {mode === "registro" && (
            <Field label="Nombre" htmlFor="name">
              <input id="name" name="name" className="sk-input" required maxLength={120} autoComplete="name" />
            </Field>
          )}
          <Field label="Correo electrónico" htmlFor="email">
            <input id="email" name="email" type="email" className="sk-input" required autoComplete="email" />
          </Field>
          <Field label="Contraseña" htmlFor="password" help={mode === "registro" ? "Mínimo 10 caracteres, con letras y números." : undefined}>
            <input id="password" name="password" type="password" className="sk-input" required minLength={mode === "registro" ? 10 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <Button type="submit" size="lg" block disabled={busy}>{busy ? "Procesando…" : mode === "login" ? "Entrar" : "Crear cuenta"}</Button>
        </form>
        <p className="sk-muted" style={{ marginTop: 16 }}>
          {mode === "login" ? "¿Aún no tienes cuenta? " : "¿Ya tienes cuenta? "}
          <button className="link-btn" onClick={() => setMode(mode === "login" ? "registro" : "login")}>
            {mode === "login" ? "Regístrate" : "Inicia sesión"}
          </button>
        </p>
      </Card>
    </div>
  );
}
