# Sistema de diseño (v0 — PROVISIONAL)

> Pendiente el archivo oficial del logotipo (P-02). Mientras llega, se usa el componente `Brand` con las letras SILKKA vectorizadas y Sports en Chakra Petch.

## Concepto provisional: "noche de estadio"
Tinta profunda, verde cancha y un acento lima de alta visibilidad, legible a pleno sol en la cancha. Las líneas de cal sirven como recurso gráfico en las demostraciones.

## Tokens (`packages/ui/src/tokens.css`)
| Grupo | Tokens |
|---|---|
| Color de marca | `--sk-ink-*`, `--sk-pitch-*`, `--sk-volt-*`, `--sk-chalk-*` |
| Semánticos | `--sk-success`, `--sk-warning`, `--sk-danger`, `--sk-info`, `--sk-focus` |
| Superficies | `--sk-bg`, `--sk-surface`, `--sk-surface-2`, `--sk-border`, `--sk-text`, `--sk-text-muted` (con modo oscuro automático) |
| Marca del organizador | `--org-primary`, `--org-accent` (se sobrescriben por portal desde la BD) |
| Tipografía | `--sk-font-sans` y `--sk-font-display` (Plus Jakarta Sans), `--sk-font-data` (Geist) y escala `xs…hero` |
| Espaciado | Escala de 4 px: `--sk-space-1…8` |
| Forma y elevación | `--sk-radius-*`, `--sk-shadow-*` |
| Movimiento | `--sk-ease`, `--sk-dur*` (se anulan con `prefers-reduced-motion`) |
| Táctil | `--sk-touch: 48px` (objetivo mínimo en el panel arbitral) |

## Componentes (`packages/ui`)
Button (primary, accent, ghost, danger; lg; block) · Card · Badge (success, warning, danger, provisional) · Field (label + ayuda + error accesible) · Alert · EmptyState · Skeleton · ProvisionalBrand · tablas `.sk-table` (con números tabulares y `caption`) · marcador `.sk-score`.

## Accesibilidad (mínimos)
- Contraste AA en texto. Foco visible (3 px). Enlace para saltar al contenido.
- Tablas con `caption` y `th scope`. Pestañas con `role="tab"` y `aria-selected`.
- El marcador del árbitro usa `aria-live`.
- Respeta `prefers-reduced-motion` y `prefers-color-scheme`.
- Pendiente: auditoría automatizada con axe y prueba con lector de pantalla.

## Pendiente para ChatGPT (diseño)
Logotipo final (con el original del propietario), tipografía autohospedada, iconografía propia (sustituir emojis), gráficas, ilustraciones, motion, plantillas de redes sociales (OG images) y guía de voz y tono.

## v1 (2026-12-04) — D-01, dirección del propietario
- **Referencia visual del propietario:** página de "noche de estadio" con verde oscuro y acento lima. Se adoptaron sus colores y su estructura: hero, barra de beneficios, funciones, maqueta de la plataforma, planes con "Más popular", datos clave y llamada final.
- **Tono:** profesional, competitivo y tecnológico. Títulos en negrita con mayúsculas solo al inicio (no todo en mayúsculas) y cifras tabulares.
- **Tipografía (revisión del propietario, 2026-12-04):** **Plus Jakarta Sans** para titulares y texto, la geométrica redondeada más cercana a la referencia original. Titulares en peso 800 con interletrado negativo; el remate "de fútbol" en itálica verde. OFL y autohospedada con `@fontsource-variable`, sin CDN. Se descartaron Saira e Inter.
- **Colores muestreados de la referencia:** botón principal `#8BFB1B` (`--sk-volt-400`) con texto tinta; texto de acento `#7AF521` (`--sk-volt-300`); fondo noche `#011A1D` (`--sk-ink-950`). Sobre fondo claro el acento de texto es `--sk-pitch-500` (`#2A8F12`) para mantener el contraste.
- **Botones:** píldora verde con texto oscuro y flecha (principal) y píldora con contorno claro (secundario), como la referencia.
- **Hero:** foto aérea de la cancha con el símbolo podado, proporcionada por el propietario (`public/brand/hero-cancha.webp` y la variante de 960 px para móvil), con degradado oscuro para la legibilidad.
- **Sin etiquetas decorativas:** no se usan chips ni insignias en el hero ni en el encabezado (indicación del propietario).
- **Íconos:** `lucide-react` (ISC).
- **Logotipo oficial:** la "S" en rombo con la palabra SILKKA (mostrado por el propietario el 2026-12-04). **Pendiente el archivo** (SVG ideal, o PNG de alta resolución con fondo transparente). Desde 2026-12-04 el encabezado usa las letras "SILKKA" vectorizadas de la imagen del logotipo (`public/brand/silkka-wordmark.svg`, componente `Brand`) y, a su lado, "Sports" en **Chakra Petch 400** verde (`--sk-font-brand`, elección del propietario). Pendiente el SVG original para sustituir la vectorización. Antes se usaba "Silkka Sports" en texto simple, sin dibujar aproximaciones del símbolo. El símbolo de la referencia generada **no** es el logo.
- **Honestidad comercial:** no se muestran testimonios ni cifras de uso inventadas (la referencia incluía un testimonio y métricas de ejemplo). Se reemplazaron por hechos verificables del producto.
- Mobile-first: sin desbordes horizontales a 390 px, botones de 48 px y la barra de beneficios en 2, 3 o 6 columnas.

