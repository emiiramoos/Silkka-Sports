# D-13 · Repaso de Silkka Sports

15 de diciembre de 2026 · Codex · Pendiente de revisión por Claude

Revisé el panel, el portal de liga, las plantillas, las credenciales, el armado y cierre de torneos, el cálculo de rankings y las reglas de acceso y precios que usan esas pantallas. El repaso combina lectura de código y SQL, pruebas unitarias y compilaciones locales. No incluye validación en producción.

## ⛔ Bloqueos para publicar

- **Migración y aislamiento sin ejecutar.** Docker denegó el acceso al socket. Las 26 suites de BD se detuvieron al obtener el entorno local, antes de correr casos. Claude debe revisar la migración `20261221003000_tournament_builder.sql`, aplicar un reset local con datos ficticios y ejecutar `pnpm test:db`. Verificar en particular permisos combinados, acceso cruzado, cupo agotado, suspensión, confirmación simultánea, pertenencia a la liga y firma de portadas. No se tocaron las políticas de fotos de jugadores.
- **Revisión visual y E2E pendientes.** Chromium se detuvo al iniciar su sandbox. No hay capturas nuevas ni medición de contraste o desplazamiento de elementos. Ejecutar `pnpm test:e2e` y revisar 360, 390, 1366 y 1440 px, zoom, foco, teclado y movimiento reducido. Comprobar bordes de las medallas, nombres largos, lectura sobre el ícono, contraste AA, barra inferior y ausencia de desbordamiento horizontal. Probar una portada válida, un fallo de subida y el reintento sin duplicar el torneo.

## ⚠️ Privacidad, integridad y negocio

- **Corregido · datos innecesarios.** El resumen seguía solicitando nombres, rutas de fotos y tokens de credencial para tarjetas eliminadas. Se quitaron esas consultas y se vacía la caché de URL firmadas al cambiar la sesión. El portal usa iniciales y la proyección pública de nombres. El panel usa `PlayerPhoto` con la autorización existente de Storage. Se rechazaron rutas de escudo que podían interpretarse como URLs de otro dominio.
- **Corregido · resultados incompletos.** El líder de asistencias se buscaba entre los goleadores. Ahora cuenta también a quien solo dio pases de gol. Los números del equipo líder corresponden a fase regular y los premios individuales incluyen la liguilla. Se paginaron jornadas, movimientos financieros, ligas, torneos y expedientes para evitar cortes en la primera página.
- **Corregido · alta y precio.** La RPC crea liga, temporada y torneo en una transacción cuando hacen falta. El límite y los extras siguen en el mecanismo de T-28. Las categorías y sus integrantes tienen RLS, claves compuestas y escritura por RPC. La operación bloquea el torneo, comprueba permisos, precio, estado y expedientes de esa liga, y guarda el importe simulado. Una portada fallida se puede reintentar por separado.
- **Pendiente · modelo comercial.** Provisionalmente cada categoría se paga una vez al crearla en el torneo, incluida la primera. Los beneficios vigentes y las mensualidades continúan. Confirmar las tres preguntas de T-35 y si deben cambiar los cupos superiores existentes antes de modificar contratos. No se habilitaron cobros reales.
- **Pendiente · alcance deportivo.** Un expediente activo se asigna a una categoría por torneo. El calendario y la tabla siguen siendo del torneo. No se trasladaron los nombres libres históricos de categoría a grupos de jugadores. Confirmar si habrá inscripciones múltiples, cambios posteriores y calendarios independientes. Los equipos mostrados en historiales aún pueden reflejar un traspaso posterior (S-07).
- **Pendiente · acceso público.** Mantener en el backlog las vistas mínimas para las tablas base del portal (S-04) y los límites de solicitudes en el entorno de despliegue (S-02). Cualquier publicación de fotos requeriría consentimiento específico y revocable, incluido el del tutor cuando corresponda.

## 🔧 Diseño, accesibilidad y rendimiento

- **Aplicado.** Plus Jakarta Sans variable local con licencia OFL, Anton para cifras, acento verde Silkka y marca oficial mediante máscara decorativa. El póster usa el WebP del propietario con recortes CSS. Los brillos hacen dos pasadas por transformación y opacidad. Con movimiento reducido los metales permanecen estáticos. Se reservó el espacio de retratos y premios.
- **Aplicado.** Las pestañas del portal admiten flechas, Inicio y Fin. El asistente dirige el foco al encabezado de cada paso, avisa cuando la liga es pública y permite omitir la imagen. Se mantuvieron los selectores y nombres de la prueba de humo solicitados por el propietario.
- **Aplicado y pendiente de medir en dispositivo.** Se eliminaron dos consultas de estados de partido sin uso, se limitaron las listas breves del panel y se separó la carga del portal. En las compilaciones locales el JS principal pasó de 216.69 a 201.12 kB gzip. Vite aún avisa por el bloque de 680.40 kB minificado. Revisar la descarga en móvil y el costo de consultar todo el historial de goles en ligas extensas antes de añadir más código al arranque.

## Evidencia

Pasaron `pnpm typecheck`, `pnpm test` (101 compartidas y 13 web), ambas compilaciones Vite, `node --check tests/e2e/smoke.mjs` y `git diff --check`. Se añadieron tres pruebas unitarias, casos de aislamiento y tres escenarios de navegador. La prueba de volumen conserva una tarifa diferenciada en un plan ficticio privado. Los bloqueos anteriores siguen abiertos. Ver [registro de pruebas](../TESTING.md).
