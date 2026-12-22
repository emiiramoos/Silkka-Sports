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
| `aerea.mp4/.webp` | Vuelo sobre el estadio con la estrella en el círculo central (Nosotros, Ligas) |
| `saque.mp4/.webp` | Balón en el punto de saque, cámara a ras de pasto (Contacto), sujeto a la derecha |
| `gol.mp4/.webp` | La red se infla en cámara lenta (cierre del inicio) |
| `balon-giro.webp` | Tira de 36 cuadros del balón girando, 6 columnas × 6 filas, fondo transparente, 1800 × 1800 |
| `balon.webp`, `silbato.webp`, `copa.webp`, `tarjetas.webp` | Objetos 3D sueltos, fondo transparente, ~1000 px |

Todos los videos: 16:9 (menos `hero-m`), mudos, en loop perfecto, H.264.
