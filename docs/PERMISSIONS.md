# Matriz de permisos

Autoridad: políticas RLS y RPC en la BD. La app consulta `my_permissions` y el catálogo. Las pruebas están en `tenant-isolation.test.ts`, `delegated-admins.test.ts` y `league-builder.test.ts`.

Leyenda: ✅ permitido · 👁 solo lectura · ⛔ denegado · 🔸 con alcance (ver nota)

| Recurso / acción | Superadmin | Propietario | Admin. liga | Coordinador | Árbitro | Entrenador | Jugador | Visitante |
|---|---|---|---|---|---|---|---|---|
| Ver organización (privado) | 👁 | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | ⛔ |
| Editar identidad visual | ✅¹ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Gestionar miembros | ⛔ | ✅ | `members.manage`² | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Ver suscripción y facturación | 👁 | 👁 | `finance.view` | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Cambiar plan o estado de suscripción | ✅¹ | vía checkout³ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Crear liga | ⛔ | ✅ | `sports.manage` | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Publicar desde el armador, regenerar calendario y configurar la zona horaria | ⛔ | ✅ | `sports.manage`¹³ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Editar liga | ⛔ | ✅ | `sports.manage` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Eliminar liga | ⛔ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Temporadas, equipos, sedes, árbitros, calendario base | 👁 | ✅ | 👁 / `sports.manage` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Datos privados de jugadores | 👁 | ✅ | 👁 / `sports.manage` | ✅ | ⛔⁴ | 🔸⁵ | 🔸⁶ | ⛔ |
| Perfil público de jugador | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁⁷ |
| Registrar eventos de partido | ⛔ | ✅ | `results.manage` | ✅ | 🔸⁸ | ⛔ | ⛔ | ⛔ |
| Capturar resultado | ⛔ | ✅ | `results.manage` | ✅ | 🔸⁸ | ⛔ | ⛔ | ⛔ |
| Aprobar resultado | ⛔ | ✅ | `results.manage` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Validar credencial QR | ⛔ | ✅ | ✅ | ✅ | 🔸⁹ | ⛔ | ⛔ | ⛔ |
| Consultar saldo de credenciales | ⛔ | ✅ | `sports.manage` o `finance.view` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Comprar paquete simulado | ⛔ | ✅ | `finance.manage` | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Activar, reemitir e imprimir credenciales | ⛔ | ✅ | `sports.manage` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Ver Mi credencial | ⛔ | 🔸 ficha propia | 🔸 ficha propia | 🔸 ficha propia | 🔸 ficha propia | 🔸 ficha propia | 🔸 ficha propia | ⛔ |
| Descargar plantilla y registrar jugadores | ⛔ | ✅ | `results.manage` | ✅ | 🔸 partido asignado | ⛔ | ⛔ | ⛔ |
| Resolver registros pendientes | ⛔ | ✅ | `results.manage` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Finanzas (ver y gestionar) | 👁 | ✅ | `finance.view` / `finance.manage` | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Patrocinadores (gestión) | ⛔ | ✅ | `communications.publish` / `finance.manage` | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Comunicados (publicar) | ⛔ | ✅ | `communications.publish` | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Auditoría de la organización | 👁 | 👁 | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Portal público (tabla, calendario, resultados) | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 |
| Métricas de plataforma, planes, configuración global | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |

Notas:
1. Las intervenciones del superadmin sobre clientes se hacen por RPC con motivo obligatorio y quedan auditadas (`actor_is_platform_admin = true`). El superadmin **no** tiene escritura directa sobre datos deportivos de clientes.
2. Con `members.manage`, el administrador puede gestionar coordinadores, árbitros, entrenadores y jugadores dentro de su propio alcance. El trigger de baja conserva al último propietario.
3. El cambio de plan por el cliente se hará vía Stripe Checkout/Portal (webhook → backend con service role). Hoy está simulado.
4. El árbitro no lee la tabla `players`: valida con `verify_credential()` y ve plantillas mediante la vista pública (pendiente: RPC de plantilla para ligas privadas).
5. Solo su equipo (`memberships.team_id`).
6. Solo su propio registro, cuando reclama su perfil (`athletes.user_id`).
7. Los menores sin consentimiento del tutor aparecen solo con iniciales y sin foto.
8. Solo en partidos asignados y mientras estén `scheduled` o `in_progress`. Una vez enviado (`submitted`), solo el staff con `results.manage` recaptura o corrige. Nadie escribe el resultado directamente: todo pasa por RPC.
9. Solo credenciales de jugadores de la misma organización y, si el árbitro tiene un alcance de liga, de sus ligas asignadas.

