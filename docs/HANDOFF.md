# HANDOFF — Estado del proyecto

**Última actualización:** 2026-12-04 · **Por:** Claude · **Rama:** `claude/awesome-franklin-ejyjl0`

## Estado actual
- Repositorio `emiiramoos/Silkka-Sports`: estaba **vacío** al iniciar, así que no había trabajo previo que preservar. Es **público** (ADR-0009).
- Supabase local funcionando (Docker) con 4 migraciones aplicadas y seed ficticio.
- App web funcional y conectada al backend local real (sin datos estáticos).
- **Revisión independiente 001 de ChatGPT recibida y atendida.** Están corregidos todos los hallazgos altos y la mayoría de los medios (detalle en §Registro de revisiones).
- Pruebas reales (2026-12-04): 46 unitarias ✔, 53 de aislamiento y permisos ✔, 6 pasos E2E ✔, lint de BD sin hallazgos y typecheck sin errores.
- Gasto: **$0**.

## Integración con ChatGPT (estado real)
| Punto | Resultado |
|---|---|
| Plugin en Claude Code | ✅ **Codex** (`/codex:review`, `/codex:rescue`, `codex-dispatch`) |
| CLI de Codex | ✅ `@openai/codex` instalado en el contenedor (gratis) |
| Red | ✅ Entorno `silkka-sports` con los hosts de OpenAI (aprobado por el propietario) |
| Autenticación | ✅ Completada por el propietario con su cuenta de ChatGPT (login por dispositivo, tercer intento). Sin API key y sin costo adicional por API. |
| Comunicaciones | 1 solicitud enviada (`REQUEST-001`) y 1 respuesta recibida (`RESPONSE-001`, transcripción fiel). |

**Canal alterno:** GitHub. Las solicitudes viven en `docs/reviews/REQUEST-NNN.md` y las respuestas en `RESPONSE-NNN.md`.

## Distribución de responsabilidades
| Área | Responsable | Revisor |
|---|---|---|
| Arquitectura, BD, RLS, auth, integraciones, pruebas, CI, control de versiones | Claude | ChatGPT |
| Identidad visual, UX/UI, sistema de diseño v1, frontend de experiencia | ChatGPT | Claude |
| Auditoría de seguridad y de código, revisión de arquitectura | ChatGPT | Claude |
| Estrategia comercial, análisis financiero, investigación de proveedores | ChatGPT | Propietario |
| Gastos, decisiones empresariales, logo oficial, producción | Propietario | — |

## Pendientes del propietario
1. Logotipo oficial (P-02).
2. **Decisión sobre el IVA (P-03).** La revisión mostró que, si los precios incluyen IVA, se necesitan **4** clientes promedio en vez de 3 para superar el 30% de margen tras amortizar (ver `BUSINESS_MODEL.md` §Sensibilidad al IVA).
3. Evaluar volver privado el repositorio (P-04).

## Siguientes pasos (Claude, sin costo)
R-02 (re-revisión de la migración 0400 por ChatGPT), T-16 (permisos por liga), T-01/T-02 (CRUD), T-03 (calendario persistido con duración y disponibilidad), T-06 (plantilla del árbitro), T-08 (invitaciones), T-10 (exportación). Ver `BACKLOG.md`.

## Registro de revisiones de ChatGPT
| # | Fecha | Alcance | Observaciones | Acciones |
|---|---|---|---|---|
| 001 | 2026-12-04 | `REQUEST-001`: seguridad multi-tenant, arquitectura, motor, finanzas y diseño (commit `1974572`) | `RESPONSE-001.md`: 0 críticos, 6 altos, 8 medios y 4 bajos | Migración `20261204000400`, motor, portal y 36 pruebas nuevas (detalle abajo) |

### Seguimiento de la revisión 001
✅ corregido y probado · 🟡 parcial (el resto está en BACKLOG) · 📝 documentado · ➡️ trasladado

