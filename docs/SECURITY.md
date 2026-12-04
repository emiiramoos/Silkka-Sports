# Seguridad

## Controles implementados (verificados con pruebas)
| Control | Implementación | Prueba |
|---|---|---|
| Aislamiento multi-tenant | RLS en todas las tablas de cliente, FK compuestas `(organization_id, id)` y `FORCE RLS` | `tenant-isolation.test.ts` (27) + `review-001.test.ts` (26) |
| Mínimo privilegio | Se revocan los grants por defecto de Supabase y se otorgan por tabla y operación | idem |
| Escalada de privilegios | Altas por RPC y confirmación de correo para invitaciones. Roles delegables y último propietario protegidos en la BD | "no puede auto-asignarse un rol" |
| Suscripción no editable por el cliente | Solo superadmin (RPC auditada) o backend con service role | "no puede cambiar su propia suscripción" |
| Funciones privilegiadas seguras | `SECURITY DEFINER` + `set search_path = ''` + nombres calificados; `supabase db lint` sin hallazgos | CI |
| Inyección SQL | Solo API parametrizada (PostgREST/RPC); sin SQL dinámico con datos de usuario | revisión |
| XSS | React escapa por defecto; los comunicados se renderizan como texto plano; prohibido `dangerouslySetInnerHTML` (AGENTS.md) | revisión |
| Datos de menores | Vista pública con iniciales y sin foto si no hay consentimiento | "protección de menores" |
| QR sin PII | Token opaco aleatorio; validación solo intra-organización | "valida credenciales QR" |
| Idempotencia offline | `UNIQUE (match_id, client_event_id)` | test BD + E2E |
| Auditoría | Triggers en tablas críticas e intervenciones de superadmin | "bloquea escrituras…" |
| Secretos | `.env*` ignorados; llaves locales leídas de `supabase status`; sin service role en frontend | `.gitignore` |
| Contraseñas | Mínimo 10 caracteres con letras y dígitos (GoTrue) | config |
| Lectura pública por proyección | Vistas con columnas explícitas; sin acceso anónimo a tablas base de partidos, eventos y sedes | `review-001.test.ts` [H1] |
| Roles acotados | Membresías con liga/equipo no heredan poderes de la organización (fallan cerrado) | [H2] |
| Coherencia de partidos y eventos | Triggers: equipos de la liga de la competición; evento con equipo del partido y jugador de ese equipo | [H2] |
| Tenant inmutable | `organization_id` no cambia en ninguna tabla de cliente, ni siquiera desde el backend | [H2] |
| Solo lectura por impago, completo | `INSERT/UPDATE/DELETE` bloqueados en todas las tablas de cliente (incluye ligas, equipos, jugadores y membresías); usa fechas reales de prueba y gracia | [H3], [M8] |
| Cupos del plan | Altas **y** reactivaciones; candado por organización contra carreras | [H4] |
| Flujo de resultados | Columnas oficiales solo por RPC; captura, aprobación y corrección separadas; marcador obligatorio | [H6] |
| Respuestas indistinguibles | Las RPC responden igual a "no existe" y "no autorizado" | [M10] |
| Auditoría sin PII | Se omiten tokens de credencial, contacto y fecha de nacimiento | [M9] |
| Resultados oficiales inalterables por escritura directa | Nota, equipos, competición, eventos y borrado (también en cascada) protegidos; anulación por RPC con motivo | `review-002.test.ts` [A2] |
| RPC con bloqueo verificado | Filtro de autorización, bloqueo de fila, nueva verificación y matriz de transiciones | [A3] (la carrera entre dos sesiones aún no está automatizada) |
| Vistas de solo lectura | Sin `INSERT/UPDATE/DELETE` para los roles de API (verificado con `has_table_privilege`) | [002-M6] |
| Catálogo | `FORCE RLS` en todas las tablas de `public`, sin escritura de `anon` y `search_path` fijo en `SECURITY DEFINER` (verificado por consulta al catálogo) | [L15] |

