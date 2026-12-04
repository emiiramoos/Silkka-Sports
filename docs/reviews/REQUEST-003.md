# REQUEST-003 — Implementación: Beneficios Silkka y Silkka Store (base)

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa) · **Fecha:** 2026-12-04
**Modo:** Codex escribe el código; Claude lo audita, ejecuta las pruebas de BD (Codex no tiene Docker) y corrige.
**Origen:** instrucción del propietario "Actualización de beneficios y tarjetas de suscripción" (2026-12-04).

## Reglas no negociables (ver CLAUDE.md y AGENTS.md)
1. No reinicies el proyecto ni borres funcionalidades. No edites migraciones existentes: crea **una** migración nueva `supabase/migrations/20261204000600_silkka_benefits_store.sql`.
2. Toda tabla con datos de cliente lleva `organization_id`, RLS habilitado **y** `force row level security`, más pruebas de aislamiento.
3. Funciones `SECURITY DEFINER` con `set search_path = ''` y nombres calificados (`public.`, `app.`). Reutiliza los helpers existentes: `app.is_platform_admin()`, `app.has_org_role(org, array[...]::public.org_role[])`, `app.is_org_member(org)`, `app.org_is_writable(org)`, `app.audit_trigger()`, `app.touch_updated_at()`.
4. Nunca uses `service_role` en `apps/web`. El frontend **no** es la barrera de seguridad: precios, descuentos, elegibilidad y margen se calculan en la BD.
5. Porcentajes, categorías, productos y textos de beneficios viven en tablas; **nada** codificado en el frontend.
6. Los costos internos y márgenes **nunca** son legibles por `anon` ni por usuarios de una organización (ni por columnas, vistas o mensajes de error).
7. Solo datos ficticios. Sin servicios de pago. No toques precios de `plans`.
8. No anuncies convenios de terceros inexistentes: la sección pública solo muestra convenios `active`, públicos y vigentes; el seed no crea ninguno activo.

## Mapeo de planes (decisión de Claude, pendiente de confirmación del propietario)
El documento del propietario menciona Starter/Pro/Elite/Player Plus con otros precios. En el sistema los planes vigentes son `organizador`, `profesional` y `empresarial` ($2,499/$4,499/$6,999). **No cambies precios ni nombres de `plans`.** Mapea:
- Starter → `organizador` (5%), Pro → `profesional` (10%), Elite → `empresarial` (15%).
- Player Plus → programa `player_plus` (5%, audiencia `player`), **sin** plan vendible todavía: se crea el programa (inactivo en la landing) para que el superadmin lo configure.

## Modelo de datos (migración 0600)
- `benefit_programs`: `id text pk` (`organizador|profesional|empresarial|player_plus`), `plan_id text null references plans`, `audience text check in ('organization','player')`, `name`, `discount_pct numeric(5,2) check (0..60)`, `summary text`, `is_active bool`, `valid_from date null`, `valid_until date null`, `sort_order int`, `updated_at`.
- `benefit_categories`: `id uuid`, `slug unique`, `name`, `description`, `tier_group text check in ('production','product_line','special')`, `requires_quote bool`, `min_quantity int null`, `wholesale_terms text null`, `conditions text null`, `exclusions text null`, `is_active`, `sort_order`.
- `benefit_program_categories (program_id, category_id)` pk compuesta. Las categorías de Starter se repiten en Pro y Elite con filas explícitas (el porcentaje mayor sustituye al menor; **no se acumulan**).
- `store_products`: `id uuid`, `category_id`, `sku unique`, `name`, `description`, `unit`, `public_price_cents bigint > 0`, `min_quantity int default 1`, `benefit_eligible bool`, `requires_quote bool`, `is_active`, `sort_order`.
- `store_product_costs (product_id pk, direct_cost_cents bigint >= 0)`: **solo superadmin** (sin política para nadie más, sin grant a `anon`).
- `partner_agreements`: `id`, `kind check in ('venue','referee','merchant','supplier')`, `partner_name`, `benefit_text`, `discount_pct numeric null`, `status check in ('negotiating','active','ended')`, `is_public bool`, `valid_from`, `valid_until`, `internal_notes text`. Vista pública `public_partner_agreements` (`security_barrier`) sin `internal_notes`, solo `active` + `is_public` + vigentes.
- `store_quote_requests`: `id`, `organization_id not null`, `requested_by default auth.uid()`, `category_id`, `product_id null`, `quantity int > 0`, `notes text <= 4000`, `status check in ('submitted','commercial_review','quoted','accepted','rejected','cancelled')`, `program_id` y `discount_pct` como instantánea, `public_unit_price_cents`, `final_unit_price_cents` (instantáneas), `margin_ok bool` (solo visible a superadmin: usa grants por columna o vista), `exception_approved_by uuid null`, `exception_reason text null`, `created_at`, `updated_at`. RLS: lectura para miembros `owner|admin|finance` de su organización y superadmin; inserción **solo** vía RPC; actualización solo superadmin.
- `platform_settings`: agrega `store.min_gross_margin_pct = 30`.
- Lectura pública (`anon` y `authenticated`): programas activos, categorías activas, relación programa-categoría y productos activos (sin costos). Escritura: solo superadmin. Auditoría con `app.audit_trigger()` en todas.

