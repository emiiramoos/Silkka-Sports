# D-20 · Video del pasillo para «Entrar a Silkka»

Fondo a pantalla completa, en loop y sin audio. El formulario va centrado encima, así que el centro debe quedar tranquilo y oscuro, con lo interesante a los lados.

## Ajustes en Higgsfield
| | Recomendado | Si quieres más calidad |
|---|---|---|
| Modelo | **MAGI-2** | Seedance 2.6 |
| Duración | 8 s | 8 s |
| Resolución | 1080p | 1080p |
| Formato | 16:9 | 16:9 |
| Audio | Apagado | Apagado |
| Mejorar prompt (Enhance) | Apagado | — |
| Costo cotizado (2026-12-22) | **20 créditos** | 128 créditos (56 en 720p) |

- **Start image y End image: la misma imagen** (`pasillo-primer-y-ultimo-cuadro.png`). Es lo que cierra el loop.
- Happy Horse y Kling 3.0 Turbo no sirven aquí: solo aceptan el primer cuadro.

## Prompt
> Night football stadium players' tunnel, perfectly symmetrical one-point perspective, locked to the exact center axis. The camera glides forward at a slow, constant speed through identical repeating light frames, never turning, never shaking, never accelerating. White and neon green (#8BFB1B) light strips frame the walls and ceiling; soft pulses of green light travel along the side strips toward the exit. The illuminated side banners stay fixed to the walls, sharp and unchanged. Glossy black floor with wet reflections that ripple gently with the light. Fine haze drifts through the beams. Far ahead, the exit opens onto a dark floodlit stadium. The center of the frame stays dark, calm and uncluttered; the brightest detail stays on the left and right thirds. Black and neon green palette, high contrast, cinematic, photorealistic. The last frame matches the first frame exactly for a seamless loop. One continuous shot, no cuts, no fade.

## Prompt negativo (si el modelo lo pide)
> people, faces, players, new text, distorted letters, changing logos, camera shake, cuts, fades, flicker, strobing, zoom out, bright white center, lens flare in the center

## Al recibirlo
1. Revisar unión del loop, letras del logo y brillo en el centro.
2. `ffmpeg -i pasillo.mp4 -an -vf scale=1920:1080 -c:v libx264 -crf 25 -preset slow -pix_fmt yuv420p -movflags +faststart apps/web/public/media/entrar.mp4`, con su póster `entrar.webp`.
3. En `AccessStage.tsx`, cambiar `tunel` por `entrar`. Subir con `node scripts/hosted/upload-media.mjs sitio` y publicar.
