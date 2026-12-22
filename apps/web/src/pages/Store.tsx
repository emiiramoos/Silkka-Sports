import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ShoppingBag } from "lucide-react";
import { formatMXN } from "@silkka/shared";
import { Alert, Button, Disclosure, Skeleton } from "@silkka/ui";
import { useSession, type MembershipInfo } from "../lib/session.tsx";
import { friendlyError, supabase, type Tables } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { KitArt } from "../components/site/KitArt.tsx";
import { StageHeader } from "../components/site/Stage.tsx";
import { ComingSoon } from "../components/site/ComingSoon.tsx";
import { STORE_OPEN } from "../lib/site-sections.ts";
import "./store.css";

type Category = Tables<"benefit_categories">;
type Product = Tables<"store_products">;
const MAX_QUANTITY = 2_147_483_647;

export function Store() {
  return STORE_OPEN ? <StoreCatalog /> : <StoreSoon />;
}

function StoreSoon() {
  const { session } = useSession();
  const [params] = useSearchParams();
  const inApp = !!session && (import.meta.env.VITE_PREVIEW !== "1" || params.get("app") === "1");
  const soon = <ComingSoon sign="En construcción" title="Estamos armando la tienda">
    <p>Pronto vas a encontrar aquí uniformes, bordados, sublimados y equipamiento con fotos y precios reales. ¿Necesitas algo para tu equipo antes? Escríbenos.</p>
    <div className="h-actions"><Link className="h-btn h-btn--volt" to="/contacto">Escribir a Silkka</Link></div>
  </ComingSoon>;
  if (inApp) return <div className="lp store-theme">
    <header className="lp-page-head"><div className="sk-container"><h1><ShoppingBag aria-hidden /> Silkka <em>Store</em></h1></div></header>
    <div className="sk-container lp-section store-soon">{soon}</div>
  </div>;
  return <div className="night store-theme">
    <StageHeader name="vestuario">
      <h1>Silkka Store</h1>
      <p>Uniformes, personalización y equipamiento para tu equipo.</p>
    </StageHeader>
    <div className="night-wrap night-section">{soon}</div>
  </div>;
}

