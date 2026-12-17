# TUTORIALES — 5 videos HD de cómo funciona Silkka

**Pedido del propietario (2026-12-16):** tutoriales obligatorios, editados (no solo una grabación
de pantalla), en HD, sin personas: solo personajes completamente negros con el uniforme Silkka,
con el icono y el logo.

## Reparto
- **GPT (Codex):** el estudio de edición (`tools/tutoriales/studio.*`, `mascota.js`, `render.mjs`,
  `ejemplo/`). Llegó a su límite de uso antes de escribir README y notas.
- **Claude:** el guion y las capturas reales (`capturar.mjs`), la revisión del estudio, el README,
  el render de los 5 videos, la sección «Tutoriales en video» (`/como-funciona#tutoriales`,
  `components/Tutorials.tsx`) y el acceso desde la Ayuda.

## Decisiones
- Capturas reales de la app local con el seed demo (datos ficticios), editadas con código: portada,
  marco de navegador o celular, zoom, cursor con clic, texto tecleado, subtítulos numerados,
  mascota guía y cierre de 2.5 s con logo. 0 créditos de IA.
- La mascota es SVG propio (silueta negra, uniforme con vivos verde volt y el icono en el pecho).
  Los logos siempre se componen en la edición, nunca los dibuja una IA.
- 1920×1080, 30 fps, H.264. El render maestro sale con crf 18 y la versión web se recomprime
  (crf 26, `+faststart`) para que cada archivo pese poco y se pueda servir como recurso estático.
- Los videos se cargan con `preload="none"` y póster, así la página no descarga nada hasta dar «play».
- En el sitio de pruebas los videos viven en el bucket público de solo lectura `site-media` (migración 4500), porque el Worker gratuito no admite archivos pesados.

## Pendiente
- Clips de Higgsfield (#1, #9, #6) y 2–3 imágenes: aprobados, pero la cuenta conectada tiene 0.1 créditos.
- Narración con voz: no se pidió; los videos llevan subtítulos.
- **v2 estilo Screen Studio (`tools/tutoriales/v2/`), en pausa.** Opinión del propietario sobre el
  tutorial 1 v2 (2026-12-17): los desenfoques marean y no se alcanza a ver dónde se hizo clic para
  llegar a cada pantalla. Si se retoma: quitar el desenfoque de movimiento y de cortes, usar menos
  zoom y transiciones más lentas, y marcar cada clic con claridad (resaltar el botón antes de
  tocarlo y dejar una pausa). Los 5 videos publicados siguen siendo los v1.
