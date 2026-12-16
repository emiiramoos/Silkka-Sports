# Tutoriales en video

Estudio para hacer los 5 tutoriales de Silkka en HD (1920×1080, 30 fps).
No es una grabación de pantalla: son capturas reales de la app, editadas con
código. Llevan portada, marco de navegador o celular, zoom al elemento, cursor
con efecto de clic, texto que se escribe solo, subtítulos numerados, la mascota
guía (silueta negra con el uniforme Silkka) y un cierre de 2.5 s con el logo.
No usan créditos de IA ni personas reales, y todos los datos son ficticios (seed demo).

## Piezas

| Archivo | Qué hace |
|---|---|
| `capturar.mjs` | Abre la app local con Playwright, sigue los pasos de cada tutorial y guarda `salida/<id>/shots/NN.png` y `salida/<id>/storyboard.json`. |
| `studio.html` / `studio.css` / `studio.js` | Escena del video. Expone `loadStoryboard(sb)`, `totalDuration()` y `renderAt(t)`; dibuja cada cuadro de forma determinista. |
| `mascota.js` | Mascota en SVG con las poses `idle`, `point`, `wave` y `thumbs`. |
| `render.mjs` | Toma una captura por cuadro con Chromium y la pasa a ffmpeg (libx264, crf 18). Genera el `.mp4` y un póster `.jpg`. |
| `ejemplo/storyboard.json` | Guion mínimo de ejemplo. |

## Uso

Requisitos: Supabase local con el seed (`npx supabase db reset`), el build E2E
servido en `http://127.0.0.1:4174`, Docker (para `psql`) y ffmpeg.

```bash
NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs          # los 5
NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs 03 04    # solo algunos
NODE_PATH=$(npm root -g) node tools/tutoriales/render.mjs tools/tutoriales/salida/01-crear-torneo/storyboard.json salida.mp4
NODE_PATH=$(npm root -g) node tools/tutoriales/render.mjs <guion> prueba.mp4 --from 0 --to 12   # solo un tramo
```

`capturar.mjs` modifica la BD local (crea el torneo, el equipo y el jugador de
ejemplo, y adelanta un partido para el árbitro). Antes de volver a correrlo, haz
`npx supabase db reset`.

## Formato del guion

```json
{ "id": "01-crear-torneo", "number": 1, "total": 5, "title": "…", "subtitle": "…",
  "device": "desktop | phone", "viewport": { "width": 1440, "height": 900, "scale": 2 },
  "steps": [ { "shot": "shots/01.png", "caption": "…", "target": { "x": 0, "y": 0, "w": 0, "h": 0 },
               "action": "click | type | none", "typed": "…", "duration": 3.5, "zoom": 1.4,
               "pose": "idle | point | wave | thumbs" } ] }
```

## Los 5 tutoriales

1. Crear torneo y licencia
2. Equipos, jugadores y link de inscripción
3. Calendario y árbitros
4. El árbitro el día del partido (celular, escaneo QR, acta)
5. Resultados, tabla y portal público

Los videos finales se publican en `apps/web/public/videos/tutoriales/`.
