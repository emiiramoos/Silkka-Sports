# REQUEST-009 — Ronda de diseño 2: app blanca, sitio con movimiento, árbitro claro y vista previa

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (lidera diseño y UX, implementa) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E y toma capturas para el propietario.

## Indicaciones del propietario (2026-12-04, tras ver capturas)
1. **Le gusta** la portada (hero oscuro, colores noche + volt y el titular "Tu liga, de la cancha a la pantalla.").
2. **Quitar las etiquetas sobre los títulos** (la píldora "Gestión de ligas de fútbol", y en general los *eyebrows/kickers* en mayúsculas espaciadas como "PROPIETARIO", "ADMINISTRADOR DE LIGA", "LIGAS ACTIVAS"): "las pones en todos lados y no las quiero, es innecesario".
3. El subtítulo "Organiza jornadas, captura actas sin señal y publica resultados oficiales desde una sola plataforma." **está bien, pero no es lo principal**: sácalo del hero y úsalo en otro apartado.
4. **La app** (todo lo que va con sesión) debe tener **fondo blanco con los detalles en el verde** de la marca. El **sitio público sigue oscuro**.
5. **El sitio debe moverse más.** Las franjas de luz del fondo deben hacer un **efecto de ola, como "la ola" en los estadios**. **No pongas todo al principio**: que la gente **vaya descubriendo** lo que hacemos al bajar.
6. **Árbitro:** la lista de partidos y la captura (gol, amarilla, roja) en **claro**. Donde dice **"En línea"** debe decir **"En progreso"** (estado del partido). Los botones de gol, amarilla y roja deben **ocupar menos espacio**.
7. **Celular:** la barra de navegación de la app **abajo** (Inicio, Ligas, Jugadores, etc. según el rol).
8. **Lo activo se queda en verde:** pestaña actual, perfil elegido, interruptor encendido, opción seleccionada, filtro activo.
9. **Tipografía:** usar en todo la letra del inicio (Plus Jakarta Sans gruesa y compacta, como el titular del hero y su imagen de referencia original). Fuera las mayúsculas espaciadas y la letra técnica en números.
10. **No hay todavía** redes, correo ni teléfono: quitar los `[POR DEFINIR: WhatsApp]` y `[POR DEFINIR: correo]` del sitio.
11. Quiere **ver la página él mismo** mientras diseñamos (ver §6).

## 1. Sistema visual (packages/ui)
- **Dos temas, un solo sistema:**
  - `data-theme="night"` sigue para el sitio público.
  - Nuevo `data-theme="day"` para la app: fondo `#FFFFFF`, superficies `#F5F7F4`/`#FFFFFF` con borde sutil, texto `--sk-ink-950`, acentos verdes.
  - El `Layout` aplica `day` cuando `inApp` es verdadero y `night` en el sitio. Las pantallas públicas sin sesión (`/entrar`, `/recuperar`, `/invitacion`, `/legal/*`, `/l/...`) se quedan en `night`.
- **Verde sobre blanco con contraste AA:** volt `#8BFB1B` solo como **relleno** (botón primario, pestaña activa, interruptor encendido, barra de progreso) con texto oscuro encima. Para **texto, íconos y enlaces** sobre blanco usa un verde oscuro de la paleta (p. ej. `--sk-pitch-700`) que cumpla 4.5:1. Documenta los tokens.
- **Marca en fondo claro:** `<Brand tone="dark">` con letras tinta y "Sports" en el verde oscuro accesible. Sin redibujar el logo: solo cambia el color de relleno del trazo actual.
- **Tipografía:**
  - Plus Jakarta Sans en todo.
  - Títulos 800 con `letter-spacing: -0.03em` y `line-height` 1.05–1.15, como el hero.
  - Cuerpo 500.
  - Números con `font-variant-numeric: tabular-nums`, sin espaciado extra.
  - Chakra Petch **solo** en "Sports" de la marca.
- **Eyebrows fuera:**
  - Elimina `lp-kicker` y los usos de `sk-eyebrow` sobre títulos.
  - El rol del usuario va como insignia junto a la del plan ("Propietario", "Starter · Activa").
  - Las etiquetas de KPI y metadatos ("Ligas activas", "Jornada 3 · sáb 17:00") en minúsculas normales, 14 px, color atenuado y sin espaciado. Puedes borrar la clase o redefinirla sin mayúsculas, pero que no quede ninguna etiqueta en mayúsculas espaciadas.
