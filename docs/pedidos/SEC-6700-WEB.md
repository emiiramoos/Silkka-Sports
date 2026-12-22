# SEC-6700 · Arreglos de pantalla (Claude pide, GPT implementa) · 2026-12-22

Cierra las filas de pantalla de `docs/pedidos/REVISION-6600.md`. Lee `AGENTS.md` y `CLAUDE.md`. Claude hace la base de datos en paralelo.
**Solo toca `apps/web/src/`, `packages/ui/src/` y `packages/types/src/database.ts`.** No toques `supabase/`, `tests/e2e/`, `docs/` ni la configuración. No hagas commit. Cambios mínimos, sin dependencias nuevas ni componentes de más, comentarios solo donde la razón no sea evidente, español sencillo.

## Contrato nuevo de la base (Claude lo crea en la migración 6700)
- `admin_resolve_refund` recibe además `p_outside?: number` (centavos devueltos por fuera; solo con `settle`). Puede devolver `changed` también con `settle`: Stripe reportó otro importe y no se registró nada. Un valor inválido llega como error con mensaje en español.
- `admin_payment_orders` devuelve además `outside_cents: number` (total devuelto por fuera). `refund_due` ya lo descuenta.
- `admin_void_payment_order` devuelve `"void" | "paid" | "review" | "void_charged"`. `void_charged`: se anuló sin entregar, pero Stripe sí la cobró y hay que reembolsarla.

## Qué hacer
1. **`AdminPayments.tsx` (fila 5).** El formulario «Ya se devolvió por otro medio» pide el importe en pesos (campo numérico, `inputMode="decimal"`, hasta 2 decimales, prellenado con `refund_due`, mayor que cero). La confirmación repite ese importe. Convierte a centavos sin errores de punto flotante. Si queda saldo, el mensaje final lo dice sin afirmar que ya está completo. Muestra «Devuelto por otro medio: $X» si `outside_cents > 0`. Mensajes para `changed` con `settle` y para `void_charged`.
2. **Fila 16.** El estado de la revisión automática se vuelve a consultar al regresar a la pestaña (mismo patrón que `PaidOrdersBanner.tsx`).
3. **Fila 17.** Si `admin_unmatched_payments` trae 200, di «200 o más».
4. **Fila 18.** «Ver más antiguas» no debe reponer tarjetas viejas: descarta la respuesta si hubo una recarga o cambio de filtro, y no repitas IDs.
5. **`main.tsx` (fila 21).** `vite:preloadError`: `sessionStorage` puede fallar al leer o escribir. Solo cancela el evento y recarga si se pudo guardar la marca y hay conexión (`navigator.onLine`). En otro caso deja pasar el error a la pantalla de error que ya exista; no inventes otra.
6. **`LeaguePortal.tsx` y `league-portal.css` (fila 22).** En celular (≤600 px) GF y GC no deben perderse. Muestra «GF:GC» en texto pequeño bajo el valor de DG solo en ese tamaño, con nombre accesible. A 320 px no debe haber desborde y los puntos siguen a la vista. Conserva las cabeceras y textos que usa `tests/e2e/smoke.mjs`.
7. **Acceso (fila 25).** En las rutas públicas de acceso el título principal es `h1` y solo hay uno por página; incrustado sigue `h2`. Al cambiar entre entrar, crear cuenta y recuperar, el foco va al título (`tabIndex=-1`) sin moverlo en la carga inicial.
8. **`Legal.tsx` (fila 26).** Al resolver un `#apartado` que carga después, enfoca el título con `preventScroll`, salvo que la persona ya haya movido el foco.
9. **`LeaguePortal.tsx` (fila 27).** `aria-controls` solo cuando el panel exista.

Antes de terminar: `pnpm typecheck` y `pnpm test` en verde, con pruebas de los puntos 1, 3 y 4 en `AdminPayments.test.tsx` donde sea razonable. Lista al final qué cambiaste por archivo y qué no pudiste comprobar.
