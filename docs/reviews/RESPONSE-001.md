# Respuesta a la revisión 001 — ChatGPT (Codex)

**Origen:** plugin Codex de Claude Code, con la cuenta de ChatGPT del propietario. **Fecha:** 2026-12-04. **Modo:** solo lectura sobre la rama `claude/awesome-franklin-ejyjl0` (commit `1974572`).
**Transcripción fiel** del informe recibido. Solo se acortaron las rutas absolutas a rutas del repositorio. El seguimiento de cada hallazgo está en `docs/HANDOFF.md` §Registro de revisiones.

> Revisión de solo lectura. No se modificaron archivos ni se ejecutaron pruebas. Los hallazgos se basan en el código. Los escenarios de concurrencia son hipótesis por reproducir. El análisis financiero usa las tarifas documentadas.

## Crítico
Ningún hallazgo alcanzó severidad crítica con la evidencia de esta revisión. Los hallazgos altos incluyen exposición anónima de datos, permisos que exceden el alcance de una liga y escrituras durante una suspensión.

## Alto
1. **La API pública expone columnas internas de partidos y eventos.**
   - Las políticas hacen públicas las filas completas de partidos de competiciones públicas y de sus eventos no anulados.
   - Los grants incluyen `result_note`, `approved_by`, `match_events.note` y `created_by`.
   - Escenario: una nota arbitral de un partido por aprobar queda disponible para un visitante anónimo.
   - Corrección: proyecciones con columnas explícitas y reglas por estado; retirar la lectura anónima de las tablas base. (`20261203000200_sports_domain.sql`: 587, 167, 202 y 785)
2. **El aislamiento por liga se pierde dentro de una organización.**
   - `has_org_role` ignora `league_id` y `team_id` de la membresía.
   - Las FK de partidos y eventos comprueban la organización, no la competición.
   - Escenario: un administrador limitado a la liga A lee los jugadores de B. Un evento puede referenciar a un jugador ajeno a los equipos del partido.
   - Corrección: aplicar el alcance en RLS y RPC; validar que equipos y participantes correspondan al partido. (`20261203000100_core_tenancy.sql:164`; `20261203000200_sports_domain.sql`: 594 y 190)
3. **La suspensión deja abiertas escrituras y borrados.**
   - El trigger genérico omite `leagues`, `teams` y `players`.
   - Se permiten bajas de membresías durante la suspensión.
   - En un `UPDATE`, el trigger solo examina el tenant de destino.
   - Escenario: un propietario suspendido renombra una liga o cambia el contacto de un jugador. Una persona con permisos en dos organizaciones mueve una sede de una organización suspendida a una activa.
   - Corrección: `organization_id` inmutable, bloqueo en todas las operaciones de cliente y validación de ambos lados de cualquier transferencia. (`20261203000200_sports_domain.sql:437`; `20261203000100_core_tenancy.sql:346`)
4. **Los cupos pueden superarse por actualización y, potencialmente, por concurrencia.**
   - Reactivar un jugador archivado evita el conteo.
   - Un equipo o una liga pueden moverse de organización.
   - Hipótesis: dos transacciones que compiten por el último cupo confirman ambas.
   - Corrección: validar cada transición que aumenta el uso, impedir el cambio de tenant y serializar los cupos por organización. (`20261203000200_sports_domain.sql`: 409 y 559)
5. **La vista de jugadores publica identidad con edad desconocida y permite correlación entre organizaciones.**
   - Una fecha de nacimiento nula se trata como mayor de edad.
   - Un menor con consentimiento entra en la rama pública aunque `public_profile` sea falso.
   - El `sport_code` global permite vincular fichas entre organizaciones.
   - Corrección: tratar la edad desconocida como menor, exigir consentimiento para publicar identidad o foto, retirar el identificador global y declarar `is_minor` como `STABLE`. (`20261203000200_sports_domain.sql`: 346 y 657)
6. **Las escrituras directas y la RPC permiten saltarse el flujo de resultados.**
   - El staff escribe directamente `status`, `approved_by` y el marcador.
   - El árbitro puede recapturar un partido `submitted`.
   - Se aceptan marcadores `NULL`.
   - Escenario: con aprobación automática, un marcador incompleto queda `approved` y desaparece de la tabla.
   - Corrección: columnas de resultado solo por RPC, captura separada de la corrección, ambos marcadores obligatorios para estados oficiales y actor y fechas derivados en el servidor. (`sports_domain.sql`: 614 y 699; `PERMISSIONS.md:33`; `standings.ts:76`)

## Medio
7. **Los grants de organización y suscripción exceden lo necesario.**
   - El propietario tiene `UPDATE` de fila completa, incluido `created_by`, que alimenta el límite de 5 organizaciones.
   - El superadmin puede actualizar `subscriptions` directamente y evitar el motivo obligatorio.
   - Corrección: columnas editables limitadas y cambios administrativos solo por la RPC. (`core_tenancy.sql`: 321, 396 y 430; `plans_and_platform.sql:115`)
