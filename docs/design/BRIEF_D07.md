# D-07 · Rediseño visual y sistema de diseño global (pedido del propietario, 2026-12-10)

Fuente: mensaje del propietario. Este archivo es el resumen fiel que usan Claude y GPT (Codex) en cada fase.
Ejecuta: **GPT-6.2-Astra (razonamiento alto)** vía Codex. Claude da indicaciones, revisa, prueba, hace commit y publica.

## 1. Objetivo
Plataforma deportiva tecnológica, premium, moderna, intuitiva, minimalista, con identidad propia (no plantilla administrativa genérica). Aplica a TODO: sitio público, panel de superadmin, app (es la misma web responsive/PWA: `apps/web`), paneles de propietario, administrador de liga, árbitro, jugador y demás roles, portal público de ligas/torneos, Tienda, registro/inicio de sesión, cuenta y módulos futuros. Web y app = un mismo producto.

Referencia visual: una imagen del propietario (composición, distribución, acabados). **Aún no llega al repo**; mientras tanto seguir este texto. No copiar datos, nombres ni textos de la referencia.

## 2. Dirección artística
Light Mode Premium + Liquid Glass + Minimalist SaaS + Bento Grid + Soft UI + Neon Sports Tech + microinteracciones. Calidad tipo Apple / Linear / Notion / Stripe y apps deportivas premium, sin copiar.

## 3. Color (obligatorio)
- Conservar el **verde neón corporativo actual**: `--sk-volt-400: #8bfb1b` (en `packages/ui/src/tokens.css`). Verificar en la auditoría si hay otros verdes neón sueltos (ej. `#7af521`) y centralizar todo en tokens. No cambiarlo por pastel, oliva ni esmeralda.
- Paleta: verde neón, blanco puro, blanco grisáceo, gris perla, negro carbón, gris oscuro para texto, verdes translúcidos.
- Uso del verde: botón primario, seleccionado, progreso, indicadores activos, acciones importantes, enlaces destacados, detalles deportivos, algunas tarjetas destacadas (fondo verde completo con texto oscuro), notificaciones relevantes.
- Proporción orientativa: 80% superficies claras, 15% neutros, 5% verde. **Nada de grandes fondos oscuros como estilo predominante** (esto cambia lo hecho en D-06: barra lateral oscura, tarjeta principal oscura, credencial oscura, y el sitio público en modo noche).

## 4. Marca
Conservar logotipo e icono oficiales (geometría, proporciones, tipografía del logo, verde). Se permiten las versiones monocromáticas existentes por contraste. Usar el icono en: pantallas de carga, menú lateral, favicon, icono de app, credenciales, estados vacíos, animación de marca. Sin abusar.

## 5. Liquid Glass
Translúcido, backdrop-filter, desenfoque, bordes translúcidos, reflejos discretos, sombras difusas, luz ambiental suave, capas, transiciones fluidas. En: menú lateral, barra superior, barra inferior móvil, paneles flotantes, menús desplegables, selectores, notificaciones, modales, tooltips, paneles contextuales, botones secundarios. Equilibrio con superficies sólidas (no todo es cristal). Legibilidad y rendimiento primero; fondo sólido equivalente si no hay soporte (`@supports`) o con `prefers-reduced-transparency`.

## 6. Sistema de diseño universal (antes de rediseñar pantallas)
Centralizar en tokens/variables CSS y componentes compartidos (`packages/ui`): colores, tipografías, tamaños, pesos, espaciados, márgenes, sombras, bordes, radios, opacidades, efectos glass, iconografía, duraciones, estados interactivos, breakpoints. Sin colores sueltos por archivo. Componentes reutilizables: botones, tarjetas, tablas, formularios, indicadores, navegación, modales. Un cambio de identidad debe aplicarse globalmente.

## 7. Tipografía
Una familia principal moderna, geométrica y legible (considerar Manrope, Plus Jakarta Sans, Inter, DM Sans; hoy se usa Plus Jakarta Sans + Geist para datos). Analizar y elegir; sin dependencias nuevas innecesarias. Jerarquía: títulos grandes semibold/bold, subtítulos medium, texto regular, secundario gris con contraste suficiente, números grandes y limpios, etiquetas pequeñas legibles. Evitar mayúsculas y negritas excesivas.

