import { useState, type FormEvent, type ReactNode } from "react";
import { Gift } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Button, Card, Skeleton } from "@silkka/ui";
import { PARTNER_LABELS, TIER_LABELS } from "../lib/store-data.ts";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import "./store.css";

const QUOTE_STATUSES: Record<string, string> = {
  submitted: "Enviada", commercial_review: "Revisión comercial", quoted: "Cotizada",
  accepted: "Aceptada", rejected: "Rechazada", cancelled: "Cancelada",
};

const PARTNER_STATUSES = { negotiating: "En negociación", active: "Activo", ended: "Terminado" };
const text = (form: FormData, field: string) => String(form.get(field) ?? "").trim();
const optional = (form: FormData, field: string) => text(form, field) || null;
const number = (form: FormData, field: string) => Number(form.get(field));
const optionalNumber = (form: FormData, field: string) => optional(form, field) === null ? null : number(form, field);
const checked = (form: FormData, field: string) => form.has(field);

export function AdminStore({ organizations }: { organizations: ReadonlyMap<string, string> }) {
  const state = useAsync(async () => {
    const [programs, categories, assignments, products, costs, margin, partners, requests] = await Promise.all([
      supabase.from("benefit_programs").select("*").order("sort_order"),
      supabase.from("benefit_categories").select("*").order("sort_order"),
      supabase.from("benefit_program_categories").select("*"),
      supabase.from("store_products").select("*").order("sort_order"),
      supabase.from("store_product_costs").select("*"),
      supabase.from("platform_settings").select("value").eq("key", "store.min_gross_margin_pct").maybeSingle(),
      supabase.from("partner_agreements").select("*").order("partner_name"),
      supabase.from("admin_store_quote_requests").select("*").order("created_at", { ascending: false }),
    ]);
    if (margin.error) throw new Error(margin.error.message);
    return {
      programs: must(programs), categories: must(categories), assignments: must(assignments),
      products: must(products), costs: must(costs), margin: typeof margin.data?.value === "number" ? margin.data.value : null,
      partners: must(partners), requests: must(requests),
    };
  }, []);

  const data = state.data;
  return (
    <section className="store-theme admin-store sk-stack" aria-labelledby="admin-store-title">
      <h2 id="admin-store-title" className="admin-store-heading"><Gift aria-hidden /> Beneficios y tienda</h2>
      {state.loading && !data && <Skeleton />}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {data && (
        <>
          <div className="admin-store-grid">
            <Editor title="Programas" rows={data.programs} name={(p) => p.name} reload={state.reload}
              save={(form, row) => supabase.from("benefit_programs").update({
                discount_pct: number(form, "discount_pct"), valid_from: optional(form, "valid_from"),
                valid_until: optional(form, "valid_until"), is_active: checked(form, "is_active"),
              }).eq("id", row!.id)}>
              {(row) => row && <>
                <Input name="discount_pct" label="Descuento (%)" type="number" min={0} max={60} step={0.01} value={row.discount_pct} required />
                <Dates row={row} />
                <Check name="is_active" label="Activo" value={row.is_active} />
              </>}
            </Editor>

            <Editor title="Categorías" rows={data.categories} name={(c) => c.name} reload={state.reload}
              remove={(id) => supabase.from("benefit_categories").delete().eq("id", id)}
              save={(form, row) => {
                const category = {
                  slug: text(form, "slug"), name: text(form, "name"), description: text(form, "description"),
                  tier_group: text(form, "tier_group"), min_quantity: optionalNumber(form, "min_quantity"),
                  requires_quote: checked(form, "requires_quote"), wholesale_terms: optional(form, "wholesale_terms"),
                  conditions: optional(form, "conditions"), exclusions: optional(form, "exclusions"),
                  is_active: checked(form, "is_active"), sort_order: number(form, "sort_order"),
                };
                return row ? supabase.from("benefit_categories").update(category).eq("id", row.id) :
                  supabase.from("benefit_categories").insert(category);
              }}>
              {(row) => <>
                <Input name="name" label="Nombre" value={row?.name} required />
                <Input name="slug" label="Identificador" value={row?.slug} required />
                <Area name="description" label="Descripción" value={row?.description} required />
                <Select name="tier_group" label="Grupo" value={row?.tier_group} options={TIER_LABELS} />
                <Input name="min_quantity" label="Cantidad mínima" type="number" min={1} value={row?.min_quantity} />
                <Area name="wholesale_terms" label="Mayoreo" value={row?.wholesale_terms} />
                <Area name="conditions" label="Condiciones" value={row?.conditions} />
                <Area name="exclusions" label="Exclusiones" value={row?.exclusions} />
                <Input name="sort_order" label="Orden" type="number" value={row?.sort_order ?? 0} required />
                <Check name="requires_quote" label="Requiere cotización" value={row?.requires_quote} />
                <Check name="is_active" label="Activa" value={row?.is_active ?? true} />
              </>}
            </Editor>

            <Card title="Asignación de categorías">
              <SaveForm reload={state.reload} label="Actualizar asignación" save={(form) => {
                const assignment = { program_id: text(form, "program_id"), category_id: text(form, "category_id") };
                return text(form, "action") === "add"
                  ? supabase.from("benefit_program_categories").upsert(assignment, { ignoreDuplicates: true })
                  : supabase.from("benefit_program_categories").delete().match(assignment);
              }}>
                <Select name="program_id" label="Programa" options={options(data.programs, (p) => p.name)} />
                <Select name="category_id" label="Categoría" options={options(data.categories, (c) => c.name)} />
                <Select name="action" label="Acción" options={{ add: "Asignar categoría", remove: "Quitar categoría" }} />
              </SaveForm>
              <dl>
                {data.programs.map((p) => {
                  const categories = data.categories.filter((c) => data.assignments.some((a) => a.program_id === p.id && a.category_id === c.id));
                  return <div key={p.id}><dt><strong>{p.name}</strong></dt><dd>{categories.map((c) => c.name).join(", ") || "Sin categorías"}</dd></div>;
                })}
              </dl>
            </Card>

            <Editor title="Productos" rows={data.products} name={(p) => p.name} reload={state.reload}
              remove={(id) => supabase.from("store_products").delete().eq("id", id)}
              save={(form, row) => {
                const product = {
                  name: text(form, "name"), sku: text(form, "sku"), description: text(form, "description"),
                  category_id: text(form, "category_id"), unit: text(form, "unit"),
                  public_price_cents: number(form, "public_price_cents"), min_quantity: number(form, "min_quantity"),
                  benefit_eligible: checked(form, "benefit_eligible"), requires_quote: checked(form, "requires_quote"),
                  is_active: checked(form, "is_active"), sort_order: number(form, "sort_order"),
                };
                return row ? supabase.from("store_products").update(product).eq("id", row.id) :
                  supabase.from("store_products").insert(product);
              }}>
              {(row) => <>
                <Input name="name" label="Nombre" value={row?.name} required />
                <Input name="sku" label="SKU" value={row?.sku} required />
                <Area name="description" label="Descripción" value={row?.description} required />
                <Select name="category_id" label="Categoría" value={row?.category_id} options={options(data.categories, (c) => c.name)} />
                <Input name="unit" label="Unidad" value={row?.unit} required />
                <Input name="public_price_cents" label="Precio público (centavos MXN)" type="number" min={1}
                  max={Number.MAX_SAFE_INTEGER} value={row?.public_price_cents} required />
                <Input name="min_quantity" label="Cantidad mínima" type="number" min={1} value={row?.min_quantity ?? 1} required />
                <Input name="sort_order" label="Orden" type="number" value={row?.sort_order ?? 0} required />
                <Check name="benefit_eligible" label="Elegible para beneficios" value={row?.benefit_eligible ?? true} />
                <Check name="requires_quote" label="Requiere cotización" value={row?.requires_quote} />
                <Check name="is_active" label="Activo" value={row?.is_active ?? true} />
              </>}
            </Editor>

            <Editor title="Costos directos" rows={data.products} name={(p) => p.name} reload={state.reload}
              save={(form, row) => {
                const cost = optionalNumber(form, "direct_cost_cents");
                return cost === null ? supabase.from("store_product_costs").delete().eq("product_id", row!.id) :
                  supabase.from("store_product_costs").upsert({ product_id: row!.id, direct_cost_cents: cost });
              }}>
              {(row) => row && <Input name="direct_cost_cents" label="Costo directo (centavos MXN, opcional)"
                type="number" min={0} max={Number.MAX_SAFE_INTEGER} value={data.costs.find((c) => c.product_id === row.id)?.direct_cost_cents} />}
            </Editor>

            <Card title="Margen mínimo">
              <SaveForm reload={state.reload} save={(form) => supabase.from("platform_settings").upsert({
                key: "store.min_gross_margin_pct", value: number(form, "margin"), updated_at: new Date().toISOString(),
              })}>
                <Input name="margin" label="Margen bruto mínimo (%)" type="number" min={0} max={100} step={0.01} value={data.margin} required />
              </SaveForm>
            </Card>

            <Editor title="Convenios" rows={data.partners} name={(p) => p.partner_name} reload={state.reload}
              remove={(id) => supabase.from("partner_agreements").delete().eq("id", id)}
              save={(form, row) => {
                const partner = {
                  kind: text(form, "kind"), partner_name: text(form, "partner_name"), benefit_text: text(form, "benefit_text"),
                  discount_pct: optionalNumber(form, "discount_pct"), status: text(form, "status"),
                  is_public: checked(form, "is_public"), valid_from: optional(form, "valid_from"),
                  valid_until: optional(form, "valid_until"), internal_notes: optional(form, "internal_notes"),
                };
                return row ? supabase.from("partner_agreements").update(partner).eq("id", row.id) :
                  supabase.from("partner_agreements").insert(partner);
              }}>
              {(row) => <>
                <Input name="partner_name" label="Nombre del aliado" value={row?.partner_name} required />
                <Select name="kind" label="Tipo" value={row?.kind} options={PARTNER_LABELS} />
                <Area name="benefit_text" label="Beneficio" value={row?.benefit_text} required />
                <Input name="discount_pct" label="Descuento (%)" type="number" min={0} max={100} step={0.01} value={row?.discount_pct} />
                <Select name="status" label="Estado" value={row?.status} options={PARTNER_STATUSES} />
                <Dates row={row} />
                <Check name="is_public" label="Público" value={row?.is_public} />
                <Area name="internal_notes" label="Notas internas" value={row?.internal_notes} />
              </>}
            </Editor>
          </div>

          <Card title="Solicitudes de cotización">
            {!data.requests.length && <p className="sk-muted">Sin solicitudes de cotización.</p>}
            <ul className="plain-list">
              {data.requests.map((r) => (
                <li key={r.id} className="admin-store-request">
                  <h3>{data.products.find((p) => p.id === r.product_id)?.name ?? data.categories.find((c) => c.id === r.category_id)?.name}</h3>
                  <p>{r.organization_id && (organizations.get(r.organization_id) ?? r.organization_id)} · {r.quantity} unidades · {r.status && QUOTE_STATUSES[r.status]}</p>
                  {r.final_unit_price_cents !== null && <p>{formatMXN(r.final_unit_price_cents)} por unidad · {r.discount_pct}% de descuento</p>}
                  {r.notes && <p>{r.notes}</p>}
                  {r.margin_ok === false && <p>Por debajo del margen mínimo al solicitar.</p>}
                  {r.exception_reason && <p>Motivo de excepción: {r.exception_reason}</p>}
                  {r.id && r.status === "commercial_review" && (
                    <SaveForm reload={state.reload} label="Aprobar excepción" save={(form) => supabase.rpc("approve_quote_exception", {
                      p_request: r.id!, p_reason: text(form, "reason"),
                    })}>
                      <Area name="reason" label="Motivo de la excepción" required />
                    </SaveForm>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </section>
  );
}

type Mutation = PromiseLike<{ error: { code?: string; message: string } | null }>;

function SaveForm({ children, save, reload, label = "Guardar" }: {
  children: ReactNode; save: (form: FormData) => Mutation; reload: () => void; label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ message: string; error: boolean }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const { error } = await save(form);
    setStatus({ message: friendlyError(error) ?? "Cambios guardados.", error: !!error });
    setBusy(false);
    if (!error) reload();
  }
  return (
    <form className="sk-stack" onSubmit={(event) => void submit(event)}>
      {children}
      <Button type="submit" variant="accent" disabled={busy}>{label}</Button>
      {status && <Alert tone={status.error ? "danger" : undefined}>{status.message}</Alert>}
    </form>
  );
}

function Editor<Row extends { id: string }>({ title, rows, name, children, save, remove, reload }: {
  title: string; rows: Row[]; name: (r: Row) => string; children: (row?: Row) => ReactNode;
  save: (form: FormData, row?: Row) => Mutation; remove?: (id: string) => Mutation; reload: () => void;
}) {
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const row = rows.find((r) => r.id === selected);
  async function deleteRow(id: string) {
    if (!remove || !window.confirm("¿Quieres eliminar este registro?")) return;
    setDeleting(true);
    const result = await remove(id);
    setDeleting(false);
    setError(friendlyError(result.error));
    if (!result.error) {
      setSelected("");
      reload();
    }
  }

  return (
    <Card title={title} className="admin-store-editor">
      <label className="sk-field">
        Registro
        <select className="sk-select" value={row?.id ?? ""} onChange={(e) => { setSelected(e.target.value); setError(null); }}>
          <option value="">{remove ? "Nuevo registro" : "Selecciona un registro"}</option>
          {rows.map((r) => <option key={r.id} value={r.id}>{name(r)}</option>)}
        </select>
      </label>
      {(row || remove) && <SaveForm key={row?.id ?? "new"} save={(form) => save(form, row)} reload={reload}>{children(row)}</SaveForm>}
      {row && remove && <Button type="button" variant="danger" onClick={() => void deleteRow(row.id)} disabled={deleting}>Eliminar</Button>}
      {error && <Alert tone="danger">{error}</Alert>}
    </Card>
  );
}

function options<Row extends { id: string }>(rows: Row[], name: (r: Row) => string) {
  return Object.fromEntries(rows.map((r) => [r.id, name(r)]));
}

function Input({ name, label, value, type = "text", required, min, max, step }: {
  name: string; label: string; value?: string | number | null | undefined; type?: string;
  required?: boolean; min?: number; max?: number; step?: number;
}) {
  return <label className="sk-field">{label}<input className="sk-input" name={name} type={type}
    defaultValue={value ?? ""} required={required} min={min} max={max} step={step} /></label>;
}

function Area({ name, label, value, required }: {
  name: string; label: string; value?: string | null | undefined; required?: boolean;
}) {
  return <label className="sk-field">{label}<textarea className="sk-input" name={name} defaultValue={value ?? ""}
    rows={2} required={required} /></label>;
}

function Select({ name, label, value, options }: {
  name: string; label: string; value?: string | undefined; options: Record<string, string>;
}) {
  return <label className="sk-field">{label}
    <select className="sk-select" name={name} defaultValue={value} required>
      {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
}

function Check({ name, label, value }: { name: string; label: string; value?: boolean | undefined }) {
  return <label className="sk-row"><input name={name} type="checkbox" defaultChecked={value} />{label}</label>;
}

function Dates({ row }: { row?: Pick<Tables<"benefit_programs">, "valid_from" | "valid_until"> | undefined }) {
  return <>
    <Input name="valid_from" label="Vigencia desde" type="date" value={row?.valid_from} />
    <Input name="valid_until" label="Vigencia hasta" type="date" value={row?.valid_until} />
  </>;
}
