# Revisión independiente de 5600 · b2d8f4d

Revisión estática, sin ejecutar pruebas ni consultar servicios. Escenarios ficticios. Las referencias SQL usan el sufijo de cada archivo en `supabase/migrations/`. Se consideran las definiciones vigentes, incluidas las sustituciones de 5010, 5100 y 5600.

## Hallazgos

### 1. Alto · Una sesión de superadmin hereda la verificación de otra

`5400_admin_step_up.sql:14-23,36-41,53-72,160-180` · `5600_email_html.sql:379-408`

La sesión A confirma un cambio. Durante 15 minutos, otra sesión B de la misma cuenta puede cambiar precios sin recibir el código, incluso si inició después. Tanto el desafío como `verified_until` dependen solo de `user_id`. Guardar o pedir otro código no prolonga la ventana. Otra verificación correcta sí la renueva.

**Arreglo.** Vincular desafío y autorización al usuario y al `session_id` firmado, exigirlo al consultar, verificar y escribir, y conservar los límites de envío por cuenta. Probar dos sesiones simultáneas, cierre y nuevo inicio. Solo A debe poder guardar hasta el vencimiento.

### 2. Alto · El correo entrega avisos que RLS oculta a administradores de una sola liga

`0400_review_001_hardening.sql:52-64` · `5500_org_notices.sql:52-65,161-167` · `5600_email_html.sql:503-523` · `org-notices.test.ts:17-19,50-51,138-150`

Una administradora limitada a L1 de la organización A recibe completo un aviso de cobro o conducta de A, aunque no puede leerlo ni marcarlo en el panel. El envío filtra por rol y organización, pero omite el alcance. La prueba calcula los destinatarios con la misma omisión.

**Arreglo.** Compartir el criterio de elegibilidad con RLS. Exigir membresía sin liga ni equipo antes de deduplicar y limitar destinatarios. Probar propietario, administrador general, administrador de L1 y propietario de B con una lista esperada independiente. Solo los dos primeros deben recibir correo.

### 3. Medio · El disparador de jugadores aún revela afiliaciones ajenas

`4700_inherited_trigger_hardening.sql:85-126` · `2300_multi_league_players.sql:69-70` · `1200_delegated_admins.sql:498-511` · `inherited-triggers.test.ts:104-126`

La prueba conserva la organización A y cambia solo el equipo. Si el gestor de A indica B y un equipo de B en el alta, el disparador consulta B antes de comprobar permisos. Para un atleta compartido que ya juega en esa liga puede devolver el club y la liga de B. Si solo juega en A, devuelve otro mensaje. El alta se rechaza en ambos casos.

**Arreglo.** Antes de consultar atletas o equipos, descartar cambios de organización y comprobar `sports.manage` sobre el destino para usuarios de la app. Probar los dos casos y un UUID inexistente. Exigir el mismo rechazo sin nombres, detalles ni pistas.

### 4. Medio · Otro disparador de torneos distingue organizaciones con escritura habilitada

`4700_inherited_trigger_hardening.sql:41-44` · `0200_sports_domain.sql:458-466` · `0900_trial_starter_only.sql:91-113` · `inherited-triggers.test.ts:43-57,77-87`

Al intentar crear un torneo en B sin permiso, el control de cupo cede a RLS, pero `competitions_writable` sigue en `BEFORE`. Si B está suspendida devuelve `subscription_not_writable`. Si admite cambios, responde RLS con `42501`. La prueba de suspensión omite torneos.

**Arreglo.** Autorizar antes de consultar la suscripción o diferir esa comprobación hasta después de RLS. Comparar B activa, suspendida e inexistente y conservar el aviso de suspensión para su gestor autorizado.

### 5. Medio · La ausencia de configuración desactiva dos controles

`5400_admin_step_up.sql:28-33,53-60` · `5000_contact_captcha.sql:22-26,40-42` · `5100_contact_inbox.sql:167-172` · `admin-step-up.test.ts:65-74`

Si una rotación deja vacía la llave de Resend, un superadmin sin verificar puede guardar. Si falta el secreto de Turnstile, la RPC acepta contacto sin token aunque la web muestre el widget. Es el comportamiento previsto para desarrollo y también aplica al entorno publicado. No encontré permisos de cliente para alterar Vault.