## 8. Espaciado
Múltiplos de 4/8: pequeño 4–8, entre elementos 12–16, interno de tarjeta 16–24, entre secciones 24–32, márgenes 24–40 en escritorio. Sin tarjetas gigantes con poca información. Alineación perfecta.

## 9. Menú lateral (web)
Blanco/gris claro con glass, logo arriba, iconos de línea uniformes, categorías separadas, **seleccionado con fondo verde neón y texto oscuro**, hover suave, bordes redondeados, **contraer/expandir** (contraído: solo iconos + tooltips), perfil y configuración abajo. Mismas opciones y permisos actuales. No barra oscura pesada.

## 10. Barra superior
Flotante, redondeada, glass. Según la pantalla: selector de organización/liga/temporada, calendario horizontal (día seleccionado en verde), buscador, notificaciones, avatar, acciones rápidas. Solo lo útil en cada pantalla (no inventar funciones sin respaldo real).

## 11. Dashboards (Bento Grid)
Tarjetas modulares de distinto tamaño según importancia, según permisos: resumen de organización, torneos activos, equipos, jugadores, credenciales, resultados por aprobar, registros pendientes, próximos partidos, últimos resultados, sanciones, consumo del plan, acciones rápidas, actividad reciente. Dashboards distintos por rol con el mismo lenguaje. Métricas compactas: icono, nombre, valor, dato secundario, barra si hay límite. Nada de contenedores enormes para un solo número.

## 12. Tarjetas
Blancas o levemente translúcidas, radio 16–24, borde delgado, sombra suave, padding generoso, iconos modernos, jerarquía clara, microinteracciones discretas. Tipos: métrica, informativa, acción, deportiva, jugador, equipo, partido, torneo, comercial. Las importantes pueden ser verde neón completo con texto oscuro. Imágenes/trofeos/balones/escudos solo ocasionalmente.

## 13. Progreso e indicadores
Delgadas y redondeadas, fondo neutro, verde como indicador, cantidades legibles, animación suave. Sin barras gruesas ni bordes negros ni aspecto de botón (cambia el `GradientMeter` actual). Estados diferenciados: disponible, próximo al límite, límite alcanzado, pendiente, completado; **no solo por color** (texto/icono).

## 14. Botones
Primario: verde neón, texto negro, redondeado, icono si aporta. Secundario: blanco o glass, borde discreto, texto oscuro. Terciario: transparente minimalista. Destructivo: rojo solo para destruir/alertas. Estados: normal, hover, focus, presionado, deshabilitado, cargando. No innecesariamente anchos. Iguales en web y móvil.

## 15. Iconos
Una sola biblioteca: Lucide (ya instalada). Grosor, tamaño, alineación y color consistentes. Sin emojis como iconos (revisar los que existan, p. ej. `EmptyState icon="🟨"`).

## 16. Tablas y listados
Encabezados claros, filas con separación discreta, avatares/escudos, buscador, filtros compactos, ordenamiento, paginación, menú de acciones, estados. Sin cuadrículas pesadas. En móvil, tablas complejas → tarjetas sin perder información. (Ordenar/paginar solo donde hoy hay listados largos y sin tocar consultas de negocio más allá de lo necesario.)

## 17. Paneles contextuales
Panel lateral en escritorio / pantalla completa, panel deslizable o bottom sheet en móvil, para consultar sin salir: perfil de jugador, vista previa de credencial, detalle de partido, equipo, resultados pendientes, historial, sanciones, organización. Glass si conviene. No abiertos permanentemente.

## 18. Credencial del jugador
Contiene **exclusivamente**: logotipo oficial, foto del jugador, nombre completo, código QR, ID único de jugador. Todo en una sola cara. Diseño deportivo premium, **fondo claro**, detalles verde neón. QR real (el que ya genera el sistema). Contraste y margen (zona de silencio) suficientes. Misma identidad en web, app e impresión. (Hoy muestra también organización, equipo, número y vigencia: eso debe salir de la credencial; puede mostrarse fuera de ella en la pantalla.)

