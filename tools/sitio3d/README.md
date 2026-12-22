# Escenas 3D del sitio público

Genera los videos en loop y los objetos de `apps/web/public/media/` con Blender como módulo de Python. Sin costo, sin fotos y sin IA: geometría propia y los logos de la marca. No forma parte de la app ni del build.

```bash
python3.13 -m venv .venv && .venv/bin/pip install bpy==5.3.1 pillow numpy opencv-python-headless
node rast.mjs                 # logos SVG → tex/*.png
.venv/bin/python tex.py       # texturas: balón, cancha, público, letreros
```

| Archivo | Para qué |
|---|---|
| `lib.py`, `jersey.py` | Piezas: balón, cancha, estadio, portería, red, pasto, copa, playera |
| `shots.py <toma> <ancho> <alto> <muestras> <cuadros> <carpeta> [hilos]` | Tomas `A B C D` (inicio) y `trofeo tunel aerea saque vestuario entreno`. Cuadros: `0-188:4` |
| `objs.py <objeto> <px> <muestras> <salida>` | `balon balon-giro copa tarjetas silbato playera`, fondo transparente |
| `objx.py` | Recorta los objetos, arma la tira del balón y los guarda en `media/` |
| `post.py <entrada> <salida> [procesos]` | Brillo, viñeta, contraste y grano |
| `mk.py <cuadros> <video> <ancho> <alto> [--loop N] [--xf n] [--slow k]` | Interpola a 24 fps y codifica |
| `comp.py <carpeta>` | Une A→B→C→D en `hero.mp4` y `hero-m.mp4` |

Un cuadro de 1600×900 tarda cerca de un minuto por proceso en 4 núcleos; el inicio completo, alrededor de una hora y media.
