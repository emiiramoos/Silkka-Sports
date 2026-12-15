import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { formatMXN } from "@silkka/shared";
import { Alert, Button, Card, Field } from "@silkka/ui";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { clearPlan } from "../lib/account-flow.ts";
import { useSession } from "../lib/session.tsx";
import { must, useAsync } from "../lib/useAsync.ts";

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

/**
 * Onboarding de autoservicio: crear organización con licencia por categoría.
 * El cobro real (Stripe Billing) NO está activo: modo simulado hasta aprobación.
 */
export function Onboarding() {

  useEffect(clearPlan, []);
  const [name, setName] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const { refresh } = useSession();
  const plans = useAsync(async () => must(await supabase.from("plans").select("id, name, category_price_cents").eq("is_public", true).eq("is_active", true).order("sort_order")), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const plan = plans.data?.[0]?.id;
    if (!plan) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc("create_organization", { p_name: name, p_slug: slugify(name), p_plan_id: plan });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    nav(`/panel/${data}`);
  }

  return (
    <div className="sk-container auth">
      <Card title="Crea tu organización">
        <form className="sk-stack" onSubmit={submit}>
          <Field label="Nombre de la organización" htmlFor="org" help={name ? `Tu portal: /l/${slugify(name)}` : "Ej. Liga Municipal Las Palmas"}>
            <input id="org" className="sk-input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} />
          </Field>
          <fieldset className="sk-stack plan-picker">
            <legend className="sk-label">Plan</legend>
            {plans.data?.map((p) => (
              <label key={p.id} className="sk-card plan-option">
                <input type="radio" name="plan" value={p.id} checked readOnly />
                <span><strong>{p.name}</strong> · {formatMXN(p.category_price_cents)} MXN por categoría y torneo</span>
              </label>
            ))}
          </fieldset>
          <Alert tone="warning">La cuenta, la liga y los torneos no tienen costo. El pago de cada categoría se simula al inscribir equipos.</Alert>
          {error && <Alert tone="danger">{error}</Alert>}
          {plans.error && <Alert tone="danger">{plans.error}</Alert>}
          <Button type="submit" size="lg" block disabled={busy || !plans.data?.length || name.trim().length < 2}>{busy ? "Creando…" : "Crear organización"}</Button>
        </form>
      </Card>
    </div>
  );
}
