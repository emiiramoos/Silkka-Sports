# REQUEST-008 — Hasta 3 administradores con permisos por función

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa; lidera la UX) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E y corrige. **Cambio crítico de permisos:** requiere revisión cruzada.

## Indicación del propietario (2026-12-04)
"Que el creador de la liga, el que compra el paquete, pueda **designar hasta a 3 personas** para que tomen funciones de administrador, y que él pueda **decidir quién hace cada cosa**, asignar permisos, etc."

## Reglas no negociables
1. Una migración nueva: `supabase/migrations/20261204001200_delegated_admins.sql`. No edites migraciones existentes. (El armador de ligas, REQUEST-005, pasa a `20261204001300_league_builder.sql`.)
2. RLS forzado; `SECURITY DEFINER` con `set search_path = ''`. La BD es la barrera; el frontend solo refleja.
3. El límite **3** vive en la tabla `plans` (regla 7 de CLAUDE.md), no en el código.
4. **Compatibilidad:** las membresías `league_admin` existentes conservan exactamente sus permisos actuales (todas las funciones), así que ninguna prueba de aislamiento existente debe cambiar de resultado.
5. Nadie puede darse permisos a sí mismo ni dar más de los que tiene. Solo el dueño asigna y cambia permisos.

## Modelo
- `plans.max_admins integer not null default 3 check (max_admins between 0 and 20)`. Valor 3 en Starter, Pro y Elite.
- **Catálogo** `public.permission_catalog` (`key text pk`, `group`, `label`, `description`, `sort_order`). Lectura para `authenticated`; escritura solo superadmin. La UI lo lee: no hay textos de permisos en el código. Claves iniciales:
  - `sports.manage`: ligas, temporadas, competiciones, sedes, equipos, jugadores y calendario.
  - `results.manage`: aprobar y corregir resultados, suspender o reprogramar partidos y sanciones.
  - `members.manage`: invitar y quitar coordinadores, árbitros, entrenadores y jugadores. **Nunca** administradores, finanzas ni dueños.
  - `finance.view` y `finance.manage`: ver o registrar ingresos, gastos y adeudos; patrocinios con importes.
  - `communications.publish`: comunicados y patrocinadores visibles.
  - `store.quotes`: solicitudes de cotización en Silkka Store.
- `memberships.permissions text[]`: solo aplica a `league_admin`. CHECK de subconjunto del catálogo (trigger, porque un CHECK no consulta tablas). Para membresías `league_admin` existentes y nuevas sin valor explícito: **todas** las claves.
- `invitations.permissions text[]`: la invitación de administrador lleva sus permisos, y al aceptarla se copian a la membresía.

## Funciones de autorización
- `app.can(p_org uuid, p_permission text) returns boolean`:
  - `owner` de alcance organizacional → verdadero;
  - `league_admin` → verdadero si la clave está en `permissions`, respetando el alcance por liga cuando exista (T-16 sigue fallando cerrado donde aplique);
  - `coordinator` → su conjunto fijo actual (`sports.manage`, `results.manage` y `communications.publish`), sin cambios;
  - `finance` → su conjunto actual (`finance.view` y `store.quotes`).
- Redefine los ayudantes centrales para que **las escrituras** usen `app.can` con la clave correspondiente.
  - **Haz un inventario** de cada política y RPC que hoy usa `app.is_org_staff`, `app.is_org_finance`, `app.has_org_role(..., 'league_admin' ...)`, `app.can_invite` y `app.can_manage_store_quotes`, y asígnale una clave.
  - Las **lecturas** internas de datos deportivos siguen abiertas a todo el personal de la organización (un administrador sin `sports.manage` puede ver, pero no editar).
  - Las finanzas solo se leen con `finance.view`.
  - Documenta el mapa completo (política o RPC → clave) en `PERMISSIONS.md`.
- `public.my_permissions(p_org uuid) returns text[]` para que la UI muestre u oculte acciones.

## Límite y asignación
- **Máximo `plans.max_admins` administradores** (`league_admin`, de alcance organizacional o de liga) **más** las invitaciones de administrador pendientes y vigentes. Se aplica al crear la invitación, al aceptarla y en un trigger de `memberships`. Usa un bloqueo consultivo por organización (como en las invitaciones) para evitar carreras. Mensaje: "Tu plan permite 3 administradores. Quita uno para invitar a otro."
- `public.set_admin_permissions(p_membership uuid, p_permissions text[])`: **solo el dueño**; valida el catálogo; auditado (clave anterior → nueva); no aplica a dueños.
- **Invitaciones de dueño:** se bloquean desde la API ("La transferencia de propiedad se hará con soporte de Silkka"). Agrega al BACKLOG un flujo de transferencia de propiedad con verificación. Ajusta las pruebas de REQUEST-006 que invitaban dueños.
- Un administrador **no** puede invitar administradores ni cambiar permisos (ni los suyos).

## UI (en "Equipo de trabajo")
- Tarjeta **"Administradores (2 de 3)"** con 3 lugares visibles; los vacíos dicen "Invitar administrador".
- Invitar administrador: correo y **perfil de permisos** con preajustes ("Control total", "Operación deportiva", "Finanzas", "Personalizado"). En personalizado, interruptores agrupados con la descripción del catálogo.
- Editar los permisos de un administrador existente, con confirmación y el cambio aplicado al instante.
- Vista del administrador: "Tus permisos" (solo lectura) y acciones ocultas o deshabilitadas con explicación cuando no tiene el permiso.
- Mismo diseño de la app (REQUEST-007), móvil primero, accesible (los interruptores son `role="switch"` con etiqueta y descripción).

## Pruebas obligatorias (`supabase/tests/delegated-admins.test.ts`)
- El cuarto administrador falla, tanto por invitación como por inserción directa, contando invitaciones pendientes.
- Un administrador **sin** `finance.view` no lee `finance_entries` ni importes de patrocinio; **con** el permiso, sí.
- Sin `sports.manage`, no crea ni edita equipos (pero sí los lee); con él, sí.
- Sin `members.manage`, no invita; con él, solo invita los roles permitidos.
- Un administrador no se da permisos a sí mismo ni a otro (`set_admin_permissions` es solo del dueño); una clave fuera del catálogo se rechaza.
- Al quitar un permiso, el efecto es inmediato.
- Las invitaciones de dueño se bloquean.
- Coordinador y finanzas conservan exactamente su comportamiento actual.
- **Toda la suite existente pasa sin cambiar sus expectativas de aislamiento.**
- E2E: el dueño invita a un administrador con preajuste "Finanzas"; el administrador entra y ve finanzas pero no puede editar equipos; el dueño le agrega "Operación deportiva" y la acción aparece.

## Entrega
`pnpm typecheck` y `pnpm test`. Tipos a mano. Actualiza `PERMISSIONS` (matriz y mapa de políticas), `DATABASE`, `SECURITY`, `PRODUCT_EXPERIENCE`, `BACKLOG`, `CHANGELOG` y `HANDOFF`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
