# Backlog

Estado: ⏳ pendiente · 🟡 en curso · ✅ hecho · ⛔ bloqueado. Responsable: C = Claude, G = ChatGPT (Codex), P = propietario.

| ID | Tarea | Resp. | Revisor | Archivos | Dependencias | Criterio de aceptación | Pruebas | Estado |
|---|---|---|---|---|---|---|---|---|
| P-01 | Completar el login de Codex (`codex login --device-auth`) en el entorno `silkka-sports` | P | — | — | — | `codex login status` = logged in | — | ⛔ |
| P-02 | Entregar los archivos oficiales del logotipo Silkka | P | G | `packages/ui`, `apps/web/public` | — | Logo vectorial y variantes | Visual | ⏳ |
| P-03 | Decidir si los precios son +IVA o incluyen IVA | P | G | `BUSINESS_MODEL.md`, `plans` | — | Decisión registrada como ADR | — | ⏳ |
| P-04 | Evaluar volver privado el repositorio | P | — | — | — | ADR-0009 actualizado | — | ⏳ |
| R-01 | Revisión independiente de arquitectura, BD y RLS | G | C | `supabase/migrations`, `docs/ARCHITECTURE.md` | P-01 | Hallazgos registrados en HANDOFF | — | ⛔ |
| F-01 | Revisión independiente del modelo financiero y de precios | G | P | `docs/BUSINESS_MODEL.md`, `billing.ts` | P-01 | Observaciones registradas | Unitarias | ⛔ |
| D-01 | Propuesta de identidad visual y sistema de diseño v1 | G | C | `packages/ui`, `docs/DESIGN_SYSTEM.md` | P-01, P-02 | Tokens v1 y componentes revisados (AA) | Visual + axe | ⛔ |
| T-01 | UI CRUD: ligas, temporadas, competiciones y sedes | C | G | `apps/web/src/pages/admin/*` | — | Staff crea y edita; coordinador no crea ligas | E2E + BD | ⏳ |
| T-02 | UI CRUD: equipos y jugadores + importación CSV con validación | C | G | idem | T-01 | Respeta límites del plan; errores claros | E2E + BD | ⏳ |
| T-03 | Generar y guardar calendario (RPC transaccional con el motor de shared) | C | G | migración nueva + UI | T-01 | Sin traslapes; regenerable antes de iniciar | Unitarias + BD | ⏳ |
| T-04 | Reprogramar o suspender partidos; resultados administrativos | C | G | RPC + UI | T-03 | Auditado; la tabla se recalcula | BD | ⏳ |
| T-05 | Sanciones automáticas por acumulación de tarjetas | C | G | trigger + `player_is_suspended` | — | Configurable por liga | BD | ⏳ |
| T-06 | RPC de plantilla para el árbitro (ligas privadas) | C | G | migración | — | Árbitro asignado ve nombre, número y foto | BD | ⏳ |
| T-07 | Escáner QR en el panel arbitral (BarcodeDetector + respaldo) | C | G | `Referee.tsx` | — | Valida y muestra sanción | E2E | ⏳ |
| T-08 | Invitaciones por email (Mailpit local) para staff, árbitros y entrenadores | C | G | migración + Edge Function | — | Token de un solo uso con expiración | BD | ⏳ |
| T-09 | Storage: logos y fotos con políticas por org y validación MIME/tamaño | C | G | migración + UI | — | Rechaza tipos y tamaños inválidos | BD | ⏳ |
| T-10 | Exportación de datos de la organización (CSV/JSON) | C | G | RPC/Edge Function | — | Disponible incluso suspendida | BD | ⏳ |
| T-11 | Stripe Billing en modo test (checkout, portal, webhooks en Worker) | C | G | `supabase/functions` | Cuenta Stripe test (gratis, P) | Ciclo completo en test | Integración | ⏳ |
| T-12 | Materializar la tabla de posiciones en la BD | C | G | migración | T-03 | Coincide con `computeStandings` | BD | ⏳ |
| T-13 | Job diario del ciclo de suscripción (`nextStatus`) | C | G | Edge Function/cron | T-11 | Transiciones probadas | Unitarias + BD | ⏳ |
| T-14 | Edición de planes y precios desde el superadmin | C | G | `Admin.tsx` | — | Cambios auditados | E2E | ⏳ |
| T-15 | Reducir el chunk principal (148 kB gzip) | C | G | `apps/web` | — | < 120 kB gzip en landing | Build | ⏳ |
| Q-01 | Accesibilidad automatizada (axe) en E2E | G | C | `tests/e2e` | — | 0 violaciones serias | E2E | ⏳ |
| Q-02 | Pruebas de carga con k6 (10k visitas/mes, 130 partidos/mes) | C | G | `tests/load` | Staging | Reporte con p95 | Carga | ⏳ |
| S-01 | Headers de seguridad y CSP | C | G | `apps/web/public/_headers` | — | Calificación A en un escáner de headers | — | ⏳ |
| S-02 | Rate limiting (Auth + Cloudflare + RPC) | C | G | config | Staging | Documentado y probado | — | ⏳ |
| S-03 | Dependabot + `pnpm audit` en CI | C | — | `.github` | — | Workflow activo | CI | ⏳ |
| B-07 | Facturación CFDI (PAC) para suscripciones | P | G | — | — | Proveedor elegido (solicitud de gasto) | — | ⏳ |
