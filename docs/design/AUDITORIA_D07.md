# D-07 · Auditoría visual

**Base examinada:** `135bf22`, antes de la fase 2. React 19, React Router, Vite, CSS nativo, variables CSS y Lucide en una sola web responsive/PWA. La concentración mayor de literales está en la portada (153) y en el shell D-06 (136). La oportunidad principal es sustituir las reglas locales al migrar cada superficie.

## Cascada e identidad

| Ruta | Responsabilidad y duplicación |
|---|---|
| `packages/ui/src/{tokens.css,components.css,index.tsx,premium.tsx}` | Paleta, temas, tipografía, primitivas React y clases `sk-*`. El cristal, la tarjeta de datos y el medidor aún tenían sus propios colores fijos. |
| `apps/web/src/main.tsx`, `app.css`, `shell.css` | El punto de entrada carga fuentes → tokens → primitivas → CSS de app → shell. `app.css` define encabezado, navegación, pie, KPI, captura, pestañas y controles. D-06 vuelve a definir tarjetas, KPI, botones, encabezado y navegación con selectores de mayor especificidad. |
| `apps/web/index.html`, `src/components/Layout.tsx`, `public/manifest.webmanifest` (bajo `apps/web/`) | HTML crítico de portada inicialmente en noche. Layout asigna `data-shell`, fija `night` en el sitio y `day` en la app y cambia el color del navegador. También hay colores estáticos de instalación PWA. |
| `apps/web/src/pages/{Home.tsx,home.css,Landing.tsx,landing.css,Cinematic.tsx,cinematic.css}` | La portada define otra paleta (`--ink`, `--volt`, `--paper`), botones, tarjetas y maquetas de las dos navegaciones. Landing y Cinematic vuelven a implementar tarjetas, precios, vidrio, diálogos y movimiento. `public/assets/{motion,moments}/` añade una escala de tiempos propia. |
| `apps/web/src/pages/{players,referee,credentials,league-builder,player-plus,store}.css`, `apps/web/src/components/work-team.css` | Reglas por módulo. Repiten contenedores, filas, botones táctiles, fondos de estado y espaciados. `players.css` también contiene estilos de partidos. `credentials.css` separa pantalla, escaneo e impresión. |

En escritorio, `.app-side` y `.org-hero` en `shell.css` ocupan áreas grandes con un degradado tinta. En móvil, `.app-bottom` usa tinta al 80 %. La `.credential-pass` oscura comparte archivo con esos estilos y tiene reglas adicionales en `pages/credentials.css`. `home.css` reproduce lateral y panel oscuros en las maquetas. Para llegar al claro hacen falta cambios coordinados de fondos **y** textos. La fase 2 aporta las primitivas. Las reglas específicas por pantalla se retiran en sus fases.

## Color

El valor de origen es **`--sk-volt-400: #8bfb1b`** en `packages/ui/src/tokens.css`. El otro verde `#7af521` estaba en `--sk-volt-300`. En el CSS de captura de credencial aparece `#8cf91f`. `home.css` usa `#a8ff53`, y comparte con `shell.css` los extremos `#c8ff8c` y `#5fd400`. Shell usa además `#a2ff4a` y ambos repiten transparencias de `rgb(139 251 27 / …)`. El acento de `public/icon.svg` es `#c8f31d` y pertenece al recurso de marca existente.

<details>
<summary>Inventario completo por archivo · 586 apariciones</summary>

Conteo de apariciones en el árbol fuente de `apps/web` y `packages/ui` anterior a D-07. Incluye fallbacks, estilos inline, meta, SVG y constantes de dibujo. El total de cada fila suma las repeticiones de su última columna. Se normalizó la caja. Los archivos sin coincidencias se omiten salvo hojas CSS. Se puede repetir sobre la revisión base con `git grep -I -o -E '#[[:xdigit:]]{3,8}\b|\brgba?\([[:space:]]*[[:digit:].]+[^()]*\)' 135bf22 -- apps/web packages/ui`. El RGB calculado en ejecución en canvas queda fuera del conteo de literales.

**Migrar** indica sustitución por variables semánticas según la función. **Paleta** corresponde a definiciones centrales. **Estático** requiere sincronizar el valor resuelto donde HTML/PWA no admite variables de una hoja externa. **Arte** conserva los archivos oficiales o provisionales existentes. **QR** mantiene negro sobre blanco, incluida la impresión. **Organización** son colores configurables o sus valores iniciales. **Exportación** conserva colores del tenant y puede resolver los neutros de UI antes de dibujar el canvas.

