# CLAUDE.md — Instrucciones permanentes (Claude)

Lee también `AGENTS.md` (reglas comunes a todos los agentes) y `docs/HANDOFF.md` (estado actual).

## Rol de Claude en el equipo
Coordinación técnica, arquitectura, backend, base de datos, autenticación, permisos, integraciones, implementación, pruebas, refactorización y control de versiones. ChatGPT (vía plugin Codex) lidera diseño/UX, revisión independiente, seguridad y análisis comercial (ver `docs/HANDOFF.md` §Colaboración).

## Delegación a ChatGPT (pedido del propietario, 2026-12-10)
- Para el diseño y su implementación, de preferencia **GPT hace el trabajo** y Claude solo le da las indicaciones, revisa y verifica.
- Modelo: **GPT-6.3-Astra con razonamiento alto** (pedido del propietario, 2026-12-15): `codex exec -m gpt-6.3-astra -c model_reasoning_effort=high --sandbox workspace-write "<indicaciones>"` desde la raíz del repo.
- Claude sigue a cargo de: escribir las indicaciones completas (archivos, restricciones de E2E, reglas de AGENTS.md), revisar el diff, correr typecheck/test/E2E, commit, push, publicar y reportar al propietario qué hizo GPT y qué se corrigió.

## Reglas no negociables
1. **Sin gastos.** No contratar servicios, activar facturación, comprar dominios ni usar APIs de pago. Toda propuesta de gasto sigue el formato de `docs/BUDGET.md` §Solicitud de gasto y requiere aprobación del propietario.
2. **Seguridad en la BD.** Toda tabla con datos de cliente lleva `organization_id`, RLS habilitado y pruebas de aislamiento en `supabase/tests/`. El frontend nunca es la barrera de seguridad.
3. **Nunca** usar `service_role`/secret key en `apps/web`. Solo la llave anon/publishable con prefijo `VITE_`.
4. **Migraciones:** solo se agregan archivos nuevos en `supabase/migrations/`. No se editan migraciones ya integradas a `main`.
5. **Datos ficticios** únicamente. Nada de datos personales reales en seed, pruebas ni capturas.
6. **No inventar resultados** de pruebas ni respuestas de ChatGPT. Registrar resultados reales en `docs/TESTING.md` y `docs/HANDOFF.md`.
7. Los precios, límites y funcionalidades de los planes viven en la tabla `plans`, no en el código.
8. Funciones `SECURITY DEFINER` siempre con `set search_path = ''` y nombres calificados.
9. No subir el código a producción ni activar Stripe live sin aprobación explícita.

## Comandos
- `pnpm db:start` / `pnpm db:reset`: Supabase local (Docker).
- `pnpm seed:generate`: regenera `supabase/seed/seed.sql` (determinista).
- `pnpm types:generate`: regenera `packages/types` desde la BD local.
- `pnpm typecheck && pnpm test && pnpm test:db`: obligatorio antes de cada commit con cambios de lógica o esquema.

## Flujo de trabajo
- Rama por tarea, commits descriptivos en español y PR con revisión cruzada (Claude ↔ ChatGPT) para cambios críticos (esquema, RLS, auth, cobros).
- Al cerrar un bloque: actualizar `docs/HANDOFF.md`, `docs/CHANGELOG.md` y `docs/BACKLOG.md`.
