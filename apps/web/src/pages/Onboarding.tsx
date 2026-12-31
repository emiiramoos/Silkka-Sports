import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router";
import { BadgeCheck, CalendarDays, Gift, MailCheck, Minus, Plus, Shirt, ShoppingBag, Sparkles, Trophy, Users } from "lucide-react";
import { Alert, BrandMark, Button, Field } from "@silkka/ui";
import { inStoreApp } from "../lib/install.ts";
import { payOrRun, useBillingInfo } from "../lib/billing.ts";
import { BillingNotice } from "../components/BillingNotice.tsx";
import { TrialNotice } from "../components/TrialNotice.tsx";
import { PaidOrdersBanner } from "../components/PaidOrdersBanner.tsx";
import { clearPlan } from "../lib/account-flow.ts";
import { licensePrice, readTiers } from "../lib/license-price.ts";
import { useSession } from "../lib/session.tsx";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { LeagueProfile, uploadLeagueLogo, type LeagueInfo } from "../components/LeagueProfile.tsx";
import { Welcome } from "./Welcome.tsx";
import "./stadium.css";
import "./onboarding.css";

type Progress = Partial<LeagueInfo & {
  org: string; organization: string; league: string; name: string; fullName: string;
  phone: string; modality: string; gender: string; step: number; quantity: number;
}>;
async function load(org?: string) {
  const [progress, plan, benefit] = await Promise.all([
    supabase.rpc("signup_progress", { p_org: org }).then(must),
    supabase.from("plans").select("category_price_cents,max_category_teams,max_categories_per_order,volume_discounts")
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

const titles = ["Activa tu licencia", "Datos del creador de la liga", "Tu liga", "Cómo se juega en tu liga",
  "¿Cuántas categorías tendrá tu torneo?", "Confirma tu compra"];
const closedTitles: Record<number, string> = { 0: "Activa tu liga", 4: "Tus categorías", 5: "Todo listo" };
const included = [
  [Trophy, "Tu liga y tu primer torneo"], [Users, "1 categoría con hasta 20 equipos"], [CalendarDays, "Panel completo: partidos, actas y rankings"],
  [Gift, "1 pase de regalo de Coach Pro"], [Shirt, "10% en uniformes y productos de la Tienda"],
] as const;

function Setup({ initial, requested }: { initial: Awaited<ReturnType<typeof load>>; requested?: string }) {
  const { progress: saved, plan, discount } = initial;
  const { session, memberships, refresh } = useSession();
  const nav = useNavigate();
  const billing = useBillingInfo();
  const { closed } = billing;
  const [step, setStep] = useState(saved.step ?? 0);
  // Tras pagar se muestra la bienvenida, también si se recarga antes de llenar el paso 1.
  const [intro, setIntro] = useState(saved.step === 1 && !saved.fullName);
  const [org, setOrg] = useState(saved.org ?? requested);
  const [league, setLeague] = useState(saved.league);
  const [fullName, setFullName] = useState<string>(saved.fullName ?? session?.user.user_metadata.display_name ?? "");
  const known = memberships.find((m) => m.organizationId === org)?.organizationName;
  const [organization, setOrganization] = useState(saved.organization ?? known ?? "");
  const [phone, setPhone] = useState(saved.phone ?? "");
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
  const trial = useAsync(async () => org && step === 5
    ? must(await supabase.from("subscriptions").select("free_until").eq("organization_id", org).single()).free_until : null, [org, step === 5]);
  const price = licensePrice(plan.category_price_cents, readTiers(plan.volume_discounts));
  // Con las compras cerradas no se piden categorías extra: las de la invitación ya están en la liga.
  const quote = price.quote(closed ? "1" : quantity, 1);
  const count = quote?.count ?? 0;
  const confirmed = Boolean(session?.user.email_confirmed_at);
  const logoPath = org && league ? `${org}/${league}/logo` : "";

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step, intro]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try { await task(); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar. Inténtalo de nuevo."); }
    finally { setBusy(false); }
  }

  const advance = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void run(async () => {
      if ((step === 0 || step === 5) && !billing.ready) return;
      if (step === 0) {
        const params = {
          p_organization: organization.trim(), p_total_cents: plan.category_price_cents, p_org: known ? org : undefined,
        };
        const id = await payOrRun("start_license", params, () => supabase.rpc("start_license", params).then(must));
        if (!id) return;
        const progress = must(await supabase.rpc("signup_progress", { p_org: id })) as Progress;
        setOrg(id);
        setLeague(progress.league);
        await refresh();
        setIntro(true);
        setStep(1);
        return;
      }
      if (step === 5) {
        if (!org || !quote) throw new Error("Revisa la cantidad de categorías.");
        const params = { p_org: org, p_quantity: quote.count, p_total_cents: quote.totalCents };
        const id = await payOrRun("finish_signup", params, () => supabase.rpc("finish_signup", params).then(must));
        if (!id) return;
        setStep(6);
        await refresh();
        return;
      }
      const digits = phone.replace(/[\s()-]/g, "");
      if (step === 1 && !/^\+?\d{8,15}$/.test(digits)) throw new Error("Revisa el teléfono. Usa de 8 a 15 dígitos.");
      if (step === 2 && file) {
        if (!logoPath) throw new Error("Recarga para recuperar los datos de la liga.");
        await uploadLeagueLogo(logoPath, file);
        setFile(undefined);
      }
      if (step === 3 && !info.days.length) throw new Error("Selecciona al menos un día de juego.");
      if (step === 4 && !quote) throw new Error("Elige cuántas categorías tendrá tu torneo.");
      must(await supabase.rpc("save_signup", { p_step: step, p_org: org,
        p_data: step === 1 ? { fullName, phone: digits }
          : step === 2 ? { name, city: info.city, country: info.country }
          : step === 3 ? { modality, gender, days: info.days, grounds: info.grounds, social: info.social }
          : { quantity: quote?.count },
      }));
      setStep(step + 1);
    });
  };

  // Fuera del contenedor del panel: cubre toda la pantalla hasta terminar el alta.
  if (intro) return createPortal(<Welcome onContinue={() => setIntro(false)} />, document.body);
  if (step === 6) return createPortal(<Welcome finish onContinue={() => nav(`/panel/${org}`, { replace: true })} />, document.body);
  const setCount = (n: number) => setQuantity(String(Math.min(plan.max_categories_per_order, Math.max(1, n))));
  return createPortal(<section className="signup" data-step={step}>
    <header><BrandMark /><Link to="/cuenta">Mi cuenta</Link></header>
    <form className="signup-form sk-stack" onSubmit={advance}>
      <PaidOrdersBanner />
      {step > 0 && <div className="signup-progress"><span>Paso {step} de 5</span>
        <div role="progressbar" aria-label="Avance del alta" aria-valuemin={0} aria-valuemax={5} aria-valuenow={step}>
          <i style={{ transform: `scaleX(${step / 5})` }} /></div></div>}
      <div className="signup-fields sk-stack" key={step}>
        <h1 tabIndex={-1} ref={title}>{closed ? closedTitles[step] ?? titles[step] : titles[step]}</h1>
        {step === 0 && <>
          <p className="signup-lead">Con tu primera licencia de Silkka Pro abres el panel. Después te damos la bienvenida y configuramos tu liga juntos.</p>
          {closed && !billing.invite && !billing.loading && <Alert tone="warning">Por ahora Silkka abre por invitación. Si te mandamos un link, ábrelo de nuevo con esta cuenta. Si te invitamos por correo, revisa que entraste con ese mismo. {!inStoreApp() && <> Si no, <Link to="/contacto">escríbenos</Link> y activamos tu liga.</>}</Alert>}
          <div className="license-ticket">
            <div className="license-ticket__head"><span>Silkka Pro</span><b>Licencia de categoría</b></div>
            <ul>{included.map(([Icon, text]) => <li key={text}><Icon aria-hidden />{text}</li>)}</ul>
            {billing.invite ? <div className="license-ticket__price"><b>{billing.invite.categories}</b><span>{billing.invite.categories === 1 ? "categoría incluida" : "categorías incluidas"}<br />
              {billing.invite.credentials ? `y ${billing.invite.credentials} credenciales, sin costo` : "en tu invitación, sin costo"}{billing.invite.trial_days ? <><br />Prueba gratis de {billing.invite.trial_days} días</> : null}</span></div>
              : !inStoreApp() && <div className="license-ticket__price"><b>{price.amount}</b><span>MXN · pago único<br />dura lo que dura tu torneo</span></div>}
          </div>
          <p className={`signup-mail${confirmed ? "" : " is-missing"}`}><MailCheck aria-hidden />
            {confirmed ? <span>Correo confirmado<b>{session?.user.email}</b></span> : "Confirma tu correo desde el enlace que te enviamos para continuar."}</p>
          <Field label="Nombre de la organización" htmlFor="org" help="Es quien contrata Silkka. La liga puede llamarse distinto.">
            <input className="sk-input" id="org" required readOnly={!!known} minLength={2} maxLength={120}
              value={organization} onChange={(e) => setOrganization(e.target.value)} /></Field>
          <BillingNotice billing={billing} free={closed}><Alert>Pago simulado. No se hará ningún cargo real.</Alert></BillingNotice>
        </>}
        {step === 1 && <>
          <Field label="Nombre completo" htmlFor="creator"><input className="sk-input" id="creator" autoComplete="name"
            minLength={2} maxLength={120} required value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          <Field label="Teléfono" htmlFor="phone" help="Solo para avisos de tu liga."><input className="sk-input" id="phone" type="tel" autoComplete="tel"
            maxLength={24} required value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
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
        {step === 4 && closed && <div className="cat-builder">
          <p className="cat-included"><BadgeCheck aria-hidden /><span><b>Tus categorías ya están incluidas</b>
            Vienen con tu invitación. Usas una por cada categoría que abras, como Infantil, Juvenil o Libre.</span></p>
          <p className="sk-help">Cada categoría admite hasta {plan.max_category_teams} equipos. Si necesitas más categorías, escríbenos desde Ayuda.</p>
        </div>}
        {step === 4 && !closed && <div className="cat-builder">
          <p className="cat-included"><BadgeCheck aria-hidden /><span><b>1 categoría ya incluida</b>
            Tu licencia pagada cubre tu liga, tu torneo y la primera categoría. Agrega las que te falten.</span></p>
          <p className="sk-help">Infantil, Juvenil, Junior, Libre y Máster son cinco categorías. Cada una admite hasta {plan.max_category_teams} equipos.</p>
          <div className="cat-stepper">
            <button type="button" aria-label="Quitar una categoría" disabled={count <= 1} onClick={() => setCount(count - 1)}><Minus aria-hidden /></button>
            <label htmlFor="quantity"><input id="quantity" type="number" inputMode="numeric" step={1} required min={1}
              max={plan.max_categories_per_order} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              <span>Categorías en tu torneo</span></label>
            <button type="button" aria-label="Agregar una categoría" disabled={count >= plan.max_categories_per_order} onClick={() => setCount(count + 1)}><Plus aria-hidden /></button>
          </div>
          <ol className="cat-stars" aria-hidden="true">{Array.from({ length: Math.min(count, 12) }, (_, i) =>
            <li key={i} data-paid={i === 0 || undefined}><svg viewBox="0 0 100 100"><path d="M50 0C54 19 81 46 100 50C81 54 54 81 50 100C46 81 19 54 0 50C19 46 46 19 50 0Z" /></svg></li>)}
            {count > 12 && <li className="cat-more">+{count - 12}</li>}</ol>
          <ul className="cat-tiers" aria-label="Descuento por volumen">
            <li data-active={!!quote && quote.percent === 0}><b>Precio normal</b><span>1 a {(price.tiers[0]?.min_categories ?? 2) - 1} categorías</span></li>
            {price.tiers.map((t, i) => <li key={t.min_categories} data-active={quote?.percent === t.percent}>
              <b>{t.percent}% OFF</b><span>{price.tiers[i + 1] ? `${t.min_categories} a ${price.tiers[i + 1]!.min_categories - 1}` : `${t.min_categories} o más`} categorías</span></li>)}
          </ul>
          {quote?.next && <p className="cat-next"><Sparkles aria-hidden />Agrega {quote.next.missing} {quote.next.missing === 1 ? "categoría" : "categorías"} y las extra llevan {quote.next.percent}% de descuento</p>}
          <div className="cat-total" data-discount={quote?.percent || undefined}>
            <span>Hoy pagas</span>
            <output htmlFor="quantity" aria-live="polite" key={quote?.totalCents}>{quote ? `${quote.total} MXN` : "Elige al menos una categoría."}</output>
            {quote && quote.extra > 0 && <small>{quote.extra} {quote.extra === 1 ? "categoría extra" : "categorías extra"} × {quote.unit} MXN{quote.percent ? ` (${quote.percent}% de descuento)` : ""}</small>}
            {quote && quote.extra === 0 && <small>Sin cargos extra. Puedes comprar más categorías después.</small>}
            {!!quote?.savedCents && <strong className="cat-saving">Ahorras {quote.saved} MXN</strong>}
          </div>
          <ul className="signup-perks">
            <li><Shirt aria-hidden />{discount}% de descuento en producción de uniformes.</li>
            <li><ShoppingBag aria-hidden />{discount}% de descuento en productos de la Tienda, como botes y mochilas.</li>
            <li><Gift aria-hidden />Un pase de regalo de Coach Pro por cada categoría. Próximamente.</li>
          </ul>
        </div>}
        {step === 5 && closed && <div className="receipt">
          <p className="receipt__league"><b>{name}</b> · {info.city}, {info.country}</p>
          <dl><div><dt>Liga, torneo y las categorías de tu invitación</dt><dd><BadgeCheck aria-hidden /> Incluidas</dd></div></dl>
          <p className="receipt__total"><span>Total de hoy</span><strong>$0 MXN</strong></p>
          <p className="sk-help">Cada licencia se usa al crear una categoría y dura hasta el final de ese torneo.</p>
          <TrialNotice until={trial.data} />
        </div>}
        {step === 5 && !closed && quote && <div className="receipt">
          <p className="receipt__league"><b>{name}</b> · {info.city}, {info.country}</p>
          <dl>
            <div><dt>Licencia inicial · liga, torneo y 1 categoría</dt><dd><BadgeCheck aria-hidden /> Pagada</dd></div>
            <div><dt>{quote.extra} {quote.extra === 1 ? "categoría extra" : "categorías extra"} × {quote.unit} MXN</dt><dd>{quote.total} MXN</dd></div>
            {!!quote.savedCents && <div className="receipt__save"><dt>Descuento por volumen · {quote.percent}%</dt><dd>−{quote.saved} MXN</dd></div>}
          </dl>
          <p className="receipt__total"><span>Total de hoy</span><strong>{quote.total} MXN</strong></p>
          <p className="sk-help">Tendrás {quote.count} {quote.count === 1 ? "licencia" : "licencias"} y {quote.count} {quote.count === 1 ? "pase" : "pases"} de Coach Pro. Cada licencia se usa al crear una categoría y dura hasta el final de ese torneo.</p>
          <BillingNotice billing={billing} free={!quote.extra}>
            {quote.extra > 0 && <Alert>Pago simulado. No se hará ningún cargo real.</Alert>}
          </BillingNotice>
        </div>}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="signup-actions">
        {step > 1 && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Atrás</Button>}
        <Button type="submit" disabled={busy || ((step === 0 || step === 5) && !billing.ready) || (step === 0 && (!confirmed || (closed && !billing.invite))) || (step >= 4 && !quote)}>{busy ? "Guardando…"
          : step === 0 && closed ? "Activar mi liga"
          : step === 0 ? `Pagar ${price.amount} MXN${billing.mode === "stripe_test" ? "" : " (simulado)"}`
          : step === 5 ? (quote?.extra ? `Pagar ${quote.total} MXN${billing.mode === "stripe_test" ? "" : " (simulado)"}` : "Terminar alta")
          : step === 4 ? "Revisar" : "Continuar"}</Button>
      </div>
      {step > 0 && <small>Guardamos cada paso al continuar.</small>}
    </form>
  </section>, document.body);
}