| Archivo | Total | Tratamiento | Literales (una aparición salvo multiplicador) |
|---|---:|---|---|
| `apps/web/index.html` | 8 | Estático | `#011a1d` ×3, `#04181285`, `#041812c2`, `#041812ce`, `#8bfb1b`, `#f2fff6` |
| `apps/web/public/assets/moments/counter-rolls/moment.css` | 0 | Migrar | — |
| `apps/web/public/assets/motion/motion.css` | 4 | Migrar | `#fff` ×2, `rgb(0 0 0 / .06)`, `rgb(0 0 0 / .25)` |
| `apps/web/public/brand/silkka-wordmark.svg` | 1 | Arte | `#ffffff` |
| `apps/web/public/icon.svg` | 3 | Arte | `#0b3d2e`, `#0e1116`, `#c8f31d` |
| `apps/web/public/manifest.webmanifest` | 2 | Estático | `#07090c`, `#0b3d2e` |
| `apps/web/src/app.css` | 30 | Migrar | `#000`, `#0003`, `#000a`, `#011a1df5`, `#07301f`, `#176e46` ×6, `#654900`, `#6a101a`, `#e01e2f`, `#edf5eb`, `#f5b800`, `#fff` ×3, `#fff0f1`, `#fff3d4`, `#fff5d6`, `#ffffff12`, `rgb(127 127 127 / .12)`, `rgb(255 255 255 / .97)`, `rgb(255 255 255 / 0.08)` ×2, `rgb(255 255 255 / 0.14)`, `rgb(255 255 255 / 0.3)`, `rgb(255 255 255 / 0.4)` |
| `apps/web/src/components/CredentialCard.tsx` | 2 | QR | `#000`, `#fff` |
| `apps/web/src/components/Layout.tsx` | 2 | Migrar | `#011a1d`, `#ffffff` |
| `apps/web/src/components/work-team.css` | 0 | Migrar | — |
| `apps/web/src/lib/league-builder.ts` | 6 | Organización | `#1559a7`, `#167a90`, `#176e46`, `#6b4294`, `#9c5517`, `#a63331` |
| `apps/web/src/lib/matchday-image.ts` | 13 | Exportación | `#10151c`, `#5b6573`, `#e6e9ee` ×2, `#eef1f5`, `#f4f6f9`, `#fff` ×5, `rgba(255,255,255,0.72)`, `rgba(255,255,255,0.78)` |
| `apps/web/src/pages/Home.tsx` | 2 | Migrar | `#fff` ×2 |
| `apps/web/src/pages/LeagueBuilderFields.tsx` | 1 | Organización | `#176e46` |
| `apps/web/src/pages/LeaguePortal.tsx` | 1 | Migrar | `#999` |
| `apps/web/src/pages/cinematic.css` | 35 | Migrar | `#010b0ee0`, `#010e12aa`, `#011d22`, `#012127`, `#031c20`, `#041a1ef9`, `#081e20`, `#082f29`, `#0b2f2cf7`, `#0c2b25`, `#0d2222`, `#11261a`, `#164a32`, `#174029`, `#1b3636`, `#43875242`, `#6c9384` ×3, `#81b290`, `#a2ff77`, `#a9ff61` ×2, `#b1d1a82e`, `#b4ff7888`, `#d6ffb42e`, `#d7f7ce`, `#d9f8d3`, `#deffb9`, `#e0ff8a66`, `#e5f4e2`, `#e8ffe9`, `#effff2`, `#f1fff8`, `#f2fff7` |
| `apps/web/src/pages/credentials.css` | 17 | Migrar | `#126b39`, `#182122`, `#1f9d55` ×3, `#7a4f00`, `#7ee2a8`, `#8cf91f` ×2, `#9b2c20`, `#c0392b` ×2, `#d5dad8`, `#e0a100`, `#f1f4f2`, `#ff9d90`, `#ffd27a` |
| `apps/web/src/pages/home.css` | 153 | Migrar | `#011a1d` ×16, `#03322b` ×3, `#06282a`, `#062b2c` ×2, `#0b3a35`, `#0b3d2e`, `#0d1716`, `#0e1116` ×2, `#0f3b37` ×3, `#19d3c5`, `#1c4b45` ×2, `#1f7a0a` ×2, `#33443f`, `#42675f`, `#4a5462` ×2, `#5b6675` ×3, `#5fd400`, `#8bfb1b`, `#9fb9b2` ×3, `#a31c32`, `#a8ff53`, `#a9c1ba`, `#c3d3cd` ×2, `#c8ff8c`, `#cfd8cc`, `#d5ddd2`, `#d5e4de`, `#d6e2d8`, `#dce8e1`, `#dde4da`, `#e6f3dc` ×2, `#e8f3ee` ×2, `#edf1ea` ×2, `#eef2ec` ×3, `#eef4ec`, `#eef6f1` ×2, `#f2fff6` ×7, `#f4f7f2`, `#fde5e3`, `#ffd43b`, `#fff` ×13, `#ffffff`, `rgb(0 0 0 / .3)`, `rgb(1 26 29 / .05)`, `rgb(1 26 29 / .3)`, `rgb(1 26 29 / .4)`, `rgb(1 26 29 / .5)` ×3, `rgb(1 26 29 / .7)` ×2, `rgb(1 26 29 / .8)`, `rgb(1 26 29 / .86)` ×2, `rgb(139 251 27 / .14)`, `rgb(139 251 27 / .16)` ×2, `rgb(139 251 27 / .24)`, `rgb(139 251 27 / .3)`, `rgb(139 251 27 / .7)`, `rgb(220 232 225 / .55)`, `rgb(220 232 225 / .75)`, `rgb(225 240 231 / .65)`, `rgb(225 240 231 / .72)`, `rgb(225 240 231 / .75)`, `rgb(255 255 255 / .04)`, `rgb(255 255 255 / .07)`, `rgb(255 255 255 / .08)`, `rgb(255 255 255 / .1)` ×2, `rgb(255 255 255 / .12)` ×2, `rgb(255 255 255 / .14)` ×2, `rgb(255 255 255 / .16)` ×4, `rgb(255 255 255 / .2)`, `rgb(255 255 255 / .22)`, `rgb(255 255 255 / .28)`, `rgb(255 255 255 / .4)`, `rgb(255 255 255 / .6)`, `rgb(255 255 255 / .7)` ×2, `rgb(255 255 255 / .85)`, `rgba(0, 0, 0, .5)`, `rgba(1, 26, 29, .22)`, `rgba(1, 26, 29, .25)` ×2, `rgba(1, 26, 29, .28)` ×2, `rgba(1, 26, 29, .7)`, `rgba(1, 26, 29, .8)`, `rgba(1, 26, 29, .92)`, `rgba(1, 26, 29, 0)`, `rgba(139, 251, 27, .14)`, `rgba(242, 255, 246, .12)` ×2, `rgba(242, 255, 246, .14)` |
| `apps/web/src/pages/landing.css` | 79 | Migrar | `#0003`, `#00120fd9`, `#00191499`, `#002f2a55`, `#004f49`, `#011a1d`, `#04181265`, `#041812c2`, `#041812ce`, `#071f1b`, `#08281f`, `#0b382c55`, `#10251f` ×3, `#102822` ×2, `#102b22`, `#122f26`, `#124834`, `#142821`, `#163b2b`, `#174837`, `#19463d`, `#19503c`, `#1b513a`, `#1b633d`, `#245c10`, `#29601d`, `#3b5147`, `#40584d`, `#4ec13300`, `#507466`, `#50ad3b00`, `#52695e`, `#659077`, `#68dd343d`, `#75e93866`, `#8bfb1b` ×2, `#8bfb1b52`, `#a0cbb7`, `#a5f5a795`, `#a8ff72`, `#b3dda367`, `#b6ff85`, `#b8ffc41b`, `#b9f3c06b`, `#c4fa97`, `#c9ffc050`, `#c9ffc05e`, `#cbffa7`, `#d1dfce`, `#d4ffad` ×3, `#dcead9`, `#e2f0e8`, `#e4eee8`, `#e8f0ec`, `#eef5ec`, `#eff4e8`, `#f0f7ee`, `#f3fff5`, `#f5f9f3`, `#f5fffa`, `#fcfffa`, `#fff` ×6, `#ffffff12`, `rgb(139 251 27 / 0.1)`, `rgb(139 251 27 / 0.12)`, `rgb(14 17 22 / 0.55)`, `rgb(245 247 242 / 0.16)` ×2 |
| `apps/web/src/pages/league-builder.css` | 0 | Migrar | — |
| `apps/web/src/pages/player-plus.css` | 1 | Migrar | `#14191c` |
| `apps/web/src/pages/players.css` | 0 | Migrar | — |
| `apps/web/src/pages/referee.css` | 12 | Migrar | `#0c1a12` ×2, `#5b6560`, `#d6ecd0`, `#edf5eb`, `#fff` ×4, `#fff3d4`, `rgba(0, 0, 0, .25)`, `rgba(9, 22, 14, .28)` |
| `apps/web/src/pages/store.css` | 0 | Migrar | — |
| `apps/web/src/shell.css` | 136 | Migrar | `#000`, `#011a1d` ×9, `#03322b` ×4, `#5fd400`, `#a2ff4a`, `#c8ff8c`, `#d3e8c4`, `#d9ffb5`, `#dce8e1` ×2, `#dde4da`, `#e6f3dc` ×2, `#eef2ec` ×3, `#eef6f1` ×3, `#f2fbf5` ×2, `#f4f7f2`, `#ff5a4f`, `#fff` ×17, `rgb(0 0 0 / .25)`, `rgb(0 0 0 / .6)`, `rgb(1 26 29 / .05)` ×3, `rgb(1 26 29 / .06)` ×2, `rgb(1 26 29 / .07)`, `rgb(1 26 29 / .12)` ×2, `rgb(1 26 29 / .28)`, `rgb(1 26 29 / .38)`, `rgb(1 26 29 / .5)`, `rgb(1 26 29 / .65)`, `rgb(1 26 29 / .7)`, `rgb(1 26 29 / .75)`, `rgb(1 26 29 / .8)` ×2, `rgb(1 26 29 / .85)` ×2, `rgb(139 251 27 / .13)`, `rgb(139 251 27 / .16)` ×4, `rgb(139 251 27 / .24)`, `rgb(139 251 27 / .25)`, `rgb(139 251 27 / .3)`, `rgb(139 251 27 / .35)`, `rgb(139 251 27 / .5)`, `rgb(139 251 27 / .55)`, `rgb(139 251 27 / .75)` ×2, `rgb(139 251 27 / .8)`, `rgb(220 232 225 / .55)`, `rgb(220 232 225 / .7)`, `rgb(220 232 225 / .78)`, `rgb(225 240 231 / .65)`, `rgb(225 240 231 / .72)`, `rgb(225 240 231 / .78)`, `rgb(25 211 197 / .08)`, `rgb(25 211 197 / .12)`, `rgb(25 211 197 / .16)`, `rgb(25 211 197 / .2)`, `rgb(255 255 255 / .02)`, `rgb(255 255 255 / .025)`, `rgb(255 255 255 / .035)`, `rgb(255 255 255 / .04)`, `rgb(255 255 255 / .05)`, `rgb(255 255 255 / .06)`, `rgb(255 255 255 / .07)` ×2, `rgb(255 255 255 / .08)` ×4, `rgb(255 255 255 / .1)` ×4, `rgb(255 255 255 / .12)` ×3, `rgb(255 255 255 / .14)` ×2, `rgb(255 255 255 / .15)`, `rgb(255 255 255 / .16)` ×6, `rgb(255 255 255 / .2)`, `rgb(255 255 255 / .22)`, `rgb(255 255 255 / .28)`, `rgb(255 255 255 / .4)`, `rgb(255 255 255 / .5)`, `rgb(255 255 255 / .6)`, `rgb(255 255 255 / .62)`, `rgb(255 255 255 / .7)` ×4, `rgb(255 255 255 / .72)`, `rgb(255 255 255 / .78)` |
| `packages/ui/src/components.css` | 29 | Migrar | `#00151066`, `#071a17`, `#073d34`, `#102820e8`, `#102822`, `#142925` ×2, `#1d3229`, `#4f7167`, `#5a4300`, `#70cf1470`, `#8a6200`, `#8bfb1b90`, `#94f9d84a`, `#c0efe34d`, `#deffe026`, `#e1f0e7` ×2, `#e8fff51f`, `#e9fff3a1`, `#f6fff9`, `#ffe58a` ×2, `#fff` ×4, `#fff3c4` ×2 |
| `packages/ui/src/tokens.css` | 49 | Paleta | `#011a1d`, `#02241f`, `#0a2928`, `#0b3d2e`, `#0e1116`, `#123834`, `#161b22`, `#19d3c5`, `#1f7a0a`, `#1f9d55`, `#216234`, `#222a33`, `#245ca8`, `#2a8f12`, `#2f6fde` ×2, `#42675f`, `#4a5462`, `#5b6675`, `#694500`, `#728277`, `#739187`, `#7af521`, `#8bfb1b`, `#9c2535`, `#a31c32`, `#a7ceff`, `#a9b3bf`, `#adf484`, `#bbcfc8`, `#d92d3a`, `#d9dfd3`, `#e0a100`, `#eaeee5`, `#f5b800`, `#f5f7f2`, `#f5f7f4`, `#f5f9f3`, `#ffabb3`, `#ffdf87` ×2, `#fff` ×2, `#ffffff` ×2, `rgb(63 130 97 / 0.28)`, `rgb(7 9 12 / 0.04)`, `rgb(7 9 12 / 0.06)`, `rgb(7 9 12 / 0.10)` |
</details>

