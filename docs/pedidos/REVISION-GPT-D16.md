# Revisión independiente de seguridad de D-16

16 de diciembre de 2026 · Revisión estática del árbol de trabajo. Leí las tres migraciones y sus pruebas, y contrasté sus dependencias con los permisos, funciones y disparadores anteriores. No ejecuté Docker, pruebas ni consultas en hosted. Los escenarios son deducciones del SQL y casos de regresión propuestos.

**Recomiendo corregir los dos hallazgos altos antes de desplegar 4100.** Para 3900, ya aplicada según el pedido, recomiendo una migración correctiva. No identifiqué hallazgos críticos, acceso ajeno al teléfono o a los bytes del avatar, ni una escritura que consiga cambiar de organización. Sí hay errores que revelan información entre organizaciones.

Las referencias SQL parten de `supabase/migrations/` y las pruebas de `supabase/tests/`. Las organizaciones A y B y los equipos de los ejemplos son ficticios. Distingo la compra simulada de una categoría, su vigencia y la inscripción de un equipo.

## Hallazgos altos

### 1. Alto · Un pago histórico sigue autorizando altas y enlaces

`20261231004100_license_first.sql:13-21,29-34,47-52,67-70` · `20261225003400_tournament_readonly.sql:107-128`

Una organización con suscripción operativa termina su único torneo o recibe una carta que deshabilita su única categoría. Se conservan `paid_at` y las inscripciones. La organización puede seguir creando equipos y, para el equipo inscrito en ese histórico, agregar o transferir jugadores y emitir enlaces. También ocurre al vencer `ends_on`. La comprobación posterior de credenciales sí considera la vigencia y puede rechazar al jugador. Esto no habilita por sí solo partidos en el torneo vencido.

**Arreglo.** Compartir un criterio de licencia utilizable entre altas, movimientos, enlaces y credenciales. Exigir pago, torneo activo y sin cierre, fecha final inclusiva en la zona de la organización y ausencia de carta de torneo o categoría. Coordinar la lectura con el bloqueo del torneo que usan el cierre y la deshabilitación. Probar cada causa por separado y el caso en que el equipo conserva otra categoría vigente.

### 2. Alto · Se puede crear un jugador activo sin equipo ni categoría pagada

`20261231004100_license_first.sql:43-59` · `20261203000200_sports_domain.sql:115-140,469-481,789-794` · `20261219002800_team_registration.sql:294-296`

Con `sports.manage`, suscripción escribible y cupo, se puede insertar directamente en `players` con organización, nombre y apellido, omitiendo `team_id`. La columna admite nulos, el estado predeterminado es activo, se crea el atleta y ambos disparadores aceptan el nulo. Queda almacenado el expediente aun sin pagar. Asignarlo después a un equipo sin licencia sí activa el control.

**Arreglo.** Rechazar el alta sin equipo cuando corresponda exigir licencia. Distinguirla de una desvinculación histórica por la FK `ON DELETE SET NULL`. Definir si esa desvinculación debe archivar al jugador. Probar valor omitido, nulo explícito y reactivación sin equipo, verificando que el rechazo no deje atleta ni expediente.

## Hallazgos medios

### 3. Medio · Reactivar registros anteriores evita la validación

`20261231004100_license_first.sql:40-41,47-49,58-59` · `20261212002100_player_management.sql:168-195` · `20261215002400_competition_slots.sql:165-207`

Un gestor puede devolver un equipo de `withdrawn` a `active` sin categoría pagada. También puede reactivar con `set_player_active` a un jugador archivado de un equipo activo sin licencia. Los controles de cupo sí corren. El de equipos solo escucha altas y el de jugadores omite el cambio exclusivo de estado, incluso si se reenvía el mismo equipo.

**Arreglo.** Validar también la transición a activo en ambas tablas, antes de la salida por equipo sin cambios. Mantener disponibles las bajas y las correcciones históricas. Probar escritura directa y RPC con registros anteriores a 4100.

### 4. Medio · La licencia de una liga sirve para crear equipos en otra

`20261231004100_license_first.sql:16-20,30-31,40-41` · `20261204000500_review_002_hardening.sql:95-99,120` · `20261222003100_silkka_pro.sql:120-129`

