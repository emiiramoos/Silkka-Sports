# D-19 · Rediseño del sitio público (2026-12-22)

Pedido del propietario: la página se ve corriente, fea y estática. Lo primero al entrar debe ser un video épico en loop con el aura de Silkka. Cada sección necesita un apoyo visual en movimiento: marcadores, balón, gol. Hay que presentarla pronto. Solo el sitio público, no el panel.

## Reparto
- **Claude:** dirección, renders 3D (Blender, sin costo), optimización de medios, revisión, pruebas y publicación.
- **GPT:** diseño e implementación de las páginas y los motion graphics en código.
- **Higgsfield (Happy Wan):** video final del hero. La cuenta conectada tiene 0.1 créditos; el loop en 3D ocupa ese lugar y se reemplaza cambiando el archivo.

## Diagnóstico, página por página
| Página | Qué se ve mal |
|---|---|
| Todas | Tres estilos de título (Anton en mayúsculas, sans en negrita, palabra verde en itálicas). Todo son tarjetas gris oscuro con borde verde y brillo. Verde neón en todos lados, así que nada destaca. Verde azulado que no combina con el verde de marca. Huecos negros enormes sin nada |
| Inicio | Foto fija oscurecida con una marca de agua encima. Ocho funciones como iconos en cuadrícula. Pasos con media pantalla vacía entre uno y otro. Roles y equipo de trabajo dicen lo mismo dos veces |
| Cómo funciona | Los teléfonos del carrusel salen aplastados, con una palabra por renglón. Cinco tarjetas casi vacías. Título «Cómo funciona» repetido |
| Precios | Tarjeta correcta pero la página no tiene ninguna imagen. Las tarjetas laterales flotan sin alinearse |
| Nosotros | Un título y tres tarjetas con icono. Parece sin terminar |
| Contacto | Título, formulario y nada más. Columna izquierda vacía |
| Ligas | Tres cajitas y media pantalla negra |

## Dirección: «Noche de partido»
El sitio es un estadio de noche. La imagen manda y la interfaz se quita de en medio.
1. **Imagen a sangre primero.** Cada página abre con un loop de estadio a todo el ancho, con brillo real. Nada de velos que lo apaguen: solo un degradado donde va el texto.
2. **Un solo estilo de título:** `--sk-font-score` (Anton) en mayúsculas para h1 y h2 en todas las páginas públicas, blanco. Sin itálicas verdes. Texto corrido en Plus Jakarta Sans, 17–18 px.
3. **El verde `#8bfb1b` se gana:** acción principal, marcador, gol y el balón en juego. Nada más. Fuera los brillos verdes en tarjetas, el verde azulado y los bordes verdes decorativos.
4. **Menos cajas.** Secciones a sangre, listas con líneas finas, objetos 3D grandes que se salen de su marco. Tarjeta solo cuando es interfaz real de la app.
5. **Cada sección tiene un momento en movimiento que explica lo que dice** (no adorno): un gol que cambia el marcador, una fila que sube en la tabla, una tarjeta que suspende a un jugador.
6. Fondos: `#060806` a `#0c100d`, más una sección clara o de pasto para romper el negro.
7. Espacio: nada de huecos de media pantalla sin contenido.

## Medios que entrega Claude (`apps/web/public/media/`)
| Archivo | Qué es |
|---|---|
| `hero.mp4`, `hero.webp` | Loop 16:9 de ~10 s: balón girando, tiro con estela verde, red, estadio desde arriba. Sujeto al centro y a la derecha; tercio izquierdo tranquilo |
| `hero-m.mp4`, `hero-m.webp` | El mismo en 9:16 para celular; sujeto en los dos tercios de arriba |
| `tunel.mp4/.webp` | Salida del túnel a la cancha (Cómo funciona) |
| `trofeo.mp4/.webp` | Copa girando en el pasto con reflectores (Precios), sujeto a la derecha |
| `aerea.mp4/.webp` | Vuelo sobre el estadio con la estrella en el círculo central (Nosotros) |
| `saque.mp4/.webp` | Balón en el punto de saque, cámara a ras de pasto (Contacto), sujeto a la derecha |
| `gol.mp4/.webp` | La red se infla en cámara lenta (cierre del inicio y Ligas) |
| `vestuario.mp4/.webp` | Playera Silkka colgada en el vestidor (Tienda), sujeto a la derecha |
| `entreno.mp4/.webp` | Balón y conos al ras del pasto (Player Plus), sujeto a la derecha |
| `balon-giro.webp` | Tira de 36 cuadros del balón girando, 6 columnas × 6 filas, fondo transparente, 1200 × 1200 |
| `balon.webp`, `silbato.webp`, `copa.webp`, `tarjetas.webp`, `playera.webp` | Objetos 3D sueltos, fondo transparente, ~1000 px |

