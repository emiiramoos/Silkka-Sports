# Sistema de diseño D-07 · Silkka Sports

El sitio, la PWA y los paneles por rol comparten la misma base clara. Un organizador que pasa de Precios a su panel debe reconocer la misma acción primaria, tipografía y jerarquía. El brief del propietario está en `docs/design/BRIEF_D07.md`. El inventario anterior al cambio y los archivos que faltan por migrar están en `docs/design/AUDITORIA_D07.md`.

## Color, marca y contraste

Usar como orientación **80 % de superficies claras, 15 % de neutros y 5 % de verde**. Reservar el verde completo para la acción principal, selección, progreso y alguna tarjeta importante. Usar el verde translúcido para apoyar una selección o agrupar información. Un enlace sobre blanco lleva verde oscuro y una señal de interacción. Una acción destructiva lleva rojo y un verbo explícito.

| Función | Variables de `packages/ui/src/tokens.css` |
|---|---|
| Verde corporativo | `--sk-volt-400: #8bfb1b`, `--sk-accent`, `--sk-accent-hover`, `--sk-volt-soft`, `--sk-volt-tint` |
| Lienzo, tarjeta, superficie secundaria | `--sk-bg`, `--sk-surface`, `--sk-surface-2` corresponden a blanco grisáceo, blanco y perla |
| Texto | `--sk-text` carbón, `--sk-text-muted` gris, `--sk-accent-text` para enlaces y `--sk-accent-contrast` para texto sobre verde |
| Contornos | `--sk-border` separa superficies, `--sk-control-border` delimita campos y `--sk-focus` marca el foco de teclado |
| Estados | `--sk-success`, `--sk-warning`, `--sk-danger`, `--sk-info`, `--sk-pending`, `--sk-completed` y `--sk-limit`. Los fondos de estado usan `--sk-{success,warning,danger,info}-bg` |
| Identidad de cada organización | `--org-primary` y `--org-accent` reciben los valores del portal. La selección de equipo o liga respeta sus colores configurados |

En la base clara, carbón sobre blanco alcanza **17.25:1**, gris secundario sobre perla **6.06:1** y tinta sobre el verde del botón **14.33:1**. El verde de enlace sobre blanco alcanza **7.81:1**. Elegir tinta oscura para el contenido sobre neón. Verificar el contraste sobre el fondo compuesto cuando haya cristal o una imagen.

La marca vive en `Brand`, `packages/ui/src/wordmark.ts` y `apps/web/public/brand/`. Conservar el trazado disponible, sus proporciones y «Sports» en Chakra Petch 400. El claro es la base incluso con preferencia de SO oscura. La excepción temporal `data-theme="night"` da servicio a las rutas públicas hasta migrar su composición.

## Escalas y materiales

| Uso | Regla de implementación |
|---|---|
| Texto | Plus Jakarta Sans en cuerpo y títulos, Geist para datos, números tabulares en tablas. `--sk-font-{sans,display,data,brand}`. Usar `xs/sm/md/lg/xl/2xl/3xl/hero` en `--sk-text-*` (12, 14, 16, 18, 22, 28, 36 px nominales y hero fluido). |
| Jerarquía | `--sk-weight-{regular,medium,semibold,bold}` (400/500/600/700). `--sk-leading-{heading,label,body}` (1.15/1.35/1.5). Preferir caja de oración y 14 px o más en metadatos frecuentes. |
| Ritmo | `--sk-space-1…8` = 4, 8, 12, 16, 24, 32, 48, 64 px nominales. Separar elementos relacionados 12–16 px, dar 16–24 px al interior de la tarjeta y 24–32 px entre secciones. `--sk-gutter` llega a 40 px en escritorio. |
| Radios y elevación | `--sk-radius-lg/xl` (16/24 px) para tarjetas, `md` para campos y `pill` para botones. `--sk-shadow-sm` para reposo, `md` para acción, `lg` y `floating` para planos superpuestos. |
| Movimiento | `--sk-dur-fast/dur/dur-slow` (150/200/300 ms) y `--sk-ease`. La pulsación usa transform y el diálogo usa opacidad. Con movimiento reducido, las duraciones son cero y el skeleton queda fijo. |
| Capas y tacto | `--sk-z-{header,floating,dialog,tooltip}`. Controles desde `--sk-touch-min` (44 px), `--sk-touch` (48 px) para acciones principales en cancha. Iconos Lucide de línea, referencia `--sk-icon` y `--sk-stroke`. |
| Responsive | Validar a 360, 390, 768, 1024, 1440 y 1920 px. El mapa `--sk-bp-*` documenta medidas. En condiciones `@media` escribir el ancho literal. El corte actual de navegación a 1160 px se revisa con su E2E en fase 3. |