## RPC
- `public.store_price_quote(p_product uuid, p_quantity int, p_org uuid default null)` → `public_unit_price_cents, discount_pct, final_unit_price_cents, total_cents, savings_cents, program_id, eligible bool, requires_quote bool, needs_commercial_review bool, reason text`.
  - Sin `p_org` o sin pertenencia: precio público, `discount_pct = 0`, `eligible = false`. **Misma respuesta** para organización ajena o inexistente (no revelar existencia).
  - Con pertenencia: suscripción vigente (`trialing`/`active` dentro de sus fechas; reutiliza `app.org_is_writable`), programa activo del plan, vigencia del programa, categoría incluida, producto `benefit_eligible`, `quantity >= min_quantity` del producto y de la categoría.
  - Margen: si existe costo y `(final - costo)/final < min_margin` → `needs_commercial_review = true` y `reason = 'Sujeto a revisión comercial'` (sin cifras de costo ni margen).
  - Redondeo: `final = round(public * (1 - pct/100))` en centavos.
- `public.create_quote_request(p_org uuid, p_category uuid, p_product uuid, p_quantity int, p_notes text)`: valida rol `owner|admin|finance` y `org_is_writable`; guarda instantáneas; estado `commercial_review` si no cumple margen o si la categoría `requires_quote`, si no `submitted`.
- `public.approve_quote_exception(p_request uuid, p_reason text)`: solo superadmin, motivo obligatorio; registra `exception_approved_by` y pasa a `quoted`.

## Frontend (React 19, react-router 8, lucide-react, tokens de `@silkka/ui`)
1. `packages/ui`: componente reutilizable **`Disclosure`** accesible (botón con `aria-expanded`/`aria-controls`, región con `id`, teclado nativo con Enter/Espacio, animación suave con `grid-template-rows: 0fr → 1fr` y respeto a `prefers-reduced-motion`). Cada instancia es independiente.
2. Landing (`apps/web/src/pages/Landing.tsx` y `landing.css`): dentro de cada tarjeta de plan, sección **"Beneficios Silkka"** con ícono, porcentaje destacado, texto "Beneficios exclusivos en Silkka", botón **"Saber más"** con flecha que rota y cambia a **"Ver menos"**; al abrir muestra, en la misma tarjeta, las categorías del programa del plan (agrupadas por `tier_group`), las condiciones y una nota "Proyectos especiales, producción masiva y productos de aliados sujetos a cotización y elegibilidad". Datos desde la BD. Sin modal, sin navegación. Sin deformar la tarjeta en 390 px, tablet ni escritorio (las tarjetas pueden crecer en altura; que no desalineen los botones de las otras tarjetas: usa `align-items: start` o similar).
3. Sección independiente **"Convenios"** (canchas, árbitros, establecimientos): lee `public_partner_agreements`; si no hay convenios activos **no se muestra la sección**.
4. Página **`/tienda`** (Silkka Store, base): catálogo por categoría; para cada producto muestra precio público y, si hay sesión con organización, el resultado de `store_price_quote` (descuento, precio final, ahorro). Productos `requires_quote` o categorías especiales: botón **"Solicitar cotización"** (formulario simple → `create_quote_request`). Muestra condiciones y exclusiones antes de solicitar. Nunca muestres costos.
5. Superadmin (`apps/web/src/pages/Admin.tsx`): nueva sección **"Beneficios y tienda"** para editar porcentaje, vigencia y activo de cada programa; CRUD de categorías (condiciones, exclusiones, mínimos, mayoreo) y su asignación a programas; CRUD de productos con costo directo; margen mínimo; convenios; y lista de solicitudes de cotización con aprobación de excepción.
6. Mantén el estilo actual: fondo oscuro, verde `--sk-volt-400`, Plus Jakarta Sans, botones píldora. Íconos de `lucide-react`. Textos en español de México.

## Seed (`scripts/generate-seed.ts`, determinista)
Los programas y categorías del documento del propietario (Starter: uniformes deportivos, uniformes de entrenadores y staff, confección y personalización, bordados, sublimados; Pro añade "Productos de línea Silkka" con botes, termos, tazas, plumas, libretas, gorras, mochilas, bolsas, maletas, accesorios, promocionales; Elite añade proyectos especiales, gran volumen, fabricación personalizada, uniformes empresariales y de eventos, proyectos corporativos, pedidos colectivos, productos de aliados y soluciones especiales — estas últimas `requires_quote`). Unos 8 productos ficticios con precio público y costo ficticio (al menos uno cuyo 15% rompa el margen del 30%). Ningún convenio `active`. Regenera con `pnpm seed:generate`.

## Pruebas obligatorias
- `supabase/tests/benefits-store.test.ts` (vitest, patrón de `review-002.test.ts` y `env.ts`): `anon` no lee costos ni `internal_notes`; un miembro de otra organización obtiene precio público; el descuento correcto por plan (5/10/15); producto no elegible o cantidad menor al mínimo → sin descuento; suscripción suspendida → sin descuento; margen roto → `needs_commercial_review` sin exponer el costo; `create_quote_request` rechaza roles no permitidos y organizaciones ajenas; solo superadmin aprueba excepciones y edita porcentajes; convenios `negotiating` no aparecen en la vista pública.
- Unitarias de cualquier lógica en `packages/shared`.
- E2E: agrega a `tests/e2e/smoke.mjs` un paso que abre y cierra "Saber más" en dos tarjetas de forma independiente (verifica `aria-expanded` y el texto "Ver menos").

## Entrega
Ejecuta `pnpm typecheck` y `pnpm test` (unitarias). No puedes ejecutar `pnpm test:db` (sin Docker): Claude lo hará. Actualiza `packages/types/src/database.ts` a mano con las tablas y RPC nuevas (mismo formato). Documenta en `docs/` (BUSINESS_MODEL: beneficios y margen; DATABASE; PERMISSIONS; CHANGELOG sin versión nueva). Al final, resume en texto: archivos tocados, decisiones y lo que no pudiste verificar. **No hagas commit.**
