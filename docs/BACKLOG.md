# Backlog

Estado: ⏳ pendiente · 🟡 en curso · ✅ hecho · ⛔ bloqueado. Responsable: C = Claude, G = ChatGPT (Codex), P = propietario.

| ID | Tarea | Resp. | Revisor | Archivos | Dependencias | Criterio de aceptación | Pruebas | Estado |
|---|---|---|---|---|---|---|---|---|
| P-01 | Completar el login de Codex (`codex login --device-auth`) en el entorno `silkka-sports` | P | — | — | — | `codex login status` = logged in | — | ✅ |
| P-02 | Entregar los archivos oficiales del logotipo Silkka | P | G | `packages/ui`, `apps/web/public` | — | Logo vectorial y variantes | Visual | 🟡 diseño mostrado (rombo "S" + SILKKA); falta el archivo SVG o PNG |
| P-03 | Decidir si los precios son +IVA o incluyen IVA | P | G | `BUSINESS_MODEL.md`, `plans` | — | Decisión registrada como ADR | — | ⏳ |
| P-04 | Evaluar volver privado el repositorio | P | — | — | — | ADR-0009 actualizado | — | ⏳ |
| R-01 | Revisión independiente de arquitectura, BD y RLS | G | C | `supabase/migrations`, `docs/ARCHITECTURE.md` | P-01 | Hallazgos registrados en HANDOFF | — | ✅ (001) |
| F-01 | Revisión independiente del modelo financiero y de precios | G | P | `docs/BUSINESS_MODEL.md`, `billing.ts` | P-01 | Observaciones registradas | Unitarias | ✅ (001, M14) |
| B-08 | Beneficios Silkka y Silkka Store (REQUEST-003) | G | C | migración 0600, web, seed | — | Beneficios por plan, cotizaciones aisladas y administración comercial | Unitarias + BD + E2E | 🟡 implementado, pendiente revisión y pruebas de BD/E2E |
| D-01 | Propuesta de identidad visual y sistema de diseño v1 | G | C | `packages/ui`, `docs/DESIGN_SYSTEM.md` | P-02 | Tokens v1 y componentes revisados (AA) | Visual + axe | 🟡 tema noche y vitrina REQUEST-007 implementados; pendientes revisión de Claude y capturas |
| D-02 | Temas day/night, segunda ronda de vitrina y vista previa (REQUEST-009) | G | C | web, UI y E2E | D-01 | Navegación por rol, árbitro compacto y vista previa estática sin Supabase | Builds, E2E y capturas | ✅ auditado por Claude |
| D-03 | Vitrina premium y componentes de datos (REQUEST-010) | G | C | web, UI y E2E | D-02 | Vitrina con foto local, vidrio, movimiento adaptable y medidores compartidos | Builds, E2E y capturas | ✅ auditado por Claude |
| D-04 | Transiciones cinematográficas (REQUEST-011) | G | C | vitrina, navegación y E2E | D-03 | Transiciones T1–T6 y A1–A6 con vista previa sin red y acceso por teclado | Builds, E2E y capturas | ✅ auditado por Claude |
| D-05 | Nueva portada con las referencias del propietario (2026-12-10): una sección por pantalla, acta, panel, roles, pasos, planes, preguntas y cierre en el pie | C | G | `Home.tsx`, `home.css`, `Layout.tsx` | D-04 | Portada aprobada por el propietario | Guía de diseño + E2E | 🔄 Revisión del propietario; faltan fotos reales de jugadores y uniformes |
| D-06 | Rediseño de la app (celular y laptop) con detalles de cristal según referencias del propietario (2026-12-10): barra lateral, barra inferior con botón central, panel bento, partidos tipo marcador, credencial tipo pase y maquetas de la portada fieles | C | G | `Layout.tsx`, `shell.css`, `orgAccess.ts`, `Dashboard.tsx`, `Referee.tsx`, `Credentials.tsx`, `Home.tsx` | D-05 | App aprobada por el propietario | E2E | 🔄 Revisión del propietario |
| D-07 | Rediseño global y sistema de diseño (2026-12-10): modo claro premium, cristal, bento, botones, íconos Lucide, credencial de una cara; fases 1-8 (`docs/design/BRIEF_D07.md`) | G/C | C | `packages/ui`, `shell.css`, páginas por fase | D-06 | Diseño aprobado por el propietario, E2E 40/40 | E2E + capturas por fase | 🔄 Fases 1-4 listas; faltan 5-8 |
| D-08 | Estadio nocturno (2026-12-12): toda la app, el panel y el sitio público en oscuro con verde #8bfb1b según `docs/design/referencias/d08-partidos-oscuro.jpg`; animaciones suaves | G/C | C | `packages/ui`, `shell.css`, `home.css`, páginas | D-07 | Revisión del propietario | E2E 40/40 + capturas | ✅ Reemplazado en estilo por D-11 |
| D-09 | Escudos de equipo: el organizador los sube en Armar liga y Editar liga; se ven en partidos, tablas, resumen y portal (bucket público `team-logos`, 300 KB, sin SVG) | C/G | G | migración 2600 + `lib/team-logos.ts` | — | Escudo visible en tabla y partidos | BD (6) + prueba manual en navegador | ✅ |
| D-10 | Correos con dominio: `admin+etiqueta@silkkasports.com.mx` (contacto, soporte, ventas, facturación, privacidad, seguridad) y web `silkkasports.com`. Confirmado por el propietario (2026-12-13); las etiquetas las define Claude | C/P | — | `lib/contact.ts` | — | Correos visibles en contacto, pie y legales | Visual | ✅ |
| D-11 | Marcador premium compacto (2026-12-13): filas compactas con escudos en círculo, tira de días, tarjeta EN VIVO, resumen con goleadores y estadísticas, barra inferior redonda; bordes finos y sombras sutiles en toda la app, todos los perfiles (`docs/design/BRIEF_D09.md`) | G/C | C | `packages/ui`, `Scoreboard.tsx`, `match-stage.css`, `shell.css` | D-08 | Revisión del propietario | E2E + capturas | 🟡 Listo para revisión del propietario |
| D-12 | Limpieza de pantallas (propuesta 2026-12-14, ver `docs/design/PROPUESTA_D12.md`): quitar lo repetido, separar lo amontonado y compactar listas en panel, credenciales, partidos, jugadores y sitio público | C | G | `Dashboard.tsx`, `OrgOverview.tsx`, `Credentials.tsx`, `Matches.tsx`, `Players.tsx`, `RegistrationPanel.tsx`, `home.css` | D-11 | El propietario aprueba los puntos por número | E2E + capturas antes/después | ✅ Aprobada y aplicada (2026-12-14): 18 puntos + tarjetas de partido, Ajustes estilo iOS, página por equipo, credencial nueva, equipo de trabajo en tarjetas y rankings en el portal |
| D-13 | Panel Lumin, marca de agua oficial, rankings animados y repaso general | G | C | tokens, panel, portal, plantillas, rankings, `docs/reviews/REVIEW-D13.md` | D-12 | Medallas, top 5, fotos privadas, movimiento reducido y lectura AA | Unitarias + E2E + móvil y escritorio | 🔎 Implementado 2026-12-15. Pendientes revisión de Claude, E2E y capturas |
| T-01 | UI CRUD: ligas, temporadas, competiciones y sedes | G | C | `apps/web/src/pages/LeagueBuilder.tsx`, `LeagueEditor.tsx` | — | Edición y publicación con permiso deportivo de alcance organizacional | E2E + BD | 🟡 Implementado en REQUEST-005, pendiente revisión y pruebas integradas |
| T-02 | UI CRUD: equipos y jugadores + importación CSV con validación | C | G | `apps/web/src/pages/LeagueEditor.tsx` y panel | T-01 | Respeta límites del plan; errores claros | E2E + BD | 🟡 Equipos en REQUEST-005. Jugadores: alta manual e importación Excel/CSV ✅ (migración 1600). Pendientes edición y baja de jugadores |
| T-03 | Generar y guardar calendario (RPC transaccional con el motor de shared) | G | C | Migración 1300, motor compartido y panel | T-01 | Sin traslapes con duración, disponibilidad y zona (M13). Regeneración previa al inicio | Unitarias + BD + E2E | 🟡 Implementado en REQUEST-005, pendiente revisión y pruebas integradas |
| T-04 | Reprogramar o suspender partidos; resultados administrativos | C | G | RPC + UI | T-03 | Auditado; la tabla se recalcula | BD | ✅ (migración 1800 + pantalla Partidos) |
| T-05 | Sanciones automáticas por acumulación de tarjetas | C | G | trigger + `player_is_suspended` | — | Configurable por liga | BD | ✅ Migración 1700: roja, doble amarilla y acumulación; reglas por torneo; pantalla Sanciones y aviso al escanear |
| T-06 | Plantilla para el árbitro en ligas privadas | C | G | Migración 1400, `Referee.tsx` | — | Nombre, número, foto cuando está disponible y huella para el árbitro asignado | BD + E2E | 🟡 Implementado, pendiente revisión integrada de REQUEST-012 |
| T-07 | Credenciales y registro arbitral por QR (REQUEST-012, ADR-0015) | G | C | Migración 1400, `Credentials.tsx`, `Referee.tsx`, `CheckinReview.tsx` | T-06, T-09 para fotos | El acta exige registro donde corresponde. Cámara, respaldo manual, revisión, sincronización y credencial imprimible | Unitarias + BD + E2E | ✅ Auditado; probado por el propietario en celular real (sitio de pruebas) |
| T-07b | Reloj arbitral, tiempo de juego por liga/torneo, tiempo agregado y quitar goles | C | G | Migración 1900, `match-clock.ts`, `Referee.tsx` | T-06 | Solo se anota con el partido iniciado; fin manual; anulación sin borrar | Unitarias + BD + E2E | ✅ Pendiente: minuto en vivo en el portal público |
| T-08 | Invitaciones para staff, árbitros, entrenadores y jugadores | C | G | migración 1000, Equipo de trabajo, Auth | — | Enlace de un solo uso con vigencia de 7 días. Correo transaccional pendiente como gasto a aprobar. | BD + E2E | 🟡 enlace y WhatsApp implementados. Revisión y pruebas integradas pendientes. |
| T-21 | Delegar administradores por función (REQUEST-008) | G | C | migración 1200, Equipo de trabajo | T-08 | Cupo del plan y permisos independientes, sin alterar las reglas de alcance existentes | BD + E2E | 🟡 implementado, pendiente revisión cruzada y verificación integrada |
| T-22 | Transferencia de propiedad con verificación | C | G | RPC, Equipo de trabajo y soporte | T-21 | Verificar identidad de las partes, conservar al menos un propietario y auditar la transferencia | BD + E2E | ⏳ |
| T-09 | Storage: logos y fotos con políticas por org y validación MIME/tamaño | C | G | migración + UI | — | Rechaza tipos y tamaños inválidos | BD | 🟡 Fotos de jugadores hechas (migración 1500, 9 pruebas BD, E2E). Faltan logos de organización/equipo |
| T-10 | Exportación de datos de la organización (CSV/JSON) | C | G | RPC/Edge Function | — | Disponible incluso suspendida | BD | ⏳ |
| T-11 | Stripe Billing en modo test (checkout, portal, webhooks en Worker) | C | G | `supabase/functions` | Cuenta Stripe test (gratis, P) | Ciclo completo en test | Integración | ⏳ |
| T-12 | Materializar la tabla de posiciones en la BD | C | G | migración | T-03 | Coincide con `computeStandings` | BD | ⏳ |
| T-13 | Job diario del ciclo de suscripción (`nextStatus`) | C | G | Edge Function/cron | T-11 | Transiciones probadas | Unitarias + BD | ⏳ |
| T-14 | Edición de planes y precios desde el superadmin | C | G | `Admin.tsx` | — | Cambios auditados | E2E | ⏳ |
| T-15 | Reducir el chunk principal (148 kB gzip) | C | G | `apps/web` | — | < 120 kB gzip en landing | Build | ⏳ Medido 2026-12-13: ~206 KB gzip. Lo grueso es react-dom, supabase-js (auth, storage, realtime) y react-router; pasar páginas a carga diferida da poco. Para bajar de 120 KB hay que cargar supabase-js solo después de pintar la portada (cambio en `SessionProvider`) |
| Q-01 | Accesibilidad automatizada (axe) en E2E | G | C | `tests/e2e` | — | 0 violaciones serias | E2E | ⏳ |
| Q-02 | Pruebas de carga con k6 (10k visitas/mes, 130 partidos/mes) | C | G | `tests/load` | Staging | Reporte con p95 | Carga | ⏳ |
| S-01 | Headers de seguridad y CSP | C | G | `apps/web/public/_headers` | — | Calificación A en un escáner de headers | — | ✅ CSP, HSTS y COOP: Worker de pruebas y `_headers` de producción con `scripts/hosted/write-headers.mjs`; páginas públicas y con sesión sin violaciones |
| S-02 | Rate limiting (Auth + Cloudflare + RPC) | C | G | config | Staging | Documentado y probado | — | ⏳ |
| S-03 | Dependabot + `pnpm audit` en CI | C | — | `.github` | — | Workflow activo | CI | ✅ `pnpm audit --prod --audit-level high` en CI y `.github/dependabot.yml` (semanal, agrupado) |
| B-07 | Facturación CFDI (PAC) para suscripciones | P | G | — | — | Proveedor elegido (solicitud de gasto) | — | ⏳ |
| T-16 | Permisos propios de roles acotados a liga/equipo (RLS y RPC por `league_id`) | C | G | migración nueva | — | El admin de la liga A gestiona A y no ve B | BD | ⏳ |
| T-17 | Aplicar en la BD las prestaciones del plan (`sponsors`, `custom_branding`) | C | G | migración | — | Plan sin la prestación no puede usarla | BD | ⏳ |
| T-18 | Portal: selector de temporada y competición; cálculo por competición; paginación del directorio y del superadmin | C | G | `apps/web` | — | Sin mezcla de competiciones | E2E | 🟡 Selector de torneo y cálculo por torneo listos; falta paginación |
| T-19 | Cuadro: origen de cada participante y desempate de series | C | G | `knockout.ts` | — | Avance probado | Unitarias | 🟡 Liguilla a partido único con penales lista (migración 2000); faltan series ida/vuelta |
| T-20 | UI: mostrar empates pendientes (`unresolvedTie`) y plazas en disputa | C | G | `apps/web` | — | El organizador resuelve el empate | E2E | 🟡 Aviso de empate en el corte y sembrado manual listos |
| T-23 | Asignar árbitro en bloque por jornada | C | G | `Matches.tsx` | — | Una acción asigna toda la jornada | E2E | ✅ Panel "Asignar árbitro a la jornada" en Partidos; omite partidos a la misma hora (`lib/bulk-referee.ts`, 2 pruebas) |
| T-24 | Lista del árbitro en la zona horaria de la liga | C | G | `Referee.tsx` | — | Hora correcta en otro huso | Unitarias | ✅ Lista y tira de días en la zona de la organización |
| T-25 | Aviso en el panel de jugadores sin credencial vigente | C | G | `Dashboard.tsx` | — | Conteo visible antes del partido | E2E | ✅ "Activar credenciales" con conteo en Pendientes del panel |
| T-26 | Jugadores: editar, dar de baja y transferir | C | G | migración 2100 + `Players.tsx` | — | Historial conservado | BD + E2E | ✅ |
| T-27 | Un jugador en varias ligas/torneos (una inscripción activa por liga = nunca dos equipos del mismo torneo) e historial por torneo: goles públicos, métricas con Player Plus (decisión del propietario, 2026-12-08) | C | G | migración 2300 + `Players.tsx`, portal, Mi credencial | T-26 | Goles por torneo visibles | BD + E2E | ✅ |
| T-28 | Límite de torneos por plan (1/3/10 simultáneos) y torneo extra de $300 IVA incluido, pago único (decisión del propietario, 2026-12-08). El torneo terminado libera el lugar y queda como registro en el panel; uno más encima del límite se paga aparte. Ligas ilimitadas en todos los planes (confirmado por el propietario, 2026-12-08) | C | G | `plans` + migración | — | Límite aplicado en la BD | BD | ✅ Migración 2400 |
| T-29 | Credenciales incluidas por torneo: cada torneo (también el extra) recibe las credenciales del plan; las demás se cobran aparte (decisión del propietario, 2026-12-08) | C | G | migración 1400 → nueva | T-28 | Cupo por torneo aplicado en la BD | BD + E2E | ✅ Migración 2400 |
| T-30 | Los partidos solo se inician desde su hora programada; el inicio lo marca el árbitro (decisión del propietario, 2026-12-08) | C | G | migración 2200 + `Referee.tsx` | — | Sin inicios anticipados | BD + E2E | ✅ |
| T-31 | Inscripción en línea por link de equipo: cuenta obligatoria, foto obligatoria, aprobación del organizador y QR al aprobar. Confirmada por el propietario (2026-12-14) | G | C | migraciones 2700/2800 + páginas | T-27 | Alta sin captura del organizador | BD + E2E | 🟡 Listo para revisión del propietario (BD 211/211, E2E 40/40) |
| T-32 | Cobranza a equipos: adeudos (inscripción, arbitrajes, multas por tarjeta según reglas de la liga), estado de cuenta y comprobantes. Silkka no cobra por multa ni custodia dinero. **Precisiones del propietario (2026-12-09):** el organizador llena un formato de cuotas (cada concepto con precio o "No aplica"; los precios son responsabilidad de la liga, no de Silkka), editable como máximo una vez cada 7 días; además, un formulario de gastos (canchas, árbitros, transporte, etc.) con periodicidad y recordatorios, y un total mensual (plan, costos fijos, variables, multas) | C | G | migración + panel | — | Estado de cuenta por equipo | BD + E2E | ⏳ |
| T-33 | Imágenes de jornada (resultados, tabla, goleadores) publicadas en la página de la liga/torneo, no enviadas (decisión del propietario, 2026-12-08) | C | G | portal | — | Imagen visible en el portal | E2E | ✅ Pestaña Imágenes |
| T-34 | Resumen de partidos terminados: jugadas por minuto, tarjetas, registrados, árbitro y notas para árbitro, organizador y entrenadores; versión pública en el portal (pedido del propietario, 2026-12-09) | C | G | migración 2500 + `MatchReportView` | — | Historial con resumen | BD + E2E | ✅ |
| T-35 | Armar torneo, una liga en Silkka Pro, bandeja y pago por categoría | G | C | Migración 3100, tipos, seed, armadores, torneos, precios y pruebas | D-13 | Torneos ilimitados. Inscripción bloqueada en BD hasta pagar $2,500 MXN por categoría. Credenciales a $50. Conservar contratos y ligas previos | BD + E2E | 🔎 Implementado con pago simulado. Pendientes revisión de Claude y confirmación de vigencia y topes (HANDOFF D-14) |
| D-14 | Vidrio blanco, iniciales en estrella, rankings y sitio oscuro animado | G | C | App, panel, sitio, portal, estilos, smoke | D-13 y T-35 | Contenedores de vidrio, tarjetas sólidas, fotos privadas, top 5 y movimiento reducido | Unitarias + E2E + móvil y escritorio | 🔎 Implementado. Faltan capturas, revisión y publicación de Claude |
| T-36 | Bot de ayuda (armar la liga, privacidad, datos, reglas). Fase 1 gratis: preguntas frecuentes con búsqueda local, sin API de pago. Un bot con IA requiere solicitud de gasto (`BUDGET.md`) | C | G | componente de ayuda + contenido | — | Responde las 30 dudas más comunes | Unitarias + E2E | ⏭️ |
| T-37 | Editor de reglas: parámetros del reglamento FIFA/IFAB por defecto (duración, cambios, tarjetas, fuera de juego, etc.) editables por liga; resumen propio, sin copiar el texto oficial | C | G | migración nueva + editor | — | La liga cambia una regla y se refleja en el acta | BD + E2E | ⏭️ |
| Q-03 | Pruebas concurrentes de dos sesiones: último cupo, límite de organizaciones, reasignación de árbitro y aprobación contra cambio operativo | C | G | `supabase/tests` | — | Solo una transacción confirma | BD | ⏳ |
| S-04 | Vistas públicas también para ligas, temporadas, competiciones, equipos y comunicados | C | G | migración | — | Sin lectura anónima de tablas base | BD | ⏳ |
| S-05 | Ejecución por función en el esquema `app`; política de retención de la auditoría | C | G | migración + docs | — | Inventario de grants revisado | Catálogo | ⏳ |
| R-02 | Re-revisión de ChatGPT de la migración 0400 | G | C | `docs/reviews/REQUEST-002.md` | — | Hallazgos registrados | — | ✅ (`RESPONSE-002`) |
| R-03 | Re-revisión de ChatGPT de la migración 0500 | G | C | `docs/reviews/REQUEST-003.md` | — | Hallazgos registrados | — | ⏳ |
| S-06 | Retirar las señales GUC y `auth.uid() is null`: rol dedicado para las RPC de resultados y rol explícito de mantenimiento (002-M5) | C | G | migración | — | Un header o parámetro arbitrario no habilita cambios | BD | ⏳ |
| S-07 | Pertenencia al equipo registrada al momento del partido (eventos históricos) y fila atómica de cupo si hay escritores con `REPEATABLE READ` (002-M7/M8) | C | G | migración | — | Traspasos sin invalidar el historial | BD | ⏳ |