function StoreCatalog() {
  const { session, memberships } = useSession();
  const [params] = useSearchParams();
  const [selectedOrg, setSelectedOrg] = useState("");
  const personal = selectedOrg === "personal";
  const org = session && !personal ? memberships.find((m) => m.organizationId === selectedOrg) ?? memberships[0] : undefined;
  const orgId = org?.organizationId;
  const userId = session?.user.id;
  const [accessVersion, setAccessVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setAccessVersion((version) => version + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const preview = import.meta.env.VITE_PREVIEW === "1";
  const quoteAccess = useAsync(async () => ({
    orgId, userId,
    allowed: !preview && orgId ? must(await supabase.rpc("my_permissions", { p_org: orgId })).includes("store.quotes") : false,
  }), [orgId, userId, accessVersion]);
  const canRequestQuotes = quoteAccess.data?.allowed === true && quoteAccess.data.orgId === orgId && quoteAccess.data.userId === userId;
  const catalog = useAsync(async () => {
    if (preview) return (await import("../preview/data.ts")).store;
    const [categories, products] = await Promise.all([
      supabase.from("benefit_categories").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("store_products").select("*").eq("is_active", true).order("sort_order"),
    ]);
    return { categories: must(categories), products: must(products) };
  }, []);

  const inApp = !!session && (!preview || params.get("app") === "1");
  const signedIn = !preview && !!session;
  const categories = catalog.data?.categories ?? [];
  const products = categories.flatMap((category) =>
    (catalog.data?.products ?? []).filter((p) => p.category_id === category.id)
      .map((product) => ({ product, category })));
  // Una categoría también admite solicitudes sin especificar un producto.
  const services = categories.filter(needsQuote);
  return (
    <div className={inApp ? "lp store-theme" : "night store-theme"}>
      {inApp ? (
        <header className="lp-page-head"><div className="sk-container">
          <h1><ShoppingBag aria-hidden /> Silkka <em>Store</em></h1>
          <p>Uniformes, personalización y equipamiento para tu equipo.</p>
          <div className="lp-actions"><Link className="sk-btn lp-btn-outline" to="/player-plus">Conoce Player Plus</Link></div>
        </div></header>
      ) : (
        <StageHeader name="vestuario">
          <h1>Silkka Store</h1>
          <p>Uniformes, personalización y equipamiento para tu equipo.</p>
          <div className="h-actions">
            <Link className="h-btn h-btn--volt" to="#catalogo">Ver catálogo</Link>
            <Link className="h-btn h-btn--line" to="/player-plus">Conoce Player Plus</Link>
          </div>
        </StageHeader>
      )}
      <div id="catalogo" className={inApp ? "sk-container lp-section sk-stack" : "night-wrap night-section sk-stack"}>
        {inApp && memberships.length > 0 && (
          <label className="sk-field">
            Uso para calcular beneficios
            <select className="sk-select store-org sk-selected" value={personal ? "personal" : org?.organizationId ?? ""} onChange={(e) => setSelectedOrg(e.target.value)}>
              <option value="personal">Uso personal</option>
              {memberships.map((m) => <option key={m.organizationId} value={m.organizationId}>{m.organizationName}</option>)}
            </select>
          </label>
        )}
        {catalog.loading && <Skeleton />}
        {catalog.error && <Alert tone="danger">{catalog.error}</Alert>}
        {products.length > 0 && (
          <section aria-labelledby="store-products">
            <h2 id="store-products">Productos</h2>
            <div className="store-grid">
              {products.map(({ product, category }) => (
                <StoreProduct key={`${product.id}-${orgId ?? ""}`} product={product} category={category}
                  org={org} canRequestQuotes={canRequestQuotes} signedIn={signedIn}
                  requiresQuote={needsQuote(category) || product.requires_quote} />
              ))}
            </div>
          </section>
        )}
        {services.length > 0 && (
          <section className="store-services" aria-labelledby="store-services">
            <h2 id="store-services">Por cotización</h2>
            {services.map((category) => (
              <section key={category.id} className="store-category" aria-labelledby={`store-category-${category.id}`}>
                <KitArt name={category.name} category={category.slug} />
                <div>
                  <h3 id={`store-category-${category.id}`}>{category.name}</h3>
                  <Terms category={category} />
                </div>
                {!preview && <QuoteAction key={orgId} org={org} category={category} canRequestQuotes={canRequestQuotes} signedIn={signedIn} />}
              </section>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function needsQuote(category: Category) {
  return category.requires_quote || category.tier_group === "special";
}

function Terms({ category, product }: { category: Category; product?: Product }) {
  const minimum = Math.max(category.min_quantity ?? 0, product?.min_quantity ?? 0);
  if (!category.description && !category.conditions && !category.exclusions && !category.wholesale_terms && !minimum) return null;
  return <details className="store-terms">
    <summary>Ver condiciones<span className="sk-visually-hidden"> de {product?.name ?? category.name}</span></summary>
    {product && <strong>{category.name}</strong>}
    {category.description && <p>{category.description}</p>}
    {category.conditions && <p><strong>Condiciones.</strong> {category.conditions}</p>}
    {category.exclusions && <p><strong>Exclusiones.</strong> {category.exclusions}</p>}
    {category.wholesale_terms && <p><strong>Mayoreo.</strong> {category.wholesale_terms}</p>}
    {minimum > 0 && <p>Pedido mínimo de {minimum} {minimum === 1 ? "unidad" : "unidades"}.</p>}
  </details>;
}

function StoreProduct({ product, category, org, signedIn, requiresQuote, canRequestQuotes }: {
  product: Product;
  category: Category;
  org?: MembershipInfo | undefined;
  signedIn: boolean;
  canRequestQuotes: boolean;
  requiresQuote: boolean;
}) {
  const [quantity, setQuantity] = useState(String(Math.max(product.min_quantity, category.min_quantity ?? 1)));
  const amount = Number(quantity);
  const validQuantity = Number.isInteger(amount) && amount > 0 && amount <= MAX_QUANTITY;
  const price = useAsync(async () => {
    if (!signedIn || !validQuantity) return null;
    const quote = must(await supabase.rpc("store_price_quote", {
      p_product: product.id, p_quantity: amount, p_org: org?.organizationId,
    }).single());
    return { amount, quote };
  }, [product.id, org?.organizationId, amount, validQuantity, signedIn]);
  const quote = signedIn && !price.error && validQuantity && price.data?.amount === amount ? price.data.quote : null;

  return (
    <article className="store-product" aria-labelledby={`store-product-${product.id}`}>
      <div className="store-art"><KitArt name={product.name} category={`${category.name} ${category.slug}`} /></div>
      <h3 id={`store-product-${product.id}`}>{product.name}</h3>
      <p className="store-price">Precio público por {product.unit} <strong>{formatMXN(product.public_price_cents)}</strong></p>
      {product.description && <p>{product.description}</p>}
      <Terms category={category} product={product} />
      {signedIn && (
        <label className="sk-field">
          Cantidad
          <input className="sk-input" type="number" min={1} max={MAX_QUANTITY} step={1} value={quantity}
            onChange={(e) => setQuantity(e.target.value)} />
        </label>
      )}
      {signedIn && price.loading && <p role="status">Calculando precio…</p>}
      {price.error && <Alert tone="danger">{price.error}</Alert>}
      {quote && (
        <dl className="store-prices">
          <div><dt>{quote.program_id === "player_plus" ? "Descuento Player Plus" : "Descuento"}</dt><dd>{quote.discount_pct.toLocaleString("es-MX")}%</dd></div>
          <div><dt>Precio final por {product.unit}</dt><dd>{formatMXN(quote.final_unit_price_cents)}</dd></div>
          <div><dt>Ahorro total</dt><dd>{formatMXN(quote.savings_cents)}</dd></div>
          <div><dt>Total</dt><dd>{formatMXN(quote.total_cents)}</dd></div>
        </dl>
      )}
      {quote?.reason && <Alert tone="warning">{quote.reason}</Alert>}
      {(requiresQuote || quote?.requires_quote || quote?.needs_commercial_review) && (
        <QuoteAction org={org} category={category} product={product} signedIn={signedIn} canRequestQuotes={canRequestQuotes} quantity={quantity} />
      )}
    </article>
  );
}

function QuoteAction({ org, category, product, signedIn, quantity, canRequestQuotes }: {
  org?: MembershipInfo | undefined;
  category: Category;
  product?: Product;
  signedIn: boolean;
  canRequestQuotes: boolean;
  quantity?: string;
}) {
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ message: string; error: boolean }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!org) return;
    const form = new FormData(event.currentTarget);
    const amount = Number(quantity ?? form.get("quantity"));
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_QUANTITY) {
      setResult({ message: "Indica una cantidad válida.", error: true });
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("create_quote_request", {
      p_org: org.organizationId, p_category: category.id, p_product: product?.id,
      p_quantity: amount, p_notes: String(form.get("notes") ?? "").trim() || undefined,
    });
    setSaving(false);
    setResult({ message: friendlyError(error) ?? "Solicitud de cotización enviada.", error: !!error });
  }

  return (
    <Disclosure openLabel="Solicitar cotización" closeLabel="Cerrar solicitud">
      {!signedIn ? <p><Link to="/entrar">Inicia sesión</Link> para enviar tu solicitud.</p> :
        !canRequestQuotes ? <p>Tu organización debe darte permiso para solicitar cotizaciones.</p> : (
          <form className="store-quote-form sk-stack" onSubmit={(event) => void submit(event)}>
            {quantity === undefined && (
              <label className="sk-field">
                Cantidad
                <input className="sk-input" name="quantity" type="number" min={1} max={MAX_QUANTITY}
                  defaultValue={category.min_quantity ?? 1} required />
              </label>
            )}
            <label className="sk-field">
              Notas del pedido
              <textarea className="sk-input" name="notes" maxLength={4000} rows={3} />
            </label>
            <Button type="submit" variant="accent" disabled={saving || result?.error === false}>Enviar solicitud</Button>
            {result && <Alert tone={result.error ? "danger" : undefined}>{result.message}</Alert>}
          </form>
        )}
    </Disclosure>
  );
}
