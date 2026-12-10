import { useState } from "react";
import { formatMXN } from "@silkka/shared";
import { Alert, Button, Card, GradientMeter, meterStatusFor } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";

export interface CompetitionSlotsData {
  max_active: number | null;
  regular_active: number;
  extra_active: number;
  extras_available: number;
  extra_price_cents: number;
  credentials_per_competition: number;
}

const preview = import.meta.env.VITE_PREVIEW === "1";

export async function loadCompetitionSlots(orgId: string): Promise<CompetitionSlotsData | null> {
  if (preview) return (await import("../preview/data.ts")).competitionSlots;
  const { data, error } = await supabase.rpc("competition_slots", { p_org: orgId });
  if (error) return null;
  return data[0] ?? null;
}

export function extraPrice(cents: number) {
  return formatMXN(cents).replace(/\.00$/, "");
}

/** Torneo extra: pago único simulado hasta que se active Stripe. */
export function BuyExtraCompetition({ orgId, price, onBought }: { orgId: string; price: number; onBought: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function buy() {
    setBusy(true);
    setError(null);
    const { error } = preview ? { error: null } : await supabase.rpc("purchase_extra_competition", { p_org: orgId });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setConfirming(false);
    onBought();
  }
  if (!confirming) return <Button variant="accent" onClick={() => setConfirming(true)}>Comprar torneo extra ({extraPrice(price)})</Button>;
  return <div className="sk-stack slot-confirm" role="group" aria-label="Confirmar compra de torneo extra">
    <p>Un torneo más por <strong>{extraPrice(price)} MXN, IVA incluido</strong>. Es un pago único: se usa en el próximo torneo que crees y trae sus propias credenciales incluidas.</p>
    <p className="sk-help">Pago de prueba: todavía no se cobra con tarjeta.</p>
    {error && <Alert tone="danger">{error}</Alert>}
    <div className="sk-row">
      <Button variant="accent" disabled={busy} onClick={() => void buy()}>{busy ? "Comprando…" : "Confirmar compra"}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
    </div>
  </div>;
}

export function CompetitionSlots({ orgId, slots, canBuy, writable, onChanged }: {
  orgId: string; slots: CompetitionSlotsData; canBuy: boolean; writable: boolean; onChanged: () => void;
}) {
  const [bought, setBought] = useState(false);
  const { max_active: max, regular_active: used, extra_active: extra, extras_available: ready } = slots;
  const full = max != null && used >= max;
  return <Card title="Torneos de tu plan">
    <div className="sk-stack">
      {max == null ? <p>Tu plan no tiene límite de torneos.</p> : <>
        <GradientMeter label="Torneos en curso del plan" value={Math.min(used, max)} max={max} status={meterStatusFor(used, max)}
          text={`${used} de ${max} torneos en curso`} from="0" to={String(max)} />
        <p>
          {used} de {max} {max === 1 ? "torneo" : "torneos"} en curso.
          {extra > 0 && ` Además, ${extra} ${extra === 1 ? "torneo extra" : "torneos extra"} en curso.`}
          {" "}Cada torneo trae {slots.credentials_per_competition} credenciales incluidas.
        </p>
      </>}
      <p className="sk-help">Las ligas son ilimitadas. Al terminar un torneo se libera su lugar y queda guardado como registro.</p>
      {bought && <Alert>Listo: tienes un torneo extra disponible. Se usará en el próximo torneo que crees.</Alert>}
      {!bought && ready > 0 && <Alert>Tienes {ready === 1 ? "un torneo extra disponible" : `${ready} torneos extra disponibles`}: se usa en el próximo torneo que crees.</Alert>}
      {full && ready === 0 && (canBuy && writable
        ? <BuyExtraCompetition orgId={orgId} price={slots.extra_price_cents} onBought={() => { setBought(true); onChanged(); }} />
        : <p className="sk-help">Llegaste al límite. Para abrir otro torneo, termina uno o pide al propietario que compre un torneo extra ({extraPrice(slots.extra_price_cents)}, IVA incluido).</p>)}
    </div>
  </Card>;
}
