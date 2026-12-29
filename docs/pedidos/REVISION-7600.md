# L8 · Revisión de seguridad de los links de prueba gratis

**Veredicto. No encontré una forma de consumir dos veces el mismo token.** Sí encontré formas de obtener dos pruebas con una misma cuenta y de modificar determinados datos después del vencimiento.

No aprobaría todavía L8 para producción.

Revisé las migraciones, las pantallas solicitadas, sus dependencias y el código de las pruebas existentes. No modifiqué archivos, no ejecuté pruebas ni accedí a la base de datos.

Uso el número de migración como abreviatura del archivo SQL.

## 🔴 Gravedad alta

### A1. Una cuenta puede obtener dos pruebas cambiando su correo

**Archivos:** `7600_trial_links.sql:164-188,194-210`, `6900_invited_leagues.sql:45-50`.

**Caso.** Una cuenta reserva el enlace A con su primer correo confirmado. Cambia y confirma otro correo y reserva el enlace B. Todavía no ha activado ninguna prueba, por lo que supera la comprobación de la línea 180.

Puede activar B, terminar el alta y regresar al correo anterior para activar A mientras siga vigente.

La reserva se limita por correo. La comprobación de pruebas anteriores se hace al reservar, pero falta al activar.

**Corrección mínima.**

- Comprobar también las reservas pendientes por `claimed_by`.
- Revalidar en `app.use_invite` que la cuenta no tenga otra prueba utilizada.
- Añadir un índice único parcial sobre `claimed_by` para las pruebas utilizadas.

Se necesitan dos tokens distintos. Ninguno se reutiliza.

### A2. La misma carrera puede producirse sin cambiar el correo

**Archivos:** `7600_trial_links.sql:170,180-188,199-205`, `6900_invited_leagues.sql:162-181`.

**Caso.** Coinciden la activación de A y la reserva de B para la misma cuenta.

1. La reserva de B comprueba que todavía no existe una prueba utilizada.
2. La activación de A termina y elimina su correo de la invitación.
3. La reserva de B comprueba que el correo está libre y continúa.

`start_license` utiliza el candado `orgs:` y `claim_trial_link` utiliza `invite:`. No se serializan entre sí para esta comprobación.

**Corrección mínima.** Compartir un candado por UUID de usuario entre reserva y activación, adquirido antes de consultar las pruebas anteriores. Mantener el índice único parcial de A1 como última barrera.

### A3. Se puede canjear un pase de entrenador después del vencimiento

**Archivos:** `3500_category_passes.sql:124-147`, `6400_payments_review_6300.sql:37-55`, `6900_invited_leagues.sql:53-62`.

**Caso.** La prueba entrega una licencia con código de entrenador. Termina la prueba y el destinatario canjea el código pendiente.

`redeem_coach_pass` modifica `category_licenses.redeemed_at` e inserta en `app.coach_claims` sin comprobar `app.org_is_writable`. Además, `has_coach_pass` reconoce el pase sin verificar el vencimiento.

**Corrección mínima.** Exigir que la organización sea escribible al canjear el código. Revisar también la vigencia de los beneficios derivados del pase.

## 🟠 Gravedad media

### M1. El enlace completo permanece en `localStorage`

**Archivos:** `account-flow.ts:86-103`, `TrialLink.tsx:23,37,48,61,76`, `Account.tsx:27-31`.

**Caso.** Una persona abre el enlace en una computadora compartida, comienza el registro y abandona el proceso. Otra persona inicia sesión en ese navegador y puede recuperar la prueba pendiente.

El token permanece en texto claro hasta 15 días y su eliminación por antigüedad depende de volver a leerlo.

**Corrección mínima.** Usar `sessionStorage` cuando sea posible, retirar el fragmento de la dirección después de capturarlo y limpiar la reserva local al abandonar el flujo. Si se necesita continuar entre pestañas, utilizar un identificador temporal de continuación.

