# HANDOFF — Estado del proyecto

**Última actualización:** 2026-12-03 · **Por:** Claude · **Rama:** `claude/awesome-franklin-ejyjl0`

## Estado actual
- Repositorio `emiiramoos/Silkka-Sports`: estaba **vacío** (sin commits) al iniciar, así que no había trabajo previo que preservar. Es **público** (ADR-0009).
- Supabase local funcionando (Docker), con 3 migraciones aplicadas y seed ficticio cargado.
- App web funcional y conectada al backend local real (sin datos estáticos).
- Pruebas reales: 36 unitarias ✔, 27 de aislamiento ✔, 6 pasos E2E ✔, lint de BD sin hallazgos. CI de GitHub en verde (commit `23cbe99`), tras corregir el arranque del preview en el job E2E.
- Gasto: **$0**.

## Integración con ChatGPT (estado real)
| Punto | Resultado |
|---|---|
| Plugin instalado en Claude Code | ✅ Plugin **Codex** (`/codex:review`, `/codex:rescue`, `/codex:setup`, `codex-dispatch`) |
| CLI de Codex en el contenedor | ❌ No estaba instalado → ✅ instalado (`@openai/codex` 0.173.0, gratis) |
| Red | ❌ El entorno Default bloqueaba `auth.openai.com` → ✅ entorno nuevo `silkka-sports` con hosts de OpenAI (aprobado por el propietario) |
| Autenticación | ⛔ **Pendiente.** Intento 1: el código de dispositivo venció a los 15 min sin completarse. Intento 2 (22:36 UTC): el servidor de OpenAI respondió `503 Service Unavailable`. Sin login, Codex no puede ejecutarse. |
| Comunicaciones con ChatGPT | **Ninguna todavía.** No se ha enviado ni recibido nada; este documento no contiene respuestas de ChatGPT. |

**Capacidades reales una vez autenticado** (según el plugin): revisión de diffs (`/codex:review`), tareas delegadas de investigación o implementación en el mismo repositorio (`/codex:rescue`) y revisión de planes. Usa el **plan de ChatGPT del propietario** (login con cuenta, no API key: sin costo adicional por API).

**Canal alterno (siempre disponible):** GitHub. Las solicitudes viven en `docs/reviews/REQUEST-NNN.md`. ChatGPT, usado desde la app con acceso al repo, puede responder en `docs/reviews/RESPONSE-NNN.md` en una rama `codex/*` con PR.

## Distribución de responsabilidades
| Área | Responsable | Revisor |
|---|---|---|
| Arquitectura, BD, RLS, auth, integraciones, pruebas, CI, control de versiones | Claude | ChatGPT |
| Identidad visual, UX/UI, sistema de diseño v1, frontend de experiencia | ChatGPT | Claude |
| Auditoría de seguridad y de código, revisión de arquitectura | ChatGPT | Claude |
| Estrategia comercial, análisis financiero, investigación de proveedores | ChatGPT | Propietario |
| Gastos, decisiones empresariales, logo oficial, producción | Propietario | — |

## Pendientes del propietario (bloqueantes)
1. **Login de Codex** (P-01). En esta sesión escribe en el prompt: `! codex login --device-auth`, abre el enlace y captura el código.
2. Logotipo oficial (P-02). 3. Decisión sobre el IVA en los precios (P-03). 4. Evaluar volver privado el repositorio (P-04).

## Siguientes pasos (Claude, sin costo)
T-01/T-02 (CRUD de administración deportiva), T-03 (calendario persistido), T-06 (plantilla para el árbitro), T-08 (invitaciones con Mailpit) y T-10 (exportación). Ver `BACKLOG.md`.

## Registro de revisiones de ChatGPT
| # | Fecha | Alcance | Observaciones | Acciones |
|---|---|---|---|---|
| 001 | — | `docs/reviews/REQUEST-001.md` | *Pendiente: Codex sin autenticar. Sin observaciones recibidas.* | — |

## Archivos de este bloque
`supabase/migrations/*`, `supabase/seed/seed.sql`, `supabase/tests/*`, `supabase/config.jsonc`, `packages/shared/*`, `packages/ui/*`, `packages/types/*`, `apps/web/*`, `scripts/generate-seed.ts`, `tests/e2e/smoke.mjs`, `.github/workflows/ci.yml`, `docs/*`, `README.md`, `CLAUDE.md`, `AGENTS.md`.