En una organización con dos ligas, pagar en L1 basta para el alta directa de un equipo suelto en L2. Además, un equipo inscrito en L1 sin partidos puede cambiar de `league_id` a L2 y conservar la inscripción de L1. El control de jugadores y enlaces consulta solo el UUID del equipo y acepta esa inscripción. El límite de una liga activa de Silkka Pro reduce los casos posibles. No hay cruce de organización. La primera conducta coincide con la regla organizacional escrita en 4100, pero deja abierta la vía de equipos sueltos descrita en D-16b.

**Arreglo.** Bloquear el cambio de liga si existen inscripciones o exigir una transición consistente. Verificar la liga de la temporada contra la del equipo. Si toda alta nueva debe quedar inscrita, consultar al cierre la fila final y su inscripción pagada en esa liga. Conservar la publicación atómica y el padrón histórico reutilizable.

### 5. Medio · Los errores de dos disparadores revelan inscripciones ajenas

`20261231004100_license_first.sql:13-23,47-59` · `20261230003900_category_matches.sql:46-77,87-88` · `20261204001200_delegated_admins.sql:498-511`

Los disparadores `BEFORE` consultan datos con privilegios del propietario antes de comprobar la fila nueva mediante RLS y las FK. Hay dos señales distinguibles.

- Un gestor de A intenta dar de alta en A un jugador con el UUID de un equipo de B. Si el equipo tiene inscripción pagada, la comprobación pasa y falla la FK compuesta. Si no la tiene, recibe `license_required`. Los UUID de clubes públicos son consultables (`20261203000200_sports_domain.sql:583-584,785-787`).
- Con identificadores conocidos de B, un autenticado intenta insertar un partido de B con categoría explícita. Si ambos equipos están inscritos, avanza hasta otra validación o la denegación de RLS. En caso contrario obtiene el error específico de inscripción. Ningún intento necesita persistir la fila.

**Arreglo.** Verificar primero la autorización sobre la organización solicitada y la pertenencia de los equipos con un error uniforme. Pasar la organización al verificador de licencia y filtrar por ella. Revocar a `authenticated` el `EXECUTE` innecesario sobre `app.team_has_paid_category`. El esquema `app` queda fuera de REST en `supabase/config.jsonc:14-17`, pero los disparadores sí son alcanzables por escritura. Comparar código, mensaje y pista para referencias ajenas válidas e inexistentes.

### 6. Medio · Los enlaces ya emitidos siguen recabando datos sin licencia

`20261231004100_license_first.sql:61-77` · `20261219002800_team_registration.sql:104-114,153-180,193-214,351-366`

Un enlace anterior a 4100 para un equipo suelto puede seguir vigente y con cupo. La vista previa y el envío comprueban equipo, suscripción y enlace, pero omiten la licencia. El solicitante puede entregar datos personales y foto para una inscripción que luego falla al insertar el jugador. Corregir solo la emisión tampoco cubre la pérdida posterior de vigencia.

**Arreglo.** Revalidar al previsualizar y enviar, antes de recopilar datos, y al aprobar. Invalidar enlaces incompatibles existentes, conservar una respuesta anónima genérica y comprobar que no se cree una solicitud pendiente.

### 7. Medio · Dos categorías comunes permiten guardar un partido sin categoría

`20261230003900_category_matches.sql:7-14,32-43,55-81,185-200` · `20261225003400_tournament_readonly.sql:110-117`

Dos equipos comparten X e Y. Un gestor inserta un partido regular directamente sin elegir categoría. La inferencia exige exactamente una y el rechazo solo opera si no comparten ninguna. El control anterior cuenta dos equipos inscritos. El partido queda con `category_id` nulo, fuera de ambas regeneraciones. Si X e Y se deshabilitan y cada equipo conserva otra categoría activa distinta, el control para filas nulas todavía permite cambios aunque ya no compartan ninguna habilitada.

**Arreglo.** Exigir categoría explícita ante ambigüedad en altas y cambios deportivos. Reservar la excepción para históricos y contratos sin categorías. Para históricos ambiguos verificar que exista una categoría común habilitada. Probar también quitar la categoría de un partido programado.

