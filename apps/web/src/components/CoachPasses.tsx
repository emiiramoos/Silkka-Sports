import "../pages/onboarding.css";
import { useState, type FormEvent } from "react";
import { Gift } from "lucide-react";
import { Alert, Button, Field } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";

// Agrupa los 12 dígitos de 4 en 4 para dictarlos o copiarlos sin errores.
export const formatCode = (code: string) => code.replace(/(\d{4})(?=\d)/g, "$1 ");

const answers: Record<string, string> = {
  saved: "Tu pase quedó guardado. Te avisamos cuando Coach Pro esté listo.",
  invalid: "Ese código no existe, ya se usó o fue anulado.",
  email: "Escribe el mismo correo confirmado con el que entraste a Silkka.",
  limited: "Hiciste demasiados intentos. Espera una hora y vuelve a probar.",
};

export function MyCoachCodes() {
  const { session } = useSession();
  const codes = useAsync(async () => must(await supabase.from("category_licenses")
    .select("id, code, purchased_at, redeemed_at, voided_at, category_id")
    .eq("purchased_by", session?.user.id ?? "").order("purchased_at")), [session?.user.id]);
  const [copied, setCopied] = useState("");
  if (codes.loading) return <p role="status">Cargando códigos…</p>;
  if (codes.error) return <Alert tone="danger">No pudimos cargar tus códigos.</Alert>;
  if (!codes.data?.length) return <p className="sk-muted">Cuando compres una categoría recibirás un pase de Coach Pro para regalar.</p>;
  return <ul className="coach-codes">{codes.data.map((item) => {
    const status = item.voided_at ? "Anulado" : item.redeemed_at ? "Canjeado" : "Disponible";
    return <li key={item.id} data-status={status}>
      <Gift size={18} aria-hidden />
      <code aria-label={`Código ${item.code.split("").join(" ")}`}>{formatCode(item.code)}</code>
      <span>{status}</span>
      {status === "Disponible" && navigator.clipboard && <Button variant="ghost" type="button"
        onClick={() => void navigator.clipboard.writeText(item.code).then(() => setCopied(item.id))}>
        {copied === item.id ? "Copiado" : "Copiar"}</Button>}
    </li>;
  })}</ul>;
}

export function RedeemCoachCode() {
  const { session } = useSession();
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(session?.user.email ?? "");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const digits = code.replace(/\D/g, "");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || digits.length !== 12) return;
    setBusy(true);
    setResult("");
    const { data, error } = await supabase.rpc("redeem_coach_pass", { p_code: digits, p_email: email.trim() });
    setBusy(false);
    setResult(error ? "error" : String(data));
    if (data === "saved") setCode("");
  }

  return <form className="sk-stack coach-redeem" onSubmit={submit}>
    <Field label="Código de 12 números" htmlFor="coach-code">
      <input id="coach-code" className="sk-input" inputMode="numeric" autoComplete="one-time-code" required
        placeholder="0000 0000 0000" value={formatCode(digits)} maxLength={14}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 12))} />
    </Field>
    <Field label="Tu correo" htmlFor="coach-email" help="El de tu cuenta de Silkka. Ahí te avisamos cuando Coach Pro esté listo.">
      <input id="coach-email" className="sk-input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
    </Field>
    {result && <Alert tone={result === "saved" ? undefined : "danger"}>{answers[result] ?? "No pudimos revisar el código. Inténtalo de nuevo."}</Alert>}
    <Button type="submit" disabled={busy || digits.length !== 12}>{busy ? "Revisando…" : "Canjear código"}</Button>
  </form>;
}

export function RedeemCodePage() {
  return <section className="sk-container section coach-page sk-stack">
    <h1>Tengo un código</h1>
    <p>Canjea el pase de Coach Pro que te regaló tu liga. Coach Pro llega pronto y tu lugar queda reservado.</p>
    <RedeemCoachCode />
  </section>;
}
