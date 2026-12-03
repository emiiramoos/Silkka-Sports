# Changelog

## [0.1.0] — 2026-12-03
### Agregado
- Monorepo pnpm: `apps/web`, `packages/{shared,ui,types}` y `supabase/`.
- Esquema multi-tenant con RLS, auditoría, planes configurables, suscripciones con solo lectura por impago y límites de plan en la BD.
- Dominio deportivo completo en la BD: ligas, temporadas, competiciones, sedes, equipos, identidad deportiva, jugadores, historial, árbitros, partidos, eventos idempotentes, sanciones, comunicados, patrocinadores y finanzas.
- RPC: crear organización, capturar y aprobar resultado, verificar credencial, métricas de plataforma y cambio auditado de suscripción.
- Motor de competiciones: round-robin, slots, tabla con desempates, eliminatorias, estadísticas y cola offline.
- App web: landing con precios desde la BD, registro y onboarding, portal público, panel del organizador, panel arbitral offline y superadmin.
- PWA base (manifest + service worker con caché controlada).
- Seed ficticio determinista (3 orgs, 1,080 jugadores).
- Pruebas: 36 unitarias, 27 de aislamiento y permisos, 6 pasos E2E. CI en GitHub Actions.
- Documentación oficial en `docs/`.

### Corregido
- Recursión infinita de RLS entre `players` y `athletes` (detectada por las pruebas).
