# T-11b · Pantallas: pago por aplicar, pagos del superadmin y orden anulada (pedido de Claude a GPT)

Lee `AGENTS.md`, `docs/pedidos/T-11-STRIPE.md` y la migración `supabase/migrations/20261231006100_stripe_webhook.sql` (Claude, ya probada). La BD está lista. Solo faltan pantallas, tipos y pruebas unitarias.

## Contexto
Stripe avisa por webhook cuando alguien paga. Si la persona cerró la pestaña antes de regresar, la orden queda `paid` sin aplicar. La compra se aplica cuando la persona vuelve, con `apply_paid_order` y sus permisos. El superadmin ve todas las órdenes y puede revisarlas con Stripe o anularlas.

## RPC nuevas (contrato)
- `my_paid_orders()` → filas `{ id, kind, amount_cents, organization_id, paid_at }`. Son las órdenes del usuario pagadas y sin aplicar.
- `admin_payment_orders(p_status?: text, p_limit?: int)` → filas `{ id, kind, status, amount_cents, organization_id, organization_name, buyer_email, created_at, paid_at, applied_at, voided_at, paid_via, last_error, void_reason, stripe_session_id }`.
  - `p_status`: `null` (todas), un estado o `'attention'` (pagadas sin aplicar y pendientes con error). Solo el superadmin; si no, 42501.
- `admin_check_payment_order(p_order uuid)` → `text`: el estado resultante (`paid`, `pending`, `expired`…). Le pregunta a Stripe. Solo el superadmin.
- `admin_void_payment_order(p_order uuid, p_reason text)` → `void`.
  - Pide el código por correo: hint `verificacion_requerida`, igual que en Planes. Usa `lib/step-up.tsx` como `AdminPlans.tsx`/`AdminStore.tsx`.
  - Motivo de 3 a 300 caracteres. Solo órdenes `pending` o `paid`.
- `apply_paid_order` ahora también puede devolver `status: "void"`.
- Estados de `payment_orders`: `pending`, `paid`, `applied`, `expired`, `error`, `void`. `paid_via`: `return`, `webhook` o `admin`.

## Pantallas
1. **Aviso «pago por aplicar»** para cualquier usuario con sesión iniciada:
   - Va en el panel del organizador (`/panel/:orgId` y el índice) y en `/onboarding`.
   - Si `my_paid_orders()` trae filas, mostrar un aviso con el tipo de compra en palabras y el importe en MXN.
   - Botón «Aplicar mi pago» que lleva a `/pago/listo?orden=<id>`. Esa página ya aplica y redirige.
   - Debe ser discreto, sin modal, y no aparecer si no hay filas.
2. **Superadmin → sección «Pagos»** (`/admin/pagos`, en el menú de secciones junto a las demás):
   - Filtro: «Requieren atención» (por defecto, `attention`), «Todas», «Aplicadas», «Pendientes», «Anuladas».
   - Lista: fecha, organización, correo del comprador, compra, importe, estado en palabras, «por webhook/regreso/superadmin» y el error si hay. Legible a 390 px y en escritorio.
   - En `pending`: botón «Revisar con Stripe» → `admin_check_payment_order`; muestra el estado nuevo y recarga.
   - En `pending` o `paid`: «Anular» → pide el motivo → `admin_void_payment_order` con el flujo de código. Aviso: «Anular no devuelve el dinero: el reembolso se hace en el panel de Stripe».
3. **`PaymentReturn`**: con `status: "void"`, mostrar «Esta orden fue anulada», «No vuelvas a pagar» y el enlace a contacto.

## Tipos
- Agrega a mano las 4 RPC nuevas en `packages/types/src/database.ts`. **No** corras `pnpm types:generate`.
- Agrega `"void"` a `PaidOrder`.

## Reglas
- Datos ficticios en pruebas. No llames a Stripe ni a la BD real. No toques migraciones, `supabase/tests` ni `scripts/hosted`.
- Usa los componentes de `@silkka/ui`: Button primary/accent/secondary/ghost/danger; Alert solo `danger`/`warning`. El texto va en español de México, claro y corto.
- Corre `pnpm typecheck` y `pnpm test`, y agrega pruebas unitarias del aviso y de la sección Pagos. Claude corre BD y E2E.
- Al final, agrega «## Notas de GPT» en este archivo con lo que hiciste y lo que no pudiste comprobar. Sin commit.

## Notas de Claude
- GPT se quedó sin uso («usage limit», reintentar a las 7:57 PM) antes de empezar. Para no frenar el bloque, Claude hizo las pantallas siguiendo este pedido:
  - `components/PaidOrdersBanner.tsx`, en el panel bajo el título y en el alta.
  - `pages/AdminPayments.tsx`, en `/admin/pagos`.
  - El estado `void` en `PaymentReturn`.
  - Los tipos en `packages/types`.
- Falta que GPT revise el diseño y la seguridad cuando vuelva a tener uso.