**Arreglo.** Separar la exigencia de cada control de la disponibilidad de su llave. Permitir la excepción explícita en local. Simular cada ausencia en modo publicado y exigir rechazo sin escrituras.

### 6. Medio · Los envíos pueden agotar la cuota y repetirse sin registro

`5600_email_html.sql:23-35,379-403,425-451,491-539` · `OrgNotices.tsx:89-107`

El contacto público solo guarda mensajes. Un superadmin puede repetir respuestas y avisos sin cuota por actor, destinatario o día. El máximo de diez destinatarios por aviso no protege los 100 correos diarios. Si el proveedor acepta un correo y la transacción falla después, se pierden el registro y los contadores de esa operación. Un reintento puede duplicar el envío.

**Arreglo.** Reservar cuota y registrar cada entrega antes de enviarla desde una cola, con clave de idempotencia y capacidad reservada para Auth y códigos. Simular concurrencia, cuota agotada y pérdida de respuesta tras la aceptación. Verificar una sola entrega por destinatario y operación.

### 7. Medio · El límite global de contacto no protege las peticiones a Turnstile

`4800_contact_throttle.sql:23-29,40-49` · `5010_captcha_ip_lock.sql:14-24` · `5100_contact_inbox.sql:167-181`

Sin `cf-connecting-ip`, el límite previo de 10 intentos en 10 minutos se omite. Con muchas IP, los tokens inválidos también pueden mantener ocupadas conexiones de BD. El límite global de 200 mensajes por hora se consulta después del HTTP. La limpieza de intentos antiguos depende de que una transacción llegue a esa etapa y confirme.

**Arreglo.** Limitar solicitudes antes de la BD en el ingreso confiable, verificar que sustituya la cabecera y cubrir su ausencia. Programar la limpieza. Probar sin IP y con varias IP contra un simulador lento, sin reintroducir el candado global durante HTTP.

### 8. Medio · Los enlaces de correo admiten campos adicionales del remitente

`5100_contact_inbox.sql:156-162` · `0400_review_001_hardening.sql:293-295` · `AdminContact.tsx:141-144` · `AdminClient.tsx:102,116`

La validación acepta una dirección ficticia con el sufijo `?subject=Otro`. Al abrir el enlace, el cliente puede interpretar parámetros de `mailto:` y precargar asunto o copias. El propietario también controla `contact_email`. Esto requiere abrir el enlace. No demuestra inyección de encabezados en Resend.

**Arreglo.** Validar un solo buzón y codificar los caracteres reservados al construir el enlace. Rechazar controles y saltos de línea en el título usado como asunto (`5600_email_html.sql:484-486,513-515`). Probar que solo se abre el destinatario esperado y que un asunto multilínea no llega al proveedor.

### 9. Medio · La tienda puede publicar solo la mitad de un cambio

`AdminStore.tsx:62-77,213-223,264-272` · `5300_editable_plans_programs.sql:91-114`

Si cambia el descuento de un programa y falla la asignación de categorías, queda el descuento nuevo sobre las categorías anteriores. También puede quedar un precio público con el costo anterior. Cada formulario realiza dos transacciones y muestra un único resultado.

**Arreglo.** Guardar cada par en una RPC transaccional con permisos del invocante, RLS y verificación vigentes. Forzar una categoría inexistente o un costo inválido y comprobar que tampoco cambió el primer registro.

### 10. Bajo · Una respuesta incompleta del verificador puede aceptarse

`5000_contact_captcha.sql:56-65` · `5100_contact_inbox.sql:167-170` · `contact-captcha.test.ts:45-49,78-104`

Con HTTP 200 y `{"action":"contact"}`, la comparación de `success` devuelve `NULL`. El `IF NOT` no entra y el mensaje puede guardarse. También se acepta la cadena `"true"`. Depende de la respuesta del verificador, fuera del control directo del formulario.

**Arreglo.** Exigir el booleano JSON verdadero y rechazar todo resultado distinto de `TRUE`. Simular campo ausente, nulo, cadena y acción incorrecta. Esperar `captcha` y cero mensajes.

