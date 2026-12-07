# REQUEST-012 — Credenciales con cobro y registro al partido por QR (pantallas)

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa y lidera la UX) · **Fecha:** 2026-12-07
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E y corrige.
**Base:** migración `20261207001400_credentials_checkin.sql` y pruebas `supabase/tests/credentials-checkin.test.ts`, ya escritas por Claude. **No las modifiques**; si necesitas un cambio de BD, anótalo en tu resumen.

## Decisiones del propietario (2026-12-07)
- **Registro obligatorio por QR:** antes del partido, el árbitro escanea el QR de cada jugador. Solo los registrados entran al acta (ADR-0015).
- **Sin QR:** el árbitro puede registrar a mano a un jugador **con credencial vigente**. El registro queda para **revisión del organizador**.
- **Credenciales con cobro:**
  - incluidas: Starter 40, Pro 120 y Elite 300 al año;
  - extra: $35 con IVA, por jugador, con vigencia de 12 meses;
  - paquetes de 25, 50, 100 o 250, y $29 por credencial a partir de 1,000 al año.
  - Todo viene de `plans` y de `credential_balance`: **nunca escribas precios en el código**.
- **Funcionalidad primero:** el diseño se adapta al final. Usa los componentes y el tema `day` actuales, limpios y accesibles, sin efectos nuevos.

## API disponible (BD)
| RPC | Quién | Qué hace |
|---|---|---|
| `credential_balance(p_org)` | `sports.manage` o `finance.view` | Incluidas y usadas, compradas y usadas, disponibles, precios, umbral y paquetes |
| `purchase_credentials(p_org, p_quantity)` | `finance.manage` | Compra simulada de un paquete permitido |
| `activate_player_credentials(p_org, p_players uuid[])` | `sports.manage` | Activa o renueva credenciales, todo o nada, y devuelve `{activated, skipped}`. Si falta saldo da el error `credentials_insufficient` con el número que falta |
| `rotate_player_credential(p_player)` | `sports.manage` | Reemite el código del QR sin costo |
| `my_credentials()` | Jugador con cuenta | Sus credenciales: organización, equipo, nombre, número, `credential_token` y vigencia |
| `referee_match_roster(p_match)` | Árbitro asignado o `results.manage` | Plantilla de ambos equipos con foto, vigencia, suspensión, `token_sha256` y `require_checkin` |
| `sync_match_checkins(p_match, p_items)` | Árbitro asignado o `results.manage` | Lote idempotente `[{client_checkin_id, player_id, method, checked_in_at}]` con resultado por elemento: `accepted`, `pending_review`, `duplicate` o `rejected` |
| `review_match_checkin(p_checkin, p_approve, p_note)` | `results.manage` | Aprueba o rechaza un registro pendiente |

Además, `match_checkins` y `player_credentials` se pueden leer por RLS según el rol. Un evento del acta de un jugador sin registro falla con el hint `checkin_required`.

**Contenido del QR:** `SLK1.` seguido de `credential_token`. El lector quita el prefijo, calcula SHA-256 en hexadecimal con `crypto.subtle` y lo compara con `token_sha256` de la plantilla descargada. No hace falta red al escanear.

## Pantallas
1. **Organizador · Credenciales** (`/panel/:org/credenciales`, enlazada en la navegación del panel):
   - Saldo con `GradientMeter`, por ejemplo "32 de 40 incluidas usadas" y "18 compradas disponibles".
   - Compra de paquetes con precio unitario y total, aviso de "pago simulado" y confirmación. Solo se muestra con `finance.manage`.
   - Lista de jugadores por equipo con su estado: vigente hasta la fecha, vence pronto (30 días) o sin credencial.
   - Selección múltiple con "Activar seleccionadas (N)". Si falta saldo, mensaje claro con el número que falta y un botón para comprar.
   - Por jugador: "Reemitir QR" e "Imprimir credencial".
2. **Credencial imprimible** (`/panel/:org/credenciales/:player/imprimir`):
   - Una página HTML lista para imprimir o guardar como PDF desde el navegador, sin librería de PDF.
   - Muestra marca, foto (o un aviso de "sin foto"), nombre, equipo, número, vigencia y el QR grande.
   - Estilos `@media print`.
3. **Jugador · Mi credencial** (`/mi-credencial`, en la navegación del jugador):
   - QR grande con alto contraste, nombre, equipo, número y vigencia.
   - Aviso de "sube el brillo". Si hay varias credenciales, un selector.
   - Guarda la última credencial en `localStorage` para mostrarla sin señal. Es suya.
