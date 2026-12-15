import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Gift, Shirt, ShoppingBag } from "lucide-react";
import { maskCurp, parseCurp } from "@silkka/shared";
import { Alert, BrandMark, Button, Field } from "@silkka/ui";
import { clearPlan } from "../lib/account-flow.ts";
import { licensePrice } from "../lib/license-price.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { LeagueProfile, uploadLeagueLogo, type LeagueInfo } from "../components/LeagueProfile.tsx";
import { Welcome } from "./Welcome.tsx";
import "./stadium.css";
import "./onboarding.css";

type Progress = Partial<LeagueInfo & {
  org: string; organization: string; league: string; name: string; fullName: string; mask: string;
  phone: string; modality: string; gender: string; step: number; quantity: number;
}>;
async function load(org?: string) {
  const [progress, plan, benefit] = await Promise.all([
    supabase.rpc("signup_progress", { p_org: org }).then(must),
    supabase.from("plans").select("category_price_cents,max_category_teams,max_categories_per_order")
      .eq("id", "silkka_pro").eq("is_active", true).single().then(must),
    supabase.from("benefit_programs").select("discount_pct").eq("plan_id", "silkka_pro").eq("is_active", true).single().then(must),
  ]);
  return { progress: progress as Progress, plan, discount: benefit.discount_pct };
}

export function Onboarding() {
  const { session } = useSession();
  const [params] = useSearchParams();
  const org = params.get("org") || undefined;
  const state = useAsync(() => load(org), [org, session?.user.id]);
  useEffect(clearPlan, []);
  if (state.error) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert>
    <Button onClick={state.reload}>Reintentar</Button></div>;
  if (state.loading || !state.data) return <p role="status" className="sk-container section">Preparando tu liga…</p>;
  return <Setup initial={state.data} requested={org} />;
}

const titles = ["", "Datos del creador de la liga", "Tu liga", "Cómo se juega en tu liga", "¿Cuántas categorías calculas tener?", "Confirma tu compra"];