### 11. Bajo · Los errores del proveedor se copian a la API y al buzón

`5600_email_html.sql:37-41,405-407,446-447` · `AdminContact.tsx:154` · `contact-inbox.test.ts:107-118` · `admin-step-up.test.ts:179-186`

Si el proveedor simulado refleja parte de la solicitud en `message`, los primeros 200 caracteres llegan al superadmin o quedan en `contact_replies.error`. Las pruebas usan un mensaje fijo inocuo. No observé una filtración efectiva de la llave.

**Arreglo.** Mapear errores a códigos locales y validar el formato de `id`. Hacer que el simulador refleje un marcador ficticio y verificar su ausencia en respuestas, tablas y bitácora.

### 12. Bajo · La bitácora no distingue una respuesta de un cambio manual de estado

`1100_contact_messages.sql:58-74` · `5600_email_html.sql:446-451` · `5400_admin_step_up.sql:160-180`

Marcar «Atendido» y contestar generan el mismo evento de estado. Una respuesta fallida solo queda en `contact_replies`, con autor. Cinco errores de código borran el desafío sin evento de bloqueo.

**Arreglo.** Registrar respuesta, resultado y bloqueo con actor e identificadores mínimos. Comparar los tres caminos y comprobar que `audit_log` excluye direcciones, contenido, código, hash y respuesta del proveedor.

### 13. Bajo · El validador de descuentos admite escalones incompletos

`5300_editable_plans_programs.sql:48-68` · `3700_onboarding_v2.sql:14-20,169-173` · `editable-plans.test.ts:31-43`

Un superadmin verificado puede guardar `[{"min_categories":3}]`. Las comparaciones con la clave ausente dan `NULL` y el cálculo omite ese descuento. Si falta el mínimo, también se pierde la referencia para ordenar el siguiente escalón.

**Arreglo.** Exigir las dos claves numéricas con `IS DISTINCT FROM` y validar el orden antes de actualizar el mínimo anterior. Probar objeto vacío, cada clave ausente y un escalón incompleto entre dos válidos.

## Compatibilidad y pruebas

- Sin hallazgos de escalada de usuario ordinario a superadmin en buzón, avisos, precios ni `admin_org_overview`. La consulta 5200 solo escribe su evento de auditoría y devuelve conteos de jugadores. Las tablas nuevas tienen RLS forzada. Las lecturas de avisos se limitan por organización y persona, salvo superadmin.
- Sin hallazgos en el `search_path` vacío y las referencias calificadas de los `SECURITY DEFINER` revisados. `supabase/config.jsonc:13-17` excluye `app` de PostgREST. Las RPC recreadas con `CREATE OR REPLACE` conservan permisos y la firma nueva de `send_email` revoca ejecución a clientes.
- Sin hallazgos en el consumo del código tras acertar. Hay bloqueo de fila, bcrypt, cinco intentos, diez minutos y reenvío cada 30 segundos con cinco por ventana de una hora. La comparación SQL `<>` no garantiza tiempo constante. No se comprobó un canal temporal. Se auditan aciertos, cambios de catálogo, consultas y avisos.
- Sin hallazgos en las cinco plantillas de Auth ni en el escape HTML y de `%` contra sustitución de marcadores de 5600. El texto plano cita el original. Remitente y `reply_to` salen de valores internos. `site_url` proviene de Vault y se escapa, pero no se valida el origen (`5500_org_notices.sql:10-16`, `5600_email_html.sql:321,345-348`). Restringirlo a orígenes HTTPS aprobados y probar una configuración errónea.
- Con secreto configurado, la RPC directa valida cada token no vacío de longitud admitida y exige `contact`. El uso único depende de Siteverify. Simular dos envíos del mismo token con rechazo del segundo. El campo trampa devuelve `ok` sin insertar.
- Sin hallazgos en `4500_site_media.sql:6-9`. La lectura es pública. Las políticas de escritura de Storage se restringen a otros buckets. Solo el despliegue privilegiado puede publicar o borrar entre los roles revisados.
- Sin hallazgos en la generación de CSP y encabezados (`csp.mjs:8-36`, `write-headers.mjs:9-20`). La web usa la llave pública (`lib/supabase.ts:4-14`). No encontré uso de `service_role` en ella. No se inspeccionaron encabezados desplegados ni registros del servidor o de `http`.
- El generador de 5600 busca las llamadas anteriores al HTML y elimina la firma antigua (`scripts/build-email-migration.py:17-45`). Con definiciones posteriores a 5600 fallarían esas coincidencias. Para la siguiente maqueta, generar solo el reemplazo de `app.email_template` y revisar el SQL resultante.