4. **Árbitro · Registro de jugadores**, antes de la captura en `/arbitro/partido/:id`:
   - **Descarga** la plantilla al abrir con señal y la guarda junto a la cola sin señal existente. Indica "Plantilla descargada a las HH:MM".
   - **Escáner:**
     - Cámara trasera; usa `BarcodeDetector` si existe y si no, `jsqr` (ya instalado).
     - Al leer un código muestra una tarjeta grande con foto, nombre, número, equipo y estado: vigente, **sin credencial** (bloquea) o **suspendido** (permite registrar con aviso; el servidor lo deja en revisión).
     - Botón **"Confirmar registro"**: el árbitro confirma tras comparar la foto. Vibración corta (`navigator.vibrate`) si existe.
     - Botón de linterna donde el navegador lo permita.
   - **Respaldo manual:** buscar por nombre o número **solo entre los jugadores con credencial vigente**. Antes de confirmar, aviso de que el organizador lo revisará.
   - Lista de registrados por equipo con contador ("Local 9 · Visitante 8"). Se pueden agregar llegadas tarde durante el partido.
   - **Sincronización:**
     - los registros van en la cola sin señal y se envían con `sync_match_checkins` **antes** de los eventos;
     - muestra el resultado por jugador;
     - un rechazo enseña su motivo y quita al jugador de la lista.
   - La captura de goles y tarjetas solo ofrece a los jugadores registrados cuando `require_checkin` es verdadero.
5. **Organizador · Registros por revisar:**
   - Lista de pendientes (sin QR o con suspensión) con partido, jugador, motivo y hora.
   - Aprobar o rechazar con nota.
   - Aviso: "Si rechazas, revisa el acta: los eventos de ese jugador siguen registrados".
   - Va en el panel, con un contador en el inicio del panel.

## Librerías (ya instaladas por Claude, ambas gratuitas)
- `jsqr`: lectura de QR cuando no hay `BarcodeDetector`. Impórtala con `import()` dinámico solo en la pantalla del árbitro.
- `uqr`: genera el QR como SVG para la credencial y la página de impresión. Impórtala con `import()` dinámico.

## Datos de demostración
- En `scripts/generate-seed.ts`, la liga de **academia-cumbres** pasa a `require_checkin: true`:
  - todos sus jugadores llevan credencial vigente (`source = 'included'`);
  - su árbitro de demostración tiene asignado al menos un partido `scheduled` cercano a la fecha actual del seed.
- `liga-del-valle` y `complejo-alameda` siguen en `false`.
- Regenera con `pnpm seed:generate`.
- Si alguna prueba de BD existente inserta eventos en partidos de cumbres como usuario, ajústala para que registre antes a los jugadores, **sin debilitar lo que verifica**.
- Vista previa (`build:preview`): agrega datos ficticios para las pantallas nuevas en `apps/web/src/preview`.

## Accesibilidad y reglas
- Móvil primero, objetivos táctiles de 44 px o más, sin desbordes a 360 px.
- Mensajes con `aria-live` para el resultado del escaneo.
- Todo es operable con teclado salvo la cámara.
- Si se niega el permiso de cámara, explica cómo habilitarlo y ofrece el registro manual.
- Datos ficticios. Sin servicios de pago. Nunca muestres `credential_token` al árbitro: solo usa la huella.

## Pruebas
- **Unitarias** (`packages/shared` o `apps/web`):
  - lectura del contenido del QR (prefijo y formato);
  - comparación por huella;
  - armado de la cola de registros (idempotencia por `client_checkin_id`);
  - generar un QR con `uqr`, rasterizarlo y decodificarlo con `jsqr` devuelve el mismo contenido.
- **E2E**, con las cuentas de academia-cumbres:
  - el propietario compra un paquete (simulado) y activa credenciales;
  - el jugador ve su QR;
  - el árbitro descarga la plantilla, registra a un jugador a mano (queda pendiente), captura un gol de un jugador registrado y no puede capturarlo para uno no registrado;
  - el organizador aprueba el pendiente.
  - Para el escáner con cámara, deja el paso preparado con `--use-fake-device-for-media-stream` y `--use-file-for-fake-video-capture` (Claude lo ejecutará).
- Los 27 pasos existentes siguen pasando.

## Entrega
`pnpm typecheck`, `pnpm test` y ambos builds. Actualiza `packages/types/src/database.ts` (si no puedes regenerarlo, escribe a mano los tipos de las RPC y tablas nuevas), `DATABASE.md`, `PERMISSIONS.md`, `PRODUCT_EXPERIENCE.md`, `BACKLOG` y `CHANGELOG`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
