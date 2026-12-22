# Tutoriales en video

Estudio para hacer los 5 tutoriales de Silkka (1920×1080, 30 fps). Usa pantallas reales de la app, no maquetas.
A la izquierda van las partes del tutorial y el avance; a la derecha, el panel con foco sobre lo que se explica, cursor, tecleo y un texto grande por paso.
No usa IA ni personas reales. Todos los datos son ficticios.

| Archivo | Qué hace |
|---|---|
| `capturar.mjs` | Abre la app local con Playwright, sigue el guion y guarda `salida/<id>/shots/NN.png` y `storyboard.json`. |
| `estudio.html` / `.css` / `.js` | Dibuja cualquier instante del video a partir del guion. |
| `render.mjs` | Pasa cada cuadro a ffmpeg. Genera el `.mp4` y su póster `.jpg`. |

## Uso

Requisitos: Supabase local con el seed, el build servido en `http://127.0.0.1:4174`, `psql` y ffmpeg.

```bash
npx supabase db reset
NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs          # los 5, en orden
NODE_PATH=$(npm root -g) node tools/tutoriales/capturar.mjs 05       # solo uno
NODE_PATH=$(npm root -g) node tools/tutoriales/render.mjs tools/tutoriales/salida/01-crear-torneo/storyboard.json apps/web/public/videos/tutoriales/01-crear-torneo.mp4
NODE_PATH=$(npm root -g) node tools/tutoriales/render.mjs <guion> prueba.mp4 --from 0 --to 12   # solo un tramo
node scripts/hosted/upload-media.mjs tutoriales                      # subirlos al sitio
```

`capturar.mjs` modifica la BD local. Los tutoriales 02, 03 y 04 usan el torneo que crea el 01. Al terminar, `npx supabase db reset`.

## En el guion

- `part("Nombre")` abre una parte del tutorial.
- `beat("Texto", elemento)` captura, señala el elemento y hace clic (o escribe, marca o elige con `action`).
- `show("Texto", elemento)` solo explica: oscurece lo demás y no toca nada.