## Conclusión

Identifiqué 2 hallazgos altos, 7 medios y 4 bajos, sin críticos. Priorizar la separación por sesión y la paridad entre lectores y destinatarios. El hallazgo 4 de REVISION-4400 queda parcialmente cerrado por las dos rutas descritas en 3 y 4.

## Cierre (Claude, 2026-12-21)

Verifiqué cada hallazgo contra el código antes de corregirlo. Los 13 eran reales.

| # | Estado | Dónde |
|---|---|---|
| 1 | Cerrado: el código y la ventana de 15 min quedan atados al `session_id` del JWT. Otra sesión de la misma cuenta no hereda la verificación ni puede usar el código (cuenta como vencido, sin gastar intentos). Las verificaciones vigentes se cerraron al migrar. | 5700 |
| 2 | Cerrado: destinatarios = membresías `owner`/`league_admin` sin liga ni equipo, igual que `app.has_org_role`. La prueba ya no copia la consulta de la función. | 5700 |
| 3 | Cerrado (GPT): `guard_player_league` comprueba `sports.manage` y el cambio de organización antes de consultar. Revisé que las RPC que dan de alta jugadores (`import_players`, `approve_player_registration` vía `app.manage_registration`) exigen `sports.manage`, así que no se salta la regla de una liga. | 5800 |
| 4 | Cerrado (GPT): `enforce_writable` en `competitions` deja responder a RLS si falta `sports.manage`. | 5800 |
| 5 | Cerrado: Vault `security_enforced`='true' (solo en el sitio publicado). Sin llave de Resend nadie cambia precios; sin Turnstile el contacto devuelve `captcha`. En local no cambia nada. | 5700 |
| 6 | Parcial: cupo diario de 50 correos para respuestas y avisos y 5 por destinatario; los códigos no gastan ese cupo. **Queda abierto** el caso de que Resend acepte y la transacción falle después (posible duplicado al reintentar): requiere una cola con idempotencia; se aceptó el riesgo por ahora (solo el superadmin envía). | 5700 |
| 7 | Parcial: sin IP de Cloudflare se usa una cubeta compartida y se limpian los intentos viejos de cada IP. El límite antes de la BD (en el borde) no se agregó: no hay servicio gratuito sin cambiar la arquitectura. En el sitio publicado la cabecera sí llega (hay intentos registrados por IP). | 5700 |
| 8 | Cerrado: el correo de contacto solo acepta `[a-z0-9._+-]@dominio`; los títulos de aviso rechazan caracteres de control; la web solo enlaza `mailto:` a direcciones seguras (`mailtoHref`). | 5700, `lib/contact.ts` |
| 9 | Cerrado (GPT): `admin_save_store_product` y `admin_save_benefit_program`, `SECURITY INVOKER`, una transacción por formulario. | 5800, `AdminStore.tsx` |
| 10 | Cerrado: `success` debe ser el booleano JSON `true` y la acción igual; cualquier otro resultado es `false`. | 5700 |
| 11 | Cerrado: los errores del proveedor se traducen a mensajes propios y el `id` se valida. | 5700 |
| 12 | Cerrado: `audit_log` registra `contact_reply` (mensaje y resultado) y `admin_step_up_locked`, sin contenido, correo ni código. | 5700 |
| 13 | Cerrado: el validador usa `is distinct from` en cada clave. | 5700 |
| Extra | `app.site_url()` solo acepta `https://host[:puerto]` (o `http://localhost`/`127.0.0.1`); si no, el dominio final. | 5700 |

Pruebas: BD 350/350 tras `db reset` (14 nuevas), `pnpm test` 101 + 48, typecheck OK, `db lint` solo el falso positivo conocido, E2E completo 51/51.
