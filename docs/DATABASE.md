# Base de datos

PostgreSQL 17 (Supabase). Las migraciones en `supabase/migrations/` son la fuente de verdad. Los tipos de TypeScript se generan con `pnpm types:generate`.

## Migraciones
| Archivo | Contenido |
|---|---|
| `20261203000100_core_tenancy.sql` | Tipos, perfiles, superadmins, planes, organizaciones, suscripciones, membresías, auditoría, helpers de seguridad, `create_organization()` |
| `20261203000200_sports_domain.sql` | Ligas, temporadas, competiciones, sedes, equipos, atletas, jugadores, historial, árbitros, partidos, eventos, sanciones, comunicados, patrocinadores, finanzas, límites de plan, vistas públicas, RPC de partido y credencial |
| `20261203000300_plans_and_platform.sql` | Planes iniciales, configuración global, gastos de plataforma, soporte, `platform_metrics()`, `admin_set_subscription_status()` |
| `20261204000500_review_002_hardening.sql` | Re-revisión 002: lectura interna cerrada para roles acotados a liga; resultados oficiales protegidos (nota, equipos, competición, eventos y borrado, también en cascada); RPC con bloqueo y nueva verificación; `void_match_result`; edición de la organización solo si es escribible; fechas obligatorias y `past_due` con plazo; cupo de organizaciones serializado; auditoría de jugadores con campos permitidos; vistas de solo lectura; protección contra el cambio de padre en registros con dependencias |
| `20261204000400_review_001_hardening.sql` | Endurecimiento por la revisión 001: vistas públicas de partidos/eventos/sedes, roles acotados que fallan cerrado, validación de equipos y eventos, `organization_id` inmutable, bloqueo por suscripción en todas las escrituras, cupos por reactivación y con candado, flujo de resultados solo por RPC, grants por columna, auditoría sin PII, `FORCE RLS` en todas las tablas |
| `20261204001000_accounts_invitations_legal.sql` | Invitaciones con alcance y expiración, activación de membresías, documentos legales versionados, recibos inmutables y términos requeridos al crear una organización |
| `20261204001200_delegated_admins.sql` | Catálogo, cupos, asignación y auditoría de permisos de administradores delegados |
| `20261207001300_league_builder.sql` | Zona horaria, disponibilidad de sedes, canchas numeradas y publicación y regeneración transaccionales |
| `20261207001400_credentials_checkin.sql` | Cupos y compra simulada de credenciales, vigencias, plantilla arbitral, registro idempotente, revisión y regla de captura |

## Entidades principales

```text
organizations 1─* memberships *─1 auth.users
organizations 1─1 subscriptions *─1 plans
organizations 1─* leagues 1─* seasons 1─* competitions 1─* matches 1─* match_events
leagues 1─* teams 1─* players *─1 athletes (identidad deportiva global, sin PII)
organizations 1─* referees ─(user_id)→ auth.users
organizations 1─* credential_purchases
players 1─* player_credentials
matches 1─* match_checkins *─1 players
organizations 1─* venues, sanctions, announcements, sponsors, finance_entries, audit_log
```

## Decisiones de modelado
- **Importes en centavos** (`integer` o `bigint`) y moneda `char(3)`.
- **`athletes` vs `players`:** `athletes` guarda solo el `sport_code` (SLK-XXXXXXXXXX), el vínculo opcional con la cuenta del jugador y su consentimiento de perfil público. Los datos personales (nombre, nacimiento, contacto, tutor) están en `players`, por organización. El historial deportivo se conserva al cambiar de equipo (`player_team_history`) o de liga.
- **Credencial QR:** `players.credential_token` es un token aleatorio opaco (18 bytes) y rotable. El QR contiene el prefijo `SLK1.` y el token. `verify_credential()` responde únicamente a staff o árbitros de la misma organización.
- **Eventos idempotentes:** `UNIQUE (match_id, client_event_id)`. Un trigger valida que el equipo del evento juegue el partido y que el jugador pertenezca a ese equipo.
- **Resultados:** las columnas `status`, marcadores, `approved_by/at` y `submitted_at` solo cambian por las RPC (trigger `protect_match_result`). Un partido nuevo se crea `scheduled` y sin resultado.
- **Tenant inmutable:** ningún registro cambia de `organization_id` (trigger en todas las tablas de cliente).
- **Configuración flexible:** `leagues.settings` y `competitions.rules` en JSONB (puntos, desempates, aprobación de resultados, amarillas para suspensión).
- **Borrado:** las organizaciones no se borran por impago; los registros deportivos se archivan (`status = 'archived'`).