## Tipografía y escalas observadas

- `apps/web/src/main.tsx` importa Fontsource local. Plus Jakarta Sans Variable (200–800, normal e itálica) para texto/títulos, Geist Variable (100–900, normal) para etiquetas, importes y cifras, Chakra Petch latino 400 para «Sports». En `packages/ui/src/components.css` el cuerpo estaba en 500, etiquetas en 600/700 y titulares en 800. Shell y árbitro añaden 650 y 750. **Mantener Plus Jakarta Sans como principal** aprovecha la fuente geométrica ya cargada, conserva los acentos en español y evita otra descarga. Reservar Geist para datos y Chakra Petch para la marca.
- **Radios y sombras.** Los tokens previos eran 6/10/16 px y pill 999 px, con sombras de contacto y 8 × 24 px. Shell sube la tarjeta a 22 px, los KPI a 20 y el hero a 28. Home vuelve a declarar 14/16/18 px. La misma sombra interior con sombra exterior de 12 × 32 px se repite en `app.css` y `pages/landing.css`. `shell.css` y `pages/home.css` repiten reflejos blancos y sombras tinta en los dos laterales.
- **Espaciado.** Los ocho pasos de UI equivalían a 4/8/12/16/24/32/48/64 px. Conviven con `.45rem`, `.55rem`, `.65rem`, `.85rem`, rellenos de 2 px y otras medidas locales en shell, portada y captura. Los 44 px de controles se repiten en UI, `app.css` y `pages/credentials.css`. La densidad de la plantilla arbitral es un requisito E2E.
- **Tiempo.** Los tokens eran 120/200 ms. Disclosure usaba 220 ms, medidor 800 ms, gráfica 1 s y skeleton 1.2 s. `home.css` repite 90/150/200 ms de `public/assets/motion/motion.css`. `landing.css` llega a 7 s, `cinematic.css` a 55 s y `referee.css` usa 220/280 ms en paneles. Migrar primero la respuesta a acciones y revisar por separado las escenas ambientales.
- **Cortes adaptativos de origen (px).** `app.css` usa 480, 720, 760, 900 y 1159/1160. `shell.css` repite 900 y 1159/1160 y añade 640. `players.css` usa 559/560, 640, 720, 760, 900 y 980. `home.css` usa 340, 640/641, 900 y 1100. `landing.css` usa 420, 649/650, 799 y 960. `cinematic.css` usa 400, 649/650, 899/900 y 959. Contrastar estos cambios de composición con la matriz D-07 de 360/390/768/1024/1440/1920.