## v2 (2026-12-04) — REQUEST-007

- **Tema noche.** El sitio y la app usan `data-theme="night"` en el documento. Los tokens semánticos compartidos definen superficies, bordes, texto, estados, controles y foco. La sección de funciones de la vitrina usa una superficie clara con texto tinta. Se mantienen Plus Jakarta Sans, Chakra Petch y los íconos Lucide.
- **Cristal oscuro.** Las tarjetas de demostración, los precios y los KPI reutilizan el gradiente de `--sk-glass` a la superficie noche, con borde visible y sombra. El marcador arbitral usa cifras volt de mayor tamaño. Las acciones de captura combinan texto, ícono y color.
- **Franjas de luz.** El hero usa gradientes CSS para iluminar una jornada ficticia y tarjetas HTML alrededor del teléfono. La píldora identifica el producto como gestión de ligas de fútbol. El corte angular lleva a la sección de funciones.
- **Tarjeta resaltada.** Calendario automático usa una superficie volt, texto tinta e ícono volt sobre tinta. El foco en esa sección clara usa verde oscuro para mantener contraste con el fondo.
- **Movimiento y navegación.** Las demostraciones flotan en pantallas amplias y los bloques aparecen al entrar en la vista. El movimiento se desactiva con `prefers-reduced-motion`. El menú móvil usa un diálogo modal con Escape, ciclo de foco y devolución del foco al botón.

## v3 (2026-12-04) — REQUEST-009

- El casco usa `data-theme="night"` para el sitio público y `data-theme="day"` para la app con sesión. Day fija el fondo y las tarjetas en `#fff`, la superficie secundaria en `#f5f7f4` y el texto en tinta `#011a1d`. La marca conserva el trazado provisional y usa tinta en las letras y verde oscuro en «Sports» sobre blanco.
- Volt `#8bfb1b` es el relleno de las acciones primarias, pestañas y controles seleccionados, interruptores activos y barras de uso. Se combina con texto tinta. `--sk-accent-text` usa `--sk-pitch-700` (`#0b3d2e`) en day y volt en night. En day, el contorno de foco es verde oscuro.
- Plus Jakarta Sans es la familia del producto. Titulares en 800, interletrado de `-0.03em` y altura de línea entre 1.05 y 1.1. Cuerpo en 500 y cifras tabulares. Chakra Petch se usa en «Sports». Los metadatos van en 14 px, tono atenuado y caja normal.
- La barra inferior reúne los destinos del espacio activo por debajo de 1160 px y reserva el área segura del dispositivo. En escritorio, los destinos principales siguen arriba. La captura arbitral usa una fila por dorsal, con tres controles de 44 × 44 px, etiquetas accesibles y contadores por acción. El aviso de conexión solo aparece al perder señal.
- La ola usa franjas escalonadas de izquierda a derecha que animan escala vertical y opacidad. La portada presenta la jornada en el teléfono y distribuye las demás demostraciones al bajar. Las entradas y la línea de pasos se activan al entrar en pantalla. Con movimiento reducido, la ola, las entradas, los contadores y el desplazamiento relativo del teléfono quedan estáticos.

## Vitrina y datos · REQUEST-010

