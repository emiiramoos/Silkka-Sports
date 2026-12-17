import { createContext, useCallback, useContext, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MailCheck } from "lucide-react";
import { Alert, Button, Field } from "@silkka/ui";
import { friendlyError, supabase } from "./supabase.ts";

/**
 * D-17d · Doble verificación del superadmin antes de un cambio que se ve en la página pública:
 * 1) «¿Estás seguro?» y 2) un código de 6 dígitos que llega por correo.
 * El paso 2 solo aparece cuando la BD lo exige (Resend configurado). La barrera real es la BD:
 * sin verificación vigente rechaza la escritura aunque alguien se brinque esta pantalla.
 */
type Confirm = (question?: string) => Promise<boolean>;

const fallback: Confirm = async (question) => !question || window.confirm(question);
const StepUpContext = createContext<Confirm>(fallback);

/** Devuelve `confirmar(pregunta?)`: resuelve true cuando ya se puede guardar. */
export const useStepUp = () => useContext(StepUpContext);

type Phase = "sending" | "ready" | "failed";
const REASONS: Record<string, string> = {
  expired: "El código venció o ya se usó. Pide uno nuevo.",
  locked: "Demasiados intentos. Pide un código nuevo.",
};

export function StepUpProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [phase, setPhase] = useState<Phase>("sending");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = useCallback((ok: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    if (dialog.current?.open) dialog.current.close();
    resolve?.(ok);
  }, []);

  const send = useCallback(async () => {
    setPhase((current) => (current === "ready" ? "ready" : "sending"));
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("admin_request_step_up");
    if (rpcError) {
      setError(friendlyError(rpcError));
      setPhase((current) => (current === "ready" ? "ready" : "failed"));
      return;
    }
    const result = data as { status: string; email?: string };
    if (result.status === "not_required") { finish(true); return; }
    if (result.status !== "sent") {
      setError("No pudimos enviar el código por correo. Intenta de nuevo en un momento.");
      setPhase("failed");
      return;
    }
    setSentTo(result.email ?? "tu correo");
    setPhase("ready");
  }, [finish]);

  const confirm = useCallback<Confirm>(async (question) => {
    if (question && !window.confirm(question)) return false;
    const { data, error: statusError } = await supabase.rpc("admin_step_up_status");
    // Si no se puede leer el estado, se intenta guardar y la BD decide.
    if (statusError) return true;
    const status = data as { required: boolean; verified_until: string | null };
    if (!status.required || (status.verified_until && Date.parse(status.verified_until) > Date.now() + 10_000)) return true;
    setCode("");
    setError(null);
    setPhase("sending");
    dialog.current?.showModal();
    const answer = new Promise<boolean>((resolve) => { resolver.current = resolve; });
    void send();
    return answer;
  }, [send]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc("admin_verify_step_up", { p_code: code });
    setBusy(false);
    if (rpcError) { setError(friendlyError(rpcError)); return; }
    const result = data as { ok: boolean; reason?: string; remaining?: number };
    if (result.ok) { finish(true); return; }
    setCode("");
    setError(result.reason === "wrong"
      ? `Código incorrecto. ${result.remaining === 1 ? "Te queda 1 intento." : `Te quedan ${result.remaining ?? 0} intentos.`}`
      : REASONS[result.reason ?? ""] ?? REASONS.expired!);
  }

  return (
    <StepUpContext.Provider value={confirm}>
      {children}
      <dialog ref={dialog} className="sk-dialog step-up" aria-labelledby="step-up-title" onClose={() => finish(false)}>
        <form className="sk-stack" onSubmit={(event) => void verify(event)}>
          <h2 id="step-up-title" className="step-up__title"><MailCheck size={20} aria-hidden /> Confirma que eres tú</h2>
          <p className="sk-help" aria-live="polite">
            {phase === "sending" ? "Enviando un código a tu correo…"
              : phase === "ready" ? `Te enviamos un código de 6 dígitos a ${sentTo}. Vence en 10 minutos.`
              : "No se envió el código."}
          </p>
          <Field label="Código de verificación" htmlFor="step-up-code">
            <input id="step-up-code" className="sk-input step-up__code" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required value={code} autoFocus
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="sk-row">
            <Button type="submit" variant="accent" disabled={busy || code.length !== 6 || phase === "sending"}>Verificar y guardar</Button>
            <Button type="button" variant="ghost" disabled={phase === "sending"} onClick={() => void send()}>Reenviar código</Button>
            <Button type="button" variant="ghost" onClick={() => finish(false)}>Cancelar</Button>
          </div>
        </form>
      </dialog>
    </StepUpContext.Provider>
  );
}