## Primitivas y consumidores

Conteo de aperturas JSX en `apps/web/src/**/*.tsx` en la revisión base. Los enlaces y otras etiquetas con clases CSS suman usos adicionales.

| Exportación en `packages/ui/src/` | Usos y consumidores |
|---|---|
| `index.tsx` · Button (142), Field (52), Alert (103) | Formularios de `pages/Auth.tsx`, `pages/Players.tsx`, `pages/Contact.tsx` y acciones de panel y captura. |
| Card (67), Badge (27), EmptyState (12), Skeleton (34) | Contenido, estados y carga en `pages/Dashboard.tsx`, `pages/Matches.tsx`, `pages/Referee.tsx` y demás módulos. |
| Brand (4), Disclosure (6) | Encabezado, lateral, pie e impresión en `components/Layout.tsx` y `pages/Credentials.tsx`. Disclosure en `pages/{Pricing,Store,PlayerPlus}.tsx`. |
| `premium.tsx` · NeonCard (1), NeonLine (0 directos), useArrival | Métrica de actas por revisar en Dashboard. NeonLine expone un gráfico SVG decorativo, useArrival marca visibilidad con IntersectionObserver en NeonCard y GradientMeter. |
| GradientMeter (6) | Cupos en `pages/{Dashboard,Credentials}.tsx` y `components/{CompetitionSlots,WorkTeam}.tsx`. En `pages/Pricing.tsx` compara capacidad y en `pages/PlayerPlus.tsx` ubica un día. El tratamiento anterior tenía pista gruesa, degradado turquesa y perilla. |
| Clases sin wrapper React | `.sk-table` y `.sk-table-wrap` en `pages/LeaguePortal.tsx` y `pages/Pricing.tsx`, `.sk-score__value` en captura. Los enlaces `.sk-btn` comparten estilos con Button. |

