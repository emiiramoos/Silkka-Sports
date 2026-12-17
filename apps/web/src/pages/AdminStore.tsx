import { useState, type FormEvent, type ReactNode } from "react";
import { Gift, Pencil, Plus } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Badge, Button, Card, Skeleton } from "@silkka/ui";
import { PUBLIC_CHANGE_WARNING, toCents, toPesos } from "./AdminPlans.tsx";
import { useStepUp } from "../lib/step-up.tsx";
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
      <h1 id="admin-store-title" className="admin-store-heading" style={{ margin: 0 }}><Gift aria-hidden /> Beneficios y tienda</h1>
      <p className="sk-muted" style={{ margin: 0 }}>Los cambios en programas, productos, categorías y convenios públicos se ven en la página en cuanto los guardas.</p>
      {state.loading && !data && <Skeleton />}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {data && (
        <>
          <Programs programs={data.programs} categories={data.categories} assignments={data.assignments} reload={state.reload} />

          <ListEditor title="Productos" addLabel="Agregar producto" rows={data.products} reload={state.reload}
            help="Precio público y costo en pesos. El costo directo es privado: solo sirve para cuidar el margen."
            name={(p) => p.name}
            meta={(p) => <>{formatMXN(p.public_price_cents)} por {p.unit} · {data.categories.find((c) => c.id === p.category_id)?.name ?? "Sin categoría"}
              {!p.is_active && <Badge tone="warning">Oculto</Badge>}</>}
            confirm={PUBLIC_CHANGE_WARNING}
            remove={(id) => supabase.from("store_products").delete().eq("id", id)}
            save={async (form, row) => {
              const product = {
                name: text(form, "name"), sku: text(form, "sku"), description: text(form, "description"),
                category_id: text(form, "category_id"), unit: text(form, "unit"),
                public_price_cents: toCents(form.get("public_price")), min_quantity: number(form, "min_quantity"),
                benefit_eligible: checked(form, "benefit_eligible"), requires_quote: checked(form, "requires_quote"),
                is_active: checked(form, "is_active"), sort_order: number(form, "sort_order"),
              };
              const saved = row
                ? await supabase.from("store_products").update(product).eq("id", row.id).select("id").single()
                : await supabase.from("store_products").insert(product).select("id").single();
              if (saved.error) return saved;
              const cost = optional(form, "direct_cost");
              return cost === null
                ? supabase.from("store_product_costs").delete().eq("product_id", saved.data.id)
                : supabase.from("store_product_costs").upsert({ product_id: saved.data.id, direct_cost_cents: toCents(cost) });
            }}
            form={(row) => <>
              <div className="admin-form-grid">
                <Input name="name" label="Nombre" value={row?.name} required />
                <Input name="sku" label="SKU" value={row?.sku} required />
                <Select name="category_id" label="Categoría" value={row?.category_id} options={options(data.categories, (c) => c.name)} />
                <Input name="unit" label="Unidad (pieza, juego, paquete…)" value={row?.unit} required />
                <Input name="public_price" label="Precio público (MXN)" type="number" min={0.01} step={0.01} value={toPesos(row?.public_price_cents)} required />
                <Input name="direct_cost" label="Costo directo (MXN, privado)" type="number" min={0} step={0.01}
                  value={toPesos(data.costs.find((c) => c.product_id === row?.id)?.direct_cost_cents)} />
                <Input name="min_quantity" label="Cantidad mínima" type="number" min={1} value={row?.min_quantity ?? 1} required />
                <Input name="sort_order" label="Orden en la tienda" type="number" value={row?.sort_order ?? 0} required />
              </div>
              <Area name="description" label="Descripción" value={row?.description} required />
              <Check name="benefit_eligible" label="Lleva el descuento de los programas" value={row?.benefit_eligible ?? true} />
              <Check name="requires_quote" label="Requiere cotización" value={row?.requires_quote} />
              <Check name="is_active" label="Visible en la tienda" value={row?.is_active ?? true} />
            </>} />

          <ListEditor title="Categorías de la tienda" addLabel="Agregar categoría" rows={data.categories} reload={state.reload}
            name={(c) => c.name}
            meta={(c) => <>{TIER_LABELS[c.tier_group] ?? c.tier_group}{!c.is_active && <Badge tone="warning">Oculta</Badge>}</>}
            confirm={PUBLIC_CHANGE_WARNING}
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
            }}
            form={(row) => <>
              <div className="admin-form-grid">
                <Input name="name" label="Nombre" value={row?.name} required />
                <Input name="slug" label="Identificador en la dirección web" value={row?.slug} required />
                <Select name="tier_group" label="Grupo" value={row?.tier_group} options={TIER_LABELS} />
                <Input name="min_quantity" label="Cantidad mínima" type="number" min={1} value={row?.min_quantity} />
                <Input name="sort_order" label="Orden" type="number" value={row?.sort_order ?? 0} required />
              </div>
              <Area name="description" label="Descripción" value={row?.description} required />
              <Area name="wholesale_terms" label="Mayoreo" value={row?.wholesale_terms} />
              <Area name="conditions" label="Condiciones" value={row?.conditions} />
              <Area name="exclusions" label="Exclusiones" value={row?.exclusions} />
              <Check name="requires_quote" label="Requiere cotización" value={row?.requires_quote} />
              <Check name="is_active" label="Visible en la tienda" value={row?.is_active ?? true} />
            </>} />

          <Card title="Margen mínimo">
            <p className="sk-help">Privado. Si una cotización queda por debajo, pasa a revisión comercial antes de confirmarse.</p>
            <SaveForm reload={state.reload} confirm="¿Estás seguro? El nuevo margen se aplicará a todas las cotizaciones." save={(form) => supabase.from("platform_settings").upsert({
              key: "store.min_gross_margin_pct", value: number(form, "margin"), updated_at: new Date().toISOString(),
            })}>
              <Input name="margin" label="Margen bruto mínimo (%)" type="number" min={0} max={100} step={0.01} value={data.margin} required />
            </SaveForm>
          </Card>

          <ListEditor title="Convenios con aliados" addLabel="Agregar convenio" rows={data.partners} reload={state.reload}
            name={(p) => p.partner_name}
            meta={(p) => <>{PARTNER_LABELS[p.kind] ?? p.kind} · {PARTNER_STATUSES[p.status as keyof typeof PARTNER_STATUSES] ?? p.status}
              {p.is_public && <Badge tone="success">Público</Badge>}</>}
            confirm={PUBLIC_CHANGE_WARNING}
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
            }}
            form={(row) => <>
              <div className="admin-form-grid">
                <Input name="partner_name" label="Nombre del aliado" value={row?.partner_name} required />
                <Select name="kind" label="Tipo" value={row?.kind} options={PARTNER_LABELS} />
                <Input name="discount_pct" label="Descuento (%)" type="number" min={0} max={100} step={0.01} value={row?.discount_pct} />
                <Select name="status" label="Estado" value={row?.status} options={PARTNER_STATUSES} />
                <Dates row={row} />
              </div>
              <Area name="benefit_text" label="Beneficio" value={row?.benefit_text} required />
              <Area name="internal_notes" label="Notas internas (privadas)" value={row?.internal_notes} />
              <Check name="is_public" label="Visible en la página" value={row?.is_public} />
            </>} />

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

