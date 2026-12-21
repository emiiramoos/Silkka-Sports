# T-11 · Stripe en modo de prueba (Claude: BD · GPT: pantallas)

Pedido del propietario (2026-12-21): «Sigue con Stripe». Reglas: **solo modo de prueba**, sin cobros reales, sin gastos. Lee `AGENTS.md` y `CLAUDE.md`.

## Cómo funciona (contrato; la BD la hace Claude en `20261231005900_stripe_test.sql`)

- `platform_settings.billing.mode`: `"simulated"` (como hoy) o `"stripe_test"`. La BD rechaza llaves que no sean de prueba (`sk_test_`/`rk_test_`). No existe modo real.
- Con `"simulated"` todo sigue igual: las pantallas llaman a las mismas RPC de siempre.
- Con `"stripe_test"` las 5 compras pasan por Stripe Checkout:

| `kind` | RPC que se aplica al pagar | `params` (mismos nombres que la RPC) | Pantalla actual |
|---|---|---|---|
| `start_license` | `start_license` | `{p_organization, p_total_cents, p_org?}` | `Onboarding.tsx` paso 0 |
| `finish_signup` | `finish_signup` | `{p_org, p_quantity, p_total_cents}` | `Onboarding.tsx` paso 5 |
| `license_category` | `license_category` | `{p_org, p_competition, p_category, p_expected_cents}` | `TournamentCategories.tsx` |
| `credentials` | `purchase_credentials` | `{p_org, p_quantity}` | `Credentials.tsx` |
| `extra_competition` | `purchase_extra_competition` | `{p_org}` | `CompetitionSlots.tsx` |

RPC nuevas (agrégalas a mano en `packages/types/src/database.ts`, sección `Functions`; **nunca** corras `pnpm types:generate`):

- `billing_info()` → `{ mode: "simulated" | "stripe_test", ready: boolean }` (authenticated). `ready=false` si falta la llave: en ese caso las compras no se pueden hacer; muestra «Los pagos con tarjeta no están disponibles por ahora».
- `create_checkout(p_kind text, p_params jsonb)` → `{ status: "free" }` cuando esa compra no cuesta nada (p. ej. categoría incluida o licencia ya pagada): la pantalla llama la RPC de siempre. O `{ status: "checkout", order: uuid, url: string }`: la pantalla hace `window.location.assign(url)`. Los errores de validación llegan igual que con la RPC original (mismos mensajes).
- `apply_paid_order(p_order uuid)` → `{ status, kind, result, error? }`:
  - `"pending"`: Stripe aún no confirma (reintentar cada 2 s, hasta ~30 s; luego botón «Revisar otra vez»).
  - `"applied"`: listo. `result.id` es lo que devolvería la RPC original (uuid de la organización en `start_license`, de la liga en `finish_signup`, de la categoría en `license_category`, de la compra en `credentials`/`extra_competition`). `result.org` trae la organización.
  - `"failed"`: se cobró pero no se pudo aplicar (`error` dice por qué). Mostrar que Silkka lo revisará y que no vuelva a pagar; enlace a `/contacto`.
  - `"canceled"`/`"expired"`: no se cobró.
- Stripe regresa a `/pago/listo?orden=<uuid>` o `/pago/cancelado?orden=<uuid>`.

## Lo que hace GPT (pantallas)

1. `apps/web/src/lib/billing.ts`: `useBillingInfo()` y una función `payOrRun(kind, params, run)` que en modo simulado ejecuta `run()` (la RPC de siempre) y en `stripe_test` llama `create_checkout`; con `"free"` ejecuta `run()`, con `"checkout"` redirige. Antes de redirigir, guarda en `sessionStorage` a dónde volver (p. ej. la URL actual) para usarlo en la página de regreso.
2. Página `apps/web/src/pages/PaymentReturn.tsx` con rutas `pago/listo` y `pago/cancelado` en `main.tsx` (dentro de `RequireAuth`; con `preview` usar `PreviewUnavailable` como las demás). En `listo`: llama `apply_paid_order` con reintentos, muestra estado claro («Confirmando tu pago…», «¡Pago aplicado!», error) y lleva a donde corresponde:
   - `start_license` → `/onboarding` (el alta sigue en el paso 1; la pantalla de alta ya sabe retomar con `signup_progress`).
   - `finish_signup` → `/onboarding` (paso final) o `/panel/<org>`.
   - `license_category` → la URL guardada en `sessionStorage` o `/panel/<org>/torneos`.
   - `credentials` → `/panel/<org>/credenciales`; `extra_competition` → `/panel/<org>/torneos`.
   En `cancelado`: «No se hizo ningún cargo» y botón para volver.
3. Cambiar las 5 llamadas de la tabla para usar `payOrRun`. En modo simulado el comportamiento y los textos visibles no cambian (los E2E dependen de eso). En `stripe_test` el botón dice lo mismo, con una nota pequeña «Pagarás con tarjeta en Stripe (modo de prueba: no se cobra dinero real)».
4. En `Onboarding.tsx` paso 0, al volver de Stripe el alta debe retomar en el paso 1 (usa lo que ya existe para retomar).

Reglas: diseño consistente con lo actual (`@silkka/ui`: Button, Alert tones solo "danger"/"warning", Card, Skeleton, EmptyState), español de México, nada de datos reales, sin llaves en el frontend (no hay ninguna llave de Stripe en la web: todo lo hace la BD). No toques migraciones, `supabase/tests/` ni `tests/e2e/smoke.mjs`. Corre `pnpm typecheck` y `pnpm test`. No hagas commit. Al terminar escribe «## Notas de GPT» al final de este archivo.

## Notas de GPT

- Implementé `useBillingInfo`, `payOrRun` y `BillingNotice` en las cinco compras. Agregué a mano los tipos de `billing_info`, `create_checkout` y `apply_paid_order`. Se conserva el flujo simulado. En Stripe de prueba, la BD decide si la operación es gratuita. Si no hay disponibilidad, la compra queda bloqueada y se puede volver a consultar.
- Las rutas de regreso requieren sesión y muestran `PreviewUnavailable` en la vista previa. Se guarda la ruta por orden en `sessionStorage`. Para licencias de categoría solo se recupera una ruta de torneos de la misma organización. Si falta la ruta al cancelar, «Volver» lleva a `/inicio`.
- El alta inicial vuelve a `/onboarding?org=<org>` para recuperar el paso 1 y su bienvenida con `signup_progress`. Al terminar el alta se abre `/panel/<org>`. Una orden pendiente se consulta cada 2 segundos durante unos 30 segundos. «Revisar otra vez» consulta esa misma orden. Si Stripe confirmó el pago y la aplicación falló, se pide no volver a pagar y se ofrece contacto con Silkka.
- Pasaron `pnpm typecheck`, `pnpm test` (101 compartidas y 62 web, incluidas 14 nuevas) y las compilaciones web normal y de vista previa. Vite advirtió de archivos de más de 500 kB en la compilación normal.
- `pnpm test:e2e` se detuvo antes del primer caso porque Chromium no pudo iniciar (`Operation not permitted`). Tampoco hubo acceso a Docker. Quedan para revisión de Claude el humo, la comprobación visual a 360 px y escritorio y el recorrido con la migración 5900 y Stripe de prueba. Las pruebas web usaron respuestas ficticias, sin contactar a Stripe.
- El entorno impidió crear `codex/t-11-stripe-pantallas` por permisos de escritura en `.git`. Dejé los cambios en el espacio compartido, sin commit. No modifiqué migraciones, pruebas de BD ni el archivo de humo.
