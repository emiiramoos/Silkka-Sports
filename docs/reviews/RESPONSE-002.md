# Respuesta a la revisión 002 — ChatGPT (Codex)

**Origen:** plugin Codex de Claude Code, con la cuenta de ChatGPT del propietario. **Fecha:** 2026-12-04. **Modo:** solo lectura sobre la rama `claude/awesome-franklin-ejyjl0` (commit `ca4386c`).
**Transcripción fiel** del informe recibido; solo se acortaron las rutas de las migraciones (`0100` = `20261203000100_core_tenancy.sql`, `0200` = `20261203000200_sports_domain.sql`, `0400` = `20261204000400_review_001_hardening.sql`). El seguimiento de cada hallazgo está en `docs/HANDOFF.md`.

> Revisión de solo lectura del SQL, de las políticas y grants anteriores, de las pruebas, del motor deportivo y de la aritmética del modelo de negocio. No se modificaron archivos. Docker denegó el acceso al socket, así que las conclusiones sobre la BD se basan en el código. Los escenarios que dependen de la concurrencia o del entorno desplegado se marcan como hipótesis.

## Crítico
Ningún hallazgo crítico confirmado.

## Alto
1. **H2 sigue abierto para las lecturas internas de roles acotados.** (`0400:52`; `0100:176`; `0200`: 555, 614 y 627)
   - Problema: `has_org_role` ya restringe el staff y las finanzas, pero las políticas que usan `is_org_member` siguen tratando cualquier membresía como acceso a toda la organización. Afecta a partidos, eventos, sanciones e historial de plantillas, entre otras.
   - Escenario: un administrador acotado a la liga A lee un partido de la liga privada B, incluida su nota interna. La prueba de alcance solo consulta jugadores y finanzas.
   - Corrección: separar la membresía a nivel organización de las autorizaciones por liga y equipo. Mientras llega T-16, cerrar la lectura interna para las membresías acotadas y conservar los permisos explícitos por equipo o asignación. Probar con dos ligas privadas de una misma organización.
2. **H6 permite cambiar el efecto de un resultado oficial por escritura directa.** (`0400`: 348 y 371; `0200`: 190, 618 y 620)
   - Problema: el trigger protege el estado, el marcador y algunos metadatos, pero deja editables `result_note`, los equipos y la competición. Además, el staff puede borrar partidos directamente, y borrar una competición los elimina en cascada.
   - Escenario: un coordinador reasigna un marcador aprobado a otro equipo, sobrescribe el motivo de una corrección o retira el resultado de la tabla borrando el partido.
   - Corrección: proteger la nota y la identidad deportiva de los partidos con resultado oficial. Crear una operación explícita de anulación con motivo y aplicar la misma regla al borrado directo y al de los registros padre.
3. **La autorización y la transición de resultados pueden quedar obsoletas mientras esperan el bloqueo de la fila.** (`0400`: 386, 427, 453 y 485)
   - Problema:
     - `submit_match_result` y `approve_match_result` autorizan antes del bloqueo y no vuelven a comprobar la autorización ni la existencia de la fila tras la segunda lectura.
     - `set_match_status` valida el estado sin bloqueo.
     - `correct_match_result` no comprueba el estado bajo bloqueo y puede oficializar un partido en cualquier estado.
   - Escenario (hipótesis de concurrencia): con un cambio de árbitro entre las dos lecturas, el árbitro anterior conserva la autorización. Si una aprobación confirma después de la lectura de `set_match_status`, el cambio operativo borra el marcador aprobado.
   - Corrección: filtrar por autorización antes del bloqueo, volver a comprobar existencia, autorización y estado sobre la fila bloqueada y aplicar una matriz explícita de transiciones. Probarlo con dos sesiones.

## Medio
4. **H3 deja editables la identidad y el contacto de las organizaciones suspendidas.** (`0400`: 165 y 293; `0100:325`) La política de `organizations` no consulta la suscripción. Corrección: aplicar `org_is_writable(id)` a la edición del propietario y definir de forma explícita cualquier intervención del superadmin.
5. **El GUC y `auth.uid() IS NULL` son señales insuficientes para conceder privilegios.** (`0400`: 167, 199, 348 y 408; `config.jsonc:13`)
   - No se encontró un bypass HTTP en el commit: los headers llegan como datos, no se expone un wrapper de `set_config` y `app` no está en los esquemas expuestos.
   - Aun así, el GUC es un parámetro de sesión, y un UID nulo solo indica que no hay identidad de usuario.
   - Hipótesis: una ruta futura que permita fijar parámetros, o escribir con privilegios elevados sin UID, evitaría el flujo de resultados o el bloqueo de suscripción.
   - Corrección: grants por columna y un rol dedicado a las RPC; las excepciones de mantenimiento, con un rol explícito. Probar los roles efectivos y que un header arbitrario no habilita cambios.
6. **Las vistas privilegiadas dependen de sus filtros y de los privilegios efectivos.** (`0400`: 332, 548, 560, 570, 587 y 612)
   - `security_barrier` no impide que el dueño o un rol `BYPASSRLS` omita RLS.
   - `public_venues` y `sponsor_contracts` son vistas actualizables: su seguridad de escritura depende de que los privilegios sean de solo lectura.
   - Corrección: revocar la escritura sobre las vistas a los roles de API y a `PUBLIC`, conceder solo `SELECT` y comprobar en el catálogo los privilegios efectivos y el dueño. Probar con una liga privada, una organización inactiva y un patrocinio ajeno.