type Program = Tables<"benefit_programs">;
type Category = Tables<"benefit_categories">;
const AUDIENCE: Record<string, string> = { organization: "Organizadores", player: "Jugadores", coach: "Entrenadores" };

/** Silkka Pro, Player Plus y Coach Pro. Pro y Elite quedan apagados solo para el historial. */
function Programs({ programs, categories, assignments, reload }: {
  programs: Program[]; categories: Category[]; assignments: Array<{ program_id: string; category_id: string }>; reload: () => void;
}) {
  const current = programs.filter((p) => p.is_active || p.coming_soon);
  const retired = programs.filter((p) => !p.is_active && !p.coming_soon);
  return (
    <ListEditor title="Programas" rows={current} reload={reload}
      help="Las viñetas de Player Plus y Coach Pro son las que se leen en la página de precios."
      name={(p) => p.name}
      meta={(p) => <>{AUDIENCE[p.audience] ?? p.audience}
        {p.audience !== "coach" && <> · {Number(p.discount_pct)}% en la tienda · {assignments.filter((a) => a.program_id === p.id).length} categorías</>}
        {p.coming_soon ? <Badge tone="info">Próximamente</Badge> : <Badge tone="success">Activo</Badge>}</>}
      confirm={PUBLIC_CHANGE_WARNING}
      save={async (form, row) => {
        const highlights = text(form, "highlights").split("\n").map((h) => h.trim()).filter(Boolean);
        const updated = await supabase.from("benefit_programs").update({
          name: text(form, "name"), summary: text(form, "summary"), highlights,
          discount_pct: row!.audience === "coach" ? 0 : number(form, "discount_pct"),
          membership_price_cents: row!.audience === "player" ? toCents(form.get("membership_price")) : null,
          coming_soon: checked(form, "coming_soon"), is_active: checked(form, "is_active"),
          valid_from: optional(form, "valid_from"), valid_until: optional(form, "valid_until"),
        }).eq("id", row!.id);
        if (updated.error || row!.audience === "coach") return updated;
        return supabase.rpc("admin_set_program_categories", { p_program: row!.id, p_categories: form.getAll("categories").map(String) });
      }}
      footer={retired.length > 0 && <p className="sk-help">Ya no se ofrecen: {retired.map((p) => p.name).join(", ")}. Se conservan apagados para el historial.</p>}
      form={(row) => row && <>
        <div className="admin-form-grid">
          <Input name="name" label="Nombre" value={row.name} required />
          {row.audience !== "coach" && <Input name="discount_pct" label="Descuento en la tienda (%)" type="number" min={0} max={60} step={0.01} value={row.discount_pct} required />}
          {row.audience === "player" && <Input name="membership_price" label="Precio al mes (MXN)" type="number" min={0.01} step={0.01} value={toPesos(row.membership_price_cents)} required />}
          <Dates row={row} />
        </div>
        <Area name="summary" label="Resumen" value={row.summary} required />
        {row.audience !== "organization" && (
          <label className="sk-field">Viñetas de la tarjeta pública
            <textarea className="sk-input" name="highlights" rows={4} defaultValue={row.highlights.join("\n")} />
            <span className="sk-help">Una por renglón, máximo 6.</span>
          </label>
        )}
        {row.audience !== "coach" && (
          <fieldset className="admin-checks">
            <legend>Categorías de la tienda con descuento</legend>
            {categories.map((c) => (
              <label key={c.id} className="sk-row"><input type="checkbox" name="categories" value={c.id}
                defaultChecked={assignments.some((a) => a.program_id === row.id && a.category_id === c.id)} />{c.name}</label>
            ))}
          </fieldset>
        )}
        <Check name="coming_soon" label="Próximamente (se anuncia pero todavía no se vende)" value={row.coming_soon} />
        <Check name="is_active" label="Activo" value={row.is_active} />
      </>} />
  );
}

