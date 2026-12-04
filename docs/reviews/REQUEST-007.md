# REQUEST-007 — Sitio vitrina + app con el mismo diseño oscuro

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (lidera diseño y UX, implementa) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E y toma capturas para el propietario.

## Indicaciones del propietario (2026-12-04)
1. El sitio público es **una vitrina para saberlo todo**: qué es, cómo funciona, propuesta de valor, beneficios, precios. **Muy visual.** Menú con **Precios, Tienda, Nosotros, Contacto**, etc., e **"Iniciar sesión" en la esquina**.
2. La **app** es aparte: solo se inicia sesión y la app ya sabe si eres jugador, árbitro, administrador o dueño (el destino por rol de REQUEST-006 ya existe en `/inicio`).
3. **No le gusta** cómo quedaron el panel del organizador y la captura del árbitro: **fondo claro** y tarjetas blancas que no se parecen al sitio. Todo debe usar **el mismo diseño oscuro** del sitio.
4. Precios sin leyenda de IVA (ya aplicado).
5. Referencia visual adjunta (imagen): **"algo así, pero con nuestros colores"**.

## Lectura de la referencia (inspiración, no copia)
Es el trabajo de otra diseñadora: toma el **lenguaje visual**, no sus textos, íconos, ilustraciones ni composición exacta.
- **Hero oscuro** con un degradado profundo y **franjas verticales de luz** (cortinas de luz) que brillan hacia el centro, más un resplandor detrás del título.
- **Etiqueta píldora** sobre el título, **titular enorme centrado** en dos líneas y subtítulo corto.
- **Botón píldora** con un círculo y una flecha a la derecha.
- **Tarjetas flotantes de vidrio** (glassmorphism: fondo translúcido, borde claro sutil, sombra suave) alrededor de una **pieza central tipo teléfono**. Cada tarjeta muestra un dato de producto con número grande, insignia y botón redondo de flecha. Un pequeño chip de "prueba social" se sobrepone.
- La transición a una **sección clara** tiene un **corte en ángulo** bajo la pieza central.
- **Sección de funciones:** etiqueta píldora, titular grande centrado y **cuadrícula de tarjetas** con ícono en círculo, título, texto breve y "Saber más →". La **primera tarjeta va resaltada** (fondo de color de marca y texto claro).