## Vistas públicas (sin datos sensibles)
- `public_organizations`: organizaciones activas con ligas públicas.
- `public_players`: nombre deportivo o abreviado, número, posición y equipo. A los **menores sin consentimiento del tutor** se les muestran solo iniciales y nunca foto.
- `public_sponsors`: sin importes.
- `public_matches`: sin notas ni aprobador; el marcador solo aparece cuando el partido está `approved` o `forfeit` (los estados internos se publican como `scheduled`).
- `public_match_events`: goles y tarjetas de partidos aprobados; sin notas ni autor.
- `public_venues`: nombre y dirección de sedes con partidos en competiciones públicas.
- `sponsor_contracts` (solo finanzas): importes de patrocinio.

Desde la migración 0400 el visitante anónimo **no** lee las tablas base `matches`, `match_events` ni `venues`. A un jugador con fecha de nacimiento desconocida se le trata como menor. El nombre completo de un menor se publica solo con consentimiento del tutor **y** perfil público, y el `sport_code` global ya no se expone.

## RPC
| Función | Quién | Qué hace |
|---|---|---|
| `create_organization(name, slug, plan)` | autenticado | Crea org + owner + suscripción en prueba (máx. 5 por usuario) |
| `submit_match_result(match, home, away, note)` | árbitro asignado o staff | Captura el resultado (ambos marcadores obligatorios). El árbitro solo en `scheduled`/`in_progress`; el staff también recaptura `submitted`. Aprobación según configuración |
| `approve_match_result(match)` | staff | Aprueba el resultado capturado |
| `correct_match_result(match, home, away, administrativo, motivo)` | staff | Corrige o fija un resultado administrativo (`forfeit`); motivo obligatorio, auditado |
| `void_match_result(match, motivo)` | staff | Anula un resultado capturado u oficial (queda `cancelled` sin marcador). Sustituye al borrado directo |
| `set_match_status(match, estado, motivo)` | staff | Programar, iniciar, suspender o cancelar (sin resultado); motivo obligatorio para suspender o cancelar |
| `verify_credential(token)` | staff o árbitro de la org | Consulta la ficha y la sanción a partir del token |
| `credential_balance(p_org)` | `sports.manage` o `finance.view` | Cupos, consumo, saldo y precios en centavos |
| `purchase_credentials(p_org, p_quantity)` | `finance.manage` | Compra simulada de un paquete del plan |
| `activate_player_credentials(p_org, p_players)` | `sports.manage` | Activación o renovación transaccional de 12 meses |
| `rotate_player_credential(p_player)` | `sports.manage` | Reemite el token |
| `my_credentials()` | Cuenta vinculada al atleta | Devuelve solo las fichas propias |
| `referee_match_roster(p_match)` | Árbitro asignado o `results.manage` | Plantilla con vigencia, suspensión y SHA-256 del token |
| `sync_match_checkins(p_match, p_items)` | Árbitro asignado o `results.manage` | Lotes de hasta 80 registros, idempotentes por UUID de cliente y únicos por partido y jugador |
| `review_match_checkin(p_checkin, p_approve, p_note)` | `results.manage` | Aprueba o rechaza con nota |
| `platform_metrics()` | superadmin | MRR, ARR, totales y estados |
| `admin_set_subscription_status(org, status, motivo)` | superadmin | Cambio auditado, con motivo obligatorio |