10. **Roles acotados:** las membresías con liga o equipo usan permisos específicos. El bloque A habilita la gestión de equipo de trabajo en la liga asignada y el acceso del árbitro a sus asignaciones. El resto de las herramientas internas acotadas continúa en T-16. El propietario tiene alcance organizacional.
11. `sponsor_contracts` muestra importes al propietario, al administrador de organización con `finance.view` y al superadmin.
12. El propietario edita solo nombre, logo, colores, contacto y ciudad de su organización (grant por columna). `created_by` y `status` no son editables.
13. Las RPC del armador exigen alcance organizacional y suscripción con escritura. `league_builder_team_limit` devuelve solo el cupo de equipos a esos mismos roles, aunque el administrador tenga únicamente permiso deportivo. La disponibilidad tiene RLS forzado por organización y la escritura directa usa `sports.manage` y el control de suscripción. Cambiar la cancha o duración de un partido ya guardado es reprogramación y exige `results.manage`.

Una persona puede acumular roles. Los permisos se suman por organización y nunca se trasladan entre organizaciones.

## Beneficios Silkka y Silkka Store

| Acción | Público | Owner, administrador o finanzas de la organización | Superadmin |
|---|---|---|---|
| Leer catálogo y programas disponibles | Sí | Sí | Sí |
| Consultar precio y ahorro | Precio público | Beneficio según membresía y elegibilidad | Según membresía |
| Crear solicitud por RPC | — | Si la organización admite escritura | Según membresía |
| Leer solicitud | — | De su propia organización, con columnas públicas para el cliente | Completa |
| Editar catálogo, costos, programas, margen o convenios | — | — | Sí |
| Aprobar excepción de una cotización | — | — | Con motivo obligatorio |

La gestión de solicitudes exige `store.quotes`. La tienen el propietario, el administrador de organización que la recibe y el rol organizacional `finance`. La captura de solicitudes y la lectura de expedientes excluyen los roles deportivos. Los costos, el margen configurado, las notas internas de convenios y el indicador de margen de cada expediente usan políticas, permisos por columna y proyecciones de acceso restringido.

## Player Plus

| Operación | Jugador | Staff de liga | Superadmin |
|---|---|---|---|
| Leer los términos vigentes | Con sesión | Con sesión | Sí, además de otras versiones |
| Leer o insertar un consentimiento | Solo el propio | — | — |
| Leer o escribir la declaración de aptitud | Solo la propia | — | — |
| Ver membresías | Solo la propia | — | Sí, para soporte |
| Activar o cancelar | RPC de la propia cuenta | — | RPC de la propia cuenta si es elegible |
| Leer contenido y calendario personal | Membresía vigente, elegibilidad, aptitud y aceptación vigente | — | Administración del contenido |
| Administrar contenido y términos | — | — | Sí |

Los permisos personales aplican también a quien sea jugador y tenga otro rol. El staff y el superadmin carecen de acceso a declaraciones y consentimientos ajenos. Las mutaciones de membresías están reservadas a las RPC.

## Equipo de trabajo y documentos legales

| Actor | Puede invitar, revocar o quitar |
|---|---|
| Propietario | Invita a administradores, finanzas y roles operativos. Puede revocar invitaciones y retirar miembros. La BD conserva al último propietario. |
| Administrador de organización con `members.manage` | Coordinación, arbitraje, entrenadores y jugadores de su organización. |
| Administrador de liga con `members.manage` | Coordinación y arbitraje de sus ligas, y entrenadores y jugadores de sus equipos. |
| Otros roles, incluido superadmin de plataforma | Sin permisos de equipo de trabajo derivados de esos roles. |

Las altas de membresías de la API pasan por la invitación o la creación de una organización. Las operaciones de cambio exigen una suscripción que permita escritura. El público lee documentos publicados. Superadmin puede gestionar borradores y publicar versiones. Los recibos se insertan vía RPC y los ven la cuenta que aceptó y el superadmin.

## Delegación y mapa de autorización (migración 1200)

El propietario asigna y modifica permisos de administradores. Las membresías administrativas existentes y las altas sin permisos explícitos reciben todas las claves vigentes. Un arreglo vacío concede lectura de personal según el alcance de la membresía. Los administradores acotados conservan únicamente las operaciones ya habilitadas en su liga, con `members.manage` para equipo de trabajo. La operación deportiva acotada sigue pendiente en T-16.