**Emojis como iconos.** `packages/ui/src/index.tsx` ponía ⚽ por defecto en EmptyState. En `apps/web/src/`, `pages/{Sanctions,Referee}.tsx` pasan 🟨 explícitamente. Referee también usa ⚽, 🟨 y 🟥 en avisos, eventos y acciones de plantilla, y 🔒 para captura bloqueada. `components/MatchReportView.tsx` los usa para jugadas y encabezados de tarjetas. `pages/{Tournament,LeaguePortal}.tsx` usan 🏆 para el campeón. Migrar las pantallas a Lucide con texto o etiqueta accesible. La fase 2 permite pasar un nodo y retira el emoji predeterminado de EmptyState.

## Plan de migración

Rutas relativas a `apps/web/src/`, salvo indicación. Mantener los contratos de la sección «Notas técnicas» del brief en cada fase.

| Fase | Archivos y comprobación específica |
|---|---|
| 3 · Estructura | `components/Layout.tsx`, `app.css`, `shell.css`, `apps/web/index.html`. Adoptar navegación clara, cristal, lateral contraíble y diálogos. Coordinar el tema de las rutas públicas con la fase 7. Consumir los enlaces permitidos por `lib/orgAccess.ts`. A 1366 px debe haber un solo enlace visible por destino. |
| 4 · Dashboards por rol | `pages/{Dashboard,Account,Referee,Admin,PlayerPlus}.tsx`, `components/{CompetitionSlots,WorkTeam}.tsx`, `components/work-team.css`, `shell.css`. Migrar `.org-hero`, KPI, accesos y cupos a tarjetas D-07 conservando contadores, encabezados y nombres de enlaces. |
| 5 · Módulos y credencial | `pages/{Players,Matches,MatchReport,Tournament,LeagueBuilder,LeagueBuilderFields,LeagueEditor,Credentials,CheckinReview,Sanctions,AdminPlayerPlus}.tsx`, `components/{CredentialCard,CredentialScanner,OrganizationTeams,MatchReportView,MatchCheckin}.tsx`, `pages/{players,credentials,league-builder,referee,player-plus}.css`. Credencial clara de una cara con logo, foto, nombre, QR real e ID. Llevar equipo y vigencia al contexto exterior. Conservar impresión, roles de tabla y nombres de captura. |
| 6 · Móvil | `components/Layout.tsx`, `pages/Referee.tsx`, `shell.css`, `app.css`, `pages/{referee,players,credentials}.css`. Revisar áreas seguras, barra inferior y paneles. En 360 × 900, verificar diez filas de plantilla entre `.app-header` y `.app-bottom`. Conservar `nav[aria-label="Aplicación"]` y el destino de Equipo. |
| 7 · Sitio, acceso, portal y tienda | `pages/{Home,Landing,Cinematic,Pricing,Store,AdminStore,Auth,Contact,Legal,Onboarding,LeaguePortal}.tsx`, `pages/{home,landing,cinematic,store}.css`, `components/Layout.tsx`, `apps/web/{index.html,public/manifest.webmanifest}`. Alinear HTML inicial, tema, maquetas y shell claro. Conservar planes y descuentos, pestañas, selectores de portada y marca. |
| 8 · Validación | Revisar `docs/design/BRIEF_D07.md`, `docs/DESIGN_SYSTEM.md` y ejecutar la suite existente de `tests/e2e/smoke.mjs`. Validar por rol a los seis anchos, teclado, contraste, preferencias reducidas, QR impreso y redimensionamiento sin desbordes. Registrar hallazgos en `docs/HANDOFF.md`. |