### 8. Medio · La inferencia puede reclasificar un resultado protegido

`20261230003900_category_matches.sql:49-56,72-81` · `20261204000500_review_002_hardening.sql:48-59`

Un partido aprobado de un torneo todavía abierto quedó sin categoría en la migración porque los equipos aún no compartían ninguna. Después se inscriben ambos en X. Al actualizar otro campo permitido, por ejemplo la jornada con permiso deportivo, el disparador compara primero dos valores nulos y después asigna X. La validación final solo revisa inscripción y vigencia. Se modifica la categoría de un resultado que habría rechazado el cambio explícito, incluso si ya tenía eventos.

**Arreglo.** Inferir en altas y en cambios efectivos de equipos o torneo. Comparar la categoría final con la anterior después de inferir y aplicar entonces todas las restricciones de estado, permisos, liguilla y eventos. Probar que editar otro campo no reclasifique el histórico.

### 9. Medio · La RPC de liguilla todavía permite cruces entre categorías

`20261230003900_category_matches.sql:55-69` · `20261211002000_season_flow.sql:192-195,266-306,418-423`

Con la fase regular resuelta, un gestor deportivo puede llamar a `start_playoffs` con dos equipos que jugaron en categorías disjuntas del torneo. La RPC valida liga y participación, crea el cruce con `playoff_round` y el disparador lo exceptúa. Ocultar el botón en torneos multicategoría deja disponible la RPC. La escritura manual de las columnas de liguilla sí está protegida.

**Arreglo.** Hasta T-45, rechazar en la RPC el inicio de liguillas multicategoría bajo el bloqueo del torneo. Después, validar las semillas y propagar la categoría a todas las rondas. Probar que el rechazo no deje semillas ni cruces.

### 10. Medio · Regenerar puede borrar registros de asistencia

`20261230003900_category_matches.sql:113-118,185-200` · `20261207001400_credentials_checkin.sql:61-80,343-346`

El árbitro ya registró jugadores, pero el partido sigue programado y sin eventos. Tanto la consulta de disponibilidad como el reemplazo lo consideran regenerable. Borrar el partido elimina sus `match_checkins` en cascada. También se pierde el historial de reprogramaciones si existe (`20261209001800_match_reschedule.sql:5-19`).

**Arreglo.** Incluir las asistencias en ambas comprobaciones y proteger también el borrado directo. Conservar el historial de reprogramaciones o requerir una operación explícita y auditada. Probar registro previo al inicio, regeneración y concurrencia con la sincronización.

### 11. Medio · Los contratos anteriores pueden quedar bloqueados

`20261231004100_license_first.sql:9-11,29-34,47-52,67-70` · `20261226003500_category_passes.sql:226-237` · `20261227003600_league_signup.sql:303-319`

La RPC de condiciones indica que únicamente Silkka Pro exige licencia. En un contrato anterior escribible sin categorías, `publish_league` omite la compra y el control diferido de 4100 aborta al confirmar. También se bloquean altas ordinarias y enlaces. Es una regresión de disponibilidad si se mantienen los contratos anteriores como indica T-35.

**Arreglo.** Aplicar un criterio contractual común a las tres validaciones y a la publicación. Probar un contrato anterior sin categorías y un Silkka Pro sin licencia. Si se pretende cambiar los contratos, definir primero la transición de los datos existentes.

## Hallazgos bajos

### 12. Bajo · Se comparte la ruta del avatar y puede quedar obsoleta

`20261231004000_account_profile.sql:46-54,61-75` · `20261203000100_core_tenancy.sql:41-46,305-309,427`

Un compañero que puede leer el perfil también puede seleccionar `avatar_path`, incluido el nombre elegido por el titular. Conocer la ruta no permite descargar ni firmar el objeto. Además, el dueño puede eliminarlo después de guardar el perfil y dejar una referencia rota. El disparador solo valida cambios de ruta y no sanea valores anteriores.

