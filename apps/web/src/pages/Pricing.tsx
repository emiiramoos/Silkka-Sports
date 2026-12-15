import { useEffect, useState } from "react";
import { formatMXN } from "@silkka/shared";
import { Alert, Disclosure, Skeleton } from "@silkka/ui";
import { PageLink } from "../components/PageLink.tsx";
import { usePlans } from "../lib/usePlans.ts";
import { supabase } from "../lib/supabase.ts";
import "./landing.css";
import "./home.css";
import "./stadium.css";

const money = (cents: number) => formatMXN(cents).replace(/\.00$/, "");

function usePlayerPlusPrice() {
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const cents = import.meta.env.VITE_PREVIEW === "1" ? (await import("../preview/data.ts")).playerPlus.membership_price_cents
        : (await supabase.from("benefit_programs").select("membership_price_cents").eq("id", "player_plus").maybeSingle()).data?.membership_price_cents;
      if (alive && cents) setPrice(cents);
    })().catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return price;
}

export function Offers({ plan }: { plan: ReturnType<typeof usePlans>["data"] }) {
  const plus = usePlayerPlusPrice();
  const pro = plan?.find((p) => p.id === "silkka_pro");
  if (!plan) return <Skeleton lines={6} />;
  if (!pro) return <Alert>Precios no disponibles por el momento.</Alert>;
  return <div className="h-plans">
    <article aria-label="Plan Player Plus" className="h-plan">
      <h3>Player Plus</h3>
      <p className="h-plan__price">{plus ? <><b>{money(plus)}</b> MXN al mes</> : "Consulta la tarifa en Player Plus"}</p>
      <ul><li>Para jugadores mayores de 18 años</li><li>Plan semanal según tus partidos</li><li>Métricas de temporada y descuento personal en la tienda</li></ul>
      <PageLink className="h-btn h-btn--line" to="/player-plus">Conocer Player Plus</PageLink>
    </article>
    <article aria-label="Plan Silkka Pro" className="h-plan is-featured">
      <span className="h-plan__flag">Organizadores</span>
      <h3>Silkka Pro</h3>
      <p className="h-plan__price"><b>{money(pro.category_price_cents)}</b> MXN por categoría</p>
      <ul><li>Una liga personalizable y torneos ilimitados</li><li>Un pago por categoría para inscribir equipos durante el torneo</li>
        <li>Partidos, actas y rankings</li><li>Credenciales a {money(pro.credential_price_cents)} MXN cada una</li></ul>
      <PageLink className="h-btn h-btn--volt" to={`/entrar?modo=registro&plan=${pro.id}`}>Elegir Silkka Pro</PageLink>
    </article>
    <article aria-label="Plan Coach Pro" className="h-plan">
      <h3>Coach Pro</h3><p className="h-plan__price">Próximamente</p>
      <ul><li>Para entrenadores</li><li>Preparación de sesiones de entrenamiento con ayuda de inteligencia artificial</li></ul>
    </article>
  </div>;
}

export function Prices() {
  const plans = usePlans();
  return <div className="h h-sec h-sec--night price-page">
    <div className="wrap h-wrap sk-stack">
      <header className="h-head"><h1>Precios de Silkka Sports</h1>
        <p className="h-lead">Crear tu cuenta, personalizar tu liga y armar torneos no tiene costo. Activa una licencia por cada categoría que reciba equipos.</p></header>
      {plans.error ? <Alert tone="danger">{plans.error}</Alert> : <Offers plan={plans.data} />}
      <h2>Preguntas sobre licencias</h2>
      <Disclosure openLabel="¿Cuánto dura la licencia?"><p>Se paga una vez y cubre esa categoría hasta que termine el torneo. En otro torneo necesitas una nueva licencia.</p></Disclosure>
      <Disclosure openLabel="¿Cuándo se activa?"><p>Al confirmar el pago antes de inscribir al primer equipo. Los pagos están en modo simulado y no generan cargos reales.</p></Disclosure>
      <PageLink className="h-link" to="/contacto">Hablar con Silkka</PageLink>
    </div>
  </div>;
}
