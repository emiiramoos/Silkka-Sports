import { useRef, useState, type FormEvent } from "react";
import { ShortNoticeLink } from "./Legal.tsx";
import { ArrowRight, Handshake, Headset, Mail } from "lucide-react";
import { Alert, Button, Field } from "@silkka/ui";
import { supabase } from "../lib/supabase.ts";
import { StageVideo, MotionControl, media } from "../components/site/Stage.tsx";
import "./landing.css";
import { EMAILS } from "../lib/contact.ts";
import { Captcha, CAPTCHA_ERROR, captchaEnabled, type CaptchaHandle } from "../components/Captcha.tsx";

const CONTACT_EMAILS = [
  ["Contacto general", EMAILS.contact, Mail],
  ["Ventas y planes", EMAILS.sales, Handshake],
  ["Soporte de la app", EMAILS.support, Headset],
] as const;

export const CONTACT_KINDS = {
  organizer: "Organizador de liga",
  player: "Jugador",
  support: "Soporte de la app",
  billing: "Pagos y facturación",
  privacy: "Privacidad y datos personales",
  complaint: "Queja",
  partnership: "Alianzas y patrocinios",
  other: "Otro",
} as const;

export function Contact() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [captcha, setCaptcha] = useState("");
  const captchaRef = useRef<CaptchaHandle>(null);
  const waiting = captchaEnabled && !captcha;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (import.meta.env.VITE_PREVIEW === "1") return;
    if (status === "sending" || waiting) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? "");
    setError("");
    setStatus("sending");
    const result = await supabase.rpc("submit_contact_message", {
      p_name: value("name"), p_email: value("email"), p_phone: value("phone"),
      p_kind: value("kind"), p_message: value("message"), p_website: value("website"),
      ...(captchaEnabled ? { p_captcha_token: captcha } : {}),
    });
    captchaRef.current?.reset();
    if (result.error || result.data === "captcha") {
      setError(!result.error ? CAPTCHA_ERROR
        : ["22023", "P0001"].includes(result.error.code) ? result.error.message : "No pudimos enviar tu mensaje. Intenta de nuevo.");
      setStatus("idle");
      return;
    }
    form.reset();
    setStatus("sent");
  }

  return <div className="night">
    <section className="night-stage contact-stage" data-enter>
      <StageVideo name="saque" />
      <div className="night-wrap contact-layout">
        <header className="stage-copy">
          <h1>Hablemos de fútbol</h1>
          <p>Cuéntanos qué necesitas para tu liga o tu equipo. Te respondemos por correo.</p>
        </header>
        <aside className="contact-direct">
          <h2>Escríbenos directo</h2>
          <dl>
            {CONTACT_EMAILS.map(([label, address, Icon]) => <div key={address}>
              <dt><Icon size={18} aria-hidden /> {label}</dt>
              <dd><a href={`mailto:${address}`}>{address}</a></dd>
            </div>)}
          </dl>
        </aside>
        <form className="contact-form sk-stack" onSubmit={(event) => void submit(event)}>
          <p className="sk-help">Consulta el <ShortNoticeLink />. No compartas datos de jugadores ni documentos personales.</p>
          <Field label="Nombre" htmlFor="contact-name"><input className="sk-input" id="contact-name" name="name" autoComplete="name" required maxLength={100} /></Field>
          <Field label="Correo" htmlFor="contact-email"><input className="sk-input" id="contact-email" name="email" type="email" autoComplete="email" required maxLength={254} /></Field>
          <Field label="Teléfono (opcional)" htmlFor="contact-phone"><input className="sk-input" id="contact-phone" name="phone" type="tel" autoComplete="tel" maxLength={32} /></Field>
          <Field label="Tipo de consulta" htmlFor="contact-kind"><select className="sk-select" id="contact-kind" name="kind" required defaultValue="">
            <option value="" disabled>Selecciona una opción</option>
            {Object.entries(CONTACT_KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field label="Mensaje" htmlFor="contact-message"><textarea className="sk-input" id="contact-message" name="message" required maxLength={3000} rows={5} /></Field>
          <div hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
          {import.meta.env.VITE_PREVIEW === "1" && <Alert>Vista previa: aquí no se envía nada</Alert>}
          <Captcha ref={captchaRef} action="contact" onToken={setCaptcha} onError={() => setError(CAPTCHA_ERROR)} />
          <Button type="submit" variant="accent" disabled={status === "sending" || waiting}>{status === "sending" ? "Enviando…" : waiting ? "Verificando…" : "Enviar mensaje"} <ArrowRight size={17} aria-hidden /></Button>
          {error && <Alert tone="danger">{error}</Alert>}
          {status === "sent" && <p className="contact-sent" role="status">
            <span aria-hidden="true"><img src={media("balon.webp")} alt=""
                onError={(event) => event.currentTarget.setAttribute("data-fallback", "")} /></span>
            Recibimos tu mensaje. Gracias por escribirnos.
          </p>}
        </form>
      </div>
      <MotionControl />
    </section>
  </div>;
}