## Respaldos y restauración
- **Local:** `supabase db dump` (esquema y datos).
- **Producción (pendiente):** el plan Pro de Supabase incluye respaldos diarios. Además, un dump lógico diario cifrado hacia Cloudflare R2 mediante un Worker con cron, y una prueba de restauración mensual documentada en `DEPLOYMENT.md`. No se activa hasta que exista producción.

## Beneficios, catálogo y cotizaciones (migración 0600)

- `benefit_programs` vincula un programa organizacional a un plan y guarda porcentaje y vigencia. `benefit_categories` contiene mínimos, condiciones, mayoreo y exclusiones. `benefit_program_categories` materializa las asignaciones de cada programa.
- `store_products` guarda precios públicos en centavos de MXN. `store_product_costs` guarda los costos directos con acceso de superadmin. `platform_settings` almacena el margen mínimo bruto como un porcentaje numérico de 0 a 100.
- `partner_agreements` guarda el estado comercial y las notas internas. `public_partner_agreements` proyecta únicamente los datos públicos de convenios activos y vigentes.
- `store_quote_requests` aísla las solicitudes con `organization_id` y guarda el programa, descuento y precios aplicados. La alta se realiza por `create_quote_request`, que devuelve el UUID. Para solicitudes sin producto, los precios y el indicador de margen quedan sin valor. El estado inicial es `commercial_review` para categorías que requieren cotización, categorías especiales o precios por debajo del margen mínimo. Las demás comienzan en `submitted`.
- Para consultar solicitudes de una organización, selecciona explícitamente las columnas concedidas. `admin_store_quote_requests` muestra también el indicador de margen y los datos de excepción, con un filtro de superadmin. Los valores internos de la solicitud quedan excluidos de la auditoría visible al propietario.
- `store_price_quote` calcula el precio y elegibilidad. Si la organización es ajena, inexistente u omitida, devuelve la misma proyección de precio público. `approve_quote_exception` exige una solicitud en revisión y registra el actor y el motivo al pasar a `quoted`.

## Player Plus (migración 0800)

- wellness_documents conserva versiones publicadas inmutables. La versión vigente es la de mayor número con fecha de publicación alcanzada. wellness_consents registra cada aceptación con su fecha y la referencia al documento.
- wellness_readiness conserva una sola fecha de declaración por cuenta. player_plus_memberships conserva una fila por cuenta con el atleta vinculado, estado, precio en centavos y vencimiento en modo simulado.
- wellness_content valida audiencia, posiciones, desfases y referencias numeradas de la lista cerrada. La aprobación requiere nombre, cédula y fecha de revisión.
- activate_player_plus y cancel_player_plus serializan los cambios por cuenta. my_upcoming_matches y my_recent_player_plus_matches proyectan fecha y hora, rival, sede pública y posición de los equipos vinculados a la cuenta. Las declaraciones, los consentimientos y las membresías personales quedan fuera de la auditoría.

## Cuentas, invitaciones y documentos (migración 1000)

- `invitations` pertenece a una organización. Liga, equipo y ficha se vinculan mediante claves compuestas del tenant. La tabla queda cerrada a roles de API. `create_invitation` entrega el token una vez, `list_pending_invitations` muestra los pendientes autorizados y `revoke_invitation` los invalida. La vigencia es de 7 días y `platform_settings.invitations.max_pending` empieza en 50 pendientes por organización.
- `accept_invitation` verifica el correo confirmado y la vigencia bajo bloqueo. Crea la membresía, activa la ficha arbitral o reclama la ficha adulta del jugador según el caso. Un reintento de la misma cuenta conserva el resultado original. `remove_team_member` usa el trigger del último propietario y archiva la ficha arbitral al retirar el último rol de árbitro de la organización.
- `legal_documents` publica versiones inmutables con una fecha. La versión vigente de cada tipo es la publicada de mayor número. `legal_acceptances` registra usuario, documento y fecha una sola vez. Los tres documentos v1 se publican como borradores y las cuentas del seed tienen sus recibos ficticios.
- `my_pending_legal` y `accept_current_legal` derivan la cuenta de la sesión. La aceptación desde la web incluye los identificadores de las versiones mostradas. `create_organization` y `accept_invitation` verifican los documentos requeridos en la BD.

