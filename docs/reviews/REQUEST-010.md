# REQUEST-010 — Sitio premium: liquid glass, tarjetas neón, barra degradada y mucho más movimiento

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (lidera diseño y UX, implementa) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, corre E2E, toma capturas y vuelve a publicar la vista previa privada.

## Indicaciones del propietario (2026-12-04)
"Quiero que la página se vea **muchísimo más premium**, obviamente enfocada en futbol. **Liquid glass** que se vea muy bien. Que **se mueva más**, no tan estática. Te mando ideas."

Referencias en `/tmp/claude-0/s/999807945158/scratchpad/refs/`. Son de terceros: **solo inspiración**. No copies sus fotos, marcas, textos, logos ni composiciones exactas, y no las subas al repositorio.

| # | Referencia | Qué tomar |
|---|---|---|
| 8 | Ficha de jugador en rojo | Tipografía **gigante** en mayúsculas sobre la escena, columna de **cifras grandes** y una pila de tarjetas de "próximo partido" a la derecha, con flecha en círculo |
| 9 | Landing deportiva en verde y azul | **Cortes en ángulo** entre secciones, degradados verde→azul, líneas punteadas que conectan "puntos de interés" del producto y un pie con banda diagonal |
| 10 | Landing de tenis | Titular enorme que **pasa detrás** del sujeto, texto de dos tonos (gris y tinta) con una **tarjeta inclinada** que cruza en medio, carrusel con botones redondos y tarjetas con esquinas recortadas |
| 11 | Landing de running | **Tarjetas blancas flotantes** sobre una foto a sangre, chips píldora y tarjeta de suscripción con precio grande |
| 12 y 13 | Fotos de futbol | Barrido de movimiento y **cenital con sombras largas**. Es la dirección fotográfica que quiere |
| 14 | Pila de fotos en 3D | **Transición de tarjetas apiladas en perspectiva**: la del centro plana y las de arriba y abajo inclinadas en `rotateX`, cambiando al hacer scroll |
| 15 | Tarjeta "300%" | **Le encanta**: tarjeta oscura de vidrio con **resplandor verde neón** desde abajo, línea de gráfica brillante con puntos, cifra enorme limpia y etiquetas pequeñas. "Limpio, elegante, tecnológico". **Así quiere las tarjetas de los apartados del sitio y de la app**, y **esa tipografía** |
| 16 | Barra degradada | Píldora con relleno **verde→turquesa** y una perilla blanca con ícono, más origen→destino arriba. Quiere **usar esta barra para cosas** en el sitio y en la app |

**Transiciones de Pinterest:** el propietario mandó 3 enlaces, pero la red de este entorno no permite abrirlos. Si después llegan descripciones o capturas, se ajustan.

## 1. Sistema (packages/ui)
- **Tipografía de datos:** agrega **Geist** (`@fontsource-variable/geist`, OFL, ya verificada en npm) como `--sk-font-data`. Úsala para cifras grandes, etiquetas de datos y la barra degradada, que es el estilo de la tarjeta "300%" (peso 500–600, `letter-spacing` −0.04em en cifras grandes y etiquetas en minúsculas). Los titulares siguen en Plus Jakarta Sans 800. Que no queden más de 2 familias más la de la marca.
- **Liquid glass** (`.sk-liquid`):
  - `backdrop-filter: blur() saturate()`, borde con degradado de luz (máscara), brillo especular superior y sombra interna suave.
  - Refracción con filtro SVG `feDisplacementMap` **solo como mejora progresiva**: sin soporte o con `prefers-reduced-transparency`, queda un vidrio sólido legible.
  - Contraste AA del texto encima, siempre.
- **Tarjeta neón** (`<NeonCard>`):
  - Vidrio oscuro con resplandor volt desde abajo y cifra grande en Geist, con etiqueta y subtítulo.
  - Slot opcional para una **gráfica de línea SVG brillante** (trazo volt con `filter: drop-shadow`, puntos y punto destacado) que se dibuja al entrar en pantalla (`stroke-dashoffset`).
  - Funciona en el tema night **y en el day**: en la app blanca es la tarjeta protagonista oscura sobre fondo blanco.
- **Barra degradada** (`<GradientMeter>`):
  - Píldora oscura con relleno degradado volt→turquesa (`#8BFB1B → #19D3C5`) y **perilla blanca con ícono** al final del relleno.
  - Origen→destino y textos arriba; animación del relleno al entrar.
  - `role="meter"` o `progressbar` con `aria-valuenow`, `aria-valuemin`, `aria-valuemax` y `aria-valuetext`.
  - Úsala en:
    - **Sitio:** progreso de la temporada de la demo ("Jornada 6 → 17"), cuenta regresiva de Player Plus ("2 días antes del partido") y comparativa de cupos por plan.
    - **App:** uso del plan (sustituye las barras actuales de los KPI), minuto del partido en la captura del árbitro, semana de Player Plus y lugares de administradores ("2 de 3").
