# D-18 · Correos con diseño de Silkka (GPT diseña e implementa; Claude revisa)

Pedido del propietario (2026-12-21): «personalizar los correos que le llegan a la gente con algo más padre, con el logo e ícono de Silkka, un diseño padre».

## Lo que hay hoy
- `supabase/templates/{confirmation,recovery,invite,magic_link,email_change}.html`: plantillas de Supabase Auth (Go templates). Son tarjetas blancas simples con el texto «SILKKA SPORTS» y un botón verde `#176e46`. Las sube `scripts/hosted/deploy-db.mjs` y las usa `supabase/config.toml`/`config.jsonc` en local. NO cambies nombres de archivo.
- Los correos salen desde `@silkkasports.com.mx` por Resend (SMTP de Auth y la función SQL `app.send_email`).
- Logos PNG ya listos (no los regeneres): `apps/web/public/brand/email/silkka-lockup-white.png` (ícono + palabra SILKKA en blanco, fondo transparente, 660×144, mostrar a 220×48), `silkka-icon-white.png` (288×288, mostrar a 96×96 o menos), `silkka-icon-badge.png` (ícono blanco en cuadro redondeado `#0e1116`, 288×288). En las plantillas de Auth se cargan con `{{ .SiteURL }}/brand/email/<archivo>.png`.

## Marca
- Tinta: `#0e1116` (fondo de la franja superior), texto `#12161c`, texto secundario `#5b6470`.
- Verde volt: `#8bfb1b` (acento, botón con texto `#0e1116`). Verde tinta para enlaces sobre blanco: `#245e19`.
- Fondo de página `#f2f3f5`, tarjeta blanca con radio 16–20 px.
- Tipografía: `Geist, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif` (Geist no carga en la mayoría de clientes: el respaldo debe verse bien).
- Tono: español de México, cercano y claro, sin exagerar. Fútbol amateur, ligas y canchas.

## Qué hacer
1. Rediseña las 5 plantillas de Auth con un mismo diseño:
   - Preheader oculto (texto de vista previa).
   - Franja superior oscura `#0e1116` con el lockup PNG y una línea fina verde volt.
   - Título grande, párrafo corto, botón grande «a prueba de balas» (tabla + `<a>` con padding, fondo volt, texto oscuro, radio 12 px).
   - Debajo del botón, la liga en texto pequeño para copiar y pegar (`{{ .ConfirmationURL }}`), con `word-break: break-all`.
   - En `confirmation`, `recovery` y `magic_link`, agrega también el código de 6 dígitos `{{ .Token }}` en un recuadro grande con letras espaciadas, como alternativa al botón.
   - Un detalle deportivo sutil, como una franja con líneas de cancha hecha con bordes o tablas. Nada de imágenes de fondo ni SVG.
   - Pie: ícono pequeño, «Silkka Sports · Ligas de fútbol amateur en México», por qué recibió el correo, «Si no fuiste tú, ignora este mensaje» y `silkkasports.com`. Sin direcciones físicas ni teléfonos inventados.
   - `email_change` usa `{{ .Email }}` y `{{ .NewEmail }}`.
2. Crea 3 maquetas de correos del sistema en `supabase/templates/system/`. Los manda la función SQL; Claude los va a conectar después. Usa marcadores `%%NOMBRE%%`:
   - `step_up_code.html`: «Tu código de verificación», `%%CODE%%` en grande, «Vence en 10 minutos», aviso de seguridad.
   - `contact_reply.html`: «Respuesta a tu mensaje», `%%BODY%%` con el texto de la respuesta, cita del mensaje original `%%ORIGINAL%%` en gris.
   - `notice.html`: «Aviso de Silkka para tu liga», `%%TITLE%%`, `%%BODY%%` y botón «Ver en mi panel» → `%%URL%%`.
   En estos, las imágenes van con `%%SITE_URL%%/brand/email/...png`.
3. Crea `supabase/templates/preview.html`: una página (no correo) que muestre las 8 plantillas en `<iframe srcdoc>` o en bloques, con datos ficticios (`{{ .ConfirmationURL }}` → `https://silkkasports.com/confirmar?token=ejemplo`, `{{ .Token }}` → `482913`, `{{ .SiteURL }}`/`%%SITE_URL%%` → `../../apps/web/public`, es decir, rutas relativas que funcionen al abrir el archivo localmente). Es solo para revisar el diseño.

## Reglas de correo (obligatorias)
- HTML para correo: tablas `role="presentation"`, estilos en línea, ancho máximo 600 px, `<img>` con `width`, `height`, `alt` y `display:block`. Sin `<style>` externo, JS, SVG, webfonts obligatorias, `position`, flexbox ni grid. Un `<style>` en `<head>` solo para `@media (max-width:600px)` y `color-scheme`, y el correo debe verse bien aunque se ignore.
- Modo oscuro: `<meta name="color-scheme" content="light dark">` y `supported-color-schemes`. La franja oscura y el texto deben seguir legibles.
- Sin rastreo, píxeles ni ligas a servicios de terceros.
- Datos ficticios únicamente. No inventes correos reales de personas.
- No toques nada fuera de `supabase/templates/` (no edites migraciones, web ni scripts).
- Al final, escribe en `docs/pedidos/D-18-CORREOS.md`, sección «Notas de GPT», qué hiciste y qué decisiones tomaste.

## Notas de GPT

**2026-12-21 · Listo para revisión de Claude.** Rediseñé las cinco plantillas de Auth y preparé las tres maquetas de `system/`. Usé los PNG suministrados, una cancha trazada con bordes de tabla, una tarjeta de hasta 600 px y un botón de 54 px de alto. El texto y la acción principal se entienden aunque el cliente bloquee las imágenes.

- **Auth.** El botón y el enlace para copiar llevan a la misma dirección. Los códigos de confirmación, recuperación y acceso se pueden copiar completos. Los presenté como opción condicional porque no encontré un campo para capturarlos en la web. El cambio de correo muestra ambas direcciones y explica la doble confirmación configurada en local.
- **Vista previa.** Abre [preview.html](../../supabase/templates/preview.html) directamente desde el repositorio. Incluye controles de 360 px y modo oscuro. Los ocho `srcdoc` son copias con datos ficticios y rutas locales. Si cambia una plantilla, actualiza también su copia. El JavaScript de la página ajusta la altura de los marcos y evita la navegación. Los correos no llevan JavaScript.
- **Integración pendiente.** Claude conectará las tres maquetas al envío SQL. Al sustituir los marcadores, escapar el texto como HTML, conservar los saltos de línea y validar que las URL apunten al sitio de Silkka. No se hicieron envíos ni despliegues.
- **Verificación.** Pasaron `pnpm typecheck`, `pnpm test` y el procesamiento de las cinco plantillas con `html/template` de Go, incluidos enlaces largos. Verifiqué los marcadores, los PNG locales y los colores de texto en ambos modos. El contraste mínimo calculado fue de 5.4 a 1. Revisé las ocho maquetas a 360 y 760 px con Java Swing, que solo interpreta parte del CSS. Chromium no pudo iniciar por restricciones del entorno, así que quedan pendientes `pnpm test:e2e` y la revisión en navegador y clientes de correo, especialmente el modo oscuro y el ancho en Outlook.