### M2. WhatsApp recibe el token como parámetro de consulta

**Archivo:** `AdminCourtesies.tsx:67-68`.

**Caso.** Al pulsar «Mandar por WhatsApp», el enlace completo queda dentro de `https://wa.me/?text=...`, incluido el token.

`rel="noreferrer"` protege el referente, pero el propio destino recibe el secreto en su URL, incluso antes de enviar el mensaje al destinatario.

**Corrección mínima.** Priorizar `navigator.share()` o copiar al portapapeles. Evitar construir una URL externa que contenga el token.

### M3. Cambiar o borrar la cuenta deja una invitación huérfana

**Archivos:** `7600_trial_links.sql:10,24,175,183-188,199-203`, `6900_invited_leagues.sql:45-50`, `7400_review_7200.sql:213-218`.

**Caso.** Una persona reserva un enlace y cambia su correo o se elimina su cuenta antes de activarlo.

El correo anterior permanece en `courtesy_grants`. Otra cuenta que confirme ese correo puede recibir la invitación en `billing_info`, pero `app.use_invite` la rechaza porque el UUID no coincide. Tampoco puede reservar otra mientras ese correo siga ocupado.

La limpieza diaria solamente elimina el correo cuando vence la invitación.

**Corrección mínima.** Resolver las reservas de enlaces mediante `claimed_by`, conservar la consulta por correo para las invitaciones tradicionales y cancelar las reservas huérfanas al eliminar la cuenta, sin borrar `claimed_at` ni la huella.

### M4. Se puede modificar el alta cuando ya venció la prueba

**Archivos:** `3700_onboarding_v2.sql:40-50,103-149`, `3600_league_signup.sql:227-237`, `7600_trial_links.sql:207-210`.

**Caso.** El propietario activa una prueba, deja incompleto el cuestionario y regresa después del vencimiento.

`panel_access` continúa devolviendo `setup`. `save_signup` permite modificar el borrador y `manage_league_logo` permite modificar el escudo durante esa etapa.

**Corrección mínima.** Exigir `app.org_is_writable` en `save_signup` y en la rama de configuración de `manage_league_logo`. Separar los permisos de lectura y modificación del archivo.

### M5. Las inscripciones pendientes permiten modificar fotografías después del vencimiento

**Archivos:** `4400_license_profile_hardening.sql:104-109,211-240`, `2800_team_registration.sql:444-447`.

**Caso.** Una inscripción queda pendiente antes del vencimiento. El torneo continúa vigente cuando termina la prueba.

El solicitante todavía puede subir o sustituir su fotografía, porque estas operaciones comprueban la licencia deportiva mediante `app.link_is_licensed`, pero no la vigencia de la suscripción.

**Corrección mínima.** Agregar `app.org_is_writable` a la escritura de fotografías pendientes y a `set_registration_photo`.

### M6. Existe una RPC anterior que cambia el estado sin código de superadmin

**Archivos:** `0400_review_001_hardening.sql:300-325`, `7600_trial_links.sql:36-38,49-57`.

**Caso.** Una sesión de superadmin sin verificación reciente puede utilizar `admin_set_subscription_status` para modificar el estado de una suscripción.

El nuevo disparador exige verificación para `free_until`, pero no para `status`.

**Alcance.** Cambiar el estado a `active` por sí solo no elimina un `free_until` vencido. La comprobación nueva continúa bloqueando la escritura ordinaria.

**Corrección mínima.** Incorporar la comprobación de verificación vigente dentro de `admin_set_subscription_status`, siguiendo el patrón de las RPC administrativas de 7400.

### M7. Una invitación tradicional sustituye una prueba reservada sin advertencia

**Archivos:** `7400_review_7200.sql:180-185`, `AdminCourtesies.tsx:114-119`.

**Caso.** Un correo tiene una prueba con estado `claimed`. El superadmin crea una invitación tradicional para ese correo.