## Traducción a Silkka
- **Colores:** noche `--sk-ink-950` (#011A1D) y `--sk-pitch-900/700` como fondo, y **verde volt** `--sk-volt-400` (#8BFB1B) para las franjas de luz, el resplandor, los botones y la tarjeta resaltada (texto oscuro sobre volt, contraste AA). Tipografía Plus Jakarta Sans; marca con `<Brand />`. Íconos `lucide-react`.
- **Tarjetas flotantes construidas con HTML y CSS** (no imágenes), con datos **ficticios** y verosímiles del producto:
  - mini tabla de posiciones;
  - "Acta capturada sin internet ✓ Sincronizada";
  - "3 resultados por aprobar";
  - credencial QR de un jugador;
  - plan semanal de Player Plus ("2 días antes del partido");
  - el teléfono central con la jornada o el marcador en vivo.
- **Prohibido inventar** testimonios, métricas de clientes ("90% satisfechos"), logos de ligas o cifras de usuarios: aún no hay clientes. El chip de prueba social se reemplaza por algo verdadero (p. ej., "Funciona sin internet en la cancha" o "Tus datos aislados por liga").
- **Movimiento:** flotación sutil de las tarjetas y aparición al hacer scroll; todo se desactiva con `prefers-reduced-motion`. Sin librerías pesadas: CSS e `IntersectionObserver`.
- **Rendimiento:** el hero no debe pesar más de lo que ya pesa la página; usa la foto aérea existente del propietario solo si suma, en WebP.

## Sitio público (estructura)
Encabezado fijo oscuro:
- Izquierda: `<Brand />`.
- Centro: **Inicio · Cómo funciona · Precios · Tienda · Player Plus · Nosotros · Contacto**.
- Esquina derecha: **"Iniciar sesión"** (secundario) y **"Crear cuenta"** (píldora volt).
- Con sesión: **"Ir a mi app"** en lugar de ambos.
- En móvil: botón de menú que abre un panel accesible (`aria-expanded`, foco atrapado, cierre con Escape y al navegar).

Páginas:
1. **`/` Inicio:**
   1. Hero (arriba).
   2. Franja de confianza verdadera: "Sin costo de implementación", "Funciona sin internet en la cancha", "Datos aislados por liga", "Hecho en México".
   3. **Funciones** en cuadrícula, con la primera resaltada: calendario automático, tabla y estadísticas al instante, captura arbitral offline, credenciales QR, portal público de la liga, finanzas de la liga, invitaciones por WhatsApp y Beneficios Silkka.
   4. **Para cada quien:** organizador, árbitro, entrenador, jugador y aficionado, cada uno con 2–3 beneficios concretos.
   5. **Cómo funciona** en 4 pasos (crea tu cuenta → arma tu liga → invita a tu equipo → juega y publica).
   6. Resumen de **precios** con enlace a `/precios`.
   7. Banda de **Player Plus**.
   8. **Preguntas frecuentes** (con `Disclosure`).
   9. CTA final.
   10. Pie de página rico.
2. **`/como-funciona`:** el recorrido detallado por rol, con capturas construidas en HTML (no imágenes reales con datos).
3. **`/precios`:**
   - Las tarjetas de planes actuales, que salen de la BD y conservan "Beneficios Silkka" con `Disclosure` y la venta cruzada de Starter.
   - Comparativa por plan: ligas, equipos, jugadores y beneficios.
   - Preguntas frecuentes de cobro.
   - Prueba de 30 días solo en Starter.
   - **Solo los precios, sin leyenda de IVA.**
4. **`/tienda`:** ya existe; aplícale el diseño nuevo.
5. **`/player-plus`:** ya existe; aplícale el diseño nuevo y los ajustes pendientes:
   - aviso fijo compacto en móvil (una línea y "Ver más");
   - "Día de partido" y "2 días antes" en lugar de "MD".
6. **`/nosotros`:** misión, visión y por qué existe Silkka (profesionalizar las ligas de futbol amateur en México); relación con la marca de uniformes Silkka.
   - **Sin inventar** historia, fechas, nombres ni números: lo que falte va como `[POR DEFINIR: historia del fundador]` en un bloque discreto, para que el propietario lo complete.
7. **`/contacto`:** formulario (nombre, correo, teléfono opcional, tipo: organizador, jugador, alianza u otro, y mensaje), más enlaces `[POR DEFINIR: WhatsApp]` y `[POR DEFINIR: correo]`.
8. **Pie de página:** columnas Producto, Empresa, Legal (los tres documentos) y Contacto; marca; "© Silkka Sports".

## Formulario de contacto (BD)
Una migración nueva: `supabase/migrations/20261204001100_contact_messages.sql`.
- Tabla `contact_messages` con RLS **forzado**: lectura y actualización (estado `new|read|archived`) solo para superadmin; **sin** inserción directa.
- RPC `submit_contact_message(...)` para `anon` y `authenticated`:
  - longitudes máximas y correo válido;
  - campo trampa (*honeypot*) que descarta en silencio;
  - límite anti-abuso por correo (p. ej., 3 por hora).
- Sección "Mensajes de contacto" en el superadmin. Auditoría con datos personales redactados.
- Sin correos salientes (sin costo).

## App (con sesión) — mismo diseño oscuro
- **Tema oscuro para toda la app:**
  - Agrega un tema en `packages/ui/src/tokens.css` (p. ej., `[data-theme="night"]`) que sobrescriba los tokens semánticos (`--sk-bg`, `--sk-surface`, `--sk-surface-2`, `--sk-border`, `--sk-text`, `--sk-text-muted`, `--sk-primary`, etc.) con la paleta noche y volt.
  - Aplícalo al sitio y a la app para que **todo** se vea como la página. No dupliques estilos por pantalla.
  - Revisa el contraste AA de textos, insignias (activa, en prueba, suspendida), alertas e inputs.
- **Casco de la app:**
  - encabezado con marca, selector de organización y rol (si tiene varios), "Mi cuenta" y "Salir";
  - navegación según el rol;
  - en móvil, navegación inferior o menú, y objetivos táctiles de al menos 44 px.
- **Panel del organizador** (captura del propietario): KPIs como tarjetas de vidrio oscuras con número grande, barra de uso del plan (p. ej., "20 de 20 equipos") en volt, finanzas y ligas con el mismo lenguaje, y accesos claros a las siguientes acciones.
- **Captura del árbitro** (captura del propietario):
  - fondo oscuro, marcador grande y legible, nombres de jugadores grandes;
  - botones de gol, amarilla y roja con contraste fuerte e ícono más texto accesible;
  - **alta legibilidad al sol**: tipografía grande y contraste máximo, sin grises tenues.
  - Conserva intacta la lógica offline.
- Aplica el diseño también a Inicio y selector de rol, Mi cuenta, Equipo de trabajo, Invitación, Legal, Superadmin, Tienda y Player Plus.

## Reglas
- No cambies la lógica de datos ni de permisos; esto es diseño, navegación y el formulario de contacto.
- Sin desbordes a 360 px; accesible con teclado y lector de pantalla (encabezados en orden, `aria-current` en el menú, foco visible en volt); español de México.
- Sin servicios de pago ni fuentes externas en tiempo de ejecución (usa `@fontsource`).
- Los pasos E2E existentes deben seguir pasando: actualiza sus selectores si cambian los textos o la navegación y conserva lo que verifican.

## Pruebas
- **BD** (`supabase/tests/contact.test.ts`):
  - `anon` envía un mensaje;
  - el honeypot se descarta;
  - el límite por correo funciona;
  - nadie más que el superadmin lee o modifica;
  - la inserción directa se niega.
- **E2E:**
  - el menú móvil abre y cierra con teclado;
  - cada página pública carga sin errores de JavaScript ni desbordes a 360, 768 y 1366 px;
  - se envía el formulario de contacto;
  - con sesión, el encabezado muestra "Ir a mi app".
- Capturas (`SHOTS_DIR`): inicio, precios y contacto en celular y escritorio, más el panel y la captura del árbitro.

## Entrega
`pnpm typecheck`, `pnpm test` y build. Actualiza los tipos a mano, `DESIGN_SYSTEM.md` (tema noche, cristal, franjas de luz y tarjeta resaltada), `CHANGELOG` y `HANDOFF`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