## Pendiente antes de producción (BACKLOG)
- **Rate limiting:** límites de GoTrue (configurables en `config.jsonc`), más Cloudflare (WAF/rate limit) frente a los endpoints públicos y un límite por usuario en las RPC sensibles.
- Validación de archivos en Storage: tipos MIME permitidos, tamaño máximo, ruta `org_id/…` y políticas por organización.
- Headers de seguridad (CSP estricta, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) mediante `_headers` de Cloudflare Pages.
- MFA opcional para propietarios y obligatorio para superadmins.
- Verificación de email obligatoria en producción (`enable_confirmations`).
- Monitoreo (Sentry plan gratuito) y alertas.
- Dependabot y `pnpm audit` en la CI.
- Proyecciones públicas también para ligas, temporadas, competiciones, equipos y comunicados (hoy anónimo lee sus tablas base; columnas no sensibles) (S-04).
- Ejecución por función en el esquema `app` en vez de grant general (S-05).
- Política de retención de la auditoría.
- Revisión externa de seguridad (presupuesto $5,000 MXN, Fase 7) y pentest de RLS.
- Política de retención y derechos ARCO (LFPDPPP), aviso de privacidad, consentimiento de tutores: revisión legal (Fase 7).

## Reporte de vulnerabilidades
Durante el desarrollo, reportar al propietario por un canal privado. No abrir issues públicos con detalles explotables (el repositorio es público).

## Player Plus

Las cinco tablas nuevas tienen RLS habilitado y forzado. Las RPC con privilegios usan search_path vacío y derivan la identidad de auth.uid(). La elegibilidad se comprueba en todos los registros del atleta y la fecha desconocida se trata como menor. El acceso al plan exige una membresía individual sin vencer, una declaración y la aceptación de los términos vigentes. Los partidos se limitan a los equipos de los registros activos del atleta, en sus propias organizaciones, y la sede se obtiene de la vista pública. El navegador conserva las respuestas de aptitud solo en memoria. La BD registra únicamente la fecha de la declaración y la excluye de la auditoría, igual que el consentimiento y la membresía individual. La auditoría de contenido omite el nombre y la cédula del revisor.

## Invitaciones y aceptación legal (migración 1000)

- La BD genera 32 bytes aleatorios. Persiste SHA-256 y entrega el valor original solo al crear el enlace. El enlace pone el token en el fragmento `#t=`, que el navegador omite en la solicitud HTTP inicial y en el encabezado `Referer`. La app lo envía en el cuerpo de las RPC de consulta y aceptación. El navegador que inició el flujo conserva temporalmente el enlace para continuar al confirmar el correo y lo borra al aceptar o continuar sin invitación.
- El enlace vigente permite mostrar el correo prellenado en el registro público. Una sesión con otro correo recibe un mensaje genérico. La aceptación valida el correo normalizado y confirmado directamente en Auth. Los perfiles de menores o de edad desconocida requieren un flujo de tutor que sigue pendiente.
- La API carece de acceso a la tabla de invitaciones. La auditoría conserva el evento y su alcance y excluye el token, su hash y el correo. La fila se bloquea al aceptar y un candado de organización serializa la creación y el límite de pendientes.
- Las tres tablas del bloque aplican RLS habilitado y forzado. Las aceptaciones legales solo se insertan por RPC. Los permisos y triggers protegen las versiones publicadas y los recibos. La configuración local activa la confirmación de correo y Mailpit recibe los mensajes de prueba.

## Delegación administrativa (migración 1200)

El catálogo usa RLS forzado. Las funciones privilegiadas fijan un `search_path` vacío y las RPC nuevas requieren una sesión autenticada. El propietario es el único que puede invitar administradores y editar permisos de otras cuentas. La base valida el catálogo y conserva la auditoría de la membresía con ambos arreglos. Las invitaciones de propietario se bloquean y no se altera la protección del último dueño.

El cupo se comprueba en las altas directas y en las invitaciones. Un candado consultivo por organización serializa reserva y aceptación. Una fila privada en `app.admin_capacity_serialization` obliga a reintentar una reserva concurrente si PostgreSQL detecta una instantánea fija obsoleta. Las políticas deportivas de lectura conservan sus predicados. El alcance por liga solo habilita las operaciones previamente admitidas y los importes siguen protegidos por permisos de lectura separados de los de registro. El mapa completo está en [PERMISSIONS.md](PERMISSIONS.md).