La interfaz solo advierte sobre invitaciones `open`. La RPC cancela también la prueba reservada y crea una invitación sin vencimiento de licencia.

**Corrección mínima.** Incluir `claimed` en la advertencia y exigir autorización explícita para sustituir una prueba reservada.

### M8. Reintentar la creación puede generar dos enlaces válidos

**Archivos:** `7600_trial_links.sql:64-84`, `AdminCourtesies.tsx:31-45`, `7400_review_7200.sql:105-106`.

**Caso.** La creación termina correctamente en el servidor, pero se pierde la respuesta. El superadmin reintenta y genera otro enlace válido. El primero permanece abierto.

Cada token sigue siendo único y de un solo uso, aunque una misma intención administrativa produjo dos concesiones.

**Corrección mínima.** Reutilizar `request_id` como identificador de idempotencia. Si el intento ya existe, informar que debe cancelarse antes de emitir un reemplazo. No almacenar el token original para recuperarlo.

## 🟡 Gravedad baja

### B1. Se pueden registrar dos ligas sucesivamente durante la misma prueba

**Archivos:** `3100_silkka_pro.sql:3-8`, `2400_competition_slots.sql:169-190`, `1200_delegated_admins.sql:518-522`, `3200_tournament_term.sql:53-59`.

**Caso.** El propietario archiva su primera liga y crea otra dentro de la misma organización.

Silkka Pro limita las ligas **activas simultáneamente**. La prueba se asigna a la organización y no queda vinculada de forma permanente a una liga.

No encontré una segunda licencia automática ni dos ligas activas simultáneamente mediante este mecanismo.

**Corrección mínima.** Si «un enlace por liga» significa una única identidad de liga durante toda la prueba, vincular la concesión al primer `league_id` y limitar las altas posteriores mientras dure.

### B2. El vencimiento se evalúa con la hora inicial de la transacción

**Archivo:** `7600_trial_links.sql:50,175-179,199-205`.

**Caso.** Una operación empieza antes del vencimiento, espera un bloqueo y continúa cuando ya venció. `now()` conserva la hora inicial de la transacción.

Además, `app.use_invite` no vuelve a comprobar explícitamente `expires_at` después de obtener el bloqueo.

**Corrección mínima.** Revalidar el vencimiento con `clock_timestamp()` después del bloqueo en las operaciones de reserva y activación.

### B3. La lista administrativa limita la posibilidad de cancelar enlaces

**Archivos:** `7600_trial_links.sql:106-114`, `AdminCourtesies.tsx:148-157`.

**Caso.** Si existen más de 200 invitaciones vigentes, las más antiguas pueden quedar fuera de la lista aunque continúen utilizables.

**Corrección mínima.** Paginar la consulta o permitir buscar por identificador y consultar todas las pendientes.

### B4. Posible interbloqueo entre dos invitaciones administrativas

**Archivo:** `7400_review_7200.sql:180-184`.

**Caso teórico.** Dos operaciones administrativas para correos diferentes coinciden alrededor del vencimiento de una invitación. Una puede retener una fila vencida y necesitar otra para sustituirla, mientras la segunda limpia esas filas en el orden contrario.

La limpieza global de invitaciones vencidas dentro de `admin_invite_league` amplía innecesariamente el conjunto de filas bloqueadas.

**Corrección mínima.** Limpiar únicamente las invitaciones vencidas del correo correspondiente. Dejar la limpieza general al trabajo diario.

No confirmé este interbloqueo mediante ejecución.

## Comprobaciones sin hallazgos

