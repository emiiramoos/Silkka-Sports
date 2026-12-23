# D-22 · Video del inicio «Los ojos» (24 s, Higgsfield)

Idea del propietario (2026-12-22): ojos que se abren, destello verde, túnel, afición, árbitro, toma aérea con el logo, gol en cámara lenta y victoria. Hiperrealista. Sustituye al guion de D-21.

Cierre propuesto por Claude: la celebración termina en luz verde, vuelven los mismos ojos y se cierran. Todo pasó en la mente del jugador. Empieza y acaba en negro, así que el loop no se nota.

## Resultado (2026-12-22)
- El propietario pidió Happy Wan y aprobó 720p. Dos clips de 12 s, 24 créditos cada uno: 48 en total; quedaron 872.
- Trabajos en Higgsfield: clip 1 `092dca20-1dcc-45dd-b5ba-f2d40dfdaecc`, clip 2 `171521a1-00f8-412f-bb67-9916d1500dab`.
- Correcciones hechas con ffmpeg y Python, sin gastar créditos: rivales de rojo y azul a blanco en la toma aérea, escudos inventados del rival borrados y una palomita blanca (parecida a la de una marca real) borrada de la playera del 10 en el dribleo.
- Montaje: clip 1, clip 2 y los primeros 2.6 s del clip 1 en reversa (los ojos se cierran). 26.1 s, 24 fps, sin audio. `hero.mp4` 1280×720, 7.7 MB. `hero-m.mp4` 608×1080, 4.3 MB, con encuadre propio en cada toma.
- **2026-12-23, más nítido y sin gastar créditos.** Los 578 cuadros distintos se ampliaron en el contenedor con Real-ESRGAN (`realesr-animevideov3-x2`, licencia BSD-3): 70 % mejorado y 30 % ampliación normal. Hoy `hero.mp4` es 1920×1080, 9.3 MB, y `hero-m.mp4` 720×1280, 5.5 MB. `golazo.mp4` y `golazo-m.mp4` duran 4 s, sin pausa después del gol.
- Para rehacerlo en 1080p: 48 créditos por clip y repetir las correcciones. Pedir permiso antes.

## Ajustes (guion original, para MAGI-2)
Dos clips de 12 s: MAGI-2, 1080p, 16:9, sin audio, Enhance apagado. **30 créditos por clip** (cotizado el 2026-12-22). Alternativa: Seedance 2.6, 84 en 720p o 192 en 1080p.

Las imágenes van como **referencia**, no como Start image, y en el orden de su número. Están en `docs/pedidos/video-ojos/` (`V1-*` y `V2-*`). Los personajes son adultos ficticios hechos por GPT con su generador integrado, a pedido del propietario. MAGI-2 acepta hasta 10.

## Clip 1 · Los ojos
> Hyper-realistic live-action football film, 12 seconds, shot on a high-end cinema camera with anamorphic lenses. Night, black and neon green (#8BFB1B) palette, haze, wet surfaces, natural skin with visible pores and sweat, subtle film grain. All people are fictional adults. Keep the exact faces, kits and logos of the reference images: Images 1 and 2 are the hero's eyes, closed and open. Image 3 is the hero, number 10. Image 4 is his team. Image 5 is the tunnel. Image 6 is the crowd. Image 7 is the referee. Image 8 is the pitch with the green logo in the center circle. Main action stays center-right; the left third stays darker.
>
> [0-1.5s] Starts in pure black. Extreme macro of the hero's closed eyes emerging from darkness, framed exactly like Image 1. Total stillness, slow push in.
> [1.5-3.5s] The eyes snap open as in Image 2, intense stare. One single flash of neon green light sweeps across and is clearly reflected in both irises. Crash zoom into the pupil until the frame is black.
> [3.5-6.5s] Out of the pupil into the tunnel of Image 5. Low camera behind the hero and his team sprinting toward the light. Handheld shake, boots hitting the wet floor, breath in the cold air.
> [6.5-8s] They burst out onto the pitch. The camera whips up to the roaring crowd of Image 6, arms in the air, scarves waving, white floodlights blazing.
> [8-9.5s] WHIP PAN to the referee of Image 7 in tight close-up, blowing the whistle, arm slicing down to start the match.
> [9.5-12s] The camera rockets straight up to an aerial view exactly like Image 8, the green logo glowing in the center circle, players spreading out from kick-off, then starts diving back down toward the ball.
>
> Hard energetic cuts, motion blur on fast moves, realistic eyes, correct anatomy. Not animated, not a 3D render, not a video game look.

## Clip 2 · El gol
> Hyper-realistic live-action football film, 12 seconds, shot on a high-end cinema camera with anamorphic lenses. Night, black and neon green (#8BFB1B) palette, haze, soaked grass, natural skin with visible pores and sweat, subtle film grain. All people are fictional adults. Keep the exact faces, kits and logos of the reference images: Images 1 and 2 are the hero, number 10. Image 3 is the match ball. Image 4 is the rival defender in white. Image 5 is the rival goalkeeper in grey. Image 6 is the hero's team. Image 7 is the crowd. Image 8 is the trophy. Image 9 is the pitch and stadium. Main action stays center-right; the left third stays darker.
>
> [0-2.5s] Camera dives from the sky to grass level and locks onto the hero's black boots with neon green soles, dribbling the ball at full speed. Studs rip the turf, water hits the lens, violent shake, the rival defender slides in and misses.
> [2.5-4s] CRASH ZOOM into the planted foot. The kicking leg swings back. Time almost freezes, drops hang in the air. IMPACT: the boot strikes the ball, water explodes outward.
> [4-8s] GOAL in extreme slow motion, 1000 fps look, seen from behind the net. The spinning ball flies past the diving goalkeeper's gloves into the top corner, the net stretches and bulges toward the lens, hundreds of drops burst in green light.
> [8-10.5s] Back to full speed: the crowd erupts, the hero slides on his knees with arms wide open, seen from behind with the number 10, teammates pile onto him, camera orbiting fast around them.
> [10.5-12s] The team lifts the trophy against the floodlights, green confetti falling. A wave of neon green light grows from the center until it fills the whole frame.
>
> Hard energetic cuts, real physics, one single ball, motion blur on fast moves, razor-sharp slow motion, correct anatomy. Not animated, not a 3D render, not a video game look.

## Prompt negativo (los dos)
> deformed eyes, crossed eyes, extra fingers, extra legs, two balls, ball changing design, ball passing through the net, distorted logo, misspelled text, new text, scoreboard, watermark, real brand logos, famous players, cartoon look, strobing, flicker

## Montaje (Claude)
1. Unir clip 1 y clip 2. La bajada desde el cielo une las dos partes.
2. Del verde final pasar a los ojos del clip 1 **al revés**: el destello se apaga y se cierran.
3. Si el logo de la cancha sale deforme, sustituir esa toma por `aerea.mp4`.
4. Comprimir, sacar la versión vertical, subir `VIDEO_VERSION`, `upload-media.mjs sitio` y publicar.
