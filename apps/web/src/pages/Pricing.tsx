import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { licensePrice, money, readTiers } from "../lib/license-price.ts";
import { Alert, Disclosure, Skeleton } from "@silkka/ui";
import { PageLink } from "../components/PageLink.tsx";
import { usePlans } from "../lib/usePlans.ts";
import { supabase } from "../lib/supabase.ts";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { StageHeader } from "../components/site/Stage.tsx";
import "./home.css";
import "./stadium.css";

function CategoryCalculator({ price }: { price: ReturnType<typeof licensePrice> }) {
  const [value, setValue] = useState("1");
  const result = price.quote(value);
  const count = result?.count ?? 0;
  return <div className="license-calculator">
    <div className="license-calculator__row">
      <label htmlFor="category-count">¿Cuántas categorías tienes?</label>
      <div className="license-stepper">
        <button type="button" aria-label="Quitar una categoría" disabled={count <= 1}
          onClick={() => setValue(String(count - 1))}><Minus size={18} aria-hidden /></button>
        <input id="category-count" type="number" min="1" step="1" inputMode="numeric" required
          aria-describedby="category-examples" aria-invalid={!result} value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="button" aria-label="Agregar una categoría" disabled={!price.quote(String(count + 1))}
          onClick={() => setValue(String(count + 1))}><Plus size={18} aria-hidden /></button>
      </div>
    </div>
    <p id="category-examples">Infantil, Juvenil, Junior, Libre y Máster suman 5 categorías.</p>
    <div className="category-pitches" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => <i key={i} data-lit={i < count} />)}
      {count > 6 && <b>+{count - 6}</b>}
    </div>
    <output htmlFor="category-count" aria-live="polite" aria-atomic="true">
      {result ? <>{count} {count === 1 ? "categoría" : "categorías"} = <LedBoard value={`${result.total} MXN`} /></>
        : "Escribe un número entero positivo de categorías."}
    </output>
    {result && (result.percent > 0
      ? <p className="license-save" data-tier={result.percent}>Ahorras {result.saved} MXN · {result.percent}% en {result.extra === 1 ? "la categoría extra" : `las ${result.extra} categorías extra`}</p>
      : result.next && <p className="license-save license-save--hint">Con {result.next.missing} {result.next.missing === 1 ? "categoría más" : "categorías más"}, las extra llevan {result.next.percent}% de descuento</p>)}
  </div>;
}

type PublicProgram = { id: string; name: string; highlights: string[]; coming_soon: boolean; membership_price_cents: number | null };

/** Player Plus y Coach Pro se editan en el panel de superadmin; si la BD no responde, quedan los textos de siempre. */
function usePublicPrograms() {
  const [programs, setPrograms] = useState<Record<string, PublicProgram> | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const rows: PublicProgram[] = import.meta.env.VITE_PREVIEW === "1"
        ? await import("../preview/data.ts").then((d) => [d.playerPlus, d.coachPro])
        : (await supabase.from("benefit_programs").select("id, name, highlights, coming_soon, membership_price_cents")
          .in("id", ["player_plus", "coach_pro"])).data ?? [];
      if (alive) setPrograms(Object.fromEntries(rows.map((r) => [r.id, r])));
    })().catch(() => { if (alive) setPrograms({}); });
    return () => { alive = false; };
  }, []);
  return programs;
}

const FALLBACK = {
  player_plus: ["Para jugadores mayores de 18 años", "Plan semanal según tus partidos", "Métricas de temporada y descuento personal en la tienda"],
  coach_pro: ["Para entrenadores", "Preparación de sesiones de entrenamiento con ayuda de inteligencia artificial", "Cada categoría de Silkka Pro incluye un pase de regalo"],
};
const bullets = (program: PublicProgram | undefined, id: keyof typeof FALLBACK) =>
  (program?.highlights.length ? program.highlights : FALLBACK[id]).map((h) => <li key={h}>{h}</li>);