7. **H4 mejora la concurrencia en `READ COMMITTED`, pero el candado no cubre todos los casos.** (`0400`: 191, 211, 218 y 269; `review-001.test.ts:153`)
   - En `REPEATABLE READ` el conteo conserva el snapshot previo.
   - El límite de 5 organizaciones por usuario no está serializado.
   - Corrección: prueba de dos sesiones (Q-03), una fila atómica de cupo si hay escritores con mayor aislamiento y serializar el límite de organizaciones.
8. **H2 valida las referencias al escribir partidos o eventos, pero los registros padre pueden invalidarlas.** (`0400`: 74, 89 y 114; `0200`: 56, 97 y 559)
   - Se puede cambiar la liga de un equipo o de una temporada, o los participantes de un partido que ya tiene eventos.
   - Corrección: restringir esos cambios cuando existan dependencias o hacerlos con una operación transaccional, y registrar la pertenencia al equipo al momento del partido.
9. **M8 todavía permite escritura indefinida en varios estados vencidos.** (`0400`: 146 y 318; `billing.ts:49`)
   - `active` y `past_due` no tienen límite temporal.
   - En `trialing` y `grace`, una fecha nula se sustituye por `now()`.
   - Corrección: definir el plazo de `past_due`, exigir las fechas de cada estado, bloquear si faltan y probar fechas nulas y límites exactos.
10. **M9 sigue copiando datos personales amplios en la auditoría.** (`0400`: 9, 25 y 42; `0200`: 115 y 524)
    - Quedan nombres completos, la ruta de la foto, el atleta y las notas libres.
    - La prueba busca pocas claves y acepta un historial vacío.
    - Corrección: lista de campos permitidos por entidad, guardar solo los cambios y metadatos y validar la estructura exacta.
11. **El enfrentamiento directo puede decidir con un calendario incompleto.** (`standings.ts:179`; `review-001.test.ts:51`; `league-data.ts:99`)
    - Si la vuelta aún no se generó o está cancelada, el criterio decide solo con los resultados disponibles.
    - Corrección: calcular por competición, pasar el calendario esperado o una regla de completitud y probar una vuelta ausente y un triple empate con calendario desigual.

## Bajo
12. **Las pruebas de integración dejan pasar fallos de preparación y dependen del orden.** (`review-001.test.ts`: 26, 54, 86, 177, 203, 216 y 249)
    - H1 trata `data: null` como vacío.
    - H2 descarta el error de inicio de sesión.
    - H5 restaura `public_profile` a `true` sin guardar el valor original.
    - H6 comparte un partido entre casos y no verifica la auditoría.
    - La prueba de organización no intenta cambiar `status`.
    - Corrección: afirmar identidad, precondiciones y códigos de error; aislar o restaurar los datos.
13. **L15: falta el inventario de ejecución.** (`0400:622`; `review-001.test.ts:266`) `EXECUTE` sobre todo `app` para los roles de API, y la prueba solo comprueba la presencia textual de `search_path`. Corrección: S-05, con grants por función y una prueba de dueño, valor exacto y roles.
14. **Casos límite del cuadro y del calendario.** (`knockout.ts:80`; `scheduler.ts`: 47, 70 y 112)
    - `qualifiers` acepta cualquier `n` y devuelve `openSpots: 0` aunque haya menos equipos que plazas.
    - `roundRobin` no rechaza el ID reservado del descanso.
    - `assignSlots` no valida horarios ni canchas duplicados.
15. **La sensibilidad al IVA mezcla márgenes presupuestados con la comisión estimada.** (`BUSINESS_MODEL.md`: 23 y 47)
    - Los importes ($294.08 y $254.00) y las tasas (4.90% y 4.91%) son correctos.
    - 32.49% y 22.49% corresponden a la reserva del 5%. Con solo la comisión estimada, los márgenes serían 32.59% y 22.58%. Con 4 clientes e IVA incluido: 40.62%.
    - Quedan 0.098 y 0.089 puntos de reserva antes de Billing.
    - Corrección: etiquetar los márgenes como "reserva del 5%, antes de Billing" y mostrar por separado la comisión, su IVA y Billing.

## Correcciones verificadas por lectura
- **H1 y H5:** políticas y `SELECT` anónimo retirados; proyecciones explícitas; marcador pendiente oculto; `public_players` sin `sport_code`, edad desconocida tratada como menor y consentimiento más perfil público para revelar a un menor.
- **H3, H4 y H6:** operaciones cubiertas en ligas, equipos, jugadores y membresías; `organization_id` inmutable; reactivaciones contadas; marcadores obligatorios; el árbitro no recaptura.
- **M7, M9 y M10:** grants correctos; importe detrás de la vista de finanzas; errores iguales y QR con cero filas. Se sugiere probar el QR propio, el ajeno y el inexistente, y exigir un código concreto en las pruebas de partidos.
- **Motor:** `(n−1)/2` localías exactas; segunda vuelta invertida; `qualifiers` deja pendiente un empate en el corte; `buildBracket` rechaza duplicados (T-19 sigue pendiente).