## Beneficios y tienda (2026-12-04)
- 🔲 **C-01** Cargar programas organizacionales y categorías de producción por migración o por el panel. El programa individual Player Plus se inicializa en 0800 y sus categorías de demostración viven en el seed.
- 🔲 **C-02** Cobro real de Player Plus sujeto a decisión y autorización del propietario. La fase 1 usa $299 MXN al mes en modo simulado.
- 🟡 **C-05** Player Plus fase 1: plan semanal por calendario, solo mayores de 18, fundamento y responsabilidad (REQUEST-004 implementado, pendiente auditoría de Claude y pruebas de BD/E2E).
- 🔲 **C-06** Player Plus: fotos profesionales de los partidos (propietario, "próximamente").
- 🔲 **C-08** Player Plus: validación profesional del contenido y cuestionario y revisión legal de términos. Los posibles gastos requieren aprobación previa del propietario.
- 🔲 **C-07** Player Plus para menores: proceso completo con tutor, respaldo médico y revisión legal (no iniciar sin aprobación).
- 🔲 **C-03** Anualidades y complementos de los planes (mencionados por el propietario; aún no modelados).
- 🔲 **C-04** Pedidos (órdenes) a partir de cotizaciones aceptadas; hoy solo existen solicitudes de cotización.
| S-07 | Verificación anti-robots gratuita (p. ej., Turnstile) en contacto y registro antes de producción | C | G | `Contact.tsx`, `Auth.tsx` | — | Sin costo; el límite por correo no basta | E2E | ⏳ |