function Setup({ initial, requested }: { initial: Awaited<ReturnType<typeof load>>; requested?: string }) {
  const { progress: saved, plan, discount } = initial;
  const { session, memberships, refresh } = useSession();
  const nav = useNavigate();
  const [step, setStep] = useState(saved.step ?? 0);
  const [org, setOrg] = useState(saved.org ?? requested);
  const [league, setLeague] = useState(saved.league);
  const [fullName, setFullName] = useState<string>(saved.fullName ?? session?.user.user_metadata.display_name ?? "");
  const [organization, setOrganization] = useState(saved.organization ?? memberships.find((m) => m.organizationId === org)?.organizationName ?? "");
  const [phone, setPhone] = useState(saved.phone ?? "");
  const [mask, setMask] = useState(saved.mask ?? "");
  const [name, setName] = useState(saved.name ?? "");
  const [info, setInfo] = useState<LeagueInfo>({ city: saved.city ?? "", country: saved.country ?? "México",
    days: saved.days ?? [], grounds: saved.grounds ?? "", social: saved.social ?? "" });
  const [file, setFile] = useState<File>();
  const [modality, setModality] = useState(saved.modality ?? "f7");
  const [gender, setGender] = useState(saved.gender ?? "mixto");
  const [quantity, setQuantity] = useState(String(saved.quantity ?? 1));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const price = licensePrice(plan.category_price_cents);
  const quote = price.quote(quantity);
  const logoPath = org && league ? `${org}/${league}/logo` : "";

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  async function advance(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (step === 5) {
        if (!org || !quote) throw new Error("Revisa la cantidad de categorías.");
        must(await supabase.rpc("buy_first_categories", {
          p_org: org, p_quantity: quote.count, p_total_cents: plan.category_price_cents * quote.count,
        }));
        setStep(6);
        await refresh();
        return;
      }
      const curp = String(new FormData(e.currentTarget).get("curp") ?? "");
      const digits = phone.replace(/[\s()-]/g, "");
      if (step === 1) {
        if (!/^\+?\d{8,15}$/.test(digits)) throw new Error("Revisa el teléfono. Usa de 8 a 15 dígitos.");
        if (curp || !mask) {
          const check = parseCurp(curp);
          if (!check.ok) throw new Error(check.reason);
        }
      }
      if (step === 2 && file) {
        if (!logoPath) throw new Error("Recarga para recuperar los datos de la liga.");
        await uploadLeagueLogo(logoPath, file);
        setFile(undefined);
      }
      if (step === 3 && !info.days.length) throw new Error("Selecciona al menos un día de juego.");
      const id = must(await supabase.rpc("save_signup", { p_step: step, p_org: org,
        p_data: step === 1 ? { organization, fullName, phone: digits, curp }
          : step === 2 ? { name, city: info.city, country: info.country }
          : step === 3 ? { modality, gender, days: info.days, grounds: info.grounds, social: info.social }
          : { quantity: quote?.count },
      }));
      if (step === 1) {
        setOrg(id);
        if (curp) setMask(maskCurp(curp));
        const progress = must(await supabase.rpc("signup_progress", { p_org: id })) as Progress;
        setLeague(progress.league);
      }
      setStep(step + 1);
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar. Inténtalo de nuevo."); }
    finally { setBusy(false); }
  }

  // Fuera del contenedor del panel: cubre toda la pantalla hasta terminar el alta.
  if (!step) return createPortal(<Welcome onContinue={() => setStep(1)} />, document.body);
  if (step === 6) return createPortal(<Welcome finish onContinue={() => nav(`/panel/${org}`, { replace: true })} />, document.body);
  return createPortal(<section className="signup">
    <header><BrandMark /><Link to="/cuenta">Mi cuenta</Link></header>
    <form className="signup-form sk-stack" onSubmit={advance}>
      <div className="signup-progress"><span>Paso {step} de 5</span>
        <div role="progressbar" aria-label="Avance del alta" aria-valuemin={0} aria-valuemax={5} aria-valuenow={step}>
          <i style={{ transform: `scaleX(${step / 5})` }} /></div></div>
      <div className="signup-fields sk-stack" key={step}>
        <h1 tabIndex={-1} ref={title}>{titles[step]}</h1>
        {step === 1 && <>
          <Field label="Nombre completo" htmlFor="creator"><input className="sk-input" id="creator" autoComplete="name"
            minLength={2} maxLength={120} required value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          <Field label="Teléfono" htmlFor="phone"><input className="sk-input" id="phone" type="tel" autoComplete="tel"
            maxLength={24} required value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="CURP" htmlFor="curp" help={mask ? `Guardada · ${mask}. Déjala vacía para conservarla.` : "Validamos la estructura, sin consultar a RENAPO."}>
            <input className="sk-input" id="curp" name="curp" type="password" autoComplete="off" required={!mask} maxLength={18} minLength={18} /></Field>
          <p className="sk-help">Conservamos una huella protegida y la CURP enmascarada. <Link to="/legal/privacidad" target="_blank" rel="noopener">Aviso de privacidad</Link></p>
          <Field label="Nombre de la organización" htmlFor="org" help="Es quien contrata Silkka. La liga puede llamarse distinto.">
            <input className="sk-input" id="org" required readOnly={!!org} minLength={2} maxLength={120}
              value={organization} onChange={(e) => setOrganization(e.target.value)} /></Field>
        </>}
        {step === 2 && <Field label="Nombre de la liga" htmlFor="league-name">
          <input className="sk-input" id="league-name" minLength={2} maxLength={120} required value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        {step === 3 && <div className="signup-pair">
          <Field label="Modalidad" htmlFor="mode"><select className="sk-select" id="mode" value={modality} onChange={(e) => setModality(e.target.value)}>
            <option value="f7">Fútbol 7</option><option value="f11">Fútbol 11</option><option value="rapido">Fútbol rápido</option></select></Field>
          <Field label="Rama" htmlFor="branch"><select className="sk-select" id="branch" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="varonil">Varonil</option><option value="femenil">Femenil</option><option value="mixto">Mixta</option></select></Field>
        </div>}
        {(step === 2 || step === 3) && <LeagueProfile value={info} change={(patch) => setInfo({ ...info, ...patch })}
          location={step === 2} details={step === 3} path={logoPath} onFile={setFile} />}
        {step === 4 && <>
          <p>Infantil, Juvenil, Junior, Libre y Máster son cinco categorías. Cada una admite hasta {plan.max_category_teams} equipos.</p>
          <Field label="Número de categorías" htmlFor="quantity" help={`${price.amount} MXN por categoría · pago único`}>
            <input className="sk-input" id="quantity" type="number" inputMode="numeric" step={1} required min={1}
              max={plan.max_categories_per_order} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <output className="signup-total" htmlFor="quantity" aria-live="polite">{quote ? `${quote.count} ${quote.count === 1 ? "categoría" : "categorías"} = ${quote.total} MXN` : "Elige al menos una categoría."}</output>
          <ul className="signup-perks">
            <li><Shirt aria-hidden />{discount}% de descuento en producción de uniformes.</li>
            <li><ShoppingBag aria-hidden />{discount}% de descuento en productos de la Tienda, como botes y mochilas.</li>
            <li><Gift aria-hidden />Un pase de regalo de Coach Pro por cada categoría comprada. Próximamente.</li>
          </ul>
        </>}
        {step === 5 && quote && <>
          <strong>{name} · {info.city}, {info.country}</strong>
          <p>{quote.count} × {price.amount} MXN por licencia</p>
          <strong className="signup-total">Total · {quote.total} MXN</strong>
          <p>Necesitas al menos una licencia para entrar al panel. Cada licencia se asigna al crear una categoría y dura hasta el final de ese torneo.</p>
          <Alert>Pago único simulado. No se hará ningún cargo real.</Alert>
        </>}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="signup-actions">
        {step > 1 && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Atrás</Button>}
        <Button type="submit" disabled={busy || (step >= 4 && !quote)}>{busy ? "Guardando…" : step === 5 ? "Simular compra" : step === 4 ? "Revisar compra" : "Continuar"}</Button>
      </div>
      <small>Guardamos cada paso al continuar.</small>
    </form>
  </section>, document.body);
}