Con una ruta conocida, un usuario puede intentar cambiar simultáneamente el `id` de su propio perfil y la ruta por los de otro titular. El disparador compara contra `NEW.id` y consulta Storage antes del `WITH CHECK`. Una ruta inexistente produce `avatar_invalid` y una existente llega a la denegación de RLS. En ambos casos falla la escritura, pero se revela la existencia del objeto.

**Arreglo.** Impedir actualizar `id` y comprobar el titular contra `OLD.id` antes de consultar Storage. Si la ruta es privada, moverla a la tabla del titular o limitar la lectura compartida a columnas públicas, retirando primero el permiso de lectura de toda la tabla. Usar nombres opacos, revisar rutas heredadas y limpiar la referencia al retirar la foto. Probar lectura de la columna y borrado del objeto aún referenciado.

### 13. Bajo · Un contexto sin rol JWT omite las tres validaciones

`20261231004100_license_first.sql:9-11,29,47,67`

Un proceso SQL que actúe como `authenticated` con identidad y permisos suficientes, pero sin el campo JWT `role`, queda exento igual que el seed. Es un riesgo de integración. No encontré una vía desde la API normal para alterar el rol firmado ni una escritura anónima equivalente.

**Arreglo.** Acotar la exención a procesos internos identificables y rechazar contextos de usuario incompletos. No usar `current_user` dentro de `SECURITY DEFINER` para identificar al cliente. Probar JWT normal, rol ausente, `anon`, servicio y seed, incluida la fase diferida.

## Controles sin hallazgo adicional

- **Aislamiento.** `20261204000400_review_001_hardening.sql:120-140` impide cambiar `organization_id` en equipos, jugadores y partidos aunque se administren ambas organizaciones. La FK de 3900:2-4 exige el mismo torneo y organización. El directorio y el contexto arbitral filtran por permisos y asignación (3900:313-348). No encontré lectura de filas de otra organización por esas RPC.
- **Funciones privilegiadas.** Todas las funciones nuevas o reemplazadas con `SECURITY DEFINER` fijan `search_path = ''`. No encontré SQL dinámico controlado por el cliente en ellas. Las cinco RPC de 3900 revocan ejecución general y la conceden a `authenticated`. El cambio de privilegios de ejecución no sustituye el JWT de la solicitud.
- **Publicación y movimientos.** En Silkka Pro, `publish_league` licencia e inscribe antes de confirmar. `license_category` valida autorización, proveedor, modo simulado e importe o crédito (3500:241-282). `import_players` (1600:89-92,136-140), `register_player_in_team` (2300:90-114), `update_player` (2100:135-155) y `approve_player_registration` (2800:351-366) pasan por las escrituras vigiladas. La aprobación solo tolera saldo insuficiente en el bloque posterior de credenciales. No encontré una exención propia de esas RPC para un equipo sin inscripción pagada.
- **Privacidad y roles.** `profile_contacts` tiene RLS forzada y las cuatro operaciones se limitan al titular (4000:10-29). El bucket es privado y las políticas exigen prefijo propio también al actualizar (4000:31-54). No encontré acceso de `anon` ni de un compañero al teléfono, descarga o firma ajena. `service_role` es privilegiado y puede eludir RLS donde tenga permisos. Su uso en pruebas no acredita permisos de usuario. El frontend quedó fuera del alcance.

## Cobertura de las pruebas leídas

- `license-first.test.ts:32-60` cubre altas, equipo suelto, enlace y cambio directo de equipo. Faltan los casos 1–6, 11 y 13, incluidos cambios de organización con un administrador común, importación mixta con reversión completa y aprobación sin efectos parciales.
- `category-matches.test.ts:63-123` cubre cruces simples, regeneración separada, directorio y árbitro. Los primeros intentos usan servicio. Repetir con cuentas ficticias autenticadas de A y B, permisos separados de resultados y deporte, y cubrir 5 y 7–10.
- `account-profile.test.ts:31-84` cubre al titular y a un compañero. Añadir otra organización, borrado y cambio de titular del contacto, listado, sustitución y acceso anónimo a Storage. En las líneas 39 y 81, `data ?? []` puede ocultar un error inesperado. Afirmar la denegación prevista o una respuesta válida vacía y verificar el estado final.