| Política, vista, ayudante o RPC vigente | Clave o autorización |
|---|---|
| `seasons_staff_*`, `competitions_staff_*`, `venues_staff_*`, `teams_staff_*`, `players_staff_insert/update/delete`, `referees_staff_*`, `player_team_history_staff_*` | `sports.manage` para altas, cambios y bajas |
| `leagues_admin_insert`, `leagues_staff_update`, `leagues_owner_delete` | Alta con `sports.manage` desde propietario o administrador. Edición con `sports.manage`. Borrado exclusivo del propietario. |
| `matches_staff_insert/update/delete`, `matches_check_schedule_permissions`, `can_edit_teams` | `sports.manage` para calendario base y edición de equipos. `results.manage` para reprogramar fecha o sede. Conserva los controles de estado y suscripción. |
| `sanctions_staff_*`, `match_events_staff_insert/update/delete` | `results.manage`. Las bajas en cascada de eventos y sanciones también requieren esta clave. `match_events_referee_insert` conserva su regla por partido asignado. |
| `lock_match_for`, `submit_match_result`, `approve_match_result`, `correct_match_result`, `set_match_status`, `void_match_result` | `results.manage` para personal. El árbitro asignado puede presentar su captura dentro de los estados permitidos. |
| `announcements_staff_*` | `communications.publish` |
| `sponsors_insert/update/delete`, `sponsors_check_permissions`, `sponsors_check_amount` | `communications.publish` desde propietario o administrador para altas y edición de la información visible. Un alta con importe exige además `finance.manage`. Editar importes existentes requiere `finance.manage` y `finance.view`. La baja exige comunicación y gestión financiera. La antigua política `sponsors_finance_write` se divide por operación. |
| `subscriptions_finance_select`, `finance_select`, `sponsor_contracts` | `finance.view` desde propietario o administrador de organización. Se conserva la lectura del superadmin y el grant por columna de `sponsors`. |
| `finance_insert`, `finance_update`, `finance_delete` | `finance.manage` para registrar. Editar o borrar registros existentes exige también `finance.view`. La antigua política `finance_write` se divide para que gestionar no implique leer. |
| `memberships_admin_delete`, `can_invite`, `can_invite_in_scope`, `can_manage_team`, `create_invitation`, `list_pending_invitations`, `revoke_invitation`, `work_team_members`, `invitation_scopes`, `invitation_players`, `remove_team_member` | Propietario o `members.manage` en el alcance permitido y solo para coordinación, arbitraje, entrenadores y jugadores. El administrador no puede gestionar propietarios, finanzas ni otros administradores. Las invitaciones de propietario están bloqueadas. La antigua política `memberships_admin_insert` se retiró en 1000. |
| `accept_invitation`, `set_admin_permissions`, `my_permissions` | Aceptación con token, correo confirmado, documentos vigentes y validación de cupo. Cambios de permisos de otros administradores solo por el propietario, con auditoría anterior y nueva. Consulta para la propia cuenta, combinando alcance y roles. |
| `store_quote_read`, `create_quote_request`, `can_manage_store_quotes` | `store.quotes`; el superadmin conserva su lectura. El cálculo de precio y la elegibilidad para el beneficio siguen sus reglas existentes. |
| `memberships_member_select`, `players_staff_select`, `athlete_in_staff_org`, `verify_credential` | Conservan la autorización anterior de personal (`is_org_staff`), más las alternativas ya previstas en cada caso. Las otras lecturas deportivas conservan su política de miembro, pública o por asignación. |
| `permission_catalog_read`, `permission_catalog_manage` | Lectura para cuentas autenticadas. Gestión por superadmin y claves integradas protegidas. |

El rol organizacional `finance` conserva las cotizaciones y su acceso previo de miembro. Aunque `app.can` reporta `finance.view` para ese rol, el libro financiero, los importes de patrocinio y la suscripción siguen reservados al propietario y a administradores con esa clave explícita, además del superadmin. Esto respeta las políticas vigentes antes de la delegación. Un perfil delegado **Finanzas** sí concede acceso a esos datos. Coordinación conserva operación, resultados y comunicados, con la creación de ligas y la gestión de patrocinadores fuera de su alcance.

El cupo combina membresías administrativas organizacionales o de liga e invitaciones administrativas pendientes y vigentes. Su límite proviene de `plans.max_admins`. Revocar o vencer una invitación libera su lugar. Aceptarla convierte la reserva en una membresía y reintentar no modifica los permisos de una membresía preexistente. La transferencia de propiedad se gestiona con soporte hasta implementar el flujo verificado del BACKLOG.

Para REQUEST-012, `my_credentials` exige que la cuenta sea dueña de la ficha deportiva. La plantilla arbitral entrega la huella del QR y las colas se escriben mediante RPC. La lectura del historial de registros está acotada por RLS, con alcance al equipo para el entrenador. Las pruebas de contrato están en `supabase/tests/credentials-checkin.test.ts` y `supabase/tests/credentials-demo.test.ts`.