Todos los videos: 16:9 (menos `hero-m`), mudos, en loop perfecto, H.264.

## Cómo se hicieron las escenas
Los renders salen de `tools/sitio3d/` (Blender como módulo de Python, sin costo). Ahí está el README con los comandos. Todo es geometría propia y los logos de la marca: ni fotos ni IA.

## Resultado de las dos vueltas (2026-12-22)
- **Vuelta 1 (GPT):** Inicio, Cómo funciona, Precios, Contacto, Nosotros, Ligas, menú y pie. Componentes en `apps/web/src/components/site/`.
- **Vuelta 2 (GPT):** Tienda y Player Plus (seguían con el diseño anterior), apoyos en Nosotros y los detalles de la primera revisión.
- **Correcciones de Claude:** la copa de Rankings tapaba texto a 1440 y salía cortada a 390; Tienda a dos columnas en celular; Ligas repetía la portada de Precios.

## Cambiar el video del inicio por el de Higgsfield
1. Generar con Happy Wan un clip de ~10 s en 16:9 y otro en 9:16 (o recortar), sin audio. Prompt en la sección siguiente.
2. Guardar como `apps/web/public/media/hero.mp4` y `hero-m.mp4` (H.264, sin audio, menos de ~3.5 MB) con sus pósteres `hero.webp` y `hero-m.webp` (primer cuadro).
3. Publicar. No hay que tocar código.

### Prompt para Happy Wan (inicio, 10 s, 1080p, sin audio)
> Night football stadium, floodlights cutting through haze, wet grass. Extreme close-up of a white match ball with black pentagons and neon green (#8BFB1B) lines spinning slowly on the grass, water droplets flying. An unseen strike sends the ball into flight leaving a thin neon green light trail, camera chasing right behind it. The ball hits the net in slow motion, the net bulges, droplets burst in green light. Camera pulls up into an aerial view of the empty floodlit pitch, a glowing green four-point star in the center circle, then descends back to the ball on the grass, matching the first frame. Subject on the right two thirds, dark calm left third. Cinematic, high contrast, black and neon green palette, seamless loop. No people, no faces, no text, no logos.

Primer y último cuadro: usar `hero.webp` como `start_image` y `end_image` para que el loop cierre. Costo cotizado: 20 créditos en 720p y 40 en 1080p por intento de 10 s (la cuenta tiene 0.1).

## Estado (2026-12-22)

- Los nueve videos son finales y están publicados en el sitio de pruebas. Fuente: `tools/sitio3d/`.
- Ciclos exactos de 192 cuadros: trofeo, vestuario, aérea, saque y entreno (`mk.py --loop 192`). El túnel se renderizó cuadro por cuadro y repite con un corte a oscuro (`mk.py --dip 12`): interpolarlo deformaba los postes.
- El Worker no sirve `.mp4`. Antes de publicar la web: `SUPABASE_PROJECT_REF=<ref> node scripts/hosted/upload-media.mjs sitio`.
- Al reemplazar un video ya publicado, subir `VIDEO_VERSION` en `Stage.tsx`: el almacén lo guarda un día.
- Falta la decisión del propietario sobre el video de inicio con Happy Wan. La cuenta tiene 0.1 créditos y no alcanza.