- **Estados activos en verde:**
  - Pestaña o enlace actual con relleno volt y texto oscuro (no solo texto verde).
  - Preajuste de permisos elegido, opción seleccionada, interruptor encendido y botones tipo alternador (`aria-pressed="true"`) en verde.
  - Foco visible.

## 2. App con sesión (tema day)
- **Casco móvil:**
  - **Barra inferior fija** (`nav` con `aria-label="Aplicación"`) con 3 a 5 destinos según el rol, cada uno con ícono `lucide-react` y texto corto. Ejemplos:
    - Organizador: Inicio · Ligas · Equipo · Tienda · Cuenta.
    - Árbitro: Inicio · Partidos · Cuenta.
    - Jugador: Inicio · Player Plus · Tienda · Cuenta.
  - Pestaña activa en verde; altura ≥ 56 px más `env(safe-area-inset-bottom)`; el contenido deja espacio abajo para que nada quede tapado.
  - Arriba queda la marca y, si aplica, el selector de organización y rol.
  - En escritorio, la navegación superior actual en tema claro.
- **Panel del organizador:**
  - Mismas tarjetas, en blanco.
  - Número grande en tinta, etiqueta normal y barra de uso del plan en volt sobre gris claro.
  - Finanzas y Ligas con el mismo lenguaje.
- **Equipo de trabajo:** en escritorio, "Editar permisos" y "Quitar administrador" en una fila, no apilados.
- Aplica el tema day también a Inicio y selector de rol, Mi cuenta, Equipo de trabajo, Superadmin, Tienda con sesión y Player Plus con `?app=1`.

## 3. Árbitro (tema day, legible al sol)
- **Lista de partidos:** tarjetas blancas; jornada y hora como texto normal (sin eyebrow); estado del partido como insignia.
- **Captura:**
  - Marcador grande en tinta sobre blanco; nombres de los equipos visibles.
  - La insignia del encabezado muestra el **estado del partido**: "En progreso" mientras se captura (o "Programado" / "Finalizado" según corresponda).
  - La conexión **solo aparece cuando falta**: "Sin conexión · se guarda en tu teléfono", en ámbar. Con conexión no se muestra.
  - Conserva el aviso de sincronización ("Sincronizado") y **toda la lógica offline intacta**.
- **Botones compactos:**
  - Cada jugador en **una sola fila**: dorsal y nombre a la izquierda, y a la derecha tres botones de **ícono** de 44 × 44 px.
  - Los íconos: balón para gol, rectángulo amarillo `#F5B800` y rectángulo rojo `#E01E2F`.
  - Cada botón lleva `aria-label` ("Gol de Óscar H.", "Amarilla a Óscar H.", "Roja a Óscar H.") y `title`.
  - Muestra junto al nombre un contador pequeño de goles y tarjetas ya registrados.
  - A 360 px no debe haber desborde y debe caber al menos el doble de jugadores por pantalla que hoy.

## 4. Sitio público (tema night) — movimiento y descubrimiento
- **Hero más limpio:**
  - Sin píldora y sin subtítulo largo (el subtítulo pasa a la sección siguiente como introducción).
  - Titular, los dos botones y la pieza central (teléfono con la jornada) **con como máximo 2 tarjetas flotantes**. El resto de las tarjetas (posiciones, acta sin internet, por aprobar, credencial, Player Plus) se **reparte en las secciones de abajo**, apareciendo al hacer scroll junto a la función que explican.
- **"La ola" en el fondo:**
  - Las franjas verticales de luz suben y bajan **en secuencia de izquierda a derecha** como la ola de un estadio, en bucle suave (cada franja con `animation-delay` escalonado; `transform: scaleY` y opacidad, no `height`, para no forzar el layout).
  - Puedes repetir el motivo con menor intensidad en otra sección oscura o en el CTA final.