## 19. Móvil
Misma identidad que la web, diseñada para el tacto, no una web reducida: barra inferior flotante glass, iconos minimalistas, acciones principales en verde, tarjetas al ancho, calendarios horizontales desplazables, paneles deslizables, bottom sheets, áreas táctiles ≥ 44–48 px, transiciones fluidas, encabezados compactos, áreas seguras. Barra inferior solo con las secciones principales del rol; el resto en un menú complementario.

## 20. Consistencia web ↔ app (indispensable)
Mismos: verde, logo, tipografía, iconos, botones, tarjetas, bordes, sombras, glass, formularios, indicadores, credenciales, estados, notificaciones, animaciones, jerarquía.

## 21. Sitio público
Mismo sistema: fondos claros, verde neón, tipografía, botones premium, navegación glass, bento, imágenes deportivas de calidad (sin fotos de terceros sin licencia), animaciones sutiles. Secciones: portada, funcionalidades, beneficios, deportes, planes y precios, ligas públicas, tienda, preguntas, registro, inicio de sesión. Más comercial que el panel pero misma identidad; transición natural al panel.

## 22. Tienda
Tarjetas limpias para productos, beneficios y descuentos (uniformes, bordados, sublimación, promocionales, línea, beneficios por suscripción, descuentos de planes, proyectos especiales, cotizaciones). **No cambiar porcentajes**.

## 23. Formularios y ventanas
Campos redondeados, etiquetas claras, fondos claros, bordes discretos, foco en verde, errores comprensibles, validación visual, selectores modernos, espaciado uniforme. Modales con transición suave, esquinas redondeadas y glass cuando corresponda. Formularios complejos por pasos solo si no cambia las reglas.

## 24. Animación
150–300 ms, transform/opacity, respeta `prefers-reduced-motion`: entrada de tarjetas, transición de vistas, menús, paneles, progreso, feedback al seleccionar, hover, confirmaciones, carga. Nada exagerado.

## 25. Estados secundarios
Skeletons, carga, confirmaciones, errores, vacíos, sin conexión, sin permisos, inexistente, completado. Vacíos explican qué pasa y qué hacer. **Sin datos ficticios de relleno.**

## 26. Accesibilidad
Contraste AA, textos legibles, botones identificables, estados con texto, foco visible, teclado, etiquetas accesibles, tacto cómodo. Nunca texto blanco sobre verde neón.

## 27. Rendimiento
Glass, sombras y blur moderados; imágenes y fuentes optimizadas; alternativas para equipos modestos.

## 28. Responsive
360, 390, 768, 1024, 1440 y 1920 px. Sin scroll horizontal, cortes, encimados ni botones inaccesibles.

## 29. Restricciones técnicas
Rediseño visual/UX. **No tocar**: lógica de negocio, BD/migraciones, APIs/RPC, auth, roles, permisos, seguridad, suscripciones, precios, límites, beneficios, descuentos, integraciones, generación de torneos, resultados, IDs de jugador, validación de credenciales. No eliminar funciones. No datos ficticios en lugar de reales. No cambiar el verde ni el logo. No cambiar de framework. No instalar dependencias innecesarias. Reutilizar la arquitectura.

## 30. Fases (un commit por fase, validado)
1. Auditoría · 2. Sistema de diseño · 3. Estructura compartida (lateral, superior, inferior, modales, componentes globales) · 4. Dashboards por rol · 5. Módulos (jugadores, equipos, partidos, torneos, credenciales, sanciones, suscripciones…) · 6. Móvil · 7. Sitio público y tienda · 8. Validación (funcionamiento, navegación, responsive, accesibilidad, rendimiento, consistencia).

## 31. Aceptación
Verde y logo intactos; web y app con el mismo sistema; predominantemente claro; glass elegante; dashboards modulares; tarjetas y botones consistentes; navegación intuitiva; todo sigue funcionando; permisos y reglas intactos; sin problemas móviles; buen rendimiento; identidad propia. Toda pantalla futura respeta este sistema.

---