## Administradores delegados (migración 1200)

`plans.max_admins` admite valores de 0 a 20 y se inicializa a 3. `permission_catalog` guarda las claves, grupos y textos de la UI. `memberships.permissions` e `invitations.permissions` son arreglos de claves para `league_admin`. El trigger valida y normaliza las claves. Las filas administrativas anteriores reciben el catálogo inicial. Las invitaciones pendientes de propietario se revocan durante la migración.

`create_invitation` recibe `p_permissions` opcional. `accept_invitation` consume la reserva y copia el arreglo dentro de la misma transacción. `set_admin_permissions` registra el arreglo anterior y el nuevo en `audit_log`. `my_permissions` consulta las claves para la cuenta actual y `can_edit_teams` refleja también si la suscripción permite editar. El mapa de políticas está en [PERMISSIONS.md](PERMISSIONS.md).

## Armador de ligas (migración 1300)

- `organizations.timezone` usa un nombre IANA validado por PostgreSQL y empieza en `America/Mexico_City`. El asistente guarda cualquier cambio de zona al publicar. `venue_availability` guarda intervalos locales por sede y día de la semana (0 es domingo). Cada intervalo abre y cierra el mismo día. La FK compuesta asegura que la sede y el horario pertenezcan a la misma organización.
- `matches.field_number` identifica la cancha numerada dentro de la sede. `duration_minutes` conserva la duración aplicada al guardar el partido. Para detectar choques con partidos anteriores a la migración se usa la duración predeterminada de su modalidad y, si no tienen número, se considera reservada toda la sede. El portal muestra la cancha y la hora de la organización.
- `competitions.rules` guarda `match_duration_minutes` (60 para F7, 105 para F11), `days_between_rounds` (7), `blackout_dates` (fechas ISO), `kickoff_slots` (horas locales en formato HH:MM), `qualifiers` y `group_count`. Una eliminatoria guarda `bracket` con ronda, posición, participantes conocidos y descansos. Los cruces pendientes permanecen en el cuadro hasta conocer los participantes. El avance tras resultados corresponde a T-19.
- `publish_league` confirma liga, temporada, competición, cambios de sede, equipos y partidos en una transacción. Reintentar con el mismo UUID de liga devuelve la liga publicada. `save_league_venue` guarda la sede y reemplaza su disponibilidad dentro de la misma operación. La edición de disponibilidad y zona se aplica a generaciones futuras. Las fechas guardadas conservan su instante original.
- `save_schedule` recibe partidos con `round`, `stage`, `home_team_id`, `away_team_id`, `venue_id`, `field_number` y `scheduled_at` con zona. Serializa las escrituras por organización, bloquea competición y partidos, valida horarios y cruces, y devuelve el total creado. Para reemplazar, exige que no haya partidos en curso, con un resultado o con eventos y borra únicamente los programados. Un error revierte también el borrado. `regenerate_league_schedule` actualiza el calendario y el cuadro de eliminatoria de forma atómica.

### Registro al partido

`require_checkin` se resuelve en competición, liga y valor predeterminado. Con la regla activa, el servidor exige un registro vigente para los jugadores de eventos nuevos. El registro manual y la suspensión detectada al sincronizar se envían a revisión. Rechazar un registro conserva los eventos ya guardados.

El dispositivo contrasta el QR con la huella de la última descarga. La RPC recibe identificadores y método de registro. Así, una reemisión surte efecto en el lector al actualizar su plantilla. La aplicación muestra las renovaciones futuras ya programadas y deshabilita repetirlas desde esa pantalla.
