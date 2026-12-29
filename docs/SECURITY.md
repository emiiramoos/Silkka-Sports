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
| Contraseñas | Mínimo 10 caracteres con letras y dígitos, exigido por el servidor en los dos sitios | `entorno.mjs` (`ACCESO`) y `revisar.mjs` |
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

## Lista del propietario (revisada el 2026-12-23)

Cada punto se comprobó en el código, en la base local o contra el sitio de pruebas publicado, sin sesión.

| Punto | Estado | Cómo está |
|---|---|---|
| Ocultar API keys | ✅ | El paquete publicado solo lleva la llave pública. Las menciones a `service_role` y `sb_secret_` son texto de la librería de Supabase |
| Eliminar secretos de Git | ✅ | Historial completo (241 commits) sin llaves; GitHub bloquea subir secretos (secret scanning y push protection encendidos) |
| Llave pública para la BD | ✅ | `VITE_SUPABASE_ANON_KEY`; nunca la privilegiada |
| Row level security | ✅ | 62 de 62 tablas con RLS habilitado y forzado |
| Encriptar datos sensibles | ✅ | CURP: solo HMAC con pimienta y versión enmascarada. Enlaces y códigos: hash. En disco cifra Supabase (AES-256). Respaldos cifrados con GPG. Teléfono y fecha de nacimiento quedan legibles para quien tiene permiso en su liga |
| Forzar la autenticación | ✅ | 53 de 72 tablas y vistas rechazan por completo al visitante; las 19 restantes son las públicas (planes, ligas, resultados) |
| Restringir el acceso a registros | ✅ | `tenant-isolation`, `review-001`, `review-002` y otras |
| Bloquear manipulación de campos | ✅ | Permisos por columna, disparadores y RPC; `organization_id` inmutable |
| Proteger la sesión y las cookies | ✅ | No hay cookies de sesión: Supabase la guarda en el navegador y vence cada hora con renovación rotativa. La CSP impide ejecutar scripts ajenos, que es como se roba una sesión guardada así. «Cerrar sesión en todos los dispositivos» |
| Contraseñas con hash | ✅ | bcrypt en Supabase Auth; Silkka nunca las ve |
| Contraseña mínima | ✅ corregido | El servidor de pruebas aceptaba 6 caracteres; ahora exige 10 con letras y números (`ACCESO` en `scripts/hosted/entorno.mjs`) |
| Cambiar la contraseña | ✅ nuevo | Con una sesión de más de un día pide un código por correo, y siempre avisa por correo del cambio |
| Rate limiting | ✅ | Límites de Supabase Auth, contacto, avisos de falla, correos y webhook |
| Bots | ✅ | Turnstile en registro, entrada, recuperación y contacto. Sin él el servidor responde `captcha_failed` |
| Parametrizar consultas | ✅ | PostgREST y RPC; ninguna función con SQL dinámico de datos de usuario |
| Validar entradas | ✅ | Restricciones y RPC en la BD; la pantalla solo ayuda |
| Sanitizar contenido | ✅ | React escapa todo; no hay `dangerouslySetInnerHTML`, `innerHTML` ni `eval` |
| Restringir archivos | ✅ | Tipos y tamaño por bucket (200–300 KB, solo imágenes) y políticas por organización; fotos de jugadores privadas |
| Devolver solo lo necesario | ✅ corregido | Vistas públicas por proyección. Los comunicados ya no revelan el identificador de quien los escribió (migración 7500) |
| Security headers | ✅ | CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP |
| Forzar HTTPS | ✅ corregido | `http://` respondía la página; ahora redirige a `https://`. La base también exige conexión cifrada |
| Escanear dependencias | ✅ | `pnpm audit` en cada subida (0 vulnerabilidades) y Dependabot semanal. Las alertas de Dependabot las enciende el propietario en GitHub |
| Recortar la REST API | ✅ | Lista cerrada de funciones anónimas (`grants-inventory`); GraphQL apagado y sin índice público de la API |
| Aviso de cookies | ✅ | Sin cookies de rastreo ni publicidad: basta «Almacenamiento y cookies» en el pie. Si algún día se agrega analítica o publicidad, hay que pedir permiso antes |

## Pendiente
- Contraseñas filtradas (HIBP): encendido en el sitio definitivo desde el 2026-12-29. Falta decidir el vencimiento de sesión por inactividad (incluido en Pro).
- MFA para propietarios; el superadmin ya confirma los cambios públicos con un código por correo.
- Proyecciones públicas también para ligas, temporadas, competiciones y equipos (S-04; columnas no sensibles).
- Ejecución por función en el esquema `app` (S-05) y política de retención de la auditoría.
- Revisión externa de seguridad (presupuesto $5,000 MXN) y revisión legal de los textos.

