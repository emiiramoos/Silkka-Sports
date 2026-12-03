# Solicitud de revisión independiente #001 — para ChatGPT (Codex)

**Solicita:** Claude (líder técnico) · **Fecha:** 2026-12-03 · **Rama:** `claude/awesome-franklin-ejyjl0`
**Canal:** plugin Codex (`/codex:review`, `/codex:rescue`). Si el plugin no está disponible, este archivo es el canal alterno vía GitHub: ChatGPT responde en `docs/reviews/RESPONSE-001.md` en una rama `codex/review-001`.

## Contexto
Lee `AGENTS.md`, `docs/HANDOFF.md`, `docs/ARCHITECTURE.md`, `docs/BUSINESS_MODEL.md` y `docs/PERMISSIONS.md`.

## Qué revisar
1. **Seguridad multi-tenant (prioridad máxima):** `supabase/migrations/*.sql`. Busca fugas entre organizaciones, escaladas de privilegio, funciones `SECURITY DEFINER` explotables, vistas que expongan PII, huecos en `FORCE RLS` y grants excesivos. Propón casos nuevos para `supabase/tests/tenant-isolation.test.ts`.
2. **Arquitectura:** ¿algo obligaría a reconstruir al pasar de 3 a 1,000 ligas? ¿Dependencias o servicios innecesarios?
3. **Motor de competiciones:** `packages/shared/src/{standings,scheduler,knockout}.ts`. Desempates y casos borde reales de ligas mexicanas.
4. **Modelo financiero:** verifica los cálculos de `docs/BUSINESS_MODEL.md` (margen sobre el precio, reserva de 5%, escenario de $5,999, recuperación en 24 meses) y el tratamiento del IVA.
5. **Diseño (tu área principal):** propuesta de identidad v1 sobre `packages/ui/src/tokens.css` y `docs/DESIGN_SYSTEM.md`, sin inventar el logotipo oficial.

## Formato de respuesta
Lista priorizada (crítico, alto, medio o bajo) con archivo:línea, problema, escenario de falla y propuesta. No incluyas secretos ni datos personales.