8. **El estado de facturación puede quedar vencido con escritura habilitada.**
   - `org_is_writable` usa el estado almacenado y el job de transiciones está pendiente.
   - La RPC administrativa usa 7 días de gracia fijos en lugar de `grace_days`.
   - Las prestaciones `sponsors` y `custom_branding` del plan no se aplican en la BD.
   - Escenario: una prueba vencida sigue siendo editable mientras la fila conserve `trialing`.
9. **Patrocinadores y auditoría exponen datos más allá de su finalidad.**
   - Cualquier miembro lee `sponsors.amount_cents`.
   - La auditoría copia filas completas, incluidos tokens de credencial y datos privados.
   - Corrección: importes solo para finanzas, campos permitidos en auditoría y una política de retención.
10. **Las RPC revelan existencia o estado de recursos ajenos.**
    - Errores distintos para "no existe" y "no autorizado" en la captura, la aprobación y la verificación QR.
    - Corrección: misma respuesta externa en ambos casos y bloqueo de filas solo después de autorizar.
11. **El límite de filas y la mezcla de competiciones degradan la exactitud.**
    - El directorio y el superadmin no paginan.
    - El portal mezcla temporadas y competiciones, limita a 1,000 partidos y calcula con la configuración de la liga.
    - Corrección: selector de temporada y competición, cálculo por competición, paginación y agregados en servidor cuando el volumen lo justifique.
12. **Un empate puede decidir una plaza de liguilla por orden alfabético.**
    - La mini-tabla cuenta enfrentamientos incompletos.
    - Agotados los criterios, el motor ordena por nombre y `qualifiers` corta por posición.
    - Corrección: configurar el enfrentamiento directo y el empate persistente; dejar la plaza pendiente; probar triples empates y empates en el corte.
13. **El calendario puede producir localías desequilibradas y choques de cancha.**
    - Con A, B y C: C tiene dos localías y B ninguna.
    - La asignación desconoce la duración y las reservas previas.
    - Corrección: balancear tras quitar los descansos y validar intervalos con duración, disponibilidad y zona horaria.
14. **La decisión del IVA cambia el número de clientes y deja la reserva de comisiones casi consumida.**
    - Con precio más IVA, la tabla y las fórmulas son correctas.
      - 3 clientes a $5,999: $5,847.15 al mes, margen de 32.49%.
      - 2 clientes: 32.49% antes de la amortización y 1.23% después.
      - Recuperación simple con todo el excedente: 9.38 meses con 3 clientes y 23.09 con 2.
      - La venta de referencia cuadra: 33.33%.
    - Si los $5,999 incluyen IVA, la base es $5,171.55. Con 3 clientes el margen tras la amortización es 22.49%; se necesitan 4 para superar el 30%.
    - Con la tarifa de Stripe aplicada al total con IVA, más el IVA sobre la comisión, el costo es 4.89–4.98% del ingreso sin IVA. Queda poco espacio para el cargo de Billing.
    - Corrección: modelar por separado precio sin IVA, total cobrado, comisión, IVA sobre la comisión y cargo de Billing.

## Bajo
15. **`FORCE RLS` y los privilegios internos necesitan una comprobación de catálogo.**
    - Las tablas de tenancy y de plataforma no tienen `FORCE`.
    - El esquema `app` concede ejecución amplia.
    - Corrección: inventariar roles y propietarios, conceder ejecución por función y aplicar `FORCE` donde se pueda.
16. **El cuadro de eliminación necesita contratos de entrada y avance.**
    - Acepta equipos duplicados.
    - No modela de qué llave sale cada participante ni el desempate de una serie.
17. **Los servicios futuros requieren una necesidad operativa concreta.**
    - No se encontró una dependencia que obligue a reconstruir.
    - Recomendación: activar Workers, R2, Resend y Sentry solo al implementar el flujo correspondiente.
18. **Identidad visual v1.**
    - Problema: texto blanco sobre cualquier primario del organizador, que pierde contraste con primarios claros.
    - Propuesta:
      - Conservar "noche de estadio": tinta `#0E1116`, verde `#0B3D2E`, cal `#F5F7F2` y lima `#C8F31D`.
      - Acción principal en lima con texto tinta; verde para las cabeceras públicas.
      - Barlow Condensed autohospedada para titulares y marcadores; tipografía de sistema en formularios.
      - Cifras tabulares y controles arbitrales de 48 px.
      - Color de texto del portal validado contra su fondo y estados acompañados de etiquetas.
      - Conservar `ProvisionalBrand` hasta recibir el logo oficial.

## Casos de prueba propuestos
- **Lectura pública:** columnas exactas de las vistas; un jugador con edad desconocida; un menor con consentimiento pero perfil desactivado; un atleta en dos organizaciones; exigir filas para que la prueba de menores no pase vacía.
- **Alcance:** un rol limitado a la liga A; un evento con un equipo ajeno al partido; un traslado de filas entre tenants.
- **Suspensión y cupos:** `INSERT`, `UPDATE` y `DELETE` en `suspended` y `canceled`; reactivación de un jugador archivado; carrera por el último cupo.
- **RPC, grants y auditoría:** recaptura de un partido `submitted`; marcador nulo; aprobador fijado por escritura directa; respuestas idénticas para recursos inexistentes y ajenos; motivo obligatorio del superadmin; `created_by` inmutable; historial sin tokens; comprobación de catálogo de grants y `FORCE`.