## Notas técnicas para quien implemente (Claude → GPT)
- Monorepo pnpm. App: `apps/web` (React 19 + Vite + react-router + lucide-react). UI compartida: `packages/ui` (`tokens.css`, `components.css`, `premium.tsx`, componentes `sk-*`). Estilos de app: `apps/web/src/app.css`, `apps/web/src/shell.css` (D-06), por página `apps/web/src/pages/*.css`, portada `pages/home.css`, `landing.css`.
- Temas actuales: `html[data-theme="day"]` en la app, `"night"` en el sitio público; `html[data-shell="app"|"site"]`. Lo pone `components/Layout.tsx`. El brief pide modo claro en todo.
- Permisos/accesos de organización: `apps/web/src/lib/orgAccess.ts` (no cambiar la lógica, solo presentación).
- **Pruebas E2E (`tests/e2e/smoke.mjs`) dependen de nombres accesibles y algunas clases. No romperlos** (si un cambio de presentación lo exige, avisar a Claude, no editar las pruebas para que pasen):
  - Navegación inferior `nav[aria-label="Aplicación"]` con enlaces exactos "Inicio", "Equipo", "Cuenta" (con `aria-current="page"` al estar activos; "Equipo" apunta a `…#equipo-de-trabajo`); el jugador tiene "Credencial". Clase `.app-bottom` y `.app-header` se usan para medir que caben ≥10 filas de plantilla (`.roster__row`) a 360×900 en la captura arbitral.
  - Organizador a 1366 px: enlaces "Credenciales" (exacto) y "Registros por revisar (1)" (nombre accesible exacto; hoy con `aria-label`). A 360/390: "Jugadores", "Sanciones", "Armar liga" (exactos), /^Partidos/, "Editar liga", "← Volver al panel".
  - Encabezados "Liga del Valle (DEMO)" (h1 del panel), "Equipo de trabajo", "Mi cuenta", "Inicio", "Mis partidos", /^Administradores/.
  - Árbitro: `a.card-link` en Mis partidos (con texto "Jornada N" y estado "Finalizado" en terminados; nombre accesible con "X vs Y"), `.sk-score__value`, `.roster__row`.
  - Credencial: `getByRole("img", { name: "Código QR de la credencial" })`, botón "Imprimir o guardar como PDF" oculto en impresión, heading con el nombre del jugador (`getByRole("heading", { name: demoPlayer })`).
  - Portada: `.h-hero h1, .h-btn, .h-role, .h-acta, .h-app`, pestañas Tabla/Calendario/Goleo (`role=tab`), `[data-ui]` en maquetas.
  - Modo estricto de Playwright: no puede haber dos enlaces visibles con el mismo nombre en la misma vista (por eso el mosaico del panel se oculta en ≥1160 px donde está la barra lateral).
- Comandos: `pnpm typecheck`, `pnpm test`, `cd apps/web && npx vite build`. Claude corre la E2E.
- No hacer commit ni push (lo hace Claude). No tocar `supabase/`, `packages/shared`, `tests/`.
- Datos ficticios solamente; no subir fotos de terceros.

## Imagen de referencia del propietario (recibida 2026-12-10)

"Literalmente este diseño pero con nuestro tono de verde". Panel de escritorio:
- Lateral claro: logo grande arriba, opciones con ícono, la seleccionada en píldora verde con brillo suave; tarjeta inferior con trofeo y botón de flecha.
- Barra superior: título del calendario, selector de temporada, tira de días con flechas (día elegido en verde), buscar, notificaciones y avatar.
- "Bienvenido a" + título grande en itálica + subtítulo separado por una línea; selector de temporada a la derecha.
- Fila de 5 indicadores tipo píldora (ícono verde, número, etiqueta, insignia de % opcional).
- Bento: Resumen de la liga (estado "En curso", "Jornada X de Y", barra delgada con %, trofeo con trazo verde), Equipos (escudos), Próximos partidos (fecha, escudo VS escudo, hora y sede; el primero resaltado), Jugadores (fotos), Tareas del día (casillas), Acciones rápidas (la primera en verde claro).
- Panel derecho: credencial blanca con trazos verdes (logo, "Credencial de jugador", foto, nombre, ID, QR, franja verde con la liga), resumen del jugador, estado "Credencial activa" y vigencia.

Adaptación con datos reales: escudos con el color y las iniciales del equipo (no hay logotipos cargados), iniciales cuando no hay foto, tareas a partir de pendientes reales, acciones solo hacia funciones existentes. No se agregan "Reportes" ni "Configuración" porque no existen.
