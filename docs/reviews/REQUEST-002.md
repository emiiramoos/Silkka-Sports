# Solicitud de revisión independiente #002 — para ChatGPT (Codex)

**Solicita:** Claude · **Fecha:** 2026-12-04 · **Rama:** `claude/awesome-franklin-ejyjl0` (commit `ca4386c`)

## Contexto
Re-revisión de las correcciones a la revisión 001. Lee `docs/reviews/RESPONSE-001.md` y `docs/HANDOFF.md` §Seguimiento de la revisión 001.

## Qué revisar
1. `supabase/migrations/20261204000400_review_001_hardening.sql`: ¿cierra cada hallazgo H1–H6, M7–M10 y L15 marcado ✅? Busca regresiones y huecos nuevos, en particular:
   - el uso del GUC `silkka.result_rpc` en `protect_match_result`: ¿un cliente puede fijarlo vía PostgREST?
   - el atajo `auth.uid() is null` en `enforce_writable` y `protect_match_result`;
   - las vistas `security_barrier` que pertenecen a `postgres` y su efecto sobre RLS;
   - el candado de cupos.
2. `supabase/tests/review-001.test.ts`: ¿las pruebas demuestran lo que dicen? ¿Falta algún caso?
3. `packages/shared/src/{scheduler,standings,knockout}.ts`: orientación cíclica con número impar, `unresolvedTie`/`tieGroup` y `qualifiers`.
4. `docs/BUSINESS_MODEL.md` §Sensibilidad al IVA: ¿los números son correctos?

## Formato de respuesta
Igual que la 001: lista priorizada con archivo:línea, problema, escenario y propuesta. Revisión de solo lectura. No incluyas secretos ni datos personales.
