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

### ADR-0013 · Solo futbol al lanzar; multideporte diferido con puertas abiertas — Aceptada (propietario, 2026-12-04)
El lanzamiento es solo de futbol y se mantendrá así ~1 año; después vendrán americano, tocho, voleibol y basquetbol. Hoy el esquema asume futbol: `modality` (f7/f11), `match_event_type` (goles, tarjetas), posiciones `POR/DEF/MED/DEL`, empates y diferencia de goles en `StandingsConfig`, y contenido de Player Plus redactado para futbol. **No se generaliza ahora** (costo sin beneficio inmediato). Reglas para no cerrar la puerta: (1) el código nuevo concentra lo específico del futbol en un solo lugar (reglas de la liga en `leagues.settings`/`competitions.rules`, catálogo de posiciones y eventos en `packages/shared`) en vez de dispersarlo en pantallas; (2) nada de textos "fútbol" codificados donde un dato de la liga sirva; (3) cuando llegue el segundo deporte: columna `sport` en `leagues` (por omisión `soccer`), perfiles de deporte en `packages/shared` (marcador por goles, puntos o sets; periodos; plantilla; posiciones; eventos; tabla sin empates o por porcentaje) y migraciones nuevas que amplíen los enums sin romper los datos.

### ADR-0014 · Una persona, una cuenta; roles por organización — Aceptada
Cada persona tiene una sola cuenta y acumula roles por organización (`memberships`, `referees.user_id`, `athletes.user_id`). Player Plus es una membresía de la cuenta del jugador, no otra cuenta. El equipo Silkka usa cuentas normales con permiso de plataforma (`platform_admins`), y se propone separar `superadmin`, `support` y `operations` (bloque F). Al entrar, la app lleva a cada quien a su pantalla según su rol y ofrece un selector cuando tiene varios. Detalle en `PRODUCT_EXPERIENCE.md`.

### ADR-0015 · Registro de jugadores al partido por QR — Aceptada (propietario, 2026-12-07)
Antes de cada partido, el árbitro escanea el QR de la credencial de cada jugador. **Solo los jugadores registrados así quedan en el acta**, y solo ellos pueden tener goles o tarjetas. Reglas de diseño:
1. **Funciona sin señal.** Con conexión, el árbitro descarga las plantillas de sus partidos: nombre, número, foto, estado de suspensión y la huella (hash) del código. Cada escaneo se valida en el teléfono y se sincroniza después, igual que el acta.
2. **El QR no lleva datos personales.** Solo contiene un código aleatorio, que se puede revocar y volver a emitir.
3. **Contra la suplantación,** al escanear aparece la foto grande del jugador para que el árbitro la compare. Por eso la foto es requisito de la credencial (T-09).
4. **Respaldo sin celular.** Hay credencial imprimible en PDF. Si no hay QR, el árbitro puede buscar al jugador por nombre, pero **solo entre los que tienen credencial activa**. Ese registro queda marcado como "sin QR" para que el organizador lo revise, y cada liga decide si lo permite.
5. **Lector compatible con iPhone.** Usa `BarcodeDetector` donde exista y, si no, una librería gratuita de lectura de QR.
6. **Llegadas tarde.** Se permite registrar jugadores durante el partido según la regla que configure la liga.
7. **Suspensiones.** El escaneo bloquea a los suspendidos. Sin señal se usa el estado al momento de descargar, y al sincronizar se marcan los conflictos.

### ADR-0016 · Identidad por CURP e inscripción por equipo (fase 1, 2026-12-14)

T-31 amplía ADR-0004. Para reconocer a la misma persona en varias organizaciones, `athletes` guarda una huella HMAC-SHA256 del CURP normalizado, su máscara y la fecha de asignación. La pimienta vive en el esquema privado. La comparación de huellas ocurre en la base de datos y el personal consulta la máscara de sus jugadores.

A partir de los 18 años, el jugador puede solicitar su inscripción con correo confirmado, documentos vigentes aceptados, consentimiento para el uso del CURP y foto. La aprobación corresponde a quien tiene `sports.manage` en la organización. La aprobación reutiliza el atleta y crea una inscripción con credencial y membresía del equipo. Continúan aplicando el cupo del plan y el límite de una inscripción activa por liga. Para menores se conserva el alta por el organizador y el requisito de consentimiento del tutor para asignar CURP.