export function Offers({ plan, detailed = false }: { plan: ReturnType<typeof usePlans>["data"]; detailed?: boolean }) {
  const programs = usePublicPrograms();
  const plus = programs?.player_plus;
  const coach = programs?.coach_pro;
  // Si se apaga Coach Pro en el panel, la tarjeta desaparece. Sin respuesta de la BD se muestra como siempre.
  const showCoach = !programs || !Object.keys(programs).length || !!coach;
  const pro = plan?.find((p) => p.id === "silkka_pro");
  if (!plan) return <Skeleton lines={6} />;
  if (!pro) return <Alert>Precios no disponibles por el momento.</Alert>;
  const price = licensePrice(pro.category_price_cents, readTiers(pro.volume_discounts));
  return <div className="h-plans">
    <article aria-label="Plan Player Plus" className="h-plan">
      <h3>{plus?.name ?? "Player Plus"}</h3>
      <p className="h-plan__price">{plus?.coming_soon ? "Próximamente" : plus?.membership_price_cents != null
        ? <><b>{money(plus.membership_price_cents)}</b> MXN al mes</> : "Consulta la tarifa en Player Plus"}</p>
      <ul>{bullets(plus, "player_plus")}</ul>
      <PageLink className="h-btn h-btn--line" to="/player-plus">Conocer Player Plus</PageLink>
    </article>
    <article aria-label="Plan Silkka Pro" className="h-plan is-featured">
      <div className="pro-intro">
        <h3>{pro.name}</h3>
        <div className="license-price">
          <p className="h-plan__price"><b>{price.amount}</b> MXN por categoría</p>
          <p>{price.terms}</p>
          {price.tiers.length > 0 && <ul className="license-tiers" aria-label="Descuento por volumen">
            {price.tiers.map((t, i) => <li key={t.min_categories}><b>{t.percent}%</b> {price.tiers[i + 1]
              ? `de ${t.min_categories} a ${price.tiers[i + 1]!.min_categories - 1} categorías`
              : `desde ${t.min_categories} categorías`}</li>)}
          </ul>}
        </div>
      </div>
      {detailed && <CategoryCalculator price={price} />}
      <div className="license-benefits">
        <div><h4>Al activar tu panel</h4>
          <ul><li>Crear y personalizar tu liga</li><li>Armar torneos</li><li>Consultar la bandeja de torneos</li></ul>
        </div>
        <div><h4>Con la licencia de cada categoría</h4>
          <ul><li>Inscribir equipos</li><li>Partidos y actas</li><li>Rankings y portal público</li>
            <li>Credenciales digitales a {money(pro.credential_price_cents)} MXN cada una, por separado</li></ul>
        </div>
      </div>
      <div className="h-actions">
        <PageLink className="h-btn h-btn--volt" to={`/entrar?modo=registro&plan=${pro.id}`}>Arma tu torneo</PageLink>
        {!detailed && <PageLink className="h-link" to="/precios">Calcular el costo</PageLink>}
      </div>
    </article>
    {showCoach ? (
      <article aria-label="Plan Coach Pro" className="h-plan">
        <h3>{coach?.name ?? "Coach Pro"}</h3><p className="h-plan__price">{coach && !coach.coming_soon ? "Disponible" : "Próximamente"}</p>
        <ul>{bullets(coach, "coach_pro")}</ul>
        <PageLink className="h-btn h-btn--line" to="/codigo">Tengo un código</PageLink>
      </article>) : null}
  </div>;
}

const licenseQuestions = [
  ["¿Qué es una categoría?", "Es un grupo de equipos que compiten entre sí dentro del torneo. Infantil y Juvenil, por ejemplo, son dos categorías."],
  ["¿Cuándo se paga?", "Compra al menos una categoría para entrar al panel. Puedes comprar más al abrir otras categorías. El pago cubre esa categoría hasta el fin del torneo. Por ahora, los pagos son simulados y no generan cargos reales."],
  ["¿Puedo armar el torneo antes de pagar?", "Primero configura tu liga y compra una licencia. Al crear la categoría se asigna esa licencia hasta el final del torneo."],
] as const;

export function Prices() {
  const plans = usePlans();
  return <div className="night price-page">
    <StageHeader name="trofeo">
      <h1>Precios de Silkka Sports</h1>
      <p>Calcula el costo de tu torneo según el número de categorías.</p>
    </StageHeader>
    <div className="night-wrap">
      <h2 className="sk-visually-hidden">Planes disponibles</h2>
      {plans.error ? <Alert tone="danger">{plans.error}</Alert> : <Offers plan={plans.data} detailed />}
      <section className="license-faq night-section" aria-labelledby="license-questions">
        <div><h2 id="license-questions">Preguntas sobre licencias</h2>
          <PageLink className="h-link" to="/contacto">Hablar con Silkka</PageLink>
        </div>
        <div>
          {licenseQuestions.map(([question, answer]) => (
            <Disclosure key={question} openLabel={question} closeLabel={question}><p>{answer}</p></Disclosure>
          ))}
        </div>
      </section>
    </div>
  </div>;
}