| Punto revisado | Resultado por lectura |
|---|---|
| Dos personas reservando el mismo token | Protegido mediante `FOR UPDATE` y `claimed_at`. |
| Doble clic del mismo titular | Reserva idempotente mientras esté pendiente. |
| Dos activaciones del mismo token | Protegidas mediante bloqueo de fila, `used_at` y eliminación del correo. |
| Cancelar y volver a abrir | El disparador `keep_grant_spent` impide restablecer las marcas de consumo y cancelación. |
| Borrar la cuenta y reutilizar el token | `claimed_at` permanece aunque `claimed_by` pase a `NULL`. |
| Dos cuentas con el mismo correo | La comprobación de UUID impide que otra cuenta active el enlace reservado. |
| Adivinar enlaces | 256 bits aleatorios, SHA-256 y restricción `UNIQUE`. |
| Bitácora automática | No encontré almacenamiento automático del token completo. |
| Lista del superadmin | Devuelve un indicador booleano de enlace, no el token ni su huella. |
| Referrer normal | El fragmento `#t=` protege el token frente al envío normal del referente HTTP. |
| Modificación directa de `free_until` por clientes | Sin permiso directo de actualización. |
| Doble extensión de prueba | `FOR UPDATE` y `p_seen` protegen frente a reintentos. |
| Interbloqueo directo entre reserva, activación y cancelación | No encontré un ciclo de bloqueos entre esas tres operaciones. |

## Permisos de las funciones nuevas

Según las declaraciones de `7600_trial_links.sql:19-32,223-227`.

| Función | anon | authenticated | service_role |
|---|---|---|---|
| `trial_link` | Sí | Sí | Revocado |
| `claim_trial_link` | No | Sí, correo confirmado | Revocado |
| `admin_create_trial_link` | No | Solo superadmin | Revocado |
| `admin_set_trial` | No | Solo superadmin | Revocado |
| `app.keep_grant_spent` | No | No | Revocado |

Todas las funciones nuevas y reemplazadas de 7600 fijan `search_path` vacío.

La creación, cancelación y modificación de `free_until` tienen protección de verificación por correo mediante los disparadores de `6900:42`, `7400:108-109` y `7600:37-38`. La verificación está vinculada a la sesión según `5700:62-75`.

No verifiqué los permisos efectivos del catálogo instalado ni la configuración real de Vault, respetando la restricción de no acceder a la base.

## Recomendación de cierre

Priorizaría **A1, A2 y A3** antes de habilitar las pruebas. Después corregiría la persistencia del token, las escrituras posteriores al vencimiento y la sustitución administrativa de reservas.

La garantía fundamental de **un solo consumo por token** está bien planteada. Las principales debilidades están en la garantía adicional de una prueba por cuenta y en la aplicación incompleta del modo de solo lectura.
---

## Cierre de Claude (2026-12-29)

| Hallazgo | Qué se hizo |
|---|---|
| A1, A2 | Corregido: el link se liga a la cuenta (`claimed_by`), candado compartido `orgs:` con el alta e índice único `courtesy_one_trial` |
| A3 | Corregido: un pase sin canjear no se canjea al terminar la prueba |
| M1 | Parcial: el navegador lo recuerda un día en vez de 15. Hace falta para retomarlo en la pestaña del correo de confirmación |
| M2 | Aceptado: el propietario pidió mandarlo por WhatsApp. También está «Copiar link» |
| M3 | Corregido: `app.my_invite` busca los links por cuenta |
| M4, M5 | Corregido: alta a medias, escudo durante el alta y fotos pendientes se cierran al vencer |
| M6 | Corregido: `admin_set_subscription_status` pide el código |
| M7 | Corregido: la invitación por correo ya no cancela el link; gana la del correo y, al activarla, el link vence |
| M8, B3, B4 | Aceptados: hay un solo superadmin y todo link abierto se ve y se cancela en la lista |
| B1 | Aceptado: la prueba trae una sola licencia de categoría, así que no da un segundo torneo |
| B2 | Corregido: el vencimiento se vuelve a comprobar con la hora real después del candado |

Pruebas: `supabase/tests/trial-links.test.ts` y el paso «L8» del E2E. Una revisión posterior de estas correcciones por GPT queda pendiente.