- Agrega un token **turquesa** (`--sk-teal-400: #19D3C5`) solo para degradados y acentos secundarios; el verde sigue siendo la marca.

## 2. Sitio (tema night) — premium y con movimiento
- **Hero:**
  - Foto a sangre del propietario (`public/brand/hero-cancha.webp`, cancha aérea con el logo) con **parallax** lento y viñeta.
  - **Titular gigante** encima ("Tu liga, de la cancha a la pantalla.") con revelado por líneas o máscara al cargar.
  - A la izquierda, columna de 3 cifras **verdaderas** del producto, no métricas inventadas. Ejemplos: "3 planes", "0 señal necesaria en la cancha", "1 liga = 1 espacio aislado"; redáctalas bien.
  - A la derecha, una **pila de 2–3 tarjetas liquid glass** tipo "próximo partido" con datos ficticios marcados "Ejemplo".
  - Botón píldora con flecha en círculo. Las franjas de luz con **la ola** se mantienen, más sutiles detrás de la foto.
- **Cortes en ángulo** y degradados verde→turquesa entre secciones; alterna al menos una sección clara premium (blanca, tipografía tinta enorme y tarjetas recortadas).
- **Secciones a construir (todas entran animadas):**
  1. **Funciones como "puntos de interés":** una maqueta HTML de la app (teléfono o laptop) con puntos que se encienden y líneas punteadas que se dibujan hacia etiquetas (acta sin internet, tabla al instante, credencial QR, finanzas).
  2. **Pila 3D en perspectiva** (ref. 14): 4–5 tarjetas (organizador, árbitro, entrenador, jugador y aficionado) que pasan al centro con el scroll; con CSS `animation-timeline: view()` y alternativa con `IntersectionObserver`.
  3. **Texto de dos tonos gigante** (ref. 10) con tarjeta inclinada que cruza, en carrusel nativo (`scroll-snap`) con botones redondos y flechas del teclado.
  4. **Tarjetas neón** con datos de ejemplo (tabla, goleadores, resultados por aprobar y finanzas de la liga) con su gráfica que se dibuja.
  5. **Barra degradada** de temporada y la cuenta regresiva de Player Plus.
  6. **Precios** como tarjetas flotantes blancas sobre foto o degradado (ref. 11), con precio grande en Geist.
  7. **Marquesina** de palabras del futbol (lenta, pausada al pasar el cursor).
  8. **Preguntas frecuentes** y **CTA final** con banda diagonal (ref. 9).
- **Movimiento:**
  - Parallax, revelado de titulares, contadores, ola y tarjetas que flotan.
  - **Brillo que sigue el cursor** en las tarjetas de vidrio (variable CSS por `pointermove`, solo con puntero fino) y botones magnéticos sutiles.
  - Solo `transform`, `opacity` y `filter`. Sin librerías nuevas de animación.
  - Con `prefers-reduced-motion: reduce` todo queda estático y visible.
- **Rendimiento:**
  - El hero no debe pasar de lo que pesa hoy más la fuente Geist.
  - La foto con `srcset` (ya existe la versión de 960) y `fetchpriority="high"`.
  - Sin saltos de diseño (CLS) por animaciones.
- **Fotos:** no hay presupuesto aprobado para generar imágenes. Usa solo la foto del propietario y composiciones HTML, CSS y SVG. Deja cada espacio fotográfico como componente `<Photo slot="...">`, para cambiarlo después por fotos de alta calidad sin marcas.

## 3. App (tema day)
- Sin cambiar la estructura de REQUEST-009:
  - en el **panel del organizador**, el KPI principal ("Resultados por aprobar" o el balance) pasa a **NeonCard**;
  - las barras de uso del plan pasan a **GradientMeter**.
- En el **árbitro**, una `GradientMeter` muestra el avance del partido. La perilla lleva el ícono del balón y es solo visual; no cambia la lógica.
- Las tarjetas de la app adoptan el lenguaje de la ref. 15: limpias, cifra grande en Geist y etiqueta pequeña.

## 4. Reglas
- Sin cambios de base de datos ni de permisos. Datos ficticios marcados como "Ejemplo". No inventes testimonios, métricas de clientes ni logos.
- Sin desbordes a 360, 768 y 1366 px; AA en ambos temas; accesible con teclado (carruseles incluidos) y lector de pantalla (cifras decorativas con texto equivalente).
- Los 23 pasos E2E siguen pasando: ajusta selectores si cambian los textos y **conserva lo que verifican**. Agrega pasos para:
  - la barra degradada (atributos ARIA);
  - el carrusel con teclado;
  - movimiento reducido (todo visible).
- La vista previa (`build:preview`) debe seguir funcionando sin red.

## Entrega
`pnpm typecheck`, `pnpm test`, ambos builds. Capturas (`SHOTS_DIR`): inicio en 6–8 alturas de scroll a 360 y 1366, panel y árbitro. Actualiza `DESIGN_SYSTEM.md` (liquid glass, NeonCard, GradientMeter, Geist, cortes en ángulo y movimiento), `CHANGELOG` y `HANDOFF`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
