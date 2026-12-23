import { useState, type FormEvent, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Button, Card } from "@silkka/ui";
import { readTiers, type VolumeTier } from "../lib/license-price.ts";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { useStepUp } from "../lib/step-up.tsx";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Plan = Tables<"plans">;

/** Centavos a texto para un input en pesos, y de regreso. */
export const toPesos = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, "");
export const toCents = (pesos: FormDataEntryValue | null) => Math.round(Number(pesos) * 100);

export const PUBLIC_CHANGE_WARNING =
  "¿Estás seguro? Este cambio se verá en la página pública de Silkka Sports en cuanto lo guardes.";

/** Planes de Silkka. La BD valida cada campo y no deja ocultar un plan con clientes activos. */
export function AdminPlans({ mrrByPlan }: { mrrByPlan: Record<string, number> }) {
  const state = useAsync(async () => must(await supabase.from("plans").select("*").order("sort_order")), []);
  const plans = state.data ?? [];
  const selling = plans.filter((p) => p.is_active && p.is_public);
  const retired = plans.filter((p) => !(p.is_active && p.is_public));
  return <>
    <h1 style={{ margin: 0 }}>Planes</h1>
    <p className="sk-muted" style={{ margin: 0 }}>
      Lo que cambies aquí se ve en la página de precios y aplica a las compras nuevas. Las licencias que ya se pagaron no cambian.
    </p>
    {state.loading && !state.data && <BrandLoader />}
    {state.error && <Alert tone="danger">{state.error}</Alert>}
    {selling.map((p) => <PlanEditor key={p.id} plan={p} mrr={mrrByPlan[p.id] ?? 0} onSaved={state.reload} />)}
    {state.data && !selling.length && <Alert tone="warning">No hay ningún plan a la venta. La página de precios no mostrará Silkka Pro.</Alert>}
    {retired.length > 0 && (
      <Card title="Planes que ya no se venden">
        <p className="sk-help">Se conservan para el historial y no aparecen en la página.</p>
        <ul className="admin-list">
          {retired.map((p) => (
            <li key={p.id} className="admin-list__row">
              <div><strong>{p.name}</strong><span className="sk-help">{p.description}</span></div>
              <Badge>{p.is_active ? "Oculto" : "Retirado"}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    )}
  </>;
}

type TierDraft = { key: number; min: string; percent: string };

function PlanEditor({ plan, mrr, onSaved }: { plan: Plan; mrr: number; onSaved: () => void }) {
  const [tiers, setTiers] = useState<TierDraft[]>(() => readTiers(plan.volume_discounts)
    .map((t, i) => ({ key: i, min: String(t.min_categories), percent: String(t.percent) })));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ message: string; error: boolean }>();
  const confirmChange = useStepUp();

  function setTier(key: number, field: "min" | "percent", value: string) {
    setTiers((all) => all.map((t) => (t.key === key ? { ...t, [field]: value } : t)));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const volume: VolumeTier[] = tiers
      .map((t) => ({ min_categories: Number(t.min), percent: Number(t.percent) }))
      .sort((a, b) => a.min_categories - b.min_categories);
    if (volume.some((t, i) => i > 0 && t.min_categories === volume[i - 1]!.min_categories)) {
      setStatus({ message: "Dos escalones no pueden empezar en el mismo número de categorías.", error: true });
      return;
    }
    if (!(await confirmChange(PUBLIC_CHANGE_WARNING))) return;
    setBusy(true);
    const { error } = await supabase.from("plans").update({
      name: String(form.get("name")).trim(),
      description: String(form.get("description")).trim() || null,
      category_price_cents: toCents(form.get("category_price")),
      credential_price_cents: toCents(form.get("credential_price")),
      // El precio de mayoreo de credenciales sigue al normal mientras sean iguales.
      ...(plan.credential_bulk_price_cents === plan.credential_price_cents
        ? { credential_bulk_price_cents: toCents(form.get("credential_price")) } : {}),
      max_category_teams: Number(form.get("max_category_teams")),
      max_categories_per_order: Number(form.get("max_categories_per_order")),
      volume_discounts: volume,
      is_public: form.has("is_public"),
    }).eq("id", plan.id);
    setBusy(false);
    setStatus({ message: friendlyError(error) ?? "Guardado. Ya se ve en la página de precios.", error: !!error });
    if (!error) onSaved();
  }

  return (
    <Card title={plan.name} className="admin-plan">
      <p className="admin-plan__meta">
        <Badge tone="success">A la venta</Badge>
        <span>{formatMXN(plan.category_price_cents)} por categoría</span>
        <span>MRR {formatMXN(mrr)}</span>
      </p>
      <form className="sk-stack" onSubmit={(e) => void submit(e)} aria-label={`Editar ${plan.name}`}>
        <div className="admin-form-grid">
          <Field label="Nombre"><input className="sk-input" name="name" defaultValue={plan.name} required minLength={2} maxLength={60} /></Field>
          <Field label="Precio por categoría (MXN)">
            <input className="sk-input" name="category_price" type="number" min={10} step="0.01" inputMode="decimal" defaultValue={toPesos(plan.category_price_cents)} required />
          </Field>
          <Field label="Precio de cada credencial (MXN)">
            <input className="sk-input" name="credential_price" type="number" min={0.01} step="0.01" inputMode="decimal" defaultValue={toPesos(plan.credential_price_cents)} required />
          </Field>
          <Field label="Equipos por categoría">
            <input className="sk-input" name="max_category_teams" type="number" min={1} step={1} defaultValue={plan.max_category_teams} required />
          </Field>
          <Field label="Categorías por compra">
            <input className="sk-input" name="max_categories_per_order" type="number" min={1} step={1} defaultValue={plan.max_categories_per_order} required />
          </Field>
        </div>
        <Field label="Descripción"><textarea className="sk-input" name="description" rows={2} maxLength={300} defaultValue={plan.description ?? ""} /></Field>

        <fieldset className="admin-tiers">
          <legend>Descuento por volumen</legend>
          <p className="sk-help">La primera categoría se cobra completa. Las demás llevan el descuento del escalón que alcanza el total.</p>
          {tiers.map((t, i) => (
            <div key={t.key} className="admin-tiers__row">
              <label className="sk-field">Desde
                <input className="sk-input" type="number" min={2} max={1000} step={1} value={t.min} required
                  aria-label={`Escalón ${i + 1}: desde cuántas categorías`} onChange={(e) => setTier(t.key, "min", e.target.value)} />
              </label>
              <span>categorías</span>
              <label className="sk-field">
                <input className="sk-input" type="number" min={0} max={90} step={1} value={t.percent} required
                  aria-label={`Escalón ${i + 1}: porcentaje de descuento`} onChange={(e) => setTier(t.key, "percent", e.target.value)} />
              </label>
              <span>% menos</span>
              <Button type="button" variant="ghost" aria-label={`Quitar escalón ${i + 1}`}
                onClick={() => setTiers((all) => all.filter((x) => x.key !== t.key))}><Trash2 size={16} aria-hidden /></Button>
            </div>
          ))}
          {tiers.length < 6 && (
            <Button type="button" variant="secondary" onClick={() => setTiers((all) => [...all, {
              key: Math.max(0, ...all.map((x) => x.key)) + 1,
              min: String(Math.max(2, ...all.map((x) => Number(x.min) + 1))), percent: "5",
            }])}><Plus size={16} aria-hidden /> Agregar escalón</Button>
          )}
        </fieldset>

        <label className="sk-row"><input name="is_public" type="checkbox" defaultChecked={plan.is_public} /> Visible en la página de precios</label>
        <Button type="submit" variant="accent" disabled={busy}>Guardar cambios</Button>
        {status && <Alert tone={status.error ? "danger" : undefined}>{status.message}</Alert>}
      </form>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="sk-field">{label}{children}</label>;
}