## Resultado Fase 2

| Archivos entregados | Cambio |
|---|---|
| `packages/ui/src/tokens.css` | Base clara, paleta y alias compatibles, escalas, contraste, cristal sólido alternativo y preferencias reducidas. |
| `packages/ui/src/components.css` | Botones, tarjetas, campos, badges, tabla, diálogo, tooltip, skeleton y medidor de 6 px. Cero literales HEX/RGB en la hoja final. |
| `packages/ui/src/index.tsx` | Variantes opcionales, botón ocupado, asociación de ayuda/error y soporte de icono Lucide en vacíos. |
| `packages/ui/src/premium.tsx` | Estado de cupo opcional, texto visible y descripción ARIA, manteniendo el contrato anterior en los seis consumidores. |
| `docs/DESIGN_SYSTEM.md`, `docs/design/AUDITORIA_D07.md`, `docs/HANDOFF.md` | Guía D-07, inventario reproducible y entrega a Claude. |

| Verificación ejecutada en el workspace | Resultado |
|---|---|
| `pnpm typecheck` | Salida 0 en todos los paquetes incluidos, también en los tipos de las pruebas de BD. |
| `cd apps/web && npx vite build` | Salida 0. Vite 8.4.1 transformó 2428 módulos. Aviso de tamaño del JS principal minificado (704.48 kB, 208.47 kB gzip), por encima del umbral de 500 kB. |
| `pnpm test` | Salida 0 en `@silkka/shared` y `@silkka/web`. |
| Renderizado React a HTML | Verificados el rango, el valor real sobre el máximo, los tres estados de cupo e indeterminado, el botón ocupado, el vacío textual y la asociación accesible de error y ayuda. |