| Hallazgo | Estado | Qué se hizo | Pendiente |
|---|---|---|---|
| H1 API pública expone columnas internas | ✅ | Vistas `public_matches`, `public_match_events` y `public_venues`. Sin lectura anónima de las tablas base. Marcador visible solo si está aprobado. | Proyecciones para el resto de tablas públicas (S-04) |
| H2 Alcance por liga; eventos incoherentes | ✅ | Los roles acotados fallan cerrado. CHECK de alcance válido. Triggers de equipos del partido y de participantes del evento. | Permisos propios por liga (T-16) |
| H3 Escrituras durante la suspensión | ✅ | Bloqueo en `UPDATE/DELETE` de ligas, equipos y jugadores y en altas y bajas de membresías; `organization_id` inmutable | — |
| H4 Cupos por reactivación y concurrencia | ✅ | Se cuentan las reactivaciones. Candado `pg_advisory_xact_lock` por organización. Tenant inmutable. | Prueba concurrente automatizada (Q-03) |
| H5 Vista de jugadores y correlación | ✅ | La edad desconocida cuenta como menor. El nombre de un menor requiere consentimiento y perfil público. Sin `sport_code`. `is_minor` es `STABLE`. | — |
| H6 Flujo de resultados evitable | ✅ | Trigger `protect_match_result`; nuevas RPC `correct_match_result` y `set_match_status`. El árbitro no recaptura. Marcador obligatorio (CHECK y RPC). | — |
| M7 Grants de organización y suscripción | ✅ | `UPDATE` por columna en organizaciones. Sin `UPDATE` directo de suscripciones (ni superadmin). | — |
| M8 Facturación vencida con escritura | 🟡 | `org_is_writable` usa `trial_ends_at` + `grace_days` y `grace_ends_at`. La RPC administrativa usa `grace_days` del plan. | Prestaciones del plan en la BD (T-17); job de transiciones (T-13) |
| M9 Patrocinios y auditoría | ✅ | Importes solo para finanzas (`sponsor_contracts`). La auditoría redacta tokens y datos de contacto, incluido el historial local. | Política de retención (S-05) |
| M10 RPC revelan existencia | ✅ | Misma respuesta para inexistente y ajeno; bloqueo de fila solo tras autorizar | — |
| M11 Límite de filas y mezcla de competiciones | 🟡 | El portal pagina los partidos (sin tope de 1,000) | Selector de competición y paginación del directorio y del superadmin (T-18) |
| M12 Empate decidido por orden alfabético | ✅ | `unresolvedTie`/`tieGroup`. `qualifiers` deja pendientes las plazas en disputa. El enfrentamiento directo se omite con partidos pendientes. | Mostrarlo en la UI (T-20) |
| M13 Localía y choques de cancha | 🟡 | Localía exacta con número impar (orientación cíclica) | Duración, disponibilidad y zona horaria (T-03) |
| M14 IVA y comisiones | 📝 | `BUSINESS_MODEL.md` modela ambos escenarios por separado | Decisión del propietario (P-03); tarifa de Billing por verificar |
| L15 `FORCE RLS` e inventario | 🟡 | `FORCE` en todas las tablas. Pruebas de catálogo (`FORCE`, escritura de `anon`, `search_path`). | Ejecución por función en `app` (S-05) |
| L16 Contratos del cuadro | 🟡 | Se rechazan duplicados | Origen de participantes y desempate de series (T-19) |
| L17 Servicios solo con necesidad | ✅ | Ya era la política (`PROVIDERS.md`); sin cambios | — |
| L18 Identidad visual v1 | ➡️ | Propuesta aceptada como base de D-01 (paleta "noche de estadio", lima con texto tinta, Barlow Condensed autohospedada, contraste validado en el portal) | Implementación con ChatGPT como líder de diseño (D-01) |

## Archivos de este bloque
`supabase/migrations/20261204000400_review_001_hardening.sql`, `supabase/tests/review-001.test.ts`, `supabase/tests/tenant-isolation.test.ts`, `packages/shared/src/{scheduler,standings,knockout}.ts`, `packages/shared/src/review-001.test.ts`, `packages/types/src/database.ts`, `apps/web/src/lib/league-data.ts`, `docs/reviews/RESPONSE-001.md` y `docs/*`.