## Recursos profesionales para REQUEST-011

Pendientes de presupuesto y aprobación del propietario.

| Transición | Recurso que la mejoraría |
|---|---|
| T1 | Tres planos originales de fútbol filmados con encuadres compatibles para la cortina, y fotos aéreas de reemplazo para cada plano. |
| T2 | Trayectoria de balón y estelas compuestas en video, con una versión vectorial optimizada para el scroll. |
| T3 | Ilustraciones originales por función y tarjetas 3D con materiales de vidrio, iluminación horneada y versiones móviles. |
| T4 | Capturas de producto diseñadas para cada escala y un orbe 3D prerenderizado con canal alfa. |
| T5 | Maquetas de teléfono en 3D con pantallas propias y renders livianos por rol. |
| T6 | Capturas de alta definición de las tarjetas de planes para validar encuadre y enmascarado al expandirlas. |
| A1 | Tomas aéreas cenitales y calcas vectoriales originales de cancha. |
| A2 | Captura en video de un tablero de estadio y texturas de paleta para reproducir su mecánica. |
| A3 | Tomas nocturnas originales de las torres de luz o haces volumétricos prerenderizados. |
| A4 | Paquete gráfico de transmisión deportiva con tipografía de marcador e íconos originales. |
| A5 | Material y textura 3D del balón Silkka para una variante pequeña del halo. |
| A6 | Barrido de luz diagonal precompuesto en video para comparar con la versión CSS de 350 ms. |
