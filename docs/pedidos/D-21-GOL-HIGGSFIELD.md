# D-21 · Video épico del inicio (20 s, Higgsfield)

Reemplaza `hero.mp4`. Va detrás del título: la acción queda en los dos tercios derechos. Sin audio y en loop.

## Ajustes
| | Primer intento | Si los pies o el balón salen mal |
|---|---|---|
| Modelo | **MAGI-2** | Seedance 2.6 |
| Duración | 20 s | 20 s |
| Resolución | 1080p | 720p para probar, 1080p final |
| Formato | 16:9 | 16:9 |
| Audio | Apagado | Apagado |
| Enhance prompt | Apagado | — |
| Costo cotizado (2026-12-22), por intento | **50 créditos** | 140 en 720p, 320 en 1080p |

- **Start image y End image:** la misma, `2-estadio-primer-y-ultimo-cuadro.png` (es `hero.webp`). Cierra el loop y fija el balón de Silkka.
- Wan 2.6 llega a 15 s, por eso no se usa aquí.

## Prompt
> Epic night football film, 20 seconds, photorealistic, anamorphic, black and neon green (#8BFB1B) palette, white floodlights cutting through haze, soaked grass. The same white ball with black pentagon panels, neon green outlines and green wave emblem in every shot. Players are seen only from the knees down: black boots with neon green soles, black socks. Action stays on the right two thirds of the frame; the left third stays dark.
>
> [0-2s] Macro at grass level, the still ball from the first frame. Water drops tremble as heavy footsteps approach. Slow push in.
> [2-5s] SMASH CUT. Camera glued to the boots at ground level, sprinting. Studs rip the turf, mud and water hit the lens. Violent handheld shake.
> [5-8s] WHIP PAN to a quick dribble: sole roll, step-over, sharp cut past a sliding defender's legs. Camera whips left and right, inches from the ball.
> [8-10s] CRASH ZOOM into the planted foot. The kicking leg swings back. Time almost freezes, droplets hang in the air.
> [10-11s] IMPACT. The boot strikes the ball, its surface compresses, a ring of water explodes outward. Speed ramps to full.
> [11-13s] FPV camera chases right behind the spinning ball, rolling and banking, a thin neon green light trail behind it, floodlights streaking.
> [13-17s] GOAL in extreme slow motion, 1000 fps look, seen from behind the net. The ball flies past a goalkeeper's outstretched gloves into the top corner, the net stretches and bulges toward the lens, hundreds of drops burst in green light.
> [17-18s] The camera snaps upward: empty dark stands, a wave of green light sweeps around the stadium.
> [18-20s] Fast dive back down to the grass. The ball rolls in, settles and stops exactly as in the first frame.
>
> Real physics, correct anatomy, motion blur on fast moves, razor-sharp slow motion.

## Prompt negativo
> faces, close-up of people, extra legs, extra feet, deformed boots, two balls, ball changing design, ball passing through the net or foot, text, scoreboard, watermark, real brand logos, cartoon look, strobing, flicker, slow start

## Al recibirlo
1. Revisar balón, pies, red y unión del loop.
2. Comprimir para web y recortar la versión vertical (`hero-m.mp4`), o generarla en 9:16 si el recorte pierde la acción.
3. Subir `VIDEO_VERSION` en `Stage.tsx`, correr `node scripts/hosted/upload-media.mjs sitio` y publicar.
