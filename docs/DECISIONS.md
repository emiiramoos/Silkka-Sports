# Decisiones (ADR)

Formato: contexto → decisión → consecuencias. Estado: Aceptada / Propuesta / Reemplazada.

### ADR-0001 · Monorepo pnpm, monolito modular — Aceptada (2026-12-03)
Un repositorio con `apps/web`, `packages/{shared,ui,types}` y `supabase/`. Sin microservicios en el MVP. pnpm por velocidad y workspaces estrictos.

### ADR-0002 · Supabase como backend, con seguridad en PostgreSQL — Aceptada
RLS en todas las tablas de cliente, helpers `SECURITY DEFINER` en el esquema privado `app` y operaciones de negocio por RPC. Evita un backend propio en el MVP y mantiene la autoridad en la BD.

### ADR-0003 · FK compuestas `(organization_id, id)` — Aceptada
Garantizan por construcción que ninguna relación cruce tenants. Costo: claves algo más verbosas.

### ADR-0004 · Identidad deportiva global sin PII (`athletes`) — Aceptada
Permite conservar el historial entre ligas sin compartir datos privados entre organizaciones. Vincular un atleta existente con otra organización requerirá el consentimiento del jugador (flujo de "reclamar perfil", pendiente).

### ADR-0005 · Suspensión = solo lectura, nunca borrado — Aceptada
Triggers bloquean las escrituras cuando la suscripción está `suspended` o `canceled`; la lectura y la exportación siguen disponibles.

### ADR-0006 · Eventos idempotentes con `client_event_id` — Aceptada
Base del modo offline arbitral: reenviar no duplica.

### ADR-0007 · Tabla de posiciones calculada con `packages/shared` — Aceptada (revisable)
Hoy se calcula en el cliente a partir de los partidos aprobados. Se materializará en la BD cuando el volumen lo exija (BACKLOG T-12).

### ADR-0008 · Sin CDN de fuentes ni librerías de UI pesadas — Aceptada
Tipografía de sistema (rendimiento y privacidad) y CSS propio con tokens. La identidad final depende de ChatGPT y del logo oficial.

### ADR-0009 · Repositorio público — Aceptada por el propietario (2026-12-03)
El repositorio `emiiramoos/Silkka-Sports` es **público**. Se advirtió del riesgo para la propiedad intelectual y la confidencialidad del modelo de negocio, y el propietario decidió continuar así. Consecuencias: el código y los documentos son visibles para terceros; nunca se versionan secretos; el seed solo contiene credenciales locales ficticias. **Recomendación:** hacerlo privado antes del piloto (gratis en GitHub).

### ADR-0010 · Supabase CLI 3.x con `config.jsonc` y stack clásico — Aceptada
El CLI ofrece un "stack experimental"; se mantiene el estable.

### ADR-0011 · Entorno cloud separado para la integración con ChatGPT — Aceptada (propietario)
Se creó el entorno `silkka-sports`, que solo permite los hosts de OpenAI necesarios para el login y uso del CLI de Codex.

### ADR-0012 · Facturación simulada hasta aprobación — Aceptada
`subscriptions.provider = 'simulated'`. Stripe se integrará primero en modo test, por webhook en un Worker con service role.