- **Descubrimiento progresivo:** el inicio cuenta la historia en orden, cada bloque entra al hacer scroll:
  1. qué es (con el subtítulo movido aquí);
  2. funciones, una por una o en una secuencia fijada (*sticky*) donde la tarjeta de demostración cambia según el texto;
  3. para cada quien;
  4. cómo funciona en 4 pasos, con una línea que se dibuja;
  5. resumen de precios;
  6. Player Plus;
  7. preguntas frecuentes;
  8. CTA final.
- **Movimiento:**
  - Entradas escalonadas, flotación sutil, contadores de los números de ejemplo y ligero *parallax* de la pieza central.
  - Solo CSS e `IntersectionObserver`; se permite `animation-timeline: view()` con alternativa.
  - Sin librerías nuevas.
  - Con `prefers-reduced-motion: reduce` todo queda estático y visible.
  - Cuida el rendimiento: solo `transform` y `opacity`, sin jank a 360 px.
- **Secciones claras:** puedes alternar alguna sección clara (blanca con tarjetas y el verde oscuro accesible, como la imagen original del propietario) si ayuda al ritmo, pero el hero, el CTA final y el pie siguen oscuros.
- **Contacto:** quita `[POR DEFINIR: WhatsApp]` y `[POR DEFINIR: correo]`. Solo el formulario y "Te respondemos por correo".
- **Nosotros:** no muestres `[POR DEFINIR: historia del fundador]` en público. Deja el pendiente anotado en `docs/ESTADO.md` y no inventes historia.

## 5. Reglas
- Sin cambios de base de datos ni de permisos.
- Español de México; sin desbordes a 360, 768 y 1366 px; accesible con teclado y lector de pantalla; contraste AA en ambos temas.
- Los pasos E2E existentes deben seguir pasando: actualiza sus selectores (p. ej., "En línea" → "En progreso", nombres de botones del árbitro, navegación inferior) **conservando lo que verifican**.

## 6. Vista previa para el propietario (sin backend)
El propietario no puede correr la app. Habrá una **vista previa privada** (la publica Claude como página privada de claude.ai), y para eso necesitamos una compilación que funcione **sin Supabase y sin red**:
- **Modo de compilación** `pnpm --filter @silkka/web build:preview` (Vite `--mode preview`, salida `apps/web/dist-preview`, `base: './'`).
- **Variable** `VITE_PREVIEW=1`:
  - **Router:** `HashRouter` en lugar de `BrowserRouter`.
  - **`supabase.ts`:** no crea cliente.
  - **`usePlans`:** devuelve los planes ficticios con los precios vigentes de `supabase/seed` (Starter $699, Pro $1,299, Elite $2,099 y Player Plus $299, con sus límites y beneficios).
  - **Sesión de demostración:** permite abrir con datos ficticios el panel del organizador, el equipo de trabajo, la lista y la captura del árbitro y Player Plus. Sin escribir nada.
  - **Formularios:** Contacto, Entrar y Crear cuenta muestran "Vista previa: aquí no se envía nada".
- **Banda superior** discreta en todas las pantallas: "Vista previa con datos ficticios".
- **Sin red:** el resultado no debe hacer ninguna petición de red (la página corre con una política de seguridad que bloquea todo host externo) y todos sus recursos van como archivos propios con rutas relativas.
- **Datos de demostración:** van en un módulo aparte (`apps/web/src/preview/`) que **no entra** en la compilación normal (importación condicional por `import.meta.env.VITE_PREVIEW`); compruébalo con un `grep` del `dist` normal.
- **Sin llaves:** la vista previa no lleva ninguna llave ni URL de Supabase.

## Pruebas
- `pnpm typecheck`, `pnpm test` y ambos builds.
- E2E existente adaptado, más:
  - la barra inferior a 360 px cambia de sección y marca la activa;
  - el árbitro registra gol y tarjetas con los botones compactos;
  - la ola se detiene con `reducedMotion: "reduce"`.
- Capturas (`SHOTS_DIR`) para el propietario:
  - inicio completo (varias alturas de scroll) a 360 y 1366;
  - panel del organizador, equipo de trabajo, lista y captura del árbitro a 360 y 1366.

## Entrega
Actualiza `DESIGN_SYSTEM.md` (temas night/day, ola, estados activos, barra inferior y tipografía), `CHANGELOG` y `HANDOFF`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
