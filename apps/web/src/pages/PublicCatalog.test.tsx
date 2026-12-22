import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { formatMXN } from "@silkka/shared";
import { benefits, demoSession, memberships, playerPlus, store } from "../preview/data.ts";
import { KitArt } from "../components/site/KitArt.tsx";
import { PlayerPlus } from "./PlayerPlus.tsx";
import { Store } from "./Store.tsx";

const { session, query, sections } = vi.hoisted(() => ({ session: vi.fn(), query: vi.fn(), sections: { STORE_OPEN: true, LEAGUES_OPEN: true } }));
vi.mock("../lib/site-sections.ts", () => ({ get STORE_OPEN() { return sections.STORE_OPEN; }, get LEAGUES_OPEN() { return sections.LEAGUES_OPEN; } }));
vi.mock("../lib/session.tsx", () => ({ useSession: session }));
vi.mock("../lib/useAsync.ts", () => ({ useAsync: query }));
vi.mock("../components/site/Stage.tsx", () => ({
  StageHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  Ball: () => null,
}));

beforeEach(() => {
  sections.STORE_OPEN = true;
  session.mockReturnValue({ session: null, loading: false, memberships: [] });
  query.mockReset().mockReturnValue({ data: null, loading: false });
});

const render = (page: ReactNode) => renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>);

it("mantiene las dos vías de cotización de una categoría con producto y oculta los términos al inicio", () => {
  const category = benefits.categories.find((item) => item.slug === "uniformes-empresariales")!;
  const product = { ...store.products[0]!, category_id: category.id };
  query.mockReturnValueOnce({ data: { allowed: false } })
    .mockReturnValueOnce({ data: { categories: [category], products: [product] } });
  const html = render(<Store />);
  expect(html).toContain(formatMXN(product.public_price_cents));
  expect(html.match(/Solicitar cotización/g)).toHaveLength(2);
  expect(html.match(/Inicia sesión/g)).toHaveLength(2);
  expect(html).not.toContain("Enviar solicitud");
  expect(html).not.toContain("<details open");
  expect(html).toContain(category.wholesale_terms);
  expect(html).toContain(`Pedido mínimo de ${category.min_quantity} unidades`);
});

it.each([true, false])("respeta el permiso de la organización para cotizar un servicio sin producto (%s)", (allowed) => {
  session.mockReturnValue({ session: demoSession, memberships });
  const category = benefits.categories.find((item) => item.slug === "gran-volumen")!;
  query.mockReturnValueOnce({ data: { allowed, orgId: memberships[0]!.organizationId, userId: demoSession.user.id } })
    .mockReturnValueOnce({ data: { categories: [category], products: [] } });
  const html = render(<Store />);
  expect(html).toContain(category.name);
  expect(html).not.toContain("Precio público");
  expect(html.includes("Enviar solicitud")).toBe(allowed);
  expect(html.includes("debe darte permiso")).toBe(!allowed);
});

it("distingue los siete apoyos de producto y el genérico con los nombres del catálogo de ejemplo", () => {
  const art = (name: string, category = "") => render(<KitArt name={name} category={category} />);
  const examples = ["Uniforme deportivo", "Playera para staff", "Bordado de escudo", "Playera sublimada",
    "Termo deportivo", "Gorra de entrenamiento", "Maleta deportiva", "Proyectos especiales"];
  expect(new Set(examples.map((name) => art(name))).size).toBe(8);
  expect(art("Ejemplo", "Bordados")).toBe(art("Bordado de escudo"));
});

it("presenta el precio y el descuento del programa junto al aviso de edad y al enlace de activación", () => {
  query.mockReturnValueOnce({ data: playerPlus });
  const html = render(<PlayerPlus />);
  expect(html).toContain(formatMXN(playerPlus.membership_price_cents));
  expect(html).toContain(`${playerPlus.discount_pct}%`);
  expect(html).toContain("Solo mayores de 18 años");
  expect(html).toContain('href="/entrar?destino=player-plus"');
  expect(html).toContain("Una semana de ejemplo");
  expect(html).not.toContain("Cuestionario de aptitud");
});

it("con la tienda cerrada anuncia que está en construcción y no muestra productos ni precios", () => {
  sections.STORE_OPEN = false;
  const html = render(<Store />);
  expect(html).toContain("En construcción");
  expect(html).toContain('href="/contacto"');
  expect(html).not.toContain("Precio público");
  expect(html).not.toContain("Solicitar cotización");
});

it("con «Próximamente» marcado, Player Plus se anuncia y no se puede activar", () => {
  query.mockReturnValueOnce({ data: { ...playerPlus, coming_soon: true } });
  const html = render(<PlayerPlus />);
  expect(html).toContain("Próximamente");
  expect(html).not.toContain("Activar Player Plus");
});
