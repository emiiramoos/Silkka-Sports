# Roadmap

| Fase | Contenido | Estado |
|---|---|---|
| 0 — Preparación | GitHub, integración ChatGPT, arquitectura, documentación, BD, permisos, MVP, entorno local, backlog | ✅ (la integración con ChatGPT espera el login del propietario) |
| 1 — Fundamentos | Proyecto, sistema de diseño v0, BD, auth, multi-tenancy, roles, navegación | 🟡 Sistema de diseño pendiente de la propuesta de ChatGPT y del logo oficial |
| 2 — Administración deportiva | CRUD de ligas, temporadas, categorías, equipos, jugadores (importación CSV), árbitros, sedes, reglamentos | 🟡 BD lista; UI pendiente |
| 3 — Motor de competiciones | Generar y guardar calendarios, reprogramar, resultados, tabla, estadísticas, liguilla, sanciones automáticas | 🟡 Lógica lista; persistencia y UI pendientes |
| 4 — Experiencia comercial | Landing, registro, planes, Stripe en modo test, límites, onboarding, superadmin | 🟡 Parcial (cobro simulado) |
| 5 — Pública y arbitral | Portales, perfiles, credenciales QR, panel arbitral, PWA, offline progresivo | 🟡 Base funcional |
| 6 — Finanzas del organizador | Inscripciones, adeudos, cuotas, patrocinadores, reportes | 🟡 BD lista |
| 7 — Validación comercial | Carga, seguridad externa, legal, producción, respaldos, monitoreo, piloto con 3 ligas reales | ⏳ Requiere gastos aprobados |
| 8 — Expansión | Stripe Connect, comisiones, publicidad, apps nativas, nuevos deportes (americano, tocho, voleibol y basquetbol ~1 año después del lanzamiento, ADR-0013) | ⏳ |

**Orden por usuario (2026-12-04, revisión de punta a punta):** A cuentas, invitaciones y legal básico → B armador de ligas → C día de partido → D jugador y aficionado → E dinero del organizador → F equipo Silkka; frente legal en paralelo (`LEGAL.md`). Detalle en `PRODUCT_EXPERIENCE.md`; resumen para el propietario en `ESTADO.md`. Solo futbol al lanzar (ADR-0013).
