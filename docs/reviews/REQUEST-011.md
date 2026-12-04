# REQUEST-011 — Transiciones cinematográficas del sitio (video del propietario + aportes de Claude)

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (lidera diseño y UX, implementa) · **Fecha:** 2026-12-04
**Se hace después de REQUEST-010**, sobre sus componentes (liquid glass, NeonCard, GradientMeter, Geist).

## Indicación del propietario
Mandó un video con ejemplos de transiciones: "aporta más… hazlo como puedas; después, en una versión más compleja, te daré acceso a Higgsfield para recursos más profesionales tipo After Effects. Mientras, haz lo que se pueda para que jale bien y se vea cabrón."

Cuadros del video en `/tmp/claude-0/s/999807945158/scratchpad/refs/` (`a.png` a `e.png`). Son trabajos de terceros: toma **la técnica de movimiento**, no sus fotos, marcas, textos ni composiciones.

## Transiciones del video → traducción a Silkka

| # | En el video | Implementación en Silkka |
|---|---|---|
| T1 | **Cortina de franjas verticales** (`a.png`): la foto del hero se corta en franjas que se desplazan escalonadas para revelar la siguiente escena, y un **panel claro se abre deslizándose** desde la izquierda encima del hero | **Hero con 3 escenas** que rotan cada ~6 s o con controles (pausa obligatoria, accesible). Las escenas son *Organiza*, *Arbitra* y *Juega*; usa la foto del propietario con distinto encuadre y tratamiento, más composiciones HTML. Transición con franjas (`clip-path: inset()` por franja, `transition-delay` escalonado). Al pulsar "Ver jornada" se desliza un **panel liquid glass** con la jornada de ejemplo |
| T2 | **Tipografía cinética con estela de luz** (`d.png`): palabras que aparecen a distintas profundidades y una línea curva brillante que cruza la pantalla | Sección "**Del silbatazo al resultado oficial**": una **trayectoria de balón** (path SVG con brillo volt) se dibuja con el scroll y enlaza frases que aparecen en profundidad: "Silbatazo" → "Gol al minuto 23" → "Acta sin señal" → "Sincronizada" → "Resultado oficial" → "Tabla actualizada". Usa `stroke-dashoffset` ligado al scroll y `translateZ` o `scale` más `blur` para la profundidad |
| T3 | **Nube orbital 3D de tarjetas** alrededor de una luz central (`b.png`); al elegir una, vuela al frente y se abre su detalle; título grande abajo a la izquierda | Sección "**Todo en un lugar**": 10–14 tarjetas liquid glass (tabla, credencial QR, acta, finanzas, Player Plus, tienda, calendario, goleadores, sanciones, portal) **orbitan** en 3D (`perspective`, `rotateY`/`translateZ`) alrededor de un resplandor volt. Al hacer clic o pulsar Enter, la tarjeta vuela al frente y se abre un panel con la explicación y el título grande abajo a la izquierda. Escape cierra. En móvil: carrusel coverflow |
| T4 | **Galería dispersa** que se **colapsa en esfera** y vuelve a **explotar**, con etiquetas sueltas; transición por un **orbe borroso** de degradado (`c.png`) | Transición de entrada a "**Para cada quien**": miniaturas HTML (pantallas de la app con datos ficticios) dispersas con etiquetas ("Árbitro", "Tabla", "Credencial"…). Al entrar en pantalla se juntan en un cúmulo y se abren en la cuadrícula final. Antes de la sección, un **orbe** degradado volt→turquesa borroso hace de cortinilla |
| T5 | **Coverflow de teléfonos** con el central más grande (`e.png`) | Recorrido por rol en `/como-funciona`: teléfonos HTML en carrusel coverflow (`scroll-snap` y escala o rotación según la distancia al centro) |
| T6 | **Elemento compartido que se expande** a pantalla completa en apps (`e.png`) | **View Transitions API** con el soporte de React Router (`<Link viewTransition>`) entre páginas. La tarjeta del plan en Inicio se transforma en su tarjeta de `/precios`, y la marca y el encabezado persisten. Sin soporte, navegación normal |

## Aportes de Claude (enfocados en futbol)
- **A1 · Las líneas de la cancha se dibujan:** un trazo SVG de la cancha (área, medio campo y círculo central) se dibuja con el scroll en el fondo de una sección oscura, como si el pintor de cal marcara el campo.
- **A2 · Marcador de paletas (split-flap):** en la sección de la demo, el marcador "2 : 1" y el minuto cambian con animación de paletas, como un marcador de estadio.
- **A3 · Reflectores que se encienden:** al cargar, 4 haces de luz cónicos (gradientes) se encienden uno a uno desde arriba antes de la ola, como cuando prenden las torres del estadio. Solo la primera visita de la sesión (`sessionStorage`).
- **A4 · Cinta de resultados:** marquesina con resultados **de ejemplo** ("Club Cima 2–1 Club Brisa · Final") con el estilo de cintillo de transmisión deportiva. Se pausa al pasar el cursor y con el foco.
- **A5 · Cursor de balón y botones magnéticos:** solo con puntero fino. Un pequeño halo volt sigue al cursor sobre las tarjetas de vidrio; los botones principales se atraen unos píxeles al cursor.
- **A6 · Transición de página "silbatazo":** al cambiar de página, una franja volt diagonal cruza la pantalla (encima de View Transitions, 350 ms).

## Reglas
- **Rendimiento primero:**
  - Solo `transform`, `opacity`, `clip-path` y `filter`, con `will-change` puntual.
  - Pausa todo lo que no esté en pantalla (`IntersectionObserver`) y cuando `document.hidden`.
  - Sin librerías nuevas salvo que una sea indispensable y pese menos de 15 kB gzip; justifícalo.
  - El hero no debe empeorar el LCP: la primera escena se pinta sin JavaScript.
- **Accesibilidad:**
  - Con `prefers-reduced-motion: reduce` no hay órbitas, franjas, cortinillas, cursor, reflectores ni View Transitions animadas: todo aparece estático y completo.
  - Carruseles y órbita manejables con teclado (flechas, Enter, Escape) y con nombres accesibles.
  - El hero rotativo tiene botón de pausa (WCAG 2.2.2).
  - Nada parpadea más de 3 veces por segundo.
- **Datos y marca:** todo dato es ficticio y marcado "Ejemplo". Sin marcas de terceros; solo el logo e ícono de Silkka.
- **Sin desbordes** a 360, 768 y 1366 px. En móvil las versiones 3D se simplifican (coverflow o pila) para que vaya fluido.
- **Vista previa:** `build:preview` sigue funcionando sin red.
- **E2E:** los pasos existentes siguen pasando. Agrega pasos para:
  - el hero (pausa y cambio de escena con teclado);
  - la órbita (abrir con Enter y cerrar con Escape);
  - movimiento reducido (todo visible y sin animaciones);
  - sin errores de JavaScript a 360 y 1366 px.

## Entrega
`pnpm typecheck`, `pnpm test`, ambos builds. Capturas: inicio en 8–10 alturas a 360 y 1366, la órbita abierta y `/como-funciona`. Actualiza `DESIGN_SYSTEM.md` (catálogo de transiciones T1–T6 y A1–A6 con cuándo usar cada una), `CHANGELOG` y `HANDOFF`. Deja anotado en `BACKLOG` qué recursos profesionales (video, fotos y 3D) mejorarían cada transición cuando haya presupuesto. **No hagas commit.**
