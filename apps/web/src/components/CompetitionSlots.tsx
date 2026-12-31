import { useState } from "react";
import { formatMXN } from "@silkka/shared";
import { inStoreApp } from "../lib/install.ts";
import { Alert, Button, Card } from "@silkka/ui";
import { payOrRun, useBillingInfo } from "../lib/billing.ts";
import { BillingNotice } from "./BillingNotice.tsx";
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

export function BuyExtraCompetition({ orgId, price, onBought }: { orgId: string; price: number; onBought: () => void }) {
  const billing = useBillingInfo();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function buy() {
    setBusy(true);
    setError(null);
    try {
      const params = { p_org: orgId };
      const result = preview ? { error: null } : await payOrRun("extra_competition", params,
        () => supabase.rpc("purchase_extra_competition", params));
      if (!result) return;
      if (result.error) return setError(friendlyError(result.error));
      setConfirming(false);
      onBought();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar la compra.");
    } finally { setBusy(false); }
  }
  if (inStoreApp()) return null;
  if (!confirming) return <Button variant="accent" onClick={() => setConfirming(true)}>Comprar torneo extra ({extraPrice(price)})</Button>;
  return <div className="sk-stack slot-confirm" role="group" aria-label="Confirmar compra de torneo extra">
    <p>Un torneo más por <strong>{extraPrice(price)} MXN</strong>. Es un pago único: se usa en el próximo torneo que crees y trae sus propias credenciales incluidas.</p>
    <BillingNotice billing={billing}><p className="sk-help">Pago de prueba: todavía no se cobra con tarjeta.</p></BillingNotice>
    {error && <Alert tone="danger">{error}</Alert>}
    <div className="sk-row">
      <Button variant="accent" disabled={busy || !billing.ready || billing.closed} onClick={() => void buy()}>{busy ? "Comprando…" : "Confirmar compra"}</Button>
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
      <div className="slot-line">
        <p>{max == null ? "Tu plan no tiene límite de torneos." : <>
          <strong>{used} de {max} {max === 1 ? "torneo" : "torneos"} en curso.</strong>
          {extra > 0 && ` Más ${extra} ${extra === 1 ? "extra" : "extras"}.`}
          <span className="sk-muted"> Cada uno trae {slots.credentials_per_competition} credenciales.</span>
        </>}</p>
        {full && ready === 0 && canBuy && writable && !bought
          && <BuyExtraCompetition orgId={orgId} price={slots.extra_price_cents} onBought={() => { setBought(true); onChanged(); }} />}
      </div>
      {bought && <Alert>Listo: tienes un torneo extra disponible. Se usará en el próximo torneo que crees.</Alert>}
      {!bought && ready > 0 && <Alert>Tienes {ready === 1 ? "un torneo extra disponible" : `${ready} torneos extra disponibles`}: se usa en el próximo torneo que crees.</Alert>}
      {full && ready === 0 && !(canBuy && writable) && <p className="sk-help">Llegaste al límite. Para abrir otro torneo, termina uno o pide al propietario que compre un torneo extra ({extraPrice(slots.extra_price_cents)}, IVA incluido).</p>}
    </div>
  </Card>;
}
