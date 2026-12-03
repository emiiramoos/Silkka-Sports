# Arquitectura

## Principios
1. **Un solo producto, multi-tenant.** Una base de datos y una app; el aislamiento se garantiza en PostgreSQL (RLS), no con instancias por cliente.
2. **La base de datos es la autoridad de seguridad.** El frontend oculta acciones por UX; RLS, triggers y RPC deciden.
3. **Lógica de dominio pura y compartida** (`packages/shared`): se prueba sin red y se puede ejecutar en el navegador, en Edge Functions o en Workers.
4. **Monolito modular** durante el MVP: sin microservicios.
5. **Gratis primero:** todo corre local con Docker; los proveedores se contratan solo cuando sean necesarios (ver `PROVIDERS.md`).

## Vista general

```text
 Navegador / PWA (React + Vite)
   │  llave anon + JWT del usuario
   ▼
 Supabase ──► GoTrue (Auth)          sesiones y JWT
           ├► PostgREST (API REST)    CRUD sujeto a RLS
           ├► RPC (SECURITY DEFINER)  operaciones de negocio: crear organización,
           │                          capturar o aprobar resultados, credenciales, métricas
           ├► Storage                 logos y fotos (fase 2, con políticas por organización)
           └► PostgreSQL 17           RLS + triggers (límites de plan, auditoría, solo lectura)
 Futuro: Cloudflare Workers (webhooks de Stripe, OG images, cron), R2 (respaldos), Resend (correo), Sentry.
```

## Modelo multi-tenant
- `organizations` es el tenant. Cada tabla de cliente tiene `organization_id NOT NULL`.
- **Integridad entre tenants:** las FK hijas son compuestas `(organization_id, X_id)` y apuntan a `unique (organization_id, id)`. Así es imposible, por construcción, que un partido de la organización A referencie un equipo de la B, aunque un bug lo intente.
- `memberships(user, org, role, league_id?, team_id?)`: una persona puede tener varios roles en varias organizaciones.
- Helpers `app.*` (`is_org_member`, `is_org_staff`, `is_org_finance`, `has_org_role`, `is_assigned_referee`, `org_is_writable`…) son `SECURITY DEFINER`, `STABLE` y con `search_path=''`. Viven en el esquema `app`, que no se expone por la API.
- `FORCE ROW LEVEL SECURITY` en las tablas deportivas.

## Suscripciones y límites (en la BD)
- `plans`: precio, límites y `features` en JSON, editables sin cambiar código.
- `subscriptions.status`: `trialing → active → past_due → grace → suspended | canceled`.
- `app.enforce_plan_limits()` (trigger) bloquea ligas, equipos o jugadores por encima del plan.
- `app.enforce_writable()` (trigger) deja la organización en **solo lectura** si la suscripción está suspendida o cancelada. **Nunca se borran datos por impago.**

## Motor de competiciones (`packages/shared`)
- `roundRobin` (método del círculo, byes, doble vuelta, localía balanceada, semilla determinista) y `assignSlots` (canchas × horarios, sin traslapes).
- `computeStandings`: puntos configurables y desempates en cascada (`points`, `goal_difference`, `goals_for`, `goals_against`, `wins`, `head_to_head` con mini-tabla, `fair_play`). Contempla equipos retirados (anular o conservar), resultados administrativos (`forfeit`) y deducciones por sanción. Solo cuentan resultados `approved`/`forfeit`.
- `buildBracket`: siembra estándar con byes para liguillas y eliminatorias.
- `aggregatePlayerStats`, `topScorers`, `scoreFromEvents`: descartan duplicados por `client_event_id` y eventos anulados.

## Offline y sincronización (panel arbitral)
- Cada evento se crea en el dispositivo con un `client_event_id` (UUID).
- `OfflineEventQueue` persiste en `localStorage` y solo retira de la cola lo confirmado.
- La BD tiene `UNIQUE (match_id, client_event_id)` y el cliente usa `upsert … ignoreDuplicates`. Reenviar nunca duplica goles ni tarjetas (probado en `supabase/tests` y en E2E).
- Las correcciones usan `voided = true` y conservan el historial. `matches.version` sirve para concurrencia optimista.
- El service worker cachea solo el app shell y los assets con hash; **nunca** las respuestas de la API.

## Flujo de resultados
Árbitro asignado → `submit_match_result` → `submitted` (o `approved` si la liga o competición está en `result_approval: "auto"`) → staff `approve_match_result` → cuenta en la tabla. Todo queda en `audit_log`.

## Escalabilidad (3 → 1,000+ ligas)
- Índices por `organization_id` y claves de consulta. Las vistas públicas son ligeras.
- La tabla de posiciones se calcula hoy en el cliente (≤ 400 partidos por liga). **Siguiente paso** (BACKLOG): materializarla con un trigger o una función por competición cuando crezca el volumen, y cachear los portales públicos en el edge (Cloudflare).
- Sin reconstrucción al crecer: el modelo ya separa tenant, liga, temporada y competición. Si un cliente lo necesitara, la partición futura se haría por `organization_id`.
- **No se afirma capacidad sin prueba de carga** (ver `TESTING.md` §Carga, pendiente).

## Estructura del monorepo
Ver `README.md`. Justificación: `packages/shared` evita duplicar reglas entre la UI y futuros Workers; `packages/types` se genera desde la BD (una sola fuente de verdad).