type Mutation = PromiseLike<{ error: { code?: string; message: string } | null }>;

function SaveForm({ children, save, reload, label = "Guardar", confirm, onCancel }: {
  children: ReactNode; save: (form: FormData) => Mutation; reload: () => void; label?: string;
  confirm?: string | undefined; onCancel?: (() => void) | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ message: string; error: boolean }>();
  const confirmChange = useStepUp();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (confirm && !(await confirmChange(confirm))) return;
    setBusy(true);
    const { error } = await save(form);
    setStatus({ message: friendlyError(error) ?? "Cambios guardados.", error: !!error });
    setBusy(false);
    if (!error) reload();
  }
  return (
    <form className="sk-stack" onSubmit={(event) => void submit(event)}>
      {children}
      <div className="sk-row">
        <Button type="submit" variant="accent" disabled={busy}>{label}</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>}
      </div>
      {status && <Alert tone={status.error ? "danger" : undefined}>{status.message}</Alert>}
    </form>
  );
}

/** Lista con «Editar» en cada renglón. El formulario se abre debajo del renglón elegido. */
function ListEditor<Row extends { id: string }>({ title, help, rows, name, meta, form, save, remove, reload, addLabel, confirm, footer }: {
  title: string; help?: string; rows: Row[]; name: (r: Row) => string; meta?: (r: Row) => ReactNode;
  form: (row?: Row) => ReactNode; save: (form: FormData, row?: Row) => Mutation; remove?: (id: string) => Mutation;
  reload: () => void; addLabel?: string; confirm?: string; footer?: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmChange = useStepUp();
  async function deleteRow(id: string) {
    if (!remove || !(await confirmChange("¿Quieres eliminar este registro? Si ya tiene historial, mejor ocúltalo."))) return;
    setDeleting(true);
    const result = await remove(id);
    setDeleting(false);
    setError(friendlyError(result.error));
    if (!result.error) { setEditing(null); reload(); }
  }
  const done = () => { setEditing(null); reload(); };

  return (
    <Card title={title} className="admin-store-editor">
      {help && <p className="sk-help">{help}</p>}
      <ul className="admin-list">
        {rows.map((r) => (
          <li key={r.id}>
            <div className="admin-list__row">
              <div><strong>{name(r)}</strong>{meta && <span className="sk-help admin-list__meta">{meta(r)}</span>}</div>
              {editing !== r.id && <Button type="button" variant="secondary" aria-label={`Editar ${name(r)}`}
                onClick={() => { setEditing(r.id); setError(null); }}><Pencil size={16} aria-hidden /> Editar</Button>}
            </div>
            {editing === r.id && <div className="admin-list__form">
              <SaveForm key={r.id} save={(f) => save(f, r)} reload={done} confirm={confirm} onCancel={() => setEditing(null)}>{form(r)}</SaveForm>
              {remove && <Button type="button" variant="danger" onClick={() => void deleteRow(r.id)} disabled={deleting}>Eliminar</Button>}
            </div>}
          </li>
        ))}
      </ul>
      {!rows.length && <p className="sk-muted">Todavía no hay registros.</p>}
      {addLabel && (editing === "new"
        ? <div className="admin-list__form"><SaveForm key="new" save={(f) => save(f)} reload={done} confirm={confirm} onCancel={() => setEditing(null)}>{form()}</SaveForm></div>
        : <Button type="button" variant="secondary" onClick={() => { setEditing("new"); setError(null); }}><Plus size={16} aria-hidden /> {addLabel}</Button>)}
      {footer}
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