- **Tipografía.** Plus Jakarta Sans se mantiene en titulares (800) y cuerpo. Geist Variable (OFL), en `--sk-font-data`, se usa en cifras, precios, etiquetas de datos y medidores. Las cifras grandes llevan peso 600, cifras proporcionales e interletrado de −0.04 em. Chakra Petch se reserva para el wordmark.
- **Liquid glass.** `.sk-liquid` combina una superficie tinta de alta opacidad, desenfoque y saturación del fondo, un borde luminoso con máscara y un reflejo suave. En las fichas de portada, `feDisplacementMap` refracta el reflejo decorativo. El control por cursor se aplica con puntero fino. Con transparencia reducida se usa la superficie opaca y se retira el reflejo.
- **NeonCard.** Superficie oscura con resplandor volt inferior en ambos temas. Incluye etiqueta, cifra, detalle y un espacio opcional para una gráfica. `NeonLine` dibuja el trazo al entrar en pantalla, marca los puntos y deja el dato principal como texto.
- **GradientMeter.** Pista oscura, relleno volt → `--sk-teal-400` (#19D3C5), perilla blanca y extremos etiquetados. Usa `meter` con rango, valor y texto localizado. Cuando el avance se desconoce, usa `progressbar` indeterminado con el estado en texto y prescinde de la perilla. Turquesa queda para degradados y acentos secundarios. El panel expresa el valor real incluso si excede el cupo visual.
- **Composición.** El sitio night alterna planos claros y cortes diagonales con bandas verdes y turquesa. `Photo` encapsula la foto aérea del propietario y el espacio ilustrado del carrusel. La foto tiene dos resoluciones locales. Las fichas y gráficas ficticias llevan la etiqueta «Ejemplo» en su tarjeta o sección.
- **Movimiento.** La portada combina revelado, ola y parallax. Las tarjetas usan perspectiva y una línea de tiempo de vista cuando el navegador la admite. IntersectionObserver activa la entrada, el trazo y los medidores. El carrusel usa scroll snap y admite flechas, Inicio y Fin. La marquesina se pausa al pasar el cursor y el control ambiental detiene la marquesina, la ola y las fichas flotantes. Con movimiento reducido se conservan la composición y todos los datos en reposo.

## Transiciones cinematográficas · REQUEST-011

| ID | Técnica | Cuándo usarla |
|---|---|---|
| T1 | Cortina de ocho franjas sobre la foto aérea y panel de vidrio lateral | En Inicio, para pasar entre Organiza, Arbitra y Juega. La primera composición llega en el HTML. La rotación de seis segundos se detiene con el control ambiental, el puntero, el foco o la jornada abierta. |
| T2 | Trayectoria de balón en SVG con texto en profundidad | Para explicar el orden de la jugada desde el silbatazo hasta la actualización de la tabla. |
| T3 | Órbita 3D con detalle que avanza al frente | Para explorar las funciones del producto. En pantallas estrechas se usa un carrusel centrado. Con movimiento reducido se usa una cuadrícula. |
| T4 | Miniaturas que colapsan, orbe difuso y entrada a cuadrícula | Al presentar los espacios por rol. Las miniaturas son decorativas y los enlaces viven en la cuadrícula. |
| T5 | Teléfonos en coverflow con scroll snap | En Cómo funciona, para explorar pantallas por rol antes de leer sus pasos. |
| T6 | Elemento compartido con View Transitions de React Router | Al abrir el detalle de un plan desde Inicio. Se conserva el encabezado de la marca y la tarjeta se identifica por el ID del catálogo. |
| A1 | Líneas de cancha ligadas al scroll | Como fondo de la trayectoria de balón. |
| A2 | Marcador de paletas | En el cierre de la jugada ficticia. El lector de pantalla recibe directamente el marcador final. |
| A3 | Cuatro reflectores escalonados | En la primera entrada a Inicio de la sesión, antes de que avance la ola. |
| A4 | Cinta de resultados | Para resultados ficticios en Inicio. El puntero, el foco y el botón detienen el desplazamiento. |
| A5 | Halo de balón y atracción magnética | En tarjetas interactivas de vidrio y acciones principales de la vitrina, con puntero fino. |
| A6 | Franja diagonal volt de 350 ms | En navegación de página. Se superpone a la transición compartida cuando el navegador admite la API. |

Los bucles de estadio, órbita y cinta se detienen fuera de pantalla y cuando el documento está oculto. Con movimiento reducido permanecen disponibles la jornada, las funciones, los pasos por rol y las tarjetas. Los controles de carrusel usan flechas e Inicio/Fin, y los detalles modales admiten Escape y devuelven el foco. Las escenas conservan las imágenes locales del propietario y las muestras HTML llevan «Ejemplo».