## Reporte de vulnerabilidades
Durante el desarrollo, reportar al propietario por un canal privado. No abrir issues públicos con detalles explotables (el repositorio es público).

## Player Plus

Las cinco tablas nuevas tienen RLS habilitado y forzado. Las RPC con privilegios usan search_path vacío y derivan la identidad de auth.uid(). La elegibilidad se comprueba en todos los registros del atleta y la fecha desconocida se trata como menor. El acceso al plan exige una membresía individual sin vencer, una declaración y la aceptación de los términos vigentes. Los partidos se limitan a los equipos de los registros activos del atleta, en sus propias organizaciones, y la sede se obtiene de la vista pública. El navegador conserva las respuestas de aptitud solo en memoria. La BD registra únicamente la fecha de la declaración y la excluye de la auditoría, igual que el consentimiento y la membresía individual. La auditoría de contenido omite el nombre y la cédula del revisor.

## Links de prueba gratis (migración 7600)

- 32 bytes al azar en el fragmento `#t=`. La base guarda solo SHA-256, con índice único que se conserva para siempre: un link no se repite ni se puede volver a leer.
- Se gasta en `claim_trial_link`, con la fila apartada (`for update`): si varias personas lo usan a la vez, lo gana una. Exige correo confirmado. El link queda ligado a la cuenta, no al correo, y un índice único deja una sola prueba por cuenta. Tomar un link y activar el alta comparten candado.
- El trigger `courtesy_spent` impide reabrir una fila tomada, usada o cancelada, aunque falle otra función.
- Crear, cancelar, alargar, dejar activa y cambiar el estado de una suscripción piden el código del superadmin. La bitácora guarda cantidades y motivo, nunca el link.
- La prueba termina en `subscriptions.free_until`. La liga puede leer la fecha, no cambiarla. Al vencer también se cierran el alta a medias, los pases de Coach Pro sin canjear y las fotos de solicitudes pendientes.
- Revisión de GPT en `docs/reviews/REVISION-7600.md`. Riesgos aceptados: el botón de WhatsApp pone el link en la dirección de `wa.me` (es el medio que pidió el propietario), el navegador recuerda el link hasta un día para retomarlo tras confirmar el correo, y quien pierde la respuesta al crear un link debe cancelarlo en la lista.

## Invitaciones y aceptación legal (migración 1000)

- La BD genera 32 bytes aleatorios. Persiste SHA-256 y entrega el valor original solo al crear el enlace. El enlace pone el token en el fragmento `#t=`, que el navegador omite en la solicitud HTTP inicial y en el encabezado `Referer`. La app lo envía en el cuerpo de las RPC de consulta y aceptación. El navegador que inició el flujo conserva temporalmente el enlace para continuar al confirmar el correo y lo borra al aceptar o continuar sin invitación.
- El enlace vigente permite mostrar el correo prellenado en el registro público. Una sesión con otro correo recibe un mensaje genérico. La aceptación valida el correo normalizado y confirmado directamente en Auth. Los perfiles de menores o de edad desconocida requieren un flujo de tutor que sigue pendiente.
- La API carece de acceso a la tabla de invitaciones. La auditoría conserva el evento y su alcance y excluye el token, su hash y el correo. La fila se bloquea al aceptar y un candado de organización serializa la creación y el límite de pendientes.
- Las tres tablas del bloque aplican RLS habilitado y forzado. Las aceptaciones legales solo se insertan por RPC. Los permisos y triggers protegen las versiones publicadas y los recibos. La configuración local activa la confirmación de correo y Mailpit recibe los mensajes de prueba.

## Delegación administrativa (migración 1200)

El catálogo usa RLS forzado. Las funciones privilegiadas fijan un `search_path` vacío y las RPC nuevas requieren una sesión autenticada. El propietario es el único que puede invitar administradores y editar permisos de otras cuentas. La base valida el catálogo y conserva la auditoría de la membresía con ambos arreglos. Las invitaciones de propietario se bloquean y no se altera la protección del último dueño.

El cupo se comprueba en las altas directas y en las invitaciones. Un candado consultivo por organización serializa reserva y aceptación. Una fila privada en `app.admin_capacity_serialization` obliga a reintentar una reserva concurrente si PostgreSQL detecta una instantánea fija obsoleta. Las políticas deportivas de lectura conservan sus predicados. El alcance por liga solo habilita las operaciones previamente admitidas y los importes siguen protegidos por permisos de lectura separados de los de registro. El mapa completo está en [PERMISSIONS.md](PERMISSIONS.md).