**Pendiente de revisión:** validar en navegador a 360 px y escritorio. El entorno rechazó el arranque de Chromium y la escucha del servidor local con `Operation not permitted`. La prueba E2E con Supabase local queda a cargo de Claude, según el brief.

## Resultado Fase 3

| Archivo | Cambio |
|---|---|
| `apps/web/src/components/Layout.tsx` | Lateral con dos categorías, marca, cuenta y salida. El botón controla `#app-side-nav` y guarda la preferencia en `localStorage`. En modo compacto los enlaces conservan su texto en el DOM y muestran una etiqueta al recibir foco o puntero. La barra superior presenta el nombre de la organización o de la ruta y el selector de espacio existente. |
| `apps/web/src/shell.css` | Fondo claro y tres barras con el material de fase 2. Desde 1160 px, el lateral pasa de 252 a 72 px y el contenido acompaña el cambio. Por debajo del corte, la barra inferior reserva el área segura y utiliza objetivos de 48 px de alto. El encabezado cabe en una fila. En Mi cuenta, los documentos legales se muestran junto a los recibos y se evita repetir el mismo grupo en el pie. |
| `apps/web/src/app.css` | Material de diálogos y desplegables, menú público con la primitiva `.sk-dialog`, transición de entrada y foco del enlace para saltar al contenido. |
| `docs/design/AUDITORIA_D07.md`, `docs/HANDOFF.md` | Resultados de implementación y puntos de revisión para Claude. |