**Liquid Glass.** Aplicar `.sk-glass` a una capa contextual, o usar la variante del botón, tarjeta o diálogo. El material agrupa `--sk-glass-bg`, `border`, `blur`, `saturation`, `reflection` y `shadow` bajo el prefijo `--sk-glass-`. La base blanca al 92 % limita la variación del fondo. Para tarjetas de lectura y tablas, preferir una superficie sólida. Evitar acumular blurs en capas anidadas. Sin soporte de `backdrop-filter` o con transparencia reducida, las primitivas usan `--sk-glass-solid`, borde sólido y filtro desactivado.

## Componentes y contratos

Importar los componentes de `@silkka/ui` y cargar `tokens.css` antes de `components.css`, como en `apps/web/src/main.tsx`. Los estilos de pantalla organizan el contenido. Las primitivas toman su paleta, escala y estados de los tokens.

| Primitiva | Uso |
|---|---|
| `Button` / `.sk-btn` | `primary` o el alias `accent` para la acción principal, `secondary` para cristal, `ghost` para la terciaria y `danger` para destruir. `aria-pressed` indica selección. `aria-busy` mantiene la etiqueta, muestra el indicador y bloquea el reenvío del botón React. Usar `disabled` cuando la acción está inhabilitada. |
| `Card` / `.sk-card` | Base blanca. `variant="metric"` compacta datos, `action` indica que contiene una acción real, `featured` ofrece verde con tinta y `glass` ofrece cristal. Una tarjeta que sea un solo enlace puede usar `.sk-card.sk-card--action` sobre el propio enlace. `flush` sirve para tablas. |
| `Field` | Etiqueta con `htmlFor` e `id` coincidentes en el control. Clases `.sk-input`, `.sk-select` y `.sk-textarea`. En un hijo directo con el ID indicado, Field asocia ayuda y error a la descripción accesible y marca el campo inválido. Para controles compuestos, enlazar explícitamente los IDs terminados en `-help` y `-error`. |
| `Badge` / `.sk-badge` | Texto visible como «Pendiente», «Completado» o «Límite alcanzado». Tonos `success`, `warning`, `danger`, `info`, `pending`, `completed`, `limit` y el histórico `provisional`. Los iconos que acompañen al texto son decorativos. |
| `GradientMeter` | Pista perla de 6 px, avance verde, extremos `from/to`. `label` nombra la medida y `text` conserva el valor real cuando supera el máximo visual. Para cupos, pasar `status="available"`, `"near"` o `"limit"` según el estado que conozca el consumidor. Aparece texto visible y se incluye en `aria-valuetext`. Omitir el estado en comparaciones y días de entrenamiento. Sin `value`, expone un `progressbar` indeterminado con el texto de situación. |
| `Skeleton`, `EmptyState`, `Alert` | Reservar el espacio al cargar. Explicar el vacío y, si procede, su acción. `EmptyState.icon` acepta un nodo Lucide. Los errores importantes usan `role="alert"`. |
| `.sk-table`, `.sk-table-wrap` | Usar `caption`, encabezados con `scope` y `.num` para cantidades. La envoltura contiene el desplazamiento de tablas anchas. |
| `.sk-dialog`, `.sk-tooltip` | Bases visuales. Abrir el `<dialog>` nativo con `showModal()`, darle nombre, acción de cierre y retorno del foco. El disparador de un tooltip usa `aria-describedby` hacia un elemento con `role="tooltip"`. Su controlador lo muestra con foco o puntero y permite cerrarlo con Escape. |
| Compatibilidad | `Brand`, `Disclosure`, `.sk-score`, `NeonCard`, `NeonLine`, `.sk-liquid` y las clases de `GradientMeter` siguen disponibles. `--sk-shadow-1/2`, `--sk-glass` y la paleta histórica tienen equivalentes en la base compartida. |

## Revisión de accesibilidad

Comprobar nombres, descripciones, orden de tabulación y foco visible de 3 px. Mantener texto de estado al lado de su color, cifras legibles y controles utilizables con tacto. Probar movimiento y transparencia reducidos, zoom, impresión del QR y las vistas a 360 px. Las clases y nombres accesibles de navegación, captura arbitral, credencial y portada que comprueba la E2E están enumerados en el brief.
