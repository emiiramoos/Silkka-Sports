# Revisión independiente de 4400 · b43c8e0

Revisión estática, sin ejecutar pruebas. Referencias SQL por sufijo de migración en `supabase/migrations/`. Los escenarios usan organizaciones ficticias.

## Hallazgos

### 1. Alto · Un enlace sin licencia aún permite consultar datos de identidad y aportar fotos (D-16 #6)

`4400_license_profile_hardening.sql:116-135` · `2800_team_registration.sql:125-143,174-194,222-234,422-445` · `3800_team_registration_limits.sql:71-80` · `TeamRegistration.tsx:28-34,76-80`

La vista previa queda vacía y el `INSERT` se rechaza, pero `submit_player_registration` antes devuelve pendientes o distingue si una CURP pertenece a otra cuenta u organización. Una solicitud pendiente sin foto todavía muestra el formulario, admite la subida y guarda la ruta. Si el enlace está lleno, `registration_full_message` revela el cupo incluso a anónimos.

**Arreglo.** Comprobar la licencia junto con la vigencia del enlace, antes de consultar pendientes, cupo o CURP. Aplicarla también al mensaje de cupo, la subida y `set_registration_photo`. Ocultar el formulario sin licencia y conservar consulta, cancelación y borrado. Probar respuestas idénticas a un enlace vencido y una pendiente previa sin foto.

### 2. Medio · La reactivación revela el plan y la vigencia de otra organización (nuevo)

`4400_license_profile_hardening.sql:74-93` · `0400_review_001_hardening.sql:120-140`

Un gestor de A reactiva un equipo retirado sin partidos ni inscripciones cambiando también `organization_id` a B. `teams_guard_update` autoriza con `OLD` pero consulta `NEW` antes de `teams_immutable_tenant`. Con la liga de A, `license_required` distingue a B Pro de otros contratos (`42501`). Con una liga conocida de B Pro, distingue si tiene licencia vigente. Ningún cambio persiste.

**Arreglo.** Rechazar primero el cambio de organización con `42501` y consultar solo con `OLD.organization_id`. Comparar código, mensaje y pista entre organizaciones, ligas y UUID inexistentes.

### 3. Medio · Un equipo activo suelto puede pasar a una liga sin licencia (D-16 #4)

`4400_license_profile_hardening.sql:51-60,74-86` · `4100_license_first.sql:62-63`

En L1 pagada se admite el alta directa sin inscripción. Sin partidos, cambiar solo `league_id` a L2 sin licencia evita ambos controles. También funciona tras reactivar en L1. No habilita jugadores ni enlaces en L2.

**Arreglo.** Validar la liga destino al mover equipos activos Pro. En el control diferido releer la fila final. Añadir este traslado a `license-first.test.ts:105-121`, que solo mueve un inscrito.

### 4. Medio · Otros disparadores BEFORE revelan información ajena (heredado)

`2400_competition_slots.sql:157-205` · `2800_team_registration.sql:279-312` · `4100_license_first.sql:87-88`

Antes de RLS, un alta dirigida a B distingue solo lectura o cupo agotado. Además, si un atleta de A también juega en B, al asignarle desde A un equipo de B, `players_guard_league` puede nombrar su club y liga de B antes del control de licencia.

**Arreglo.** Verificar primero permiso y pertenencia del equipo, limitar la búsqueda de conflictos a la organización autorizada y probar con atleta compartido.

### 5. Bajo · Persisten rutas rotas de avatar (D-16 #12)

`4400_license_profile_hardening.sql:148-173,185-197` · `4000_account_profile.sql:50-54` · `avatar.ts:14-26` · `account-profile.test.ts:72-74`

La copia conserva rutas inexistentes y el dueño aún puede borrar o mover el objeto referenciado. La prueba desvincula primero. **Arreglo.** Filtrar la migración por prefijo propio y objeto existente, impedir retirar objetos vinculados o limpiar la referencia y probar el borrado directo. Verificar que los cambios de foto conservan el teléfono y viceversa.

## Compatibilidad y pruebas

- `publish_league` paga e inscribe antes del control diferido y `create_category_team` inscribe en la misma transacción. `import_players` y `approve_player_registration` pasan por el alta vigilada de jugadores. No detecté regresión en esas rutas. Probar publicación Pro, importación mixta y aprobación tras cierre con reversión completa. Los casos de `league-builder.test.ts:18-25,212-241`, `player-import.test.ts:26-37` y `registration-fixtures.ts:17-25` usan contratos anteriores.
- Los contratos sin Pro conservan la exención de pago. El bloqueo de traslado de inscritos sí alcanza a esos contratos. Seed y `service_role` mantienen la exención en equipos y jugadores. El nuevo disparador de solicitudes no distingue rol, pero el seed no las inserta y `2800_team_registration.sql:38-47` revoca la escritura directa a `service_role`.
- `env.ts:106-115` elige por pago y liga del primer equipo, sin verificar vigencia ni el resto del lote. Validar esos supuestos y probar cierre o carta concurrentes. Las consultas de 4400:10-47 no bloquean el torneo.

**Conclusión.** #3 queda cerrado para la reactivación directa. #4, #6 y #12 quedan parciales. Se corrigen la lectura compartida de la ruta y la consulta de Storage mediante cambio de titular. Recomiendo corregir 1–3 antes de desplegar.