El lateral consume los destinos y contadores de `orgLinks`. La selección utiliza `--sk-accent` (#8bfb1b) y `--sk-accent-contrast`. Para el espacio reducido se reutiliza el icono de aplicación disponible en `public/icon.svg`. El selector mantiene su etiqueta visible a 360 px. Cuando comparte esa fila, el acceso a Cuenta sigue en la barra inferior. Los materiales reutilizan los respaldos sólidos y las duraciones reducidas de los tokens de fase 2.

| Verificación en este checkout | Resultado |
|---|---|
| `pnpm typecheck` | Salida 0, incluidos la app web y los tipos de las pruebas de BD. |
| `pnpm test` | Salida 0 en `@silkka/shared` y `@silkka/web`. |
| `cd apps/web && npx vite build --outDir dist-codex` | Salida 0. Vite 8.4.1 transformó 2428 módulos y emitió el aviso de tamaño de chunk superior a 500 kB. |
| Renderizado estático de React con membresías ficticias | Verificados ambos estados del lateral, `Credenciales`, `Registros por revisar (1)`, `Partidos (2 por aprobar)`, el activo, el selector multirrol, el globo de Actas y la composición móvil por rol. |

**Pendiente de Claude.** Revisar en navegador el foco, los tooltips, la persistencia tras recargar, el cambio de ancho y la captura arbitral con diez filas completas a 360 × 900. Chromium abortó al iniciar con `shutdown: Operation not permitted` y el entorno denegó la escucha local con `EPERM`. La E2E de esta fase queda pendiente. Para la fase 5 se identificó por lectura un caso previo en Mi credencial. Si hay historial y el jugador carece de Plus, aparece un enlace público «Player Plus» dentro de Mi historial y otro «Player Plus» en la navegación de la app. Tienen destinos distintos. El ajuste de la pantalla requiere conciliar esos dos nombres con el contrato de accesibilidad.

## Resultado Fase 4 (Claude)

| Archivo | Cambio |
|---|---|
| `components/Layout.tsx`, `shell.css` | Espacio entre logo y botón de contraer. "Organizaciones" usa `is-parent` (marca lateral) cuando un enlace de la organización está activo; solo `aria-current` lleva fondo verde. CTA "Armar liga" en verde suave. |
| `pages/Dashboard.tsx`, `shell.css` | `.org-hero` claro con `.org-bento`: KPI con ícono y medidor con `status`; `.org-feature` para resultados por aprobar. Sin `.org-actions--dark`. Mis organizaciones con `.choice-tile`. |
| `pages/Referee.tsx`, `shell.css` | `.ref-summary` y `.date-strip` (botones con `aria-pressed`). Escudos claros. Mismos `a.card-link`, etiquetas "Capturar:/Ver resumen:" y estados. |
| `pages/{Account,Admin}.tsx` | Tarjetas de elección e indicadores con íconos Lucide. |
| `components/{CompetitionSlots,WorkTeam}.tsx`, `pages/Credentials.tsx` | Medidores con `meterStatusFor` (≥ 80 % próximo, ≥ 100 % límite). |
| `components/EventIcon.tsx`, `MatchReportView.tsx`, `Referee.tsx`, `Sanctions.tsx`, `Tournament.tsx`, `LeaguePortal.tsx`, `app.css` | Íconos de jugada, trofeo y estados vacíos sin emojis. |
| `packages/ui/src/{premium,index}.tsx` | `meterStatusFor(value, max)`. |
| `tests/e2e/smoke.mjs` | El aviso de deshacer ya no lleva emoji: se espera `/^Gol de .* · 5'$/`. |

## Resultado: panel según la imagen de referencia (Claude)

| Archivo | Cambio |
|---|---|
| `components/OrgOverview.tsx` (nuevo) | `useOrgOverview` (equipos, próximos partidos, conteo de partidos, jugadores recientes, avance del torneo en curso, credenciales activas y la última activada; solo lectura con RLS), `StatPills`, `LeagueOverviewCard` con trofeo SVG, `TeamsCard` con `TeamCrest` (color + iniciales), `UpcomingCard`, `PlayersCard`, `TasksCard`, `QuickActions`, `CredentialPreview`. |
| `pages/Dashboard.tsx` | Bienvenida, indicadores, bento y panel derecho. Las tarjetas de uso del plan pasan a insignias de % con tono y texto; el detalle sigue en "Torneos de tu plan". `#equipos-organizacion` envuelve la lista de equipos. |
| `components/Layout.tsx`, `shell.css` | Logo de 20 px, botón de contraer en el pie, tarjeta "Armar liga". Contenedores (`@container`) para que filas de partidos y escudos quepan en columnas angostas. |
| `packages/ui/src/index.tsx` | `BrandMark`: marca sin enlace para documentos. |

Nombres nuevos sin choque con la E2E: "Ver equipos", "Ver calendario", "Ver plantillas", "Ir a credenciales", "Agregar jugador", "Registrar equipo", "Revisar actas", "Emitir credencial" y tareas con `aria-label` "<tarea>: N pendientes". Acciones rápidas ocultas por debajo de 1160 px (allí siguen los accesos del celular).
