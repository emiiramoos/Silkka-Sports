# HANDOFF — Estado del proyecto

**Última actualización:** 2026-12-31 · **Por:** Claude · **Revisión pendiente:** ChatGPT (3900, 4000, 4100, 4200, 4300, 4400; 4500–5600 revisadas en REVISION-5600; 5700, 5800, 6000 y 6400 revisadas en REVISION-6400; 6500 y 6600 en REVISION-6600; 6700–7200 en REVISION-7200 y 7400 en REVISION-7400; 7600 en REVISION-7600; falta revisar 7300, 7500 y las correcciones de 7600; 5900 revisada en REVISION-5900 y 6100 en REVISION-6100)

## L11 · App de iPhone (2026-12-31, Claude; pedido del propietario)

- **Guía completa para subirla:** `docs/APP_STORE.md` (cuenta, secretos, ficha, privacidad, notas de revisión). Capturas en `docs/tienda/app-store/`, con datos ficticios.
- **Proyecto:** `ios/`, Swift sin librerías. Muestra `https://silkkasports.com` y agrega avisos locales de partido, widget, accesos directos, brillo en la credencial, impresión y descargas. Se genera con `xcodegen`; el flujo `.github/workflows/ios.yml` la compila y la prueba en un simulador.
- **Puente:** `apps/web/src/lib/native.ts` ↔ `WebViewController.swift`. Solo contesta al marco principal de `silkkasports.com`. Al cerrar sesión se borran partidos, avisos y widget del teléfono.
- **Los avisos se programan en el teléfono** cuando el árbitro abre «Mis partidos»: si le cambian un partido, se corrige la próxima vez que entre.
- **Hay otra versión** de esta misma app en la rama `claude/ios-app-store`, hecha en paralelo por otra sesión. No se tocó ni se mezcló; de ahí se tomó la idea de la vibración. No tiene avisos, widget ni brillo. **Falta que el propietario decida cuál queda**: usan los mismos archivos.
- **Riesgo:** Apple puede rechazarla por la regla 4.2 (web empaquetada). Las funciones propias lo reducen, no lo quitan.
- **Falta:** cuenta de Apple de la empresa (99 USD al año, la decide y paga el propietario; usa el mismo D-U-N-S), los cuatro secretos en GitHub, probar la subida y un iPhone real, cuentas ficticias para la revisión y `apple-app-site-association` con el Team ID.

## L10 · Paquete de Google Play (2026-12-30, Claude; pedido del propietario)

- **Guía completa para subirla:** `docs/GOOGLE_PLAY.md` (cuenta, ficha, formularios, llave). Imágenes en `docs/tienda/google-play/`, con datos ficticios.
- **Proyecto:** `android/`, Trusted Web Activity de `https://silkkasports.com`, identificador `com.silkkasports.app`. El flujo `.github/workflows/android.yml` la arma **sin firmar** y la abre en un emulador; no publica nada.
- **Llave de subida:** entregada en privado al propietario. No está en el repositorio, que es público. `apps/web/public/.well-known/assetlinks.json` lleva su huella; tras la primera subida hay que **agregar la huella de la firma de Google** y publicar la web.
- **Dentro de la app no se vende:** `inStoreApp()` (`lib/install.ts`) vale para Google Play (`?origen=play`) y para la app de iPhone; cierra compras (`useBillingInfo`, `payOrRun`) y quita Precios. Es por política de las tiendas, no una barrera de seguridad.
- **`/eliminar-cuenta`** (`pages/DeleteAccount.tsx`) es pública y envía un mensaje de privacidad desde la sesión. El borrado lo atiende una persona; no hay borrado automático.
- **Falta:** cuenta de Google Play a nombre de la empresa (decidido por el propietario; él la abre y paga 25 USD, antes necesita el número D-U-N-S), huella de Google, cuentas ficticias para la revisión en el definitivo y prueba en un teléfono real.

## L9 · App instalable (2026-12-30, Claude; pedido del propietario)

- **Qué es:** la misma web instalada desde el navegador (PWA). No hay apps en Google Play ni en App Store todavía.
- `public/manifest.webmanifest` abre en `/inicio`. Iconos PNG en `public/icons/`, hechos con `icon.svg`. Página pública `/instalar` (`pages/Install.tsx`), aviso en el celular (`components/InstallNotice.tsx`) y fila en Mi cuenta. `lib/install.ts` detecta el celular y si se abrió desde el icono (`openedAsApp`).
- **Sin señal:** `sw.js` guarda también lo que se bajó antes de activarse, así que basta una visita. `/inicio` y `/arbitro` muestran los partidos guardados (`OfflineMatches.tsx`). `session.tsx` abre con la sesión guardada en el teléfono aunque haya vencido y completa los permisos al volver la señal; el servidor sigue validando cada petición.
- **En iPhone** la app instalada no comparte la sesión con Safari: hay que entrar una vez desde el icono.
- **Falta probar en un Android y un iPhone reales** (aquí solo se emulan).
- **Tiendas, para después y solo con autorización de gasto:** Google Play 25 USD una vez (cuenta personal nueva: 12 personas probando 14 días) y Apple 99 USD al año. Apple rechaza una web envuelta sin funciones propias.

## L8 · Definitivo publicado (escondido) y links de prueba gratis (2026-12-29, Claude con el propietario)

- El sitio definitivo está en `https://silkkasports.com`, escondido de los buscadores. Tiene correos por Resend, anti-bots, registro abierto, compras cerradas y los 11 videos.
- ✅ **2026-12-30: `silkkasports.com.mx` recuperado.** Lo habían suspendido por no verificar el correo del titular; el propietario lo activó en Squarespace. A las 18:35 UTC, 8 de 8 consultas de DNS responden bien en MX, NS, DMARC y los registros de Resend. Falta confirmar en Resend que siga «Verified» y probar un link real.
- **Superadmin del definitivo:** `admin@silkkasports.com.mx`, confirmado y agregado el 2026-12-30. `revisar.mjs`: 25 de 25. Falta probar un link real de principio a fin.
- ✅ **Dominio web `https://silkkasports.com` (2026-12-30).** Zona gratis en Cloudflare, asignado al Worker `silkka-sports` junto con `www` (que manda a la dirección principal). `SITE_URL` del definitivo ya es `https://silkkasports.com`: los correos y sus enlaces usan esa dirección. `revisar.mjs`: 25 de 25. Sigue escondido: `--abrir` necesita visto bueno. Antes de abrirlo, confirmar que las políticas de bots de Cloudflare no bloqueen buscadores. La dirección `workers.dev` sigue respondiendo. El HTML lleva `no-transform` para que Cloudflare no inyecte su medidor de visitas: no quitarlo sin cambiar antes el aviso de privacidad.
- `SITE_URL` apunta por ahora a esa dirección para que los correos lleven a un sitio que ya abre. Al conectar `silkkasports.com` hay que volver a correr `instalar.mjs` con el dominio.
- **Links de prueba** (migración 7600, pedido del propietario): Superadmin → Clientes → «Link de prueba gratis». Lo normal es un torneo de una categoría, 200 credenciales y 30 días desde que la liga se activa.
- Cada link es único (256 bits al azar; la base solo guarda su huella) y sirve **una sola vez**. Lo gasta la primera cuenta con correo confirmado que lo usa. Vence en 15 días, se puede cancelar y cada cuenta usa una sola prueba.
- La liga ve cuántos días le quedan. Al terminar pasa a solo lectura, sin días de gracia (`subscriptions.free_until`, revisado en `app.org_is_writable`).
- En la ficha del cliente: «Alargar prueba» y «Ya pagó: dejar activa». Piden el código por correo y quedan en la bitácora.
- La invitación por correo sigue igual, para ligas que ya pagaron: no vence.
- **Falta:** cuenta superadmin en el definitivo (sin ella no se pueden crear links), dominio y revisión de una persona abogada antes de cargar jugadores reales.

## L7 · Base del sitio definitivo instalada (2026-12-29, Claude con el propietario)

- Organización **Silkka Sports** (Supabase Pro, 25 dólares al mes con un solo proyecto) y proyecto `mtevxzmpzwpgxlvobjcj` (us-east-2). El de pruebas sigue en NEXUZ Studios, gratis.
- El propietario guardó una llave de Supabase nueva para esas dos organizaciones. Vence a los 90 días (fines de marzo de 2027). La anterior, «SILKKA», ya no se usa y se puede borrar.
- 76 migraciones, reglas de acceso, correos en español, compras cerradas y Player Plus apagado. Sin datos de demostración. El registro sigue cerrado.
- En el definitivo se rechazan contraseñas filtradas (`password_hibp_enabled`) y el sistema vigila 8 GB. `instalar.mjs --correos` conecta los correos de acceso con la llave de Vault.
- **Falta:** llave de correos, publicar la web escondida, anti-bots, videos, dominio y superadmin (`docs/DEPLOYMENT.md`, pasos 4 a 9).

## D-23 · Pantalla de carga, gol sin pausa y lista de seguridad (2026-12-23, Claude)

- El propietario aprobó el diseño del sitio. Pidió quitar «Pausar animaciones», un gol sin tiempo muerto, el video del inicio más nítido u oscuro y una pantalla de carga de 2 a 3 segundos.
- **Pantalla de carga** en `apps/web/src/lib/splash.ts` (el marcado sigue en `index.html`). `MIN` 2 s y `MAX` 5 s. Sale al abrir la página y la primera vez que se entra al panel de cada organización. `useCovered()` avisa a los videos cuándo empezar. El router va con `useTransitions={false}` para que el logo aparezca mientras llega una página.
- **Gol.** `golazo.mp4` dura 4 s y se repite. `Match.tsx` sigue al tiempo del video (`GOAL_AT`, `STEPS`).
- **CI en verde.** Llevaba más de 100 corridas sin pasar: dos pruebas dejaban administradores en la liga de demostración y el E2E no tenía `.env.local` ni base limpia. Hay que mirar GitHub Actions después de cada push.
- **Seguridad.** La lista del propietario está punto por punto en `docs/SECURITY.md`. Las reglas de acceso de los dos sitios viven en `ACCESO` (`scripts/hosted/entorno.mjs`) y las aplica `deploy-db.mjs`. Migración 7500: comunicados sin el identificador del autor.
- **Falta del propietario:** encender las alertas de Dependabot en GitHub (Settings → Advanced Security).

## SEC-7400 · Cierre de la revisión de GPT al lanzamiento (2026-12-22, GPT revisó, Claude corrigió)

- Reporte: `docs/pedidos/REVISION-7200.md` (50 hallazgos). Migración `20261231007400_review_7200.sql`, scripts de respaldo e instalación, y pantallas de superadmin.
- **Cambios de contrato:** `admin_grant_courtesy` exige `p_request` (uuid por intento) y `admin_resolve_refund` con `settle` exige `p_outside_seen` (lo devuelto por fuera que se veía en pantalla).
- `app.clean_error` solo deja pasar formas conocidas de error. No conserva texto libre.
- **Pendientes a propósito:**
  - #6: los contratos prometen 30 días de aviso, pero una versión legal nueva bloquea el uso de inmediato. Hacerlo antes del primer cambio legal con clientes reales.
  - #20 y #22: redacción para el abogado (ver `docs/LEGAL.md`).
  - #45: guardar moneda e importe observados, antes de cobrar de verdad.
  - #15, #19, #34, #36, #46, #47 y #50: riesgo bajo. #3, #5 y #33: resueltos en parte.
- **Segunda revisión de GPT** (`REVISION-7400.md`, 24 hallazgos). La tabla de cierre está al final del reporte. Quedan avisos de fallas más finos (S-10) y devoluciones por abono (S-11).
- La restauración fallaba en una base recién instalada, porque las migraciones dejan filas en la bitácora y en los ajustes. Corregido y probado.

## D-21 · Tienda y Player Plus con sesión (2026-12-22, Claude)

- `/tienda` y `/player-plus` son siempre la página pública. La versión de la app vive en `?app=1`, y así enlazan el panel y la cuenta.
- El inicio tiene una sección de Player Plus. «Próximamente» sale de Beneficios, igual que en su página.
- Al propietario le gustó el diseño. Falta que confirme si ya se conecta el dominio.

## D-20 · Sitio público según las respuestas del propietario (2026-12-22, Claude; GPT sin cupo)

- El propietario contestó página por página. Se diseña primero y el dominio se conecta después.
- **Inicio.** `Match.tsx` es la escena del gol: el clip `golazo.mp4`, «GOL» y, debajo, la tarjeta y la tabla reales del panel. El segundo en que entra el balón es `GOAL_AT`. `PanelTour` enseña capturas del panel. Se quitaron la lista secundaria de funciones, los roles, los 4 pasos y los planes.
- **Pantallas reales.** `tools/sitio/capturas.mjs` las regenera en `public/media/panel/` con la liga ficticia. Hay que correrlo cuando cambie el diseño del panel. Modifica la BD local: después, `npx supabase db reset`.
- **Ligas y Tienda cerradas al público.** Un interruptor por cada una en `apps/web/src/lib/site-sections.ts`. `/ligas` manda al inicio. El portal `/l/<org>/<liga>` sigue abierto con su enlace directo porque los organizadores lo comparten.
- **Player Plus «Próximamente»** (migración 7300). Se controla en Superadmin → Beneficios y tienda. La base también rechaza activarlo. El seed local lo deja abierto para las pruebas.
- **Pantalla de carga** con el logo: `index.html` + `lib/splash.ts` (se quita sola a los 3 s como máximo; si el archivo principal no llega, recarga una vez y luego ofrece hacerlo a mano) y `BrandLoader` entre pantallas.
- **Entrar** va centrado sobre el video. El propietario hará un loop en Higgsfield: `docs/pedidos/D-20-PASILLO-HIGGSFIELD.md`.
- **Tutoriales** regrabados con el panel actual: `tools/tutoriales/{capturar,render}.mjs` y `estudio.*`. Se retiraron la mascota y el prototipo v2. Al reemplazar un video se sube el `?v=` de `Tutorials.tsx`.
- **Corregido en el panel:** un indicador quedaba solo en otra fila y los roles de Equipo de trabajo no se leían.
- **Hallazgo:** la pantalla propia del entrenador está casi vacía («próximamente»). Por eso Cómo funciona enseña el calendario público en ese rol.
- **Falta:** video del inicio y del pasillo (propietario), revisión de GPT, y decidir si el menú se acorta (M1) y si el botón de pausa va más discreto (M3).

## L1–L5 · Preparación del lanzamiento, etapa 1 (2026-12-22, Claude; GPT sin cupo)

- El propietario autorizó la parte de Claude. **No** autorizó gastos, crear el proyecto definitivo, abrirlo a clientes ni cobrar de verdad.
- **L1 · Ligas invitadas** (migración 6900). `billing.mode = invite`: compras en línea cerradas y licencias sin costo que da el superadmin. El sitio de pruebas sigue en su modo.
- **L2 · Sitio definitivo.** `scripts/hosted/entorno.mjs`, `instalar.mjs` y `revisar.mjs`. Pasos en `docs/DEPLOYMENT.md`. Ensayado en local con una base sin datos de demostración; no se ha corrido contra un proyecto real.
- **L3 · Legales** (migración 7000). Pagos, los dos contratos y el aviso de privacidad ya no dicen «simulado» y nombran a Resend y Stripe. Quien ya aceptó vuelve a aceptar. Falta revisión de abogado.
- **Dominio.** Sigue `silkkasports.com` en la web, y el propietario confirmó el 2026-12-22 que el dominio es suyo. El correo sigue en `silkkasports.com.mx`. Falta conectarlo a Cloudflare (`docs/DEPLOYMENT.md`, paso 6). **Orden que pidió el propietario (2026-12-22): primero aprueba el diseño de la página y después se conecta el dominio.**
- **L4 · Respaldos** en `scripts/respaldo/`, con restauración probada.
- **L5 · Avisos** (migración 7100) y portal público más rápido (7200).
- `useAsync` ya no enseña errores técnicos del navegador; `pages/Crash.tsx` cubre una pantalla que falla.
- **Falta:** revisión de GPT a 6700, 6800, 6900, 7000, 7100, 7200 y los scripts (pedido `docs/pedidos/SEC-7200.md`).

## T-36 y T-37 · Bot de ayuda y editor de reglas (2026-12-22, Claude BD + GPT pantallas y motor)

- Pedidos a GPT: `docs/pedidos/T-37-REGLAS.md`, `T-36-BOT.md` y `T-36-BOT-2.md`.
- **Reglas.** Migración `20261231006800_rulebook.sql`. Valores base en `app.rulebook_defaults(modalidad)` y su espejo `packages/shared/src/rulebook.ts`. Si se cambia uno, se cambia el otro.
- La clave `rulebook` de `leagues.settings` y `competitions.rules` solo cambia con `save_rulebook`, que guarda lo que difiere de la base. Orden: base, liga, torneo.
- `matches.rulebook` es la copia con la que se jugó. La escribe un disparador al iniciar el partido. Cambiar la regla después no altera ese partido.
- Fútbol 11 parte de las Reglas de Juego de la IFAB, en resumen propio. Fútbol 7 y rápido son sugerencias de Silkka, porque la FIFA no publica reglas para esas modalidades. Fuentes en el pedido T-37.
- **Bot.** `apps/web/src/help/`: `guides.ts` y `rules.ts` tienen las respuestas, `language.ts` los sinónimos y `faq.ts` la búsqueda. No usa IA ni envía la pregunta. Para un tema nuevo se agrega una guía y su pregunta en `faq.test.ts`.
- Con dudas ofrece hasta tres temas («Quizá te sirva»). Si no sabe, lo dice y manda a Contacto. Una IA que entienda cualquier frase requiere solicitud de gasto.
- Falta: revisión de GPT a la migración 6800 (y 6700).

## SEC-6700 · Cierre de la revisión de GPT a 6500 y 6600 (2026-12-22, Claude BD + GPT pantallas)

- Reporte y tabla de cierre: `docs/pedidos/REVISION-6600.md` (27 hallazgos). Migración `20261231006700_review_6600.sql`.
- `admin_resolve_refund` recibe `p_outside` (centavos devueltos por fuera, solo con `settle`) y consulta a Stripe antes de registrar. `payment_orders.outside_cents` es el acumulado.
- `admin_void_payment_order` puede devolver `void_charged`: anulada sin entregar, con un cobro que hay que reembolsar.
- `finish_signup` toma `checkout-target:finish_signup:<organización>` antes que las filas.
- **Antes del modo real:** guardar moneda e importe observados (fila 7). También pendientes: candados P3, P4 y fila 12, y la versión del QR sin señal (Q3).

## SEC-6400b · Cierre de la revisión de GPT a 5700, 5800, 6000 y 6400 (2026-12-22, Claude)

- Reporte y tabla de cierre: `docs/pedidos/REVISION-6400.md` (19 hallazgos). Migraciones `20261231006500_review_6400_isolation.sql` y `20261231006600_review_6400_payments.sql`.
- `a_outsider` corre antes que los demás disparadores `BEFORE INSERT` (el orden es alfabético). Una tabla nueva de cliente con disparadores de validación debe llevarlo.
- `admin_void_payment_order` puede devolver `review`: Stripe no aclaró si se cobró y la orden no se anuló.
- `app.refund_due(orden)` es la única fuente de cuánto falta por devolver. Negativo significa que se devolvió de más.
- Candado `checkout-org:<organización>`: compartido en `create_checkout`, exclusivo al retirar una licencia inicial.
- Pendientes entonces: #14 (versión del QR en registros sin señal), #17 (ciclos de bloqueo) y la elegibilidad del árbitro en escritura directa (#15).

## D-19 · Rediseño del sitio público «Noche de partido» (2026-12-22, GPT páginas + Claude 3D y revisión)

- Pedido, reparto, medios y prompt de Higgsfield: `docs/pedidos/D-19-SITIO.md`. Escenas 3D reproducibles: `tools/sitio3d/`.
- Componentes nuevos en `apps/web/src/components/site/`: `StageHeader`/`StageVideo` (portada con video y póster), `Ball`, `LedBoard`, `MatchStory`, `PitchSteps`, `MatchObject`, `DirectoryView`.
- `StageVideo` elige el video vertical en celular, no descarga video con «menos movimiento» o ahorro de datos y se queda con el póster si el archivo falla.
- El directorio de ligas ahora lee ligas públicas activas con sus categorías (`public_category_results`), sin cambios en la BD.
- Los nueve videos del sitio son finales. Pasos de publicación y de reemplazo: `docs/pedidos/D-19-SITIO.md` §Estado.
- Acceso, recuperación, invitación, 404, legales y portal de liga ya usan el diseño nuevo (`AccessStage`, `NotFound`).
- Video del inicio «Los ojos» instalado (Happy Wan, 26 s): `docs/pedidos/D-22-OJOS-HIGGSFIELD.md`. Al reemplazar un video hay que subirlo con `upload-media.mjs sitio` y aumentar `VIDEO_VERSION` en `Stage.tsx`.

## SEC-6400 · Cierre de la revisión de GPT a 6200 y 6300 (2026-12-21, Claude)

- Reporte y tabla de cierre: `docs/pedidos/REVISION-6300.md` (20 hallazgos: 6 altos, 12 medios, 2 bajos). Migración `20261231006400_payments_review_6300.sql`. Reemplaza lo que diga distinto la sección T-11c.
- `admin_resolve_refund` acepta `remove`, `keep` y `settle`. Con `remove` consulta a Stripe antes y puede devolver `changed` (no retiró nada).
- Una licencia conoce su orden (`category_licenses.order_id`). Orden de candados al retirar: torneo, categoría, suscripción, alta, `credit:`, licencias. Respetarlo en funciones nuevas.
- `app.stripe_request` distingue `stripe_unavailable` (general) de `stripe_error` (de esa petición) y limita a 7 s el total por petición de la API.
- `app.payment_runs` guarda si la última vuelta logró hablar con Stripe.
- Pendiente: alerta por avisos rechazados, resolver pagos sin orden desde Pagos, botón flotante a 390 px.

## T-11c · Pendientes de pagos antes de cobros reales (2026-12-21, Claude)

- Migración `20261231006300_payments_ready.sql`. Todo sigue en modo de prueba y sin costo.
- **Reembolsos:** `public.stripe_webhook` atiende `charge.refunded` y `refund.created|updated|failed`. El aviso solo pone la orden en la fila (`next_check_at = now()`); el importe lo consulta `app.sync_refund` fuera del webhook.
- **Reembolso de algo ya entregado:** la orden sigue `applied` y guarda `refund_status`/`refunded_cents`. No se retira nada en automático.
  - En Pagos sale «Retirar lo comprado» o «Dejar como está» (`admin_resolve_refund`, con motivo y código por correo).
  - Solo se puede retirar con reembolso total y sin uso (`app.delivery_block` da la razón): credenciales sin asignar, torneo extra sin usar, categorías sin equipos ni partidos y pases sin canjear.
  - Retirar la licencia inicial regresa la organización a «sin pagar» (`incomplete`), y su dueño puede volver a comprar. No se puede si tiene otras categorías activas.
  - Coincide con «Pagos, reembolsos y cancelaciones» §3 (una credencial utilizada no genera por sí sola devolución). Es una regla de operación; falta que la vea el abogado.
- **Revisión automática:** `pg_cron`, trabajo `silkka-pagos` cada 2 min → `app.reconcile_payments()`. Revisa hasta 10 órdenes por vuelta y confirma una por una.
  - `app.payment_next_check` decide cuándo toca cada orden (10 min, 25 min, 1 h, 3 h, 6 h, diario; con tope).
  - Si Stripe no responde, se detiene y no gasta el intento. No aplica compras: eso sigue siendo del comprador.
  - `silkka-limpieza` borra a diario el historial de ejecuciones (7 días) y los avisos viejos (180 días).
  - Pagos muestra la última revisión y avisa si se detiene (`admin_payment_monitor`).
- **Webhook:** la BD solo atiende al Worker, que manda `x-silkka-worker` (Vault `stripe_worker_token` = secreto `STRIPE_WORKER_TOKEN` del Worker). Es obligatorio con `security_enforced`. El Worker limita a 300 avisos por minuto por dirección.
  - `scripts/hosted/stripe-setup.mjs` genera la contraseña, la copia al Worker sin mostrarla y pone en Stripe la lista de avisos. Correrlo después de publicar la BD y el Worker, y otra vez al crear otro entorno.
- **Cuentas borradas:** `payment_orders.user_id` pasa a nulo. Pagos dice «cuenta eliminada» y un colega no puede volver a pagar lo mismo hasta que se resuelva.
- Fuera de alcance: contracargos (`charge.dispute.*`), correo al comprador cuando su pago queda por aplicar o se retira, búsqueda por referencia.

## SEC-6200 · Cierre de la revisión de GPT al webhook y a Pagos (2026-12-21, Claude)

- Pedido `docs/pedidos/SEC-6100.md`; reporte `docs/pedidos/REVISION-6100.md` (14 hallazgos: 0 críticos, 3 altos, 8 medios, 3 bajos), con la tabla de cierre al final. Migración `20261231006200_stripe_review_6100.sql`.
- Cambios que importan para operar:
  - `create_checkout` puede responder `paid` (hay un pago sin aplicar para lo mismo): la web abre `/pago/listo`.
  - `admin_void_payment_order(orden, motivo, estado_visto)` devuelve `void` o `paid`. `admin_check_payment_order` devuelve `{status, refund}`.
  - Para reembolsar: anular en Silkka, devolver en el panel de Stripe (la referencia `pi_…` sale en la tarjeta) y tocar «Revisar con Stripe».
  - El webhook responde 503 ante cualquier falla que no sea de firma o evento, para que Stripe reintente. El código está en `scripts/hosted/stripe-webhook.mjs`.
- Lo que faltaba antes de cobros reales se cerró en la migración 6300 (T-11c).

## T-11b · Webhook de Stripe, pagos por aplicar y pagos del superadmin (2026-12-21, Claude)

- Migración `20261231006100_stripe_webhook.sql`. Flujo: Stripe → Worker `POST /api/stripe/webhook` → `public.stripe_webhook(payload, firma)`.
  - La BD verifica el HMAC con el secreto `stripe_webhook_secret` del Vault, acepta 5 min de diferencia y solo eventos `livemode=false`.
  - Cada evento se guarda una vez en `app.stripe_events`.
- El webhook solo marca la orden `paid` (`paid_via = webhook`). La compra se aplica cuando el comprador vuelve: el aviso «pago por aplicar» (`my_paid_orders`) lo lleva a `/pago/listo`, así que la compra corre con sus propios permisos.
- Superadmin → **Pagos** (`/admin/pagos`):
  - Filtros por estado.
  - «Revisar con Stripe» (`admin_check_payment_order`).
  - «Anular» (`admin_void_payment_order`), con código por correo y motivo. Anular no reembolsa; el reembolso se hace en el panel de Stripe.
- En el sitio de pruebas:
  - Claude registró el endpoint `we_1UpBEBQcMTK8bpEu7c5Xr1s7` en el sandbox del propietario con su llave de prueba, desde la BD. El secreto pasó directo de la respuesta de Stripe al Vault sin mostrarse.
  - Prueba real a través del Worker: un evento firmado se aceptó (200, `ignored`) y una firma falsa se rechazó (400).
- Las pantallas las hizo Claude porque GPT no tenía uso disponible. GPT las revisó después (REVISION-6100).

## T-11 · Stripe en modo de prueba (2026-12-21, Claude BD + GPT pantallas)

- Contrato en `docs/pedidos/T-11-STRIPE.md`. La migración `20261231005900_stripe_test.sql` (Claude) agrega:
  - `billing.mode`: `simulated` o `stripe_test`. «live» no existe todavía.
  - Llave de Vault `stripe_secret_key`, aceptada solo si empieza con `sk_test_`/`rk_test_`.
  - Tabla `payment_orders` y las RPC `billing_info`, `create_checkout` y `apply_paid_order`.
- Las 5 compras se cobran con `app.charge`. En modo Stripe solo pasan con una orden pagada y aplicada por `apply_paid_order`.
- Sin webhook en v1: al regresar de Stripe, la BD consulta la sesión directo a Stripe. Siguiente etapa: webhook en el Worker y una vista en el superadmin de las órdenes pagadas sin aplicar.
- Claude revisó las pantallas de GPT y corrigió dos cosas:
  - Los botones decían «simulado» también en modo Stripe.
  - `role="status"` en los `h1` de `PaymentReturn` les quitaba el rol de encabezado.
- Pendiente para GPT: la página de regreso usa el diseño del sitio público y no el de la app.
- **Activado en el sitio de pruebas (2026-12-21):** el propietario guardó `stripe_secret_key` (sandbox, `sk_test_`) en el Vault. Claude comprobó, sin leer la llave, que es de prueba y sin espacios, y que Stripe la acepta (GET de sesiones devuelve `list`). Después cambió `billing.mode` a `stripe_test`. Para volver a simulado: `update public.platform_settings set value = '"simulated"' where key = 'billing.mode'`.
- Revisión cruzada de GPT: `docs/pedidos/REVISION-5900.md`, con 11 hallazgos (0 críticos, 3 altos, 6 medios, 2 bajos). Claude cerró 9 en la migración 6000 y en la web. #1 (recuperar pagos sin regreso) y #4 (reembolsos) pasan a la etapa del webhook. La tabla de cierre está al final del reporte.

### Notas de GPT (pantallas)

- Las cinco compras de `docs/pedidos/T-11-STRIPE.md` usan `payOrRun`. Se agregaron los tipos de las tres RPC a mano, los avisos y las rutas protegidas de regreso. El alta inicial retoma `signup_progress` con la organización de la orden. El alta terminada abre su panel.
- Pasaron `pnpm typecheck`, `pnpm test` (101 compartidas y 62 web) y las compilaciones web normal y de vista previa. Las 14 pruebas nuevas usan datos ficticios. No se hicieron cobros.
- Pendiente de revisión de Claude con la migración 5900. Comprobar el ciclo completo de Checkout en modo de prueba, el humo y la vista a 360 px y escritorio. Chromium no arrancó por permisos del entorno y Docker denegó el acceso. Sin commit. El entorno impidió crear la rama de Codex. Más detalles en «Notas de GPT» del pedido.

## SEC-5600 · Revisión de seguridad de GPT y arreglos (2026-12-21)

- Pedido `docs/pedidos/SEC-5600.md`; reporte de GPT `docs/pedidos/REVISION-5600.md` (13 hallazgos: 2 altos, 7 medios, 4 bajos) con la tabla de cierre al final.
- Claude: migración `20261231005700_review_5600_hardening.sql` (#1, 2, 5, 6, 7, 8, 10–13 y `site_url`). GPT: `20261231005800_review_5600_triggers_store.sql` (#3, 4, 9; pedido `docs/pedidos/SEC-5800.md`).
- Cambios que importan para operar:
  - La doble verificación vale solo en la sesión que pidió y confirmó el código (`app.admin_step_up.code_session` / `verified_session`).
  - Vault `security_enforced` = `true` en el sitio publicado: si falta la llave de Resend nadie puede cambiar precios, y si falta la de Turnstile el contacto se rechaza. **No** ponerlo en local.
  - Cupo de correos en `app.email_log` (`app.email_reserve`): 50/día entre respuestas y avisos, 5/día por destinatario; los códigos no cuentan para ese cupo.
  - La tienda guarda con `admin_save_store_product` y `admin_save_benefit_program`.
- Sitio de pruebas (2026-12-21): 5700 y 5800 aplicadas, Vault `security_enforced`=true (correo, captcha y `site_url` verificados), web publicada (79 archivos). No se probó el inicio de sesión del superadmin desde aquí porque pide captcha.
- Quedan abiertos (aceptados por ahora): #6 idempotencia si Resend acepta y la transacción falla; #7 límite antes de la BD.

## D-18 · Correos con diseño de Silkka (2026-12-21, GPT diseña; Claude revisa)

- Pedido en `docs/pedidos/D-18-CORREOS.md` (con «Notas de GPT»). GPT rediseñó las 5 plantillas de Supabase Auth (`supabase/templates/*.html`): franja oscura con el logo PNG, línea verde volt, cancha dibujada con bordes de tabla, botón volt grande, enlace para copiar y pie con el ícono. Además hizo 3 maquetas del sistema en `supabase/templates/system/` (`step_up_code`, `contact_reply`, `notice`, con marcadores `%%…%%`) y `supabase/templates/preview.html` (vista local de las 8).
- Logos para correo en PNG (Gmail no muestra SVG): `apps/web/public/brand/email/` (lockup blanco, ícono blanco, ícono en cuadro). Las plantillas de Auth los cargan desde `{{ .SiteURL }}/brand/email/`.
- Revisión de Claude: quité el recuadro con `{{ .Token }}` de `confirmation`, `recovery` y `magic_link`, porque la web no tiene dónde escribir ese código y confundía. Las copias dentro de `preview.html` todavía lo muestran.
- Sitio de pruebas (2026-12-21): web publicada (79 archivos, logos en `/brand/email/` → 200). Plantillas de Auth aplicadas: ahora sí entraron porque ya hay SMTP propio; antes daba HTTP 400.
- ✅ D-18b, migración `20261231005600_email_html.sql`, generada con `scripts/build-email-migration.py` desde `supabase/templates/system/`:
  - `app.send_email` acepta `p_html` opcional; Resend recibe html y text.
  - `app.html_text` escapa `& < > " ' %` y convierte los saltos de línea en `<br>`. `app.email_template(kind, vars)` llena las 3 maquetas.
  - El código de verificación, las respuestas del buzón y los avisos salen ya con el diseño.
  - Sitio de pruebas: migración 5600 aplicada; un correo de prueba con HTML a `delivered@resend.dev` → `ok:true`.
  - Para cambiar una maqueta: edítala, vuelve a correr el script con las definiciones actuales (`pg_get_functiondef`) a una migración NUEVA y no toques la 5600.

## D-17e · Avisos de Silkka a las ligas (2026-12-21, Claude)

- Migración `20261231005500_org_notices.sql`. Tablas `org_notices` y `org_notice_reads` (ambas con `organization_id` y RLS forzado; sin escritura directa).
  - Lectura: propietario y `league_admin` de esa organización (`app.is_notice_reader`) y superadmin.
  - `admin_send_org_notice(org, kind, title, body)`: solo superadmin. Tipos: recordatorio, cobro, fin de plan, malas prácticas, general. Guarda el aviso y, si hay Resend, manda un correo por persona (máximo 10, sin mostrar los demás correos) desde `avisos@silkkasports.com.mx` con respuesta a `soporte@`. Registra `email_status` y `audit_log` `org_notice_sent`.
  - `mark_org_notice_read(id)`: lectura por persona.
  - `app.site_url()` lee Vault `site_url` (por omisión `https://silkkasports.com`) para el enlace del correo.
- Web:
  - Superadmin: tarjeta «Avisos a la liga» en `/admin/clientes/:org`, con formulario e historial (correo enviado y si ya lo leyeron).
  - Liga: `/panel/:org/avisos`. Abrirla marca los avisos como leídos. En el panel aparece la franja «Tienes N avisos nuevos de Silkka», el contador en «Avisos de Silkka» y la tarea pendiente.
  - Código en `components/OrgNotices.tsx`.
- Sitio de pruebas (2026-12-21): migración 5500 aplicada (2 políticas) y Vault `site_url` = URL del sitio de pruebas.

## D-17f · Resend activo en el sitio de pruebas (2026-12-21, Claude con el propietario)

- Dominio `silkkasports.com.mx` **Verified** en Resend (región us-east-1, tracking apagado, recepción apagada). DNS en Squarespace: TXT `resend._domainkey`, CNAME `rsend` → `rsend.forge.rmta.net`, CNAME `send` → `send.forge.rmta.net` y TXT `_dmarc` = `v=DMARC1; p=none;`. Los registros de Google Workspace (MX, SPF, `google._domainkey`) no se tocaron.
- El propietario creó la llave (solo envío, dominio `silkkasports.com.mx`) y la pegó en Vault como `resend_api_key`. Nunca pasó por el chat ni por el repo. Comprobado en el sitio de pruebas: `app.email_configured()` = true y `app.send_email` a `delivered@resend.dev` → `ok:true`.
- SMTP de Supabase Auth apuntado a Resend (`smtp.resend.com:465`, usuario `resend`, remitente «Silkka Sports» `no-responder@silkkasports.com.mx`). La contraseña se leyó de Vault dentro del script y no se imprimió. Límite de correos de Auth subido de 2 a 30 por hora (Resend gratis: 100/día).
- Desde ahora la doble verificación está **encendida**: el superadmin demo (`@demo.silkka.test`) ya no puede guardar cambios públicos. Cuenta real de superadmin creada: `admin@silkkasports.com.mx` (confirmada, en `platform_admins`, contraseña aleatoria que nadie conoce). Se le mandó por Resend una liga de recuperación a `/restablecer` (vence en 1 h) para que elija su contraseña; si vence, usa «¿Olvidaste tu contraseña?».

## D-17d · Doble verificación por correo (2026-12-17, Claude; GPT sin cupo hasta las 19:14)

- Migración `20261231005400_admin_step_up.sql`: tabla privada `app.admin_step_up` (RLS forzado, sin grants). `admin_request_step_up()` genera un código de 6 dígitos, guarda solo el hash bcrypt, lo manda con `app.send_email` desde `seguridad@silkkasports.com.mx` al correo de la cuenta y devuelve el correo enmascarado (nunca el código). Límite: uno cada 30 s y 5 por hora. `admin_verify_step_up(code)` no lanza error al fallar (el intento se perdería con el rollback): devuelve `{ok:false, reason, remaining}`; 5 intentos borran el código; 10 min de vigencia; un acierto abre 15 min y queda en `audit_log` (`admin_step_up_verified`). `admin_step_up_status()` para la web.
- Barrera en BD: trigger por sentencia `step_up_guard` en `plans`, `benefit_programs`, `benefit_categories`, `benefit_program_categories`, `store_products`, `store_product_costs`, `partner_agreements` y `platform_settings`. Sin verificación vigente → 42501 con hint `verificacion_requerida`. Solo aplica a superadmins con usuario y **solo si Resend está configurado** (`app.email_configured()`); migraciones, seed y tareas del servidor no se afectan.
- Web: `lib/step-up.tsx` (`StepUpProvider` en `Admin.tsx`, `useStepUp()`): «¿Estás seguro?» y, si la BD lo pide, la ventana «Confirma que eres tú» con código, reenviar y cancelar. La usan Planes, todas las listas de «Beneficios y tienda» (guardar y eliminar) y el margen mínimo.
- ⚠️ Cuando el propietario pegue `resend_api_key`, el superadmin de demostración (correo `@demo.silkka.test`) ya no podrá guardar cambios públicos en el sitio de pruebas porque no recibe correo. Hay que crear la cuenta real del propietario (D-17f).

## D-17c · Planes, programas y productos editables (2026-12-17, Claude; GPT sin cupo hasta las 19:14)

- Migración `20261231005300_editable_plans_programs.sql`: programas con `coming_soon` y `highlights` (máx. 6 viñetas, validadas en BD), audiencia nueva `coach` y fila `coach_pro` (próximamente). Pro y Elite (`profesional`, `empresarial`) quedan apagados en `plans` y `benefit_programs`, sin borrar filas. `plans.volume_discounts` validado por `app.valid_volume_discounts` (enteros, ascendentes, desde 2, máx. 90 %, máx. 6 escalones). Trigger `plans_guard`: no se cambia el id ni se oculta/apaga un plan con suscripciones vivas. RPC `admin_set_program_categories` (security invoker; RLS decide).
- Web: `/admin/planes` (`AdminPlans.tsx`) edita Silkka Pro en pesos (precio por categoría, credencial, equipos por categoría, categorías por compra, escalones). «Beneficios y tienda» pasa a listas con «Editar» por renglón; el costo directo vive dentro del producto; «Asignación de categorías» se reemplaza por casillas dentro de cada programa. `/precios` lee nombre, viñetas, precio y «Próximamente» de Player Plus y Coach Pro desde la BD.
- Por ahora la confirmación es «¿Estás seguro?». El código por correo llega en D-17d.
- Seed: Pro y Elite se siembran apagados; `benefits-store.test.ts` los prende solo durante la prueba para seguir cubriendo el motor de descuentos.

## D-17b · Clientes por dentro, solo lectura (2026-12-17, Claude)

- Migración `20261231005200_admin_org_overview.sql`: `public.admin_org_overview(p_org)` (SECURITY DEFINER, solo superadmin, 42501 para cualquier otro, incluido el dueño) devuelve organización, suscripción, equipo de trabajo (owner, league_admin, coordinator, finance con correo), totales, ligas → torneos → categorías con conteos y los últimos 10 movimientos. Sin datos personales de jugadores. Registra `admin_view_organization` en `audit_log` (oculto en «Intervenciones» de Negocio).
- Web: `/admin/clientes` con buscador y chips por estado; `/admin/clientes/:orgId` (`AdminClient.tsx`), tablas que en celular se vuelven tarjetas.
- Pruebas: `admin-org-overview.test.ts` (5) y paso E2E nuevo.

## D-17a · Superadmin por secciones y bandeja de contacto (2026-12-17, Claude; GPT sin cupo hasta las 19:14)

- Pedido completo y plan en `docs/pedidos/D-17-SUPERADMIN.md` (D-17a…f).
- Migración `20261231005100_contact_inbox.sql`: estados `new|answered|archived` (`read` pasa a `new`), tipos nuevos (privacidad, queja, alianzas), `app.send_email` (Resend vía extensión `http`, llave en Vault `resend_api_key`; sin llave devuelve null), `app.contact_mailbox(kind)` elige el buzón remitente, tabla `contact_replies` (RLS forzado, solo lectura del superadmin, sin escritura directa) y RPC `reply_contact_message` → `sent|manual|failed`. `platform_metrics` suma mensajes nuevos a tickets abiertos y agrega `open_by_kind` y `email_configured`.
- Web: rutas `/admin/:section`; `AdminContact.tsx` con chips por tipo y estado, «Responder» desplegable, «Marcar como atendido» (palomita verde), Reabrir y Archivar. Sin Resend, responder abre Gmail con el texto listo.
- **Pendiente:** D-17b (clientes por dentro), D-17c (planes y productos editables, quitar Pro/Elite), D-17e (buzón de avisos para ligas), D-17f (Resend: el propietario pega la llave en Vault).
- Hosted: 5100 desplegada junto con la web (ver TESTING).

## S-02 · Anti-bots con Turnstile (2026-12-17, Claude)

- Captcha gratuito de Cloudflare Turnstile. Registro, inicio de sesión, recuperación y reenvío usan el captcha nativo de Supabase Auth (`options.captchaToken`). El contacto lo valida la BD: `app.captcha_ok` llama a Cloudflare con la extensión `http` y el secreto de Vault `turnstile_secret`; falla cerrado (3 s), exige la acción `contact` y `submit_contact_message` ahora devuelve `'ok' | 'captcha'` (sin error, para que los intentos fallidos cuenten en el límite por IP).
- 5010 corrige un problema que encontré en mi revisión de 5000: el límite previo al captcha usaba el candado global del bucket durante la llamada HTTP y ponía en fila todos los envíos. Ahora el candado es por IP. La prueba nueva falla con 5000 (esperó 1219 ms) y pasa con 5010.
- Web: `components/Captcha.tsx` solo aparece si existe `VITE_TURNSTILE_SITE_KEY` (local y E2E siguen sin captcha). La CSP agrega `challenges.cloudflare.com` solo si el build lo trae. El botón dice «Verificando…» hasta tener token y el token se reinicia tras cada envío. La recuperación sigue sin revelar si la cuenta existe.
- Hosted: 5000 y 5010 aplicadas y web publicada **sin** llave de sitio (funciona como antes). `scripts/hosted/setup-turnstile.mjs` no pudo crear el widget: el token de Cloudflare solo tiene lectura de Turnstile («Authentication error» al crear). El propietario agregó el permiso Turnstile → Edit al token. Widget `silkka-pruebas` creado (llave pública en `.env.hosted`, no versionado) y web publicada con el widget, todavía **sin** `--enable`. En el navegador automático de Claude el widget aparece y Cloudflare pide la casilla, como debe pasar con un robot. El propietario confirmó en su navegador que el botón pasa a «Entrar». **Encendido con `--enable`** (vuelta atrás: `--disable`). Verificado en hosted: Auth con captcha turnstile y secreto guardado; Vault con `turnstile_secret`; login por API sin token → `captcha_failed`; contacto sin token y con token falso → `'captcha'`, 0 filas guardadas. Prueba del propietario en su navegador: entró con la cuenta demo (aceptó los 3 textos finales) y envió un mensaje de contacto; en hosted quedó 1 mensaje y 1 intento `captcha` registrado, es decir, la BD validó un token real con Cloudflare. El propietario creó los 6 alias de correo en Workspace. **S-02 cerrado.**
- GPT no revisó: se quedó sin cupo hasta las 7:14 PM. Revisión de Claude: grants, sobrecarga vieja eliminada, token vacío sin llamada, replay (Cloudflare lo rechaza), secreto nunca impreso, CSP.
- Resultados reales: BD 301/301 (40 archivos) tras reset; `contact-captcha` 6 con verificador simulado vía red de Docker; unit 101 + 48; typecheck OK; E2E 46/46 (antes de 5010; 5010 solo cambia la ruta con captcha encendido, que el E2E no usa).

## Legal final 4900 (2026-12-17, Claude)

- Pedido del propietario: quitar todo lo de «revisión» y dejar los textos listos para salir; el panel sigue en pruebas y las compras siguen simuladas.
- `20261231004900_legal_final.sql` publica versiones nuevas **aprobadas** (`legal_review_pending=false`) de los 8 documentos y de los términos de Player Plus, a partir de las de 4600: sin la leyenda «Borrador pendiente de revisión legal», con domicilio (Nuevo Xcan, Lázaro Cárdenas, Q. Roo, C.P. 77380), RFC SSI2007179Q5 y tribunales de Quintana Roo. Sin teléfono (no hay): se quitó el marcador y queda solo el correo. El marcador del contador se retiró. Un bloque `do` falla si queda «POR DEFINIR» o «Borrador pendiente».
- Al desplegar, las cuentas existentes vuelven a ver pendientes de aceptación (aviso v5, usuarios v3 y organizadores v3 para dueños). Los recibos anteriores no cambian.
- Pruebas ajustadas: `legal-package.test.ts` (versiones finales) e `invitations-legal.test.ts` (versiones ficticias 900 para no chocar). `smoke.mjs` espera el recibo «Versión 5».
- Resultados reales tras `db reset`: BD 295/295 (39 archivos), typecheck OK, unit 101 + 46, E2E 46/46.
- Pendiente para el propietario: teléfono o medio adicional antes de vender (LFPC 76 Bis), crear los alias de correo, y se mantiene la recomendación de un dictamen de abogado.

## Seguridad 4700 + 4800 y pruebas Q-03 (2026-12-17, Claude, en paralelo al paquete legal)

- **4700 (REVISION-4400 #4):** los límites del plan (ligas, equipos, jugadores) pasan a AFTER para que RLS y la FK respondan primero; el disparador de torneos no consulta cupo ni torneo extra sin permiso deportivo; un atleta compartido ya no revela el club ni la liga de otra organización. `inherited-triggers.test.ts`: 3 de sus 4 casos fallan con los disparadores anteriores (comprobado) y pasan con 4700.
- **Q-03:** `concurrency.test.ts` abre dos conexiones reales a la vez: último lugar de equipos del plan, torneo extra pagado y límite de 5 organizaciones. Solo una confirma. Sin el candado por organización la prueba de equipos falla (comprobado).
- **S-05/S-06:** `grants-inventory.test.ts`: RLS en las 58 tablas de `public`, anon sin escritura en `public`/`app`, lista cerrada de 6 RPC anónimas y ninguna función expuesta que encienda señales internas (`set_config` no es accesible desde la API). Con eso las ramas `auth.uid() is null` solo las alcanzan backend y RPC definer; S-06 queda como mejora de diseño, no como hueco.
- **4800 (S-02, BD):** el contacto público ahora tiene, además del límite por correo, 5 mensajes por hora por IP y 200 por hora en total. La IP solo se confía si viene de Cloudflare (`cf-connecting-ip`; comprobado en el proyecto de pruebas que llega y que `x-forwarded-for` se puede falsificar) y se guarda solo su hash; los registros se borran a las 24 h. `contact-throttle.test.ts`.
- **Revisión de Claude del paquete legal (4600):** textos completos revisados (sin leyendas de IVA, sin INAI, sin promesas de seguridad total). Correos directos (`privacidad@`, `soporte@`…) en vez de `admin+tema`: el propietario debe crear esos alias en Google Workspace antes de producción. El link de inscripción ya era solo para mayores de 18 (la BD rechaza menores), así que el aviso nuevo coincide.
- **Resultados reales:** `db reset` limpio con 4600–4800, BD 295/295 (39 archivos), tipos OK, unitarias 101 + 46, E2E 46/46 con reset limpio. Capturas de `/legal/terminos`, `/legal/aviso-simplificado` y pie a 1440 y 390 px sin desbordes ni errores.

## L-2026-12 · Paquete legal de México (2026-12-17, Codex)

- [Entrega, fundamentos, riesgos y decisiones pendientes](pedidos/LEGAL-2026-12.md) y [estado L-01 a L-11](LEGAL.md). La única migración de este encargo es 4600. Aparecieron durante el trabajo 4800 y su prueba de contacto de otro frente, sin editar por Codex en este encargo.
- Al aplicar 4600 se publican ocho borradores. Solo requieren nueva aceptación el integral v4, usuarios v2 y, para dueños o su alta, organizadores v2 con encargo. La API deja de admitir escritura de documentos incluso desde superadmin. La vista pública oculta foto y nombre de menores salvo iniciales aun con perfil abierto y permiso. Tipos manuales y seed regenerado.
- Se usó el catálogo común de pie y cuenta. Registro, inscripción, contacto y Player Plus enlazan el simplificado. La autorización de salud en pantalla aún necesita evidencia independiente y control en BD. Verificar alias directos de correo antes de desplegar, antes se usaban etiquetas del buzón.
- Pasaron tipos, 101 unitarias de dominio y 46 web, builds normal y preview y sintaxis de humo. Claude debe revisar cambios y correr reset local, BD, E2E y revisión en 360 px y escritorio. No se aplicó la migración, no hubo commit, rama nueva ni despliegue.
- Antes del piloto se requieren dictamen profesional, datos corporativos, aviso de cada organización, mecanismos reales de autorización, ARCO, incidentes y continuidad. Los cobros siguen simulados.

## Tutoriales en video (2026-12-16, GPT + Claude)

- **GPT:** estudio de edición en código (`tools/tutoriales/studio.*`, `mascota.js`, `render.mjs`). Se quedó sin cupo antes de las notas.
- **Claude:** guion y capturas reales (`capturar.mjs`), revisión cuadro por cuadro, corrección de dos subtítulos que no cuadraban con la pantalla, README, render de los 5 y sección `/como-funciona#tutoriales` (`components/Tutorials.tsx`) con acceso desde la Ayuda. Ver [TUTORIALES](pedidos/TUTORIALES.md).
- Videos web en `apps/web/public/videos/tutoriales/` (1080p30, ~29 MB los 5). Los maestros y las capturas quedan fuera de git (`tools/tutoriales/salida/`).
- **Sitio de pruebas:** el Worker gratuito no admite archivos tan pesados, así que los videos se sirven del bucket público de solo lectura `site-media` (migración 4500, sin políticas de escritura; prueba `site-media.test.ts`). `scripts/hosted/upload-media.mjs` los sube con la llave privilegiada leída en memoria desde la API de administración (nunca en el frontend). `deploy-worker.mjs` omite `videos/` y la CSP permite `media-src` de Supabase. Ya desplegado y verificado: el tutorial 4 se reproduce desde el bucket.
- Pendiente: clips e imágenes de Higgsfield (aprobados; la cuenta conectada tiene 0.1 créditos). El link de inscripción del tutorial 2 muestra la dirección local de pruebas: regrabar cuando exista el dominio.

## Seguridad 4300 + 4400 · Cierre de la revisión D-16 (2026-12-16, GPT + Claude en paralelo)

- **GPT (4300, partidos):** hallazgos 5 (partidos), 7, 8 y 10. Categoría obligatoria cuando hay dos comunes, inferencia solo al cambiar equipos o torneo, no se regenera ni se borra un partido con asistencias o reprogramaciones, y los controles de alta pasan a AFTER INSERT para que RLS/FK respondan primero. Ver [SEC-4300](pedidos/SEC-4300.md).
- **Claude (4400, licencias y perfil):** hallazgos 3 (equipos), 4, 6 y 12. La licencia cuenta por liga; un equipo inscrito no cambia de liga; un equipo no se reactiva ni se muda a una liga sin licencia; los links emitidos revalidan la licencia (vista previa, envío, foto y mensaje de cupo); la ruta de la foto vive en `profile_contacts` y el `id` del perfil no cambia.
- **Revisión cruzada:** GPT revisó 4400 ([REVISION-4400](pedidos/REVISION-4400.md)); Claude corrigió sus puntos 1, 2, 3 y 5. Queda el 4 (disparadores BEFORE heredados de 2400/2800 que distinguen solo lectura/cupo de otra organización) para otra entrega.
- Pendiente de GPT/Q-03: pruebas concurrentes de asistencia contra regeneración.
- Resultados reales: BD 273/273, E2E 46/46 con `db reset` limpio.

## T-45 · Liguilla por categoría (2026-12-16, Codex)

- Migración 4200, tipos, panel, Partidos y portal listos en el árbol de trabajo para revisión de Claude. El selector `?ver=` controla la tabla, la siembra, los cruces y el campeón.
- Una categoría conserva la interfaz anterior. Con varias, cada final cierra su categoría y el organizador termina el torneo por separado. Los cuadros históricos mixtos se conservan como globales.
- Verificación de Claude con `db reset` limpio: BD 260/260 (incluidas las 7 de `category-playoffs`), typecheck ✅, unitarias 101 + 44 ✅, E2E 46/46 ✅. Ver [entrega T-45](pedidos/T-45.md).
- Endurecimiento de 4100 tras la revisión de GPT ([REVISION-GPT-D16](pedidos/REVISION-GPT-D16.md)): resueltos los hallazgos 1, 2, 3, 5, 11 y 13. Pendientes para otra entrega: 4 (licencia de una liga habilita equipos de otra), 6 (links ya emitidos no revalidan licencia), 7 (partido con categoría nula entre dos categorías), 8, 10 y 12 (avatar_path visible a colegas). El 9 lo cubre T-45.

## D-16b · Primero se paga la licencia (2026-12-16)

- Pedido del propietario: una categoría sin licencia dejaba «Agregar equipos» y «Agregar jugadores». Además, en Editar liga → Equipos había un «Nuevo equipo» que creaba equipos sueltos, sin categoría. En hosted se crearon así «EQUIPO PRUEBA 2», «PRUEBA EQUIPO 2», «Emilio» y «Gener».
- Migración 4100 `license_first` (solo para usuarios de la app; el seed y service_role no pasan por aquí):
  - Equipos: un trigger diferido revisa al cerrar la transacción que la organización tenga una categoría pagada. Es diferido porque publish_league paga y crea en la misma transacción.
  - Jugadores: su equipo debe estar inscrito en una categoría pagada, al crearlos y al moverlos de equipo.
  - Links de inscripción en línea: lo mismo; así la aprobación no falla después.
  - Hint `license_required`.
- Pantallas:
  - Los botones de la categoría aparecen solo con la licencia pagada.
  - Editar liga → Equipos ya solo edita equipos existentes y manda a la configuración del torneo.
  - En Jugadores, las herramientas solo ofrecen equipos con licencia y avisan si falta.
- Pruebas: `license-first.test.ts` (2). Diez archivos de pruebas viejas ahora pagan primero con `licenseTeams()` en `env.ts`.
- Los equipos sueltos que ya existen en hosted no se borraron. Siguen visibles, pero no reciben jugadores hasta inscribirlos en una categoría pagada.

## D-15b · Mi cuenta, perfil, ayuda y «A punto de empezar» (2026-12-16)

- GPT no tenía cupo (límite de uso), así que Claude lo hizo directo. No se compraron créditos.
- Migración 4000 `account_profile`:
  - `profile_contacts` guarda el teléfono. Solo lo lee su dueño, con RLS forzado; ni los colegas de la misma liga lo ven.
  - Bucket privado `avatars`, con ruta `{user_id}/archivo`. `profiles.avatar_path` solo acepta una foto propia ya subida.
- Mi cuenta:
  - El perfil (foto, nombre, correo, teléfono), Contraseña y seguridad, y Documentos que aceptaste abren su propia página, con Atrás.
  - Mis códigos y Tengo un código siguen igual, como pidió el propietario.
  - «Ayuda y soporte» abre el bot de ayuda con el evento `silkka:help`.
- Árbitro:
  - Antes del primer registro aparece «A punto de empezar», con luz que gira y respira. Se activa 20 minutos antes (`CHECKIN_OPENS_MINUTES`) y abre el registro por QR o manual.
  - El inicio del partido sigue bloqueado hasta la hora programada.
  - La frase del propietario sobre el árbitro quedó cortada («…para que estén listos para»): falta confirmar si quería algo más.

## D-16a · Liga ≠ torneo: editor del torneo y partidos por categoría (2026-12-16)

- Pedido del propietario: la liga solo organiza (crea torneos y fija reglas). Lo del día a día vive en cada torneo, y cada partido pertenece a una categoría.
- GPT (Astra alto) hizo la migración 3900 y empezó el botón luminoso. Luego llegó a su límite de uso. A petición del propietario, Claude terminó el resto. No se compraron créditos.
- Migración 3900 `category_matches`:
  - Agrega `matches.category_id`, con FK compuesta a la categoría del mismo torneo.
  - Clasifica los partidos ya existentes cuando local y visitante comparten exactamente una categoría.
  - Un trigger infiere la categoría o rechaza cruces entre categorías.
  - `save_schedule`, `regenerate_league_schedule` y `league_can_regenerate` aceptan `p_category`. Regenerar una categoría solo sustituye los partidos programados de esa categoría.
  - El cuadro de eliminación directa se guarda en `rules.brackets[categoría]`.
  - Funciones nuevas: `competition_directory` (sin importes) y `referee_match_context` (solo los partidos propios del árbitro).
- Corrección de Claude en 3900: «Elige una categoría» usaba el código 22023, que el `exception when data_exception` tapaba con el mensaje genérico. Ahora es P0001 con hint `category_required`.
- Interfaz:
  - Botón «Configuración del torneo» con luz girando, visible con una categoría pagada.
  - Editor nuevo en `/panel/:org/torneos/:id/configurar`, con secciones Datos, Categorías, Equipos, Jugadores, Calendario y Reglas (solo lectura), todo por categoría.
  - Editar liga ahora solo lista los torneos.
  - La tabla del torneo se muestra por categoría.
  - Partidos tiene filtros Torneo → Categoría → Jornada.
  - Equipos y Credenciales tienen pestañas «Liga (todo)» | torneo → categoría.
  - El árbitro ve primero «Hoy» y luego filtros por torneo y categoría.
- Pendiente:
  - Liguilla por categoría (T-45). Hoy la liguilla sigue siendo por torneo; con varias categorías se oculta su armado y se muestra un aviso.
  - Revisión de la migración 3900 por ChatGPT.
- El propietario confirmó que ya no sale el cuadro blanco en Edge (D-15a).

## D-15a · Panel, navegación y equipos (2026-12-16)

- Revisar desde `bb01844` junto con archivos nuevos y cambios locales. El entorno bloqueó la creación de `codex/d-15a`. Durante el trabajo apareció el commit externo parcial `44d634f`. Codex no hizo commit, push ni publicación.
- Se retiraron las capturas de navegación del panel y la animación de entrada sobre el vidrio. Los errores de carga del resumen permiten reintentar. Falta confirmar el problema original en WebKit al entrar y al reanudar la pestaña. El silbato ya estaba restringido al sitio.
- Equipos y Jugadores usan las plantillas de los equipos inscritos en la categoría. La inscripción de un equipo nuevo se hace en una transacción con RLS y la RPC existente de categorías. La subida de escudo se puede reintentar desde el editor. Los coordinadores mantienen sus permisos de gestión de plantillas y enlaces. Crear categorías e inscribir equipos sigue requiriendo administración deportiva.
- Claude debe revisar la migración 3800, en especial la reducción de cupos históricos, la revocación concurrente, el mensaje anónimo sin datos de equipo y el aislamiento del alta. El link completo solo se entrega al crearlo. Se mantiene el plazo predeterminado de 14 días.
- Tipos, 141 unitarias, builds normal y preview y sintaxis del humo correctos. Docker y Chromium bloquearon las pruebas de integración y la revisión visual. Pendientes reset con seed local, BD, E2E y Safari a los anchos de D-15a. Detalles en `docs/pedidos/D-15a.md`.

## Decisión del propietario sobre licencias (2026-12-15)
- **$2,500 MXN por cada categoría** de un torneo, **pago único** (no mensual). La licencia dura lo que dura el torneo (ej. 6 meses).
- Al armar un torneo se piden fecha de inicio y fin; máximo **8 meses**; si se excede, alerta al equipo de Silkka. Deshabilitar solo con acta interna y carta al administrador de la liga.
- Bot de ayuda con el ícono de Silkka girando como brújula.
- D-14c (T-36, T-38 y T-39) implementado por Codex y verificado por Claude (BD 225/225, E2E 44/44). Siguiente: D-14d.
- Más de 8 meses: **el torneo se guarda** y las alertas al equipo de Silkka son **recurrentes** hasta revisarse.
- **Para entrar al panel hay que comprar al menos 1 categoría** (20 equipos por categoría). Alta guiada con bienvenida, cuestionario, beneficios (10% en uniformes y productos) y un código de regalo de Coach Pro de 12 dígitos por categoría: `docs/pedidos/D-14d.md` (T-40, T-41).

## D-14e · Alta v2: pago primero, sin CURP del creador y descuentos por volumen (2026-12-15)
- **Quién hizo qué.** Codex llegó a su límite de uso (hasta el 16-dic 00:49), así que Claude hizo D-14e completo sin comprar créditos.
- **Orden nuevo.** 1) Registro con correo **confirmado** (obligatorio; `start_license` y `save_signup` lo exigen con `email_not_confirmed`). 2) «Activa tu licencia»: pago simulado de $2,500 que incluye panel, liga, primer torneo y 1 categoría (`public.start_license`). 3) Bienvenida animada de 7 escenas, **sin opción de saltar**. 4) Cuestionario: creador (nombre y teléfono, **sin CURP**), liga, cómo se juega, categorías. 5) Compra de categorías extra (`public.finish_signup`). 6) «Que empiece el juego» → panel.
- **Descuento por volumen** en `plans.volume_discounts` (Silkka Pro: 3–10 categorías → 10%, 11 o más → 20%). El contador arranca en 1 (la pagada). El porcentaje se elige por el total de categorías y se aplica solo a las extra. Ej.: 4 categorías → 3 × $2,250 = $6,750. 12 → 11 × $2,000 = $22,000. La BD rechaza totales que no cuadren.
- **CURP** solo para jugadores. La migración 3700 borra las CURP de creadores guardadas y publica el aviso de privacidad v3 (pendiente de revisión legal); todos lo vuelven a aceptar.
- **Motion en código** (sin videos): balón y escudo con halo, escáner QR con láser, red del equipo, árbitro sin señal, gol con marcador que sube en loop y reloj de inicio. Respeta «reducir movimiento».
- **Sitio de pruebas.** Migración 3700 aplicada, worker publicado y `mailer_autoconfirm=false` (se exige confirmar correo). Ojo: el SMTP por defecto de Supabase solo envía a correos del equipo del proyecto y ~2 por hora; para todos hace falta Resend + dominio (pendiente del propietario).
- **Higgsfield (siguiente bloque, sin gastar créditos aún):** videos de fondo e imágenes para el sitio y un video de «cómo usar el panel». Pedir visto bueno antes de cada generación.
- **Registro en el sitio de pruebas (2026-12-16):** con la confirmación obligatoria y sin SMTP propio, solo se pueden registrar correos del equipo del proyecto de Supabase. Para que el propietario pruebe la compra hay 3 cuentas ficticias ya confirmadas y sin organización: `compra1@`, `compra2@` y `compra3@demo.silkka.test` (contraseña: la de la demo, solo por chat). Se crearon con la confirmación apagada unos segundos y luego se volvió a prender. Lo definitivo es Resend + dominio.
- Sin contorno de cancha detrás de las escenas ni en la portada (pedido del propietario).
- `buy_first_categories` se eliminó; lo reemplazan `start_license` y `finish_signup`.

## D-14d · Alta guiada, compra de categorías y pases de Coach Pro (2026-12-15)
- **Quién hizo qué.** Codex (GPT) escribió las migraciones 3500 (`category_passes`) y 3600 (`league_signup`), la bienvenida, el cuestionario y el perfil de liga, pero se quedó sin uso a la mitad. Por pedido del propietario («Termina lo que le falta a gpt») Claude terminó el bloque sin comprar créditos.
- **Lo que terminó Claude.** Candado del panel (`panel_access`: sin compra → `/onboarding`), «Mis códigos para regalar» y «Tengo un código» en Mi cuenta y en `/codigo`, enlace en Precios, estilos de bienvenida y cuestionario (`onboarding.css`, en portal para cubrir todo), días de juego en orden y rechazo de días desconocidos, 7 pruebas de BD nuevas (`onboarding-passes.test.ts`) y el recorrido E2E nuevo del organizador y del canje.
- **Corrección a Codex.** La primera liga del cuestionario quedaba privada y el armador ya no podía publicarla: vuelve a ofrecer «Liga pública» marcada por defecto.
- **Reglas.** Códigos de 12 dígitos con generador criptográfico, un solo uso, correo confirmado igual al de la cuenta, 5 intentos por hora. Se anulan si la categoría deja de estar pagada. La CURP solo se guarda como huella y enmascarada. Pagos simulados.
- **Pendiente legal.** El aviso de privacidad v2 (CURP, ciudad, redes) está marcado `legal_review_pending`.

## D-14c · Vigencia, actas y ayuda (2026-12-15)

**Revisado por Claude (2026-12-15):** migraciones 3200–3400 revisadas, seed corregido (id duplicado del aprobador), BD 225/225 y E2E 44/44. Texto original de Codex: Partí de D-14b en `d468cfc`. Git impidió crear `codex/d14c` en el espacio compartido. Durante la implementación apareció el commit externo `f77139b` con trabajo parcial. Revisar desde `d468cfc` junto con el árbol local y los archivos nuevos. Codex no hizo commit ni push. Los ajustes propios del humo D-14b siguen a cargo de Claude.

- **3200.** Cada competición conserva fechas propias aunque comparta temporada. Son obligatorias y quedan fijas al crearla para evitar prórrogas indirectas. Los históricos heredan la temporada. Si faltan extremos, se completa un intervalo de 120 días a partir del dato disponible o de la fecha de creación local. Revisar esos históricos antes de producción. La publicación inicial usa las fechas de temporada para el primer torneo. El calendario posterior usa las del torneo. Se mantiene el pago único simulado de $2,500 MXN por categoría de Silkka Pro según `plans`.
- **3300.** `tournaments.max_months` en `platform_settings` controla el aviso del formulario y de `/admin`. La bandeja calcula la fecha y el número del aviso semanal al consultarla, incluso sin visitas intermedias. Cubre tanto el exceso previsto como seguir abierto tras el aniversario. Se detiene al cerrar, archivar, revisar con nota o levantar acta. Sin cron ni correo. Un segundo superadmin confirma con efecto inmediato. El acta y su copia en auditoría son internas. La carta se conserva por separado y determina el estado. Solo la explicación pública y los motivos van en la carta. Se imprime o se guarda como PDF desde el navegador. SMTP pendiente.
- **3400.** La fecha final es inclusiva en la zona de la organización. Se permite preparar el torneo antes de empezar. El vencimiento y la deshabilitación protegen categorías, inscripción, partidos, eventos, registros arbitrales y activación de credenciales. El cierre conserva los partidos en solo lectura. D-14 asocia cada partido al torneo. Si un equipo está en varias categorías, puede jugar mientras conserve una habilitada en ese torneo. Confirmar este criterio si se introduce un calendario por categoría.
- **T-36.** `apps/web/src/help/faq.ts` contiene las guías y la búsqueda. Las preguntas se procesan en el dispositivo, sin historial ni envío. Solo se consultan el catálogo y el límite configurado. La brújula usa el ícono oficial, giro CSS cada 10 s y movimiento reducido. No se activaron IA, cobros ni servicios externos.
- **Pruebas.** Pasaron tipos, 137 unitarias (101 compartidas y 36 web), builds normal y preview y sintaxis del humo. Vite mantiene el aviso de tamaño del paquete principal. Docker denegó el acceso y Chromium falló al arrancar. Sin aplicación local de las migraciones, ejecución de casos de BD, humo ni capturas nuevas. Claude debe revisar SQL, RLS y facturación simulada, hacer reset local con seed, ejecutar ambas suites y verificar 360 y 1440 px, impresión aislada y movimiento reducido.
- **Cambios del humo.** Se agregaron fechas a las altas anteriores y la reprogramación usa una fecha dentro de la temporada móvil del seed. El recorrido D-14c comprueba la búsqueda «¿cómo armo un torneo?», la fecha obligatoria, el aviso y el guardado, la alerta en escritorio, el acta y la aprobación con cuentas ficticias distintas, la carta imprimible y la ausencia de evidencia y de edición en el panel. La segunda cuenta de superadmin es solo del seed local.

## D-14 · Silkka Pro, torneos, rankings y vidrio blanco (2026-12-15)

**Estado.** Implementado por Codex en el espacio compartido. Requiere revisión de Claude de SQL, RLS, permisos, facturación simulada y fotos privadas antes de publicar. La rama actual es de Claude y el entorno impide crear referencias en `.git`. Durante el trabajo apareció el WIP externo `14a2188` con parte de D-14. Revisar el conjunto desde `e4efd2d`, incluidos los archivos nuevos sin seguimiento. Codex no hizo commit ni push.

- Interpreté el blanco como tema de app y panel. Conservé oscuro el sitio comercial (inicio, cómo funciona, precios, nosotros y contacto), el menú lateral y el marcador verde. Según D-14b, Próximos partidos y Resultados también llevan tarjetas verdes con la marca oficial sobre vidrio blanco. Mi cuenta conserva la marca de agua de fondo y quita los íconos de cada renglón. `Avatar` unifica las iniciales en estrella y los escudos y fotos en círculo. En sitio y portal los jugadores solo tienen iniciales.
- En portada integré los 12 recursos y las 9 ideas de movimiento. El marcador se sincroniza con el tiro en curva, la red y la luz. El teléfono del recorrido queda fijo cuando hay espacio. Se pueden pausar las animaciones y se respeta movimiento reducido. El póster público usa datos ficticios locales. El panel permite elegir torneo en Rankings. La bandeja reúne categorías, estado de licencia y equipos, con el historial plegado.
- **T-35 y migración 3100.** Solo se ofrece `silkka_pro` para organizaciones. Una liga activa por organización, alta sin mensualidad ni prueba y torneos ilimitados. Crear, personalizar y preparar el torneo no cuesta. Se puede configurar la primera liga desde el armador. El asistente opcional de siete pasos, que inscribe equipos y publica calendario, confirma la primera licencia en la misma transacción. La compra de torneo extra de $300 se conserva únicamente para contratos anteriores con cupo. Se respetan suscripciones y ligas históricas.
- `draft_category`, `license_category` y `enroll_category_teams` separan borrador, pago simulado e inscripción. El pago exige Deporte y Finanzas, precio vigente y proveedor simulado. La tabla nueva tiene RLS y llaves compuestas. Los disparadores exigen licencia para inscribir y, en Silkka Pro, inscripción en el torneo para jugar y en un torneo vigente para activar una credencial. Se conservan categorías y expedientes D-13. El calendario y la clasificación siguen siendo por torneo. Tipos actualizados a mano y seed regenerado con las tres demos en Silkka Pro, categoría Libre pagada y una segunda liga privada histórica en Cumbres.
- **Confirmado por el propietario en D-14b.** La licencia cuesta $2,500 MXN por categoría, se paga una vez y dura lo que dura el torneo. En D-14 se tomaron los topes operativos de 200 equipos, 4,000 jugadores y 3 administradores, sin credenciales incluidas. Cada credencial cuesta $50 MXN. Revisar los topes y la política de credenciales al aplicar D-14d, que fija 20 equipos por categoría. Player Plus mantiene su tarifa. Coach Pro queda en Próximamente, sin activar IA ni servicios de pago.

### Cambios de la prueba de humo

1. Inicio y Precios verifican el orden Player Plus, Silkka Pro destacado y Coach Pro sin compra, importes, preguntas de licencia y ausencia de ofertas anteriores. Se comprueban el top 5 ficticio, pausa, cierre, movimiento reducido y el enlace de registro con Silkka Pro.
2. Panel y alta F7 verifican el nuevo límite de jugadores y los torneos ilimitados. El recorrido entra por Armar torneo, abre la primera liga, recupera el borrador y confirma el pago simulado antes de publicar los ocho equipos.
3. El caso de compra de cupo pasa a verificar ausencia del extra, bandeja con licencia y número de equipos, Rankings del panel, cierre y consulta del torneo en el historial. Los escenarios de calendario y liguilla preparan equipos con licencia. La prueba de varias ligas usa la liga privada histórica del seed.
4. El torneo creado a 360 px muestra una categoría pendiente sin controles de inscripción. Tras simular el pago, se inscribe un equipo y se comprueba la persistencia al recargar y en la bandeja. El control de privacidad reconoce el nuevo elemento de imagen del avatar.

**Verificación.** Pasaron `pnpm typecheck`, `pnpm test`, ambas compilaciones Vite (normal y preview) y la validación de sintaxis del smoke. Vite advierte de un paquete de producción superior a 500 kB. `pnpm test:db` se detuvo en `supabase status` sin Docker y `pnpm test:e2e` al iniciar Chromium por restricciones del entorno. Claude debe aplicar las migraciones en una BD local limpia con seed, correr ambas suites y revisar contraste, fotos, movimiento, capturas y desbordes a 360–390 y 1366–1440 px.

### D-14b · Vidrio verde, menú y precios (2026-12-15)

- Interpreté «Organizaciones» como referencia al menú lateral. En `shell.css` y `Layout.tsx` apliqué Plus Jakarta Sans, pesos 500/600 y controles en píldora a secciones, acciones, pestañas y listas. Quité el contorno parcial del enlace padre. En `rankings.css` separé medalla y avatar y puse una estrella negra con iniciales verdes en la tarjeta del líder.
- `tokens.css`, `match-stage.css` y `Scoreboard.tsx` comparten el degradado opaco con verde #8bfb1b, borde, reflejo, marca oficial, estrellas, cifras Anton y ganador, incluidos los penales. Quité la regla blanca que cubría los partidos. Los contenedores de Próximos partidos y Resultados siguen siendo translúcidos. Actualicé panel, Partidos, liguilla, vistas previas, portal, árbitro, resumen, Player Plus y sitio.
- `Pricing.tsx`, `license-price.ts` y `stadium.css` muestran Silkka Pro en medio, calculadora en centavos, conceptos con y sin licencia, tres preguntas y «Arma tu torneo». El precio de categoría y el de credencial vienen de `plans`. Player Plus lee `benefit_programs` y Coach Pro queda sin compra. La vigencia confirmada se presenta junto al precio. Sin migraciones, cobros ni cambios en los permisos. El requisito de acceso al panel de D-14d sigue separado.
- **Pruebas.** Añadí unitarias de cotización, escudos, empates y penales. En `tests/e2e/smoke.mjs`, Inicio comprueba la nueva llamada al registro y los precios. Precios comprueba 4 categorías = $10,000 MXN, botones de suma y resta, cero inválido, singular, preguntas y destello con y sin movimiento reducido. El smoke revisa el fondo y la marca de las tarjetas en panel, árbitro, Partidos, resumen y portal, y detecta superposición de medallas y falta de contraste de la estrella del líder.
- **Verificación.** Pasaron `pnpm typecheck`, `pnpm test`, Vite normal y preview, y `node --check tests/e2e/smoke.mjs`. Vite advierte de un paquete de producción mayor a 500 kB. El cálculo conservador con los colores del degradado, reflejo y marca dio 4.57:1 para el verde de texto y 5.06:1 o más para los tonos claros principales. Falta validar el resultado renderizado.
- **Revisión de Claude.** `pnpm test:db` se detuvo en `supabase status` y `pnpm test:e2e` al iniciar Chromium. El entorno rechazó el servidor local con EPERM. GATE: ERROR. No se pudieron revisar automáticamente los textos, la consistencia ni la distribución. Faltan BD, humo y capturas a 360, 390 y 1366–1440 px, incluido el contraste con acciones desplegadas y los desbordes. El espacio compartido no permitió crear `codex/d14b` en `.git`. Apareció el WIP externo `51927e9`. Revisar desde `18c57e5` junto con los cambios locales y el nuevo `Scoreboard.test.tsx`. Codex no hizo commit ni push.

## D-13 · Panel, rankings y creador de torneos (2026-12-15)

- Panel claro de estilo Lumin con superficies de vidrio, verde Silkka, Plus Jakarta Sans OFL y marca de agua oficial descentrada. Se conservan Anton para cifras y la marca existente. El póster público y el del torneo comparten podio, top 5, estadísticas y recortes CSS del WebP del propietario. Hay dos pasadas de brillo, desactivadas con movimiento reducido.
- Las fotos siguen en Storage privado con `PlayerPhoto` y URL firmada. El portal solo muestra iniciales. Para publicar fotos en el futuro propongo consentimiento separado, explícito y revocable, con autorización del tutor para menores y retirada de la imagen al revocar. No se implementó.
- **T-35.** En el panel, «Nuevo torneo» pide nombre, portada privada opcional y liga/temporada. Se puede crear una liga privada mixta y una temporada desde hoy de 120 días. «Mis torneos» reúne los torneos por liga. Después del alta se seleccionan expedientes activos de la liga para crear categorías. Un expediente pertenece a una categoría por torneo. La programación y la tabla siguen a nivel torneo. Se conservan el armador, los datos históricos y el cierre.
- **Migración nueva 3000.** `create_tournament`, `tournament_terms`, `create_tournament_category`, tablas de categorías e integrantes con RLS, bucket privado `tournament-covers` y tipos manuales. Revisar con especial atención permisos de Deporte y Finanzas, privacidad y facturación. Los precios provienen de `plans` en centavos. Solo la demo desconectada usa una configuración ficticia.
- **Supuestos de simulación en MXN.** Alta sin costo dentro del cupo. Un torneo por defecto en planes nuevos. Se mantuvieron los cupos actuales 1/3/10, el extra de $300 de T-28 y las credenciales incluidas de T-29. Cada categoría cuesta $2,500 una vez al crearla en ese torneo, desde la primera. Credencial adicional a $50 también por volumen. Se conservan las mensualidades. Sin Stripe ni cargos reales.
- **Por confirmar con el propietario.** ¿La tarifa de categoría es única o se renueva por temporada? ¿Se incluye la primera categoría? ¿Continúan las mensualidades? Confirmar también si «un torneo incluido» debe reducir los cupos superiores existentes.
- **Para Claude.** [Repaso y pendientes](reviews/REVIEW-D13.md). Pasaron tipos, 114 unitarias y builds normal y preview. Faltan reset local, BD, E2E, capturas y revisión AA en móvil y escritorio. Docker y Chromium quedaron bloqueados por el entorno. Se ampliaron los E2E sin reemplazar los nombres requeridos. Git denegó crear la referencia `codex/d13-lumin` porque `.git` es de solo lectura. Codex no ejecutó commit ni push. Durante el trabajo apareció el commit externo `fb89d2b` en `claude/awesome-franklin-ejyjl0`. Revisar el cambio completo desde `430ac75`, incluidos los archivos de documentación del árbol de trabajo.

## D-12 · Cada cosa en su lugar (2026-12-14, Claude implementa; GPT sin cupo hasta el 15-dic)

El propietario aprobó los 18 puntos de `docs/design/PROPUESTA_D12.md` y pidió más. Lo implementó Claude porque Codex/GPT está en su límite de uso.
- **Hecho:** tarjetas de partido separadas (Próximos/Resultados, resultado → resumen); panel limpio con páginas `/equipo-de-trabajo` y `/equipos`; Ajustes estilo iOS en `/cuenta` con privacidad y datos (sin pie legal dentro de la app); plantillas en tarjetas con página por equipo (`?equipo=`); Credenciales con equipos plegados, búsqueda, filtros y compra detrás de "Comprar más"; credencial nueva `SilkkaPass` (foto, nombre completo, ID, QR, ícono y logo); Equipo de trabajo en tarjetas; Rankings en el portal (`RankingsPoster`); sitio público puntos 16–18; ícono oficial vectorizado (`public/brand/silkka-icon.svg`).
- **Migración 2900:** `my_credentials()` devuelve además `full_name` y `photo_path` (la foto sigue protegida por Storage: `app.can_view_player_photo` permite al propio atleta). Sin cambios de RLS.
- **Decisiones de Claude (el propietario puede cambiarlas):** en celular los accesos del panel quedaron como tira deslizable (son la única entrada a Sanciones y Credenciales); "Para cada quien" muestra Organizador, Árbitro, Jugador y Aficionado.
- **Pendiente del propietario:** T-35 (creador de torneos y precios por categoría) espera respuestas; T-36 (bot de ayuda, fase gratis) y T-37 (editor de reglas) en backlog.

## T-31 · CURP e inscripción por equipo (2026-12-14, Codex implementa; Claude revisa y corrige)

**Revisión de Claude (2026-12-14):**
- 🔧 La migración 2800 no aplicaba (`position` sin comillas en `returns table`); Codex no tenía Docker para probarla.
- ⛔→✅ **Hueco de seguridad corregido:** quien supiera el CURP de alguien podía inscribirse con él en otra organización y, al aprobarse, ligar a su cuenta el perfil sin cuenta que otra organización había registrado (ver sus fotos, su QR y su historial). Ahora `app.registration_athlete` responde `curp_claim_required`: ese perfil solo se reclama con la invitación de la organización que lo registró. La prueba de Codex daba ese caso por bueno; se ajustó.
- 🔧 Al aprobar, `approve_player_registration` activa la credencial (incluida o comprada) para que el QR quede listo, como pidió el propietario; sin saldo, aprueba igual (solo se ignora el hint `credentials_insufficient`) y el panel muestra "Activar credenciales". El aviso del organizador dice si la credencial quedó activa.
- Decisiones de fase 1 tomadas por Claude (el propietario puede cambiarlas): aprueba el organizador (`sports.manage`); solo mayores de 18 se inscriben solos; foto de cámara o galería.
- Pendiente conocido: `set_player_curp` y `submit_player_registration` permiten saber si un CURP ya existe en Silkka (necesario para el aviso); sin límite de intentos por ahora.
- Pendiente (fase 1b, espera al propietario): expulsiones visibles entre ligas (razones, duración y nivel de detalle). Fase 2: validación contra RENAPO (solicitud de gasto en `BUDGET.md`).


Las migraciones 2700 y 2800 añaden identidad por CURP y solicitudes por equipo. El editor conserva la captura manual. En `/inscripcion`, una persona con cuenta confirmada puede solicitar un lugar, adjuntar su foto y consultar el resultado con el mismo link. Jugadores permite crear y revocar links, revisar fotos, asignar número y aprobar o rechazar. Cada aprobación ocupa un lugar del plan y conserva la identidad deportiva entre organizaciones.

- La pimienta es global, con `organization_id` nulo en `app.private_settings`. La API recibe el CURP enmascarado. El editor usa `update_player_with_curp` para que la edición y `set_player_curp` se confirmen juntas.
- La aprobación vuelve a comprobar la identidad y la liga bajo bloqueo. Si la cuenta y el CURP ya pertenecen a dos atletas distintos con historial, se pide intervención de soporte. La excepción del disparador para inscripciones entre organizaciones dura solo el insert autorizado.
- `my_player_registrations()` conserva la consulta completa. Su variante con token permite recuperar una solicitud propia incluso cuando el link ya agotó el cupo. La foto se puede completar tras un corte de conexión.
- Pasaron `pnpm typecheck`, `pnpm test` y los builds normal y preview. `pnpm test:db` se detuvo en la preparación del entorno local. Quedan para Claude la aplicación de las migraciones, las pruebas con Auth/PostgREST/Storage, el humo E2E y la revisión visual a 360 px y escritorio.
- El commit externo `03f1c31` contiene el avance inicial de la fase A. Para revisar toda la tarea, considerar ese commit junto con el diff y los archivos nuevos del árbol de trabajo.

## D-09 · Revisión de Claude y pendientes cerrados (2026-12-13)

- **Dominios confirmados por el propietario:** web `silkkasports.com`, correo `silkkasports.com.mx`. Las etiquetas `admin+…` las define Claude (todas llegan a la misma bandeja).
- **GPT-6.2-Astra (alto)** hizo el rediseño completo de D-09 (en el backlog es **D-11**; D-09 es el de escudos). Claude lo revisó con capturas a 390 y 1440 px y corrigió:
  - Próximos partidos y Resultados del panel en lista de una columna (las tres columnas se veían amontonadas).
  - Tarjeta destacada de Partidos fija al hacer scroll en escritorio (dejaba un hueco grande).
  - En celular, los botones redondos de cada partido se apilan para que los nombres respiren; "Árbitro: …" en tamaño de metadato.
  - GPT puso `sk-score__value` en los marcadores chicos de las listas; esa clase es del marcador de la captura arbitral y la usan las pruebas (3 pasos fallaban por modo estricto). Se quitó.
- **Otros pendientes cerrados por Claude:** T-24 (la lista del árbitro usa la zona horaria de la organización) y T-25 (ya existía: "Activar credenciales" en Pendientes). S-01 parcial: el Worker de pruebas manda CSP calculada del build, HSTS y COOP; se probaron las páginas públicas sin violaciones.
- **T-23 (asignar árbitro por jornada):** GPT-6.2-Astra lo empezó y llegó a su límite (se reinicia a las 10:30 PM). Claude lo terminó: errores en español con `friendlyError` y, además, se omiten los partidos que empiezan a la misma hora que otro de la lista, porque un árbitro no puede estar en dos canchas (la BD no lo valida; candidato a regla en la RPC). Probado en navegador: jornada 8 asignó 5 y avisó de 5 simultáneos.
- **S-03:** `pnpm audit --prod --audit-level high` en CI (hoy sin vulnerabilidades) y Dependabot semanal agrupado. **S-01:** `scripts/hosted/write-headers.mjs` genera `_headers` para producción con la misma CSP.

## D-09 · Marcador premium compacto (2026-12-13, Codex)

- Los tokens, las superficies compartidas y el shell usan negro con verde, bordes finos y sombra corta. La navegación móvil conserva los nombres de destino en botones circulares de 48 px. La credencial conserva el fondo claro y la zona blanca del QR.
- `Scoreboard`, `ScoreRow` y `Crest` se usan en Partidos, el panel de organización, el árbitro, el portal y la liguilla. Partidos agrupa por competencia y abre las acciones al buscar un equipo o revisar un acta. Player Plus y Mi historial usan el mismo disco de equipo. En Mi credencial el acceso a Player Plus queda en la navegación para evitar el enlace duplicado.
- El resumen abre con cronología, tabla «Totales por equipo» y los registros disponibles según el perfil. Las pestañas permiten concentrarse en jugadas o estadísticas. Los autogoles se muestran bajo el equipo beneficiado. El panel de vista previa reutiliza los partidos, plantillas y credenciales ficticios existentes.
- Pasaron `pnpm typecheck`, `pnpm test`, `npx vite build` en `apps/web` y el build con `--mode preview`. Vite mantiene el aviso de tamaño del paquete principal. Una comprobación del HTML renderizado con React verificó las filas con «vs» y «1 – 1», los controles de penales antes y después de guardarlos, el enlace arbitral, los escudos, los autogoles y las variantes pública y privada del resumen.
- Para Claude quedan la E2E completa y la revisión visual a 360, 390 y 1440 px. Comprobar consola, desbordamiento horizontal y diez filas completas de la plantilla a 360 × 900. Playwright encontró Chromium, pero el entorno denegó la operación de socket al iniciarlo. La prueba de humo está intacta.
- Los cambios están en el árbol de trabajo compartido, sin commit. El entorno monta `.git` en solo lectura e impidió crear la rama `codex/d09-marcador-compacto`.

## D-08 · Cierre de Claude, escudos y correos (2026-12-12)

- **Quién hizo qué.** GPT-6.2-Astra (Codex) completó la fase 1 (Partidos, resumen e inicio del árbitro) y parte de la fase 2 (tokens oscuros globales, lateral, panel, escudos en `Crest`, editor de escudos en Editar liga). Llegó a su límite de uso ("try again at Dec 13th, 2026 1:13 AM") y Claude terminó, como pidió el propietario.
- **Claude:** migración `20261217002600_team_logos.sql` (bucket público `team-logos`, 300 KB, PNG/JPG/WebP, sin SVG; políticas por organización y `sports.manage`; trigger que valida que la ruta sea del mismo equipo y que el archivo exista) con 6 pruebas; `lib/team-logos.ts`; escudos opcionales en Armar liga (se suben después de publicar); inicio público en oscuro; correos `admin+etiqueta@silkkasports.com.mx` en contacto, pie y legales (`lib/contact.ts`); búsqueda de Partidos que elige pestaña; captura arbitral compacta a 360 px; tarjetas amarilla y roja con color real (decisión de Claude: son información del partido, no decoración, y un árbitro no debe confundirlas); tarjeta "Armar liga" sin cortes en pantallas bajas.
- **Pruebas:** ver `docs/TESTING.md` (2026-12-12). E2E 40/40, BD 203/203, unitarias 105.
- **Pendiente del propietario:** confirmar la ortografía del dominio (se usó **silkkasports.com.mx** para correo y **silkkasports.com** para la web; por voz se entendió "silcasports") y crear en Google Workspace las etiquetas `contacto`, `ventas`, `soporte`, `facturacion`, `privacidad`, `seguridad`.
- **Siguiente con GPT** (cuando se reinicie su límite): pulir lo que el propietario marque en su revisión.

## D-08 · Estadio nocturno (2026-12-12, Codex)

- Partidos del organizador, resumen privado e inicio del árbitro comparten un escenario de vidrio ahumado con luz inferior verde. El carrusel sigue los filtros, y la lista agrupa partidos por competencia con los formularios y acciones a la vista.
- El resumen dibuja la cancha con la sede disponible y organiza las jugadas por equipo. El portal conserva la variante compacta clara. La captura arbitral conserva su interfaz.
- Pasaron `pnpm typecheck`, `pnpm test` y los builds de producción y preview de Vite. El build de producción mantiene el aviso de tamaño del paquete principal.
- Se verificó el HTML generado por React con partidos ficticios, incluidos los textos de marcador, las acciones de actas empatadas, el orden de enlaces arbitrales y las dos variantes del resumen.
- Pendiente para Claude: E2E y revisión visual a 360, 390 y 1440 px, incluido el desbordamiento del documento y la consola. El entorno de Codex impidió iniciar Chromium por permisos de sockets.

## D-07 · Panel según la imagen de referencia del propietario (2026-12-10, Claude)

- El propietario envió la imagen y pidió "literalmente este diseño con nuestro verde". Descripción en `docs/design/BRIEF_D07.md`.
- Panel de la organización: "Bienvenido a" + nombre en itálica, 5 indicadores (Ligas, Equipos y Jugadores con % del plan en color y texto, Credenciales activas con % de jugadores, Partidos), bento con Resumen de la liga (jornada actual y avance real del torneo en curso), Equipos (escudos con color e iniciales), Próximos partidos, Jugadores, Pendientes (actas, registros y credenciales por activar, con casilla marcada cuando están al día) y Acciones rápidas (solo laptop, nombres distintos a la barra lateral).
- Panel derecho (con permiso de credenciales): credencial clara con logo, foto, nombre, ID y QR real de la última credencial activada; si la organización no tiene credenciales activas muestra al jugador más reciente marcado "Sin activar" (QR atenuado). Equipo, posición, número y vigencia van fuera de la tarjeta.
- Lateral: logo más grande, botón de contraer abajo, píldora verde con brillo, tarjeta "Armar liga" (mismo enlace con el mismo nombre).
- Componentes nuevos en `components/OrgOverview.tsx`; `BrandMark` en `@silkka/ui`. El ID mostrado se deriva del id del jugador (`playerCode`); la fase 5 decidirá el formato definitivo.
- Pendiente de la referencia: tira de días en la barra superior, buscador y notificaciones (no existen aún), fotos y logotipos reales.

## D-07 · Fase 4 · Dashboards por rol (2026-12-10, Claude)

- GPT llegó a su límite de uso; el propietario pidió que Claude siguiera ("Sigue tú Claude"). Claude implementó la fase 4.
- Lateral: el logo ya no choca con el botón de contraer. Solo el destino actual va en verde; "Organizaciones" queda con una marca lateral sutil cuando hay un enlace de la organización activo, y "Armar liga" pasa a verde suave.
- Panel de la organización: el bloque oscuro se reemplazó por un bento claro con tarjetas de métrica (ícono, valor, uso del plan y estado visible: Disponible / Próximo al límite / Límite alcanzado). "Resultados por aprobar" es la tarjeta verde destacada cuando hay pendientes. Los accesos rápidos son claros (sin variante oscura).
- Árbitro: resumen "Por capturar / Terminados" y filtro horizontal por fecha ("Todos" por defecto, día elegido en verde, `aria-pressed`). Escudos claros.
- Inicio, Mis organizaciones y Superadmin: tarjetas con íconos Lucide. Medidores de torneos, administradores y credenciales con estado (`meterStatusFor` en `@silkka/ui`).
- Emojis reemplazados por íconos: jugadas (portería y tarjetas de color, `components/EventIcon.tsx`), trofeos de campeón y estados vacíos. La E2E esperaba "⚽ Gol de…" en el aviso de deshacer; ahora espera "Gol de…".
- Sin cambios de lógica, BD, permisos ni precios. Player Plus y la credencial quedan para la fase 5.

## D-07 · Fase 3 · Estructura compartida de la app (2026-12-10)

- Codex entrega el lateral claro y contraíble, las barras superior e inferior y los diálogos. La preferencia persiste en el navegador. Se conservan los destinos por rol y los nombres accesibles del lateral compacto. Detalles en `docs/design/AUDITORIA_D07.md`, sección «Resultado Fase 3».
- Pasaron `pnpm typecheck`, `pnpm test` y el build de Vite en `apps/web/dist-codex`. Vite avisó del tamaño del JS principal. Se comprobó también el HTML de navegación con membresías ficticias.
- Para Claude quedan la revisión visual a 360 px y escritorio y la E2E, en particular las diez filas arbitrales y los tooltips por teclado. El entorno rechazó iniciar Chromium y abrir un servidor local. La auditoría registra además la coincidencia previa del nombre «Player Plus» en Mi historial y la navegación.
- Revisión de Claude: diff de Layout correcto (mismos destinos, permisos y nombres; "Mi cuenta" del encabezado oculto en laptop para no duplicar). Capturas a 390 y 1440 px OK. Para la fase 4: el logo choca con el botón de contraer y "Organizaciones" queda resaltado a la vez que el enlace de la organización. Las fases 1-2 pasaron la E2E completa 40/40. E2E de la fase 3: 39/40; en celular el ícono de cuenta del encabezado duplicaba "Cuenta" de la barra inferior (modo estricto). Claude quitó el ícono y el paso pasa. GPT llegó a su límite de uso al iniciar la fase 4 (sin cambios).

## D-07 · Auditoría y base compartida para revisión de Claude (2026-12-10)

- Codex entrega las fases 1 y 2. Inventario y resultados en `docs/design/AUDITORIA_D07.md`. Guía de uso en `docs/DESIGN_SYSTEM.md`. La implementación está en `packages/ui/src/{tokens.css,components.css,index.tsx,premium.tsx}`.
- Verde corporativo `#8bfb1b`. El modo claro es la base de los tokens. Layout aún elige el tema de cada ruta y shell conserva sus reglas D-06. La pista del medidor admite texto de estado opcional para distinguir cupos de comparaciones o días de entrenamiento.
- `pnpm typecheck`, `pnpm test` y `cd apps/web && npx vite build` terminaron con salida 0. Vite avisó del tamaño del JS principal. Se comprobó el HTML/ARIA de los estados compartidos.
- Revisión de Claude: diff correcto (verde intacto, API retrocompatible), typecheck y 98 + 7 unitarias OK, capturas a 390 y 1440 px sin roturas. E2E completa tras reset: 40/40.

## Rediseño de la app con detalles de cristal (D-06) · Claude (2026-12-10)

- Pedido del propietario: diseñar "el software en sí" (celular y laptop) con detalles de cristal líquido según sus referencias, y que las maquetas de la portada sean fieles a la app.
- Estilos de la app en `src/shell.css` (solo con `html[data-shell="app"]`, que pone `Layout`). Respeta `prefers-reduced-transparency`.
- Laptop (≥1160 px): barra lateral `aside.app-side` con navegación general y la de la organización desde `orgLinks()` de `lib/orgAccess.ts` (contadores de actas y registros; `aria-label` explícito para que el nombre sea "Registros por revisar (1)" / "Partidos (N por aprobar)"). La barra superior solo muestra el selector de espacio; el panel oculta su mosaico de accesos para no duplicar enlaces.
- Celular/tableta: `nav.app-bottom` flotante con botón central (Actas del organizador con globo de pendientes, Partidos del árbitro, Credencial del jugador). Al organizador con Partidos se le quita Tienda de la barra (sigue en el menú de Inicio).
- Pantallas: panel en bento (`.org-hero` + `.org-actions`), `MatchTile` en Mis partidos del árbitro (el nombre accesible es "Capturar: X vs Y" o "Ver resumen: X vs Y"), partidos del organizador y credencial tipo pase.
- Portada: `AppFrame` y `Phones` copian las pantallas nuevas.
- Pruebas: typecheck ✅, unitarias 98 + 7 ✅, E2E completa tras `db reset` **40/40** ✅. Publicado en el sitio de pruebas (Worker, 58 archivos). Sin cambios de BD.
- Pendiente: visto bueno del propietario.

## Nueva portada del sitio público (D-05) · Claude (2026-12-10)

- Pedido del propietario: "Pule el sitio público" con sus maquetas y referencias (Nike, club de pádel, estadísticas, Miricast). Se rehízo la portada en `pages/Home.tsx` + `home.css`; la anterior (`Landing()` de `Landing.tsx`) se retiró. `HowItWorks` y `About` siguen en `Landing.tsx`.
- Estructura: cada `section` es hija directa de `main` con un solo `.h-wrap`; el cierre vive en el pie (`footer.closing`, `HomeClose` lo dibuja `Layout` solo en `/`). En la portada el encabezado es fijo en computadora y el contenedor mide lo mismo que header y pie (márgenes de 96 px a 1440).
- Datos: precios, días de prueba, equipos y credenciales salen de `plans`; Player Plus de `benefit_programs`. El resto (equipos, jugadores, acta, equipo de trabajo) es ficticio y se rotula "Ejemplo".
- Guía de diseño (`design-taste-frontend`, 3 rondas): de 93 FAIL en la portada vieja a **OPEN 4**, los cuatro de altura en celular (#silbatazo, #producto, #roles, #como-funciona miden 2 pantallas de 844 px y la guía cuenta 2.17 con su pantalla de 778). Excepciones registradas en `apps/web/.taste-skill/waivers.json` (no versionado): `div#root` (React) y el aire entre precios y preguntas en celular.
- Fotos: no hay fotos de terceros. La del árbitro (Wikimedia, CC0) se descargó corrupta y Wikimedia bloqueó más descargas (429), así que la sección usa el acta del producto. **Pendiente del propietario:** fotos propias de jugadores, partidos y uniformes para sumar a la portada y la tienda.

## Resumen de partidos terminados (T-34) · Claude (2026-12-09)

- Pedido del propietario al mostrar la app: tras finalizar un partido no había historial con lo que pasó.
- RPC `match_report` (migración 2500, `security definer`, `search_path = ''`): personal con `sports.manage`/`results.manage`, árbitro asignado, entrenadores de los dos equipos y superadmin. Jugadas no anuladas, registrados no rechazados, notas y zona horaria. Para cualquier otro responde `match_not_found`.
- UI: `/partido/:id/resumen` (`MatchReportView`); árbitro con sección **Partidos terminados**; organizador con enlace en Por aprobar y Jugados; portal con **Ver resumen** en Resultados usando solo vistas públicas.
- Pruebas: 197/197 BD, 42/42 E2E.

## Imágenes de jornada en el portal (T-33) · Claude (2026-12-09)

- Pestaña **Imágenes** en el portal público: Resultados, Tabla general y Goleo individual por jornada, en 1080 × 1350 con los colores de la organización. Se dibujan en el navegador con datos públicos, sin almacenamiento ni servicios externos. Descargar y Compartir.
- La tabla y el goleo se cortan en la jornada elegida. La imagen de resultados marca "Parcial" si faltan resultados. Solo fase regular; la liguilla ya tiene su cuadro en el portal.
- Pruebas: 7 unitarias web, 194/194 BD, 41/41 E2E. Aún no está desplegado en el sitio de pruebas.
- **Pendiente del propietario (2026-12-09):** reconsidera limitar las ligas a 1/3/10 (hoy ilimitadas); definiciones de cobranza y gastos registradas en T-32; idea de **Coach Pro** con IA (entrenamientos por cuestionario, calendario y posiciones), que requiere un servicio de IA de pago y una solicitud de gasto antes de construirla.

## Torneos por plan, torneo extra y credenciales por torneo (T-28, T-29) · Claude (2026-12-09)

- Decisiones del propietario (2026-12-08):
  - ligas ilimitadas;
  - 1/3/10 torneos **al mismo tiempo**;
  - el torneo terminado libera el lugar y queda como registro;
  - torneo extra de $300 con IVA incluido, pago único;
  - "les damos las credenciales que tiene su plan para el torneo y las demás se cobran por separado".
- Migración `20261215002400_competition_slots.sql`:
  - `plans.max_active_leagues` pasa a nulo (ilimitadas). Nuevas columnas `max_active_competitions` (1/3/10) y `extra_competition_price_cents` (30000).
  - Torneo en curso = `status = 'active'` y `finished_at` nulo. El disparador `competitions_plan_slots` revisa el límite al crear o reactivar.
  - Sin lugar libre, el disparador usa una compra de `competition_extras` sin usar y la liga con `competitions.extra_id`, que solo él escribe. La compra guarda `competition_id` y `used_at` sin FK, para que borrar el torneo no la libere.
  - `finish_competition(p_competition)` necesita `sports.manage`.
    - No procede con partidos en juego o actas por revisar (`competition_pending_matches`).
    - Cancela los programados y suspendidos, marca `finished_at` y deja `competition.finish` en `audit_log`.
  - `matches_guard_competition_open`: no se inicia un partido de un torneo terminado o archivado (`competition_closed`).
  - `purchase_extra_competition(p_org)` necesita `finance.manage` y es pago simulado. Rechaza una segunda compra mientras haya una sin usar (`extra_competition_available`).
  - `competition_slots(p_org)` alimenta el panel.
- Credenciales (T-29): el cupo incluido de 12 meses es `included_credentials × torneos que cuentan`. Cuentan los torneos en curso y los creados en 12 meses con al menos un partido oficial. Así, crear y archivar torneos vacíos no regala credenciales. Cada credencial sigue siendo por jugador, 12 meses y en toda la organización.
- Excepción documentada: si se corrige el resultado de una final y el campeón se borra, el torneo vuelve a quedar en curso sin pasar por el límite. Es una corrección, no un torneo nuevo.
- Interfaz:
  - recuadro "Torneos de tu plan" en el panel, con compra en dos pasos;
  - indicador "Torneos en curso";
  - insignia "Extra" en la lista de torneos;
  - "Terminar torneo" en la página del torneo;
  - textos en Precios, preguntas frecuentes, Credenciales y Superadmin.
- Pruebas de BD: `league-builder` usa un plan oculto `pruebas_sin_limite` creado por la propia prueba con `is_public = false`.

## Varias ligas por jugador, historial por torneo e inicio a la hora (T-27, T-30) · Claude (2026-12-08)

Decisiones del propietario (2026-12-08):
- Un mismo jugador puede jugar en varios torneos. Lo único que no puede es estar en dos equipos del mismo torneo a la vez.
- Ningún partido se inicia antes de su hora programada. No arranca solo: lo inicia el árbitro, y solo a partir de esa hora.
- Le gusta la inscripción en línea con foto obligatoria, ligada al QR, y con cuenta obligatoria para entrar a la plantilla. Pidió que **se le defina antes de implementarla**: la propuesta está abajo.
- Cobranza a equipos: le interesa, y preguntó si Silkka cobra por multa. Respuesta: no. Silkka no cobra por multa ni custodia dinero; solo registra adeudos y pagos que la liga cobra directamente.
- Las imágenes de resultados, tabla y goleadores no se envían por WhatsApp: se publican en la página de la liga o del torneo, en el portal.

Modelo (migración `20261214002300_multi_league_players.sql`):
- Los equipos son de una liga, y todos los torneos de esa liga se juegan con esos equipos. Por eso la regla se aplica por liga: **una inscripción activa por liga**. Cubre "no dos equipos del mismo torneo".
- Cada inscripción es una fila de `players` con su equipo, número, credencial (QR), foto, sanciones y su lugar en el plan. Las inscripciones de una persona comparten `athlete_id`.
- Se quitó `unique(organization_id, athlete_id)`.
- El disparador `players_guard_league` aplica la regla en todos los caminos: alta, transferencia, reactivación e insert directo. Responde con el hint `player_same_league`.
- Ese mismo disparador impide ligar a mano una identidad de otra organización (código 42501).
- `register_player_in_team(p_player, p_team, p_jersey)`:
  - copia los datos personales;
  - no copia la foto (vive en Storage por inscripción);
  - si la cuenta está vinculada, agrega su membresía al equipo nuevo;
  - registra `player.register` en la bitácora.
- Historial con `app.athlete_history`. Solo cuenta partidos con resultado oficial y eventos no anulados.
  - `player_history`: personal de la organización.
  - `public_player_history`: anónimo; goles y PJ, solo de torneos públicos.
  - `my_player_history`: el jugador con cuenta ve sus goles.
  - `my_player_metrics`: PJ, tarjetas y promedios, solo con Player Plus activo (hint `player_plus_required`).
- Web:
  - **Jugadores**: el editor tiene "Inscribir en otra liga" (solo ofrece equipos de otras ligas) e "Historial por torneo". La plantilla muestra "También en…" y el nombre de la liga cuando hay varias.
  - **Portal**: al tocar a un goleador se ven sus goles por torneo.
  - **Mi credencial**: "Mi historial", con promedios solo para Player Plus.
- Limitación conocida: si la persona reclama su cuenta con varias inscripciones ya creadas, solo recibe la membresía del equipo de la invitación. Igual ve todas sus inscripciones, porque RLS usa `athlete_id`.

Inicio a la hora (migración `20261213002200_match_kickoff_time.sql`):
- El disparador `matches_guard_kickoff` bloquea pasar de scheduled a in_progress antes de `scheduled_at` o sin fecha. Responde con los hints `match_too_early` y `match_not_scheduled`.
- Un reloj iniciado sin señal tampoco puede marcar un inicio previo a la hora; la tolerancia es de 1 minuto.
- `Referee.tsx`: el botón queda deshabilitado con la hora programada. Si el servidor rechaza un inicio sin señal, el reloj local vuelve a cero.
- Seed: el calendario se recorre a la fecha de carga, en semanas completas. La jornada 7 cae el sábado pasado.

Propuesta para el propietario: **inscripción en línea con foto y QR** (no implementada; espera su confirmación):
1. El organizador genera un **link de inscripción por equipo**, con vigencia y cupo, y el delegado lo comparte en el grupo del equipo.
2. El jugador abre el link y **crea su cuenta**: correo confirmado y aceptación de términos. Si ya tiene cuenta de Silkka (juega en otra liga), entra con ella y se conserva **su mismo historial**.
3. Llena sus datos: nombre, apellidos, fecha de nacimiento, apodo, posición y número deseado. **La foto es obligatoria**: se toma con la cámara o desde la galería, se recorta a cuadro y se comprime en el teléfono; se pide la cara visible, sin lentes oscuros ni gorra.
4. Queda **pendiente de aprobación**. El organizador revisa foto y datos y aprueba o rechaza con motivo. Al aprobar, entra a la plantilla y ocupa su lugar en el plan.
5. **QR**: Silkka lo genera al aprobar.
   - Contiene solo un código aleatorio: ningún dato personal.
   - Lo ve únicamente el jugador con su sesión, en "Mi credencial", y funciona sin señal.
   - Al escanearlo, el árbitro ve **la foto**, nombre, equipo y si está suspendido. La foto es lo que impide que otro use una captura del QR.
   - El organizador puede invalidarlo y generar otro cuando quiera.
   - Está vigente con su credencial incluida en el torneo (T-29).
6. Si el jugador cambia su foto después de aprobado, vuelve a revisión.
7. Menores de 18: los inscribe su madre, padre o tutor desde su propia cuenta (recomendado), o quedan para una fase posterior.
- Preguntas abiertas para el propietario:
  - ¿Aprueba solo el organizador, o también el delegado o entrenador del equipo?
  - ¿Cómo se manejan los menores?
  - ¿Foto solo con cámara en el momento, o también de la galería?

## Jugadores: editar, transferir, baja y borrar (T-26) · Claude (2026-12-08)

- Migración `20261212002100_player_management.sql`: `update_player(p_player, p_data)`, `set_player_active(p_player, p_active)`, `delete_player(p_player)`. Permiso `sports.manage` y suscripción escribible; todo queda en `audit_log` (solo ids, sin datos personales).
- Transferir: el historial lo guarda `players_team_history`; la membresía `player` de la cuenta vinculada se mueve al equipo nuevo y se revocan invitaciones pendientes del perfil. Eventos de partidos ya jugados conservan su `team_id`.
- Baja = `status archived` (libera cupo; quita la membresía del jugador). Reactivar revisa cupo del plan, equipo activo y número libre.
- Borrar solo sin historial (eventos, registros, sanciones, credenciales, finanzas). Si tiene foto, la RPC responde `player_has_photo` y el cliente la quita de Storage y reintenta. La identidad global (`athletes`) se borra solo si quedó huérfana y sin cuenta.
- `Players.tsx`: editor por jugador dentro de la plantilla y sección "Dados de baja".
- Tipos: se agregaron a mano las 3 funciones nuevas en `packages/types` (el generador actual quita los ajustes manuales de nulabilidad de otras RPC; no regenerar a ciegas).
- `tests/e2e/smoke.mjs`: `STEP` acepta varios pasos separados por `|`.
- Decisiones del propietario (2026-12-08): **ligas ilimitadas** en todos los planes; el límite 1/3/10 es de torneos **al mismo tiempo**: al terminar uno puede abrir otro; uno adicional encima del límite se paga aparte ($300 IVA incluido).
- Pendiente: T-28/T-29 (T-27 quedó resuelto arriba).

## Temporada completa: liguilla, penales y campeón · Claude (2026-12-08)

- Petición del propietario: hacer el recorrido completo de una temporada (crear liga → equipos → jugadores → calendario → partidos → tabla → liguilla → campeón) y corregir lo que falte.
- Huecos encontrados y corregidos:
  1. No había forma de armar la liguilla, registrar penales ni marcar campeón.
  2. No se podía asignar árbitro desde el panel.
  3. Partidos sin fecha no se podían fechar.
  4. Se pedía dos veces aceptar documentos legales.
  5. Correos de Auth en inglés.
  6. Slug de liga con sufijo aleatorio.
  7. Tiempo reservado F7 igual al de juego.
  8. El portal mezclaba torneos.
- Migración `20261211002000_season_flow.sql`:
  - columnas `playoff_round/slot`, `shootout_*`, `playoff_seeds`, `champion_team_id`, `finished_at`, protegidas por disparador (solo vía RPC con `silkka.playoff_rpc`);
  - motor `app.playoff_advance` idempotente y disparador de progreso;
  - RPC `start_playoffs`, `cancel_playoffs`, `set_match_shootout`, `org_referees`, `assign_match_referee`;
  - `app.league_slug` y `publish_league` redefinida;
  - `public_matches` con columnas de liguilla (penales solo si el resultado es oficial).
- Web: `Tournament.tsx` (tabla, sembrado, cuadro, campeón); Partidos con árbitro, penales y "Poner fecha"; Referee con penales; portal con selector de torneo y pestaña Liguilla; Dashboard con torneos por liga; `SignedInLegalGate` aplica el consentimiento guardado al registrarse.
- Verificado:
  - typecheck;
  - 98 + 4 unitarias;
  - 170/170 BD tras reset (`season-flow.test.ts` nuevo; `review-001` actualizado por las columnas nuevas de `public_matches`);
  - E2E 36/36 con cámara simulada; el paso nuevo es "Temporada: tabla, liguilla con penales, final automática y campeón en el portal", y los pasos de registro ahora exigen que no reaparezca la aceptación legal.
- Sitio de pruebas: migración 2000 aplicada (tras un 502 temporal de la API de Supabase) y Worker actualizado; portal de Libre Varonil carga sin errores. Vista previa actualizada. Las plantillas de correo en español NO se aplicaron: el plan gratis de Supabase exige SMTP propio (decisión del propietario).
- Pendiente:
  - asignar árbitro en bloque por jornada;
  - lista del árbitro en la zona horaria de la liga;
  - aviso en el panel de jugadores sin credencial;
  - las ligas viejas conservan su slug con sufijo.

## Reloj del partido, quitar goles y tiempo agregado · Claude (2026-12-08)

- Petición del propietario: quitar goles marcados por error; que solo se anote con el partido iniciado; reloj al iniciar; partidos de 1 hora configurables por liga/torneo; aviso de tiempo agregado (3/5/7) 2 min antes de cada final; fin solo con "Finalizar partido"; captura de goles más fluida.
- Migración `20261210001900_match_clock.sql`:
  - `matches.clock` (jsonb validado por `app.check_clock`, nunca retrocede de fase); `referee_set_clock` pasa el partido a `in_progress`.
  - `app.match_play_minutes` (torneo → liga → 60) y RPC `match_play_minutes`.
  - `void_match_events` (marca `voided`).
  - La política de inserción del árbitro exige `in_progress`; `submit_match_result` exige reloj `finished` al árbitro (el staff no cambia).
  - Disparador que borra el reloj al volver a programado, suspender o cancelar. "Devolver al árbitro" en Partidos ahora deja el partido `in_progress` con el reloj final.
- `packages/shared/src/match-clock.ts` (reloj por marcas de tiempo, formatos de juego, fusión local/servidor) y `OfflineEventQueue.remove`.
- `Referee.tsx`: orden de sincronización registros → reloj → eventos → anulaciones; ya no recarga la plantilla tras cada evento; copia sin señal (`fromCache`) no reinicia el reloj local.
- Verificado: typecheck; 95 + 4 unitarias; 165/165 BD tras reset (`match-clock.test.ts` nuevo; pruebas previas del árbitro ahora inician el reloj con `playClock`); E2E 35/35 con cámara simulada, incluido el partido completo con reloj falso de Playwright.
- Sitio de pruebas: migración 1900 aplicada y Worker actualizado (comprobado "Iniciar partido" con el árbitro de Cumbres). Vista previa actualizada.
- Pendiente: que el portal público muestre el minuto en vivo; corregir el "tiempo reservado de cancha" de ligas viejas F7 (60 min con juego de 60).

## Reprogramar y suspender partidos (T-04) · Claude (2026-12-07)

- Migración `20261209001800_match_reschedule.sql`: tabla `match_schedule_changes` (RLS forzado, auditoría, tenant inmutable) y RPC `reschedule_match` (permiso `results.manage`, suscripción activa, solo desde `scheduled`/`suspended`/`cancelled`, fecha de ayer a +2 años, sede de la organización, cancha ≤ `fields_count`, choques de equipo y cancha con `lock_schedule`). Regresa el partido a `scheduled`.
- `packages/shared/src/match-time.ts`: conversión entre `datetime-local` y la zona horaria de la liga (probado con Tijuana y horario de verano).
- UI `/panel/:orgId/partidos` (`Matches.tsx`): reutiliza `approve_match_result`, `set_match_status`, `correct_match_result` (administrativo) y `void_match_result`.
- Verificado: typecheck; 89 + 4 unitarias; 159/159 BD tras reset (4 nuevas en `match-reschedule.test.ts`); E2E 34/34 con cámara simulada (paso nuevo: suspender → reprogramar → aparece "Reprogramado").
- Sitio de pruebas: migración 1800 aplicada, Worker actualizado y comprobado con la cuenta de organizador. Vista previa actualizada (aprobar acta probado).
- Pendiente menor: el seed tiene actas "aprobadas" con fecha 2027, por eso "Jugados" muestra partidos futuros en el demo.

## Suspensiones automáticas por tarjetas · Claude (2026-12-07)

- Migración `20261209001700_card_suspensions.sql`: columnas `source`, `competition_id`, `auto_key` (única), `cancelled_at/by` en `sanctions`; `app.sanction_served`, `app.player_is_suspended` (redefinida), `app.discipline_rule`, `app.apply_card_sanctions` y disparador `matches_card_sanctions`; RPC `org_sanctions`, `add_sanction`, `cancel_sanction`, `set_discipline_rules`, `discipline_rules` (permiso `results.manage`; lectura también con `sports.manage`).
- Decisión: "cumplido" = partido del equipo aprobado después de crear la sanción (y jugado después del partido de origen). El seed tiene partidos ficticios aprobados con fecha 2027; por eso se exige `approved_at <= now()`.
- No se generaron sanciones retroactivas para actas ya aprobadas (evita suspender jugadores demo en el sitio de pruebas).
- UI: `/panel/:orgId/sanciones` (`Sanctions.tsx`) y aviso ámbar en `MatchCheckin.tsx`.
- Verificado: typecheck; 90 unitarias; 155/155 BD tras reset (5 nuevas en `card-suspensions.test.ts`); E2E 33/33 con cámara simulada (paso nuevo: sanción manual → el árbitro ve "Jugador suspendido" → anulación).
- Sitio de pruebas: migración 1700 aplicada y Worker actualizado. Vista previa actualizada.
- Siguiente: reprogramar/suspender partidos.

## Importar jugadores (T-02) y palomita al escanear · Claude (2026-12-07)

- Pedido del propietario: al detectar el QR, ~1 s "cargando" y luego palomita verde. Hecho en `MatchCheckin.tsx` + `credentials.css` (respeta `prefers-reduced-motion`).
- Pedido del propietario: importar jugadores desde Excel detectando nombre, apellido, número y apodos. Lectura sin dependencias nuevas en `packages/shared/src/spreadsheet.ts` (CSV con detección de separador y Windows-1252; XLSX con `DecompressionStream`) e interpretación en `player-import.ts` (encabezados, nombres mexicanos, apodos, fechas dd/mm/aaaa y seriales de Excel, posiciones). Pantalla `/panel/:orgId/jugadores` (`Players.tsx`).
- Migración `20261209001600_player_import.sql`: `import_players(p_org, p_rows)` SECURITY DEFINER con `search_path = ''`, todo o nada. Pruebas en `supabase/tests/player-import.test.ts` (5).
- `.xls` antiguo, `.ods` y `.numbers` piden guardar como .xlsx o .csv. Límite 5 MB y 500 jugadores por archivo.
- Verificado: typecheck, 90 unitarias (86 shared + 4 web), 150/150 BD tras reset, E2E 31/32 con cámara simulada; el único fallo fue el intermitente "Escenas, órbita… 1366 px" (aislado: 2/2 y luego 1/2; no toca esta entrega). El paso nuevo de importación pasó.
- Sitio de pruebas: migración 1600 aplicada y Worker actualizado. Comprobada la detección con un CSV ficticio (sin guardar). Vista previa de claude.ai actualizada; allí la importación funciona solo en pantalla.
- Pendiente de la siguiente tarea: suspensiones automáticas por tarjetas, luego reprogramar/suspender partidos.

## T-09 Fotos de jugadores y señal al escanear · Claude (2026-12-07)

- El propietario probó el QR real en su celular: "jaló perfecto", pero no se sentía cuando leía. Se agregó vibración, tono, destello y desplazamiento a la tarjeta.
- Migración `20261208001500_player_photos.sql` y pruebas en `supabase/tests/player-photos.test.ts` (9 pruebas: escritura, rutas inválidas, menores, lectura por rol, aislamiento, bucket privado).
- Verificado: typecheck, 76 unitarias, 145/145 BD tras reset, E2E 31/31 con cámara simulada. Una corrida previa tuvo un fallo intermitente en "Escenas, órbita… 1366 px" (foco); pasó 3/3 aislado y 31/31 en la corrida completa siguiente.
- Sitio de pruebas actualizado (migración 1500 + Worker). Verificado allí: el organizador sube la foto y el árbitro la ve al leer el QR. La foto ficticia se retiró.
- El partido demo de Cumbres quedó aprobado tras la prueba del propietario. `supabase/snippets/reset-demo-checkin-match.sql` lo reabre (programado a +20 h).

## Versión de pruebas en internet · Claude (2026-12-07)

- Aprobada por el propietario ("haz lo que necesites", sin compras). Supabase Free (14 migraciones + seed, contraseñas demo rotadas) y Cloudflare Worker `silkka-pruebas`. Detalles en `docs/HOSTING.md`.
- Verificado contra el sitio real: jugadora entra y ve su QR en laptop; árbitro en celular emulado con cámara simulada lo escanea, confirma y el registro queda "sincronizado" en la BD. Se borró ese registro después.
- Demo en claude.ai: router en memoria y sin view transitions; probado tocando 12+ veces dentro de un iframe sandbox en un Pixel emulado sin recargas ni errores. Artefacto versión `1796673577-5f58`.

## Lectura de QR desde foto y demo probable · Claude (2026-12-07)

- `CredentialScanner` agrega un input de archivo (`decodeQrImage`, jsQR con `attemptBoth`) junto a la cámara. La vista previa (artefacto de claude.ai) bloquea `getUserMedia`, así que esta es la vía para probar ahí; también ayuda en campo si se niegan permisos.
- Vista previa: tokens ficticios por jugador y `token_sha256` real en `demoCapture`; el árbitro puede registrar en la demo sin escribir en localStorage.
- Verificado: typecheck, 76 unitarias, 136/136 BD tras reset, E2E 30/30 con cámara simulada, prueba Playwright de la demo (QR de Mi credencial → foto → "Registro guardado para Camila Ficticia"). Artefacto republicado (versión `1796671421-0c63`).
- La prueba real entre dos dispositivos con sincronización necesita una versión de prueba en internet (Supabase gratis + Cloudflare Pages gratis) con aprobación del propietario.

## REQUEST-012 · Entrega de Codex (2026-12-07)

- Credenciales del organizador con saldo y precios de la RPC, paquetes simulados, selección por equipo, activación, renovación y reemisión. La ficha imprimible usa el diálogo del navegador. Mi credencial guarda la última consulta vigente por cuenta.
- El árbitro descarga la plantilla por cuenta y partido, incluida la huella SHA-256. El lector usa cámara trasera con `BarcodeDetector` o `jsQR`. El respaldo manual busca jugadores con vigencia. Los registros se envían antes de los eventos y la bandeja del organizador resuelve los pendientes. Se siguió la regla explícita de REQUEST-012 y la migración para suspensión con revisión.
- La migración 1400 y sus pruebas originales se conservaron. La interfaz muestra renovaciones futuras ya creadas para evitar repetir el cargo desde el directorio. Con el contrato actual, la reemisión del QR se refleja en el teléfono arbitral en la siguiente descarga. La integración de fotos privadas de Storage depende de T-09. Con rutas de foto del sitio, el árbitro guarda una copia local de las miniaturas compatibles cuando caben en la plantilla.
- Seed de Academia Cumbres con credenciales incluidas vigentes para sus 360 jugadoras, un partido en las próximas dos horas al cargar el seed y una cuenta ficticia de jugadora. El directorio muestra una renovación programable para la prueba de compra. Los ejemplos de la vista previa viven en su propio módulo.
- Verificación real: `pnpm typecheck`, `pnpm test` (76 pruebas), build normal, build de vista previa, sintaxis del E2E y `git diff --check` correctos. PostgreSQL 16 aislado aplicó las migraciones y el seed. Se comprobó saldo, compra, renovación, QR propio, huella arbitral, registro manual, gol autorizado, rechazo de gol sin registro y aprobación. Los datos de la vista previa quedaron fuera del build normal.
- Claude tiene pendientes la revisión cruzada, `pnpm test:db`, `pnpm test:e2e` con el seed recién cargado, el escáner en navegador y la revisión visual a 360 px y escritorio. `CHECKIN_CAMERA=1` agrega el paso con video ficticio. `SHOTS_DIR` habilita capturas.
- La rama del checkout es `claude/awesome-franklin-ejyjl0`. El montaje de `.git` impidió crear `codex/request-012`. La entrega queda en el árbol de trabajo, sin commit.

## REQUEST-012 · Auditoría de Claude (2026-12-07)

- Revisé las pantallas de credenciales, Mi credencial, la credencial imprimible, el registro del árbitro y la revisión del organizador, con capturas a 360 y 1366 px. El árbitro solo recibe la huella SHA-256, nunca el código en claro.
- **Ajustes:**
  - "Reemitir QR" y "Cancelar" pasan a botón secundario: reemitir invalida el código anterior y ya pide confirmación.
  - Se quitó el punto doble en la hora de descarga de la plantilla.
  - El E2E del árbitro sin conexión ahora espera a que el marcador se recalcule tras sincronizar registros y eventos. Antes había una carrera intermitente.
  - La prueba de ligas demo refleja que Cumbres exige registro.
- **Verificación real:**
  - `pnpm typecheck` correcto; 76 pruebas unitarias.
  - `pnpm test:db` **136/136** tras `db reset`. Si se corre justo después del E2E, sin reiniciar, quedan 7 omitidas por el estado que deja el E2E.
  - Build normal y de vista previa correctos.
  - E2E **30/30 dos veces** con `CHECKIN_CAMERA=1`: la cámara simulada de Chromium lee el QR con jsQR.
  - Sin datos de la vista previa en el bundle de producción. El texto `sb_secret_` que aparece es la validación de prefijos de supabase-js, no una llave.
- **Pendiente:** fotos de jugadores (T-09) para comparar la cara al escanear y prueba en teléfonos reales (iPhone y Android) con luz de noche.

## Credenciales, QR y REQUEST-005 · Auditoría de Claude (2026-12-07)

- **Migración 1400 (Claude):**
  - credenciales incluidas por plan y paquetes con pago simulado;
  - activación de 12 meses, todo o nada, protegida con un candado consultivo (advisory lock) por organización;
  - plantilla del árbitro con huella SHA-256 para validar sin señal;
  - registro idempotente con revisión del organizador;
  - eventos del acta solo para jugadores registrados.
- **Hallazgo de la auditoría, corregido en la 1400:** el armador guardaba `settings` y `rules` tal como los mandaba el cliente. Con eso, el organizador podía poner `require_checkin=false` y jugar sin comprar credenciales.
  - Ahora `app.protect_checkin_rule` conserva o quita esa clave para cualquier usuario que no sea administrador de la plataforma.
  - Hay una prueba de BD que lo cubre.
- **Otros ajustes:**
  - Pruebas: `review-001` incluye `field_number` (dato no sensible del portal), y `tenant-isolation` cuenta solo las organizaciones del seed, porque el armador publica ligas en paralelo.
  - `/inicio` pide los términos de organizador junto con los demás cuando la persona se registró eligiendo un plan. Antes eran dos pantallas seguidas.
  - En `smoke.mjs`, `STEP=texto` ejecuta un solo paso.
  - Tipos regenerados y datos de la vista previa con las columnas de credenciales.
- **Verificación real:**
  - `pnpm typecheck` correcto y 71 pruebas unitarias.
  - `pnpm test:db`: **134/134** tras `db reset`.
  - Build normal y de vista previa correctos.
  - E2E: **28/28** con la base recién reiniciada.
- **Dependencias para REQUEST-012:** `jsqr` (Apache-2.0) y `uqr` (MIT), gratuitas.

## REQUEST-005 · Entrega de Codex (2026-12-07)

- El panel incluye el asistente de siete pasos, borrador local por cuenta y organización, publicación con vista previa de jornadas y edición posterior de ligas, temporadas, competiciones, sedes y equipos. El motor compara disponibilidad, reservas, duración, fechas bloqueadas y zona IANA. Se guardan las plazas pendientes de la eliminatoria y se programan los cruces con dos equipos conocidos. El avance por resultados queda en T-19.
- La migración 1300 añade disponibilidad con RLS forzado, zona horaria, cancha y duración por partido. La publicación usa una sola transacción y tolera reintentos con el mismo UUID. La regeneración valida permisos y suscripción, comprueba cancha y equipo contra otros calendarios y reemplaza solo los partidos programados cuando todavía no hay actividad que lo impida.
- Pasaron `pnpm typecheck`, 71 unitarias, builds web normal y de vista previa, y la comprobación sintáctica del script E2E. PostgreSQL 16 independiente aplicó las migraciones hasta 1300 y el seed ficticio. La comprobación SQL cubrió publicación, cambio a zona de Tijuana, cupo, cancha inválida, rollback, reintento, regeneración y proyecciones del portal.
- Pendiente de Claude la revisión cruzada, la regeneración de tipos desde Supabase local, la suite de BD con la migración de credenciales, el E2E completo y la revisión visual en móvil y escritorio. El caso nuevo de humo crea una liga F7 de ocho equipos a 390 px, revisa ancho, abre el portal en una sesión anónima y regenera el calendario. Este entorno no dispone de Docker ni Chromium.
- `.git` impidió crear `codex/request-005`. Entrega en el checkout actual, sin commit.

## REQUEST-011 · Auditoría de Claude (2026-12-04)

- Revisé el código y las capturas a 360 y 1366 px. Corregí tres defectos en `cinematic.css`:
  - El carrusel de `/como-funciona` desbordaba la cuadrícula. Se corrigió con `min-width: 0` en los hijos de `.lp-role-guide`.
  - Las tarjetas "Para cada quien" cortaban palabras ("Organizad/or"). Dentro de la galería ahora usan una sola columna y no cortan palabras.
  - El detalle de la órbita era demasiado translúcido y dejaba ver las tarjetas de atrás. Ahora tiene un fondo casi opaco y un velo más oscuro con desenfoque.
- Verificación real:
  - `pnpm typecheck` y el build salieron bien.
  - E2E: la primera corrida dio 26/27 por una falla intermitente que no se repitió; la segunda dio 27/27.
  - Revisé con capturas la galería de roles y la órbita abierta.
- El CSP de la vista previa autoriza el script inicial por hash (sha256 calculado en `vite.config.ts`). Sin red y sin llaves en el bundle.
- Pendiente: medir el LCP en un dispositivo real, hacer el recorrido con lector de pantalla y sustituir las composiciones HTML por recursos profesionales cuando haya presupuesto (ver BACKLOG).

## REQUEST-011 · Entrega de Codex (2026-12-04)

- Inicio incorpora Organiza, Arbitra y Juega con la foto local, cortina de franjas, jornada lateral y reflectores de sesión. La escena inicial llega en el HTML. La jugada de ejemplo une la tipografía con una estela SVG, líneas de cancha y marcador de paletas.
- La órbita muestra once funciones con panel modal y foco restaurado. En móvil usa un carrusel centrado. El orbe y las miniaturas dan paso a la cuadrícula de roles. Cómo funciona incorpora teléfonos HTML sobre los pasos existentes.
- Se usa el router de datos de React Router tanto en producción como en vista previa. La navegación pública comparte encabezado y tarjeta de plan, con una franja volt de 350 ms. El catálogo reutiliza la última lectura mientras vuelve a consultar la fuente. La vista previa autoriza únicamente el script inicial mediante hash en su CSP. Se reutilizan los componentes de REQUEST-010 y las dos fotos locales.
- Verificación de Codex: typecheck, 62 unitarias, build normal y build de vista previa correctos. Comprobación estática de CSP, hash, rutas de recursos, identidad de las fotos y separación de los datos de vista previa. La BD y los permisos quedan fuera del cambio.
- Pendiente de Claude: revisión del código y E2E con Supabase local. Chromium abortó con `shutdown: Operation not permitted` y Docker denegó el socket. Quedan pendientes la revisión a 360/768/1366 px, las capturas a 360/1366 px, el recorrido con teclado y lector de pantalla, la inspección de red y la medición de LCP. `SHOTS_DIR` habilita diez alturas de Inicio, el detalle de la órbita y Cómo funciona.
- El montaje de `.git` impidió crear `codex/request-011`. Los cambios quedan en el checkout de trabajo, sin commit.

## REQUEST-010 · Entrega de Codex (2026-12-04)

- La vitrina night usa la foto aérea del propietario con variantes locales de 960 y 1672 px. Incluye cifras del producto, fichas de ejemplo, maqueta con puntos de interés, cinco espacios en perspectiva, carrusel con teclado, gráficas de ejemplo, precios del catálogo en tarjetas blancas, marquesina y cierre diagonal. El control ambiental pausa los bucles y la preferencia de movimiento reducido deja el contenido estático.
- La biblioteca comparte Geist, `NeonCard`, `GradientMeter` y estilos de vidrio. Los medidores se usan para la temporada, la cuenta regresiva, los cupos, el último minuto registrado del árbitro y la fecha del primer partido en la semana de Player Plus. La captura existente guarda eventos con minuto nulo, por lo que en esos partidos la barra muestra «Sin minuto registrado». La escala de referencia es de 90 minutos cuando hay un dato, con extensión si el dato la supera. La captura offline, los permisos y la BD conservan su comportamiento.
- Verificación de Codex: typecheck, 62 unitarias y ambas compilaciones correctas. Se comprobó en los artefactos la CSP de vista previa, los recursos locales, las dos fotos idénticas a los originales y la separación de los datos ficticios. La foto aporta 45.7 o 139.7 kB según la variante solicitada. Los pares representativos de la paleta se calcularon con contraste de 4.58:1 a 12.17:1.
- Pendiente de Claude: revisión del código, prueba E2E completa, capturas con `SHOTS_DIR` a 360 y 1366 px, inspección a 360/768/1366 px, contraste y lector de pantalla en navegador, comprobación de red y publicación privada. Chromium abortó con `shutdown: Operation not permitted` y Docker denegó el acceso al socket. Los casos de ARIA, teclado y movimiento reducido quedaron en `tests/e2e/smoke.mjs`.
- El montaje de `.git` impidió crear `codex/request-010`. Los cambios quedan en el checkout de trabajo, sin commit.

## REQUEST-009 · Entrega de Codex (2026-12-04)

- Sitio público en night y app con sesión en day. Navegación inferior por rol, estado activo en volt, marca provisional en tinta sobre blanco y tipografía Plus Jakarta Sans. Inicio se puede abrir desde la barra inferior aunque la cuenta tenga un solo rol. El panel arbitral separa estado y conexión y compacta la captura en filas con botones de 44 px y contadores por jugador. Se conservó la cola offline y su sincronización.
- La vitrina separa la introducción del hero, distribuye demostraciones entre las funciones y usa ola, entradas al hacer scroll, línea de pasos, contadores y desplazamiento relativo del teléfono. Respeta movimiento reducido. Se retiraron los textos por definir de Contacto y Nosotros. El pendiente de la historia del fundador queda en ESTADO.
- Vista previa de solo lectura en `apps/web/dist-preview`. Se genera con `pnpm --filter @silkka/web build:preview` y se sirve como un directorio estático. Abrir `#/inicio` para elegir un espacio, `#/panel/horizonte#equipo-de-trabajo` para ver el equipo, `#/arbitro` o `#/arbitro/partido/jornada-ficticia` para arbitraje y `#/player-plus?app=1` para el plan semanal. El catálogo de muestra toma precios, límites y beneficios del seed y las migraciones vigentes. Las pantallas que requieren operaciones reales, como recuperación, aceptación legal y superadministración, muestran un aviso en este modo.
- Verificación de Codex: typecheck, 62 unitarias y ambas compilaciones correctas. La búsqueda sobre el dist normal, incluidos sus mapas, no encontró los datos de demostración. Se verificaron las referencias relativas del HTML y CSS de la vista previa, la CSP sin conexiones ni envío de formularios, y la ausencia de URL y llaves de Supabase. Contraste matemático de texto verde sobre blanco 12.20:1 y tinta sobre volt 13.64:1.
- Pendiente para Claude: revisión cruzada, E2E completo con Supabase y Mailpit, revisión visual a 360/768/1366 px, capturas con `SHOTS_DIR` a 360 y 1366 px, verificación de red en navegador y publicación privada de la vista previa. Chromium abortó por `shutdown: Operation not permitted` y Docker denegó el socket. El cambio no toca la BD ni permisos. `tests/e2e/smoke.mjs` incluye navegación y estados activos, los tres controles arbitrales offline, movimiento reducido y puntos de captura.
- El montaje de `.git` impidió crear `codex/request-009`. Los cambios quedaron en el checkout de trabajo, sin commit.

## REQUEST-010 · Auditoría de Claude (2026-12-04)

- Resultados reales: typecheck limpio, 62 unitarias ✔, **111/111 BD ✔** y **25/25 E2E ✔**. Docker se había caído tras un reinicio del entorno; se levantó de nuevo y se repitió todo.
- Ajustes de Claude:
  - El hero volvía a mostrar el subtítulo largo, que el propietario pidió quitar; ahora está en "Silkka Sports para tu liga".
  - "A la pantalla." va en volt y cursiva.
  - Cifras del hero verdaderas: planes y administradores salen de `plans`, y 0 señal para capturar el acta.
  - La barra degradada del panel usa 0 → máximo para no repetir el texto de uso.
  - Ajusté el tope de la perilla.
- Vista previa privada republicada con el build sin red; el `dist` normal no contiene datos de muestra.

## REQUEST-009 · Auditoría de Claude (2026-12-04)

- Resultados reales: typecheck limpio, **62 unitarias ✔**, **111/111 de BD ✔** y **23/23 E2E ✔** (incluye barra inferior a 360 px, botones compactos del árbitro y la ola con movimiento reducido).
- Corregí dos carreras en `smoke.mjs`: la captura del árbitro ahora espera la URL del partido (la lista también muestra insignias de estado) y la barra inferior espera el `aria-current` tras el cambio de hash.
- Ajustes de Claude:
  - La insignia del árbitro muestra "En progreso" cuando el partido programado ya tiene eventos capturados.
  - Los números grandes (KPI, importes, precios y marcador) usan cifras proporcionales, porque las tabulares de Plus Jakarta se veían técnicas. Las tablas conservan las tabulares.
  - En el tema `day`, el texto verde usa `--sk-pitch-600` (#1F7A0A, 5.4:1) y "Sports" de la marca usa `--sk-pitch-500`.
- Vista previa: `build:preview` sin red ni llaves. Comprobé que el `dist` normal no contiene datos ficticios y que la vista previa carga 6 rutas sin errores ni peticiones externas. Se publicó como página **privada** del propietario en claude.ai (el enlace no se guarda en el repositorio).
- Pendiente: el repositorio de GitHub es **público** (código y documentos de negocio visibles); se consulta al propietario si lo hacemos privado.

## REQUEST-008 · Auditoría de Claude (2026-12-04)

- Revisión cruzada completa de la migración 1200: `app.can` y `app.can_as_admin`, cupo `plans.max_admins` con bloqueo consultivo por organización (membresías + invitaciones pendientes), `set_admin_permissions` solo del dueño, invitación de dueño bloqueada y autoinvitación como administrador rechazada.
- Búsqueda de rodeos en SQL: ninguna política de escritura usa `is_org_staff` ni `league_admin` sin clave; las de finanzas exigen `finance.manage`; `memberships` solo tiene SELECT y DELETE para `authenticated` (nadie edita sus propios permisos); las RPC de escritura de partidos pasan por `lock_match_for` (`results.manage`) o `app.can`. `verify_credential` sigue con `is_org_staff` por ser de solo lectura.
- Resultados reales: typecheck limpio, **62 unitarias ✔**, **111/111 de BD ✔** (Supabase local, PG 17) y **22/22 E2E ✔**, incluido "Delegación de Finanzas y Operación deportiva" a 360 y 1366 px. Las pruebas de aislamiento conservan 360 jugadores y 18 por equipo.
- Revisión visual: tema oscuro consistente; tarjeta "Administradores (n de 3)" con lugares vacíos e interruptores agrupados. Mejora menor pendiente: en escritorio "Editar permisos" y "Quitar administrador" se apilan (pueden ir en fila).
- Pendiente: flujo de transferencia de propiedad con verificación (BACKLOG).

## REQUEST-008 · Entrega de Codex

- Migración 1200 con catálogo, permisos para administradores, cupo del plan e invitaciones que ocupan un lugar hasta aceptarse, revocarse o vencer. Solo el propietario cambia permisos de otros administradores. La auditoría conserva ambos arreglos y se bloquean las invitaciones de propietario.
- Equipo de trabajo adopta los perfiles y los interruptores del catálogo, conserva el tema oscuro y muestra permisos propios. El panel comprueba las claves antes de mostrar finanzas, edición de equipos y gestión de personal. Tienda consulta la clave de cotizaciones.
- El mapa de políticas y RPC conserva la lectura deportiva y el alcance anterior de roles acotados. Coordinación sigue sin crear ligas ni gestionar patrocinadores. El rol existente `finance` conserva las cotizaciones y carece de acceso al libro financiero o a importes de patrocinio. Un administrador delegado con `finance.view` sí puede consultarlos.
- Pasaron typecheck, 62 unitarias y build web. PostgreSQL 16 en modo independiente aplicó migraciones y seed. Se comprobó la migración con una membresía administrativa previa, una invitación de propietario pendiente, las RPC, los predicados, la vista de importes, los grants, el cupo y la auditoría. El modo independiente no validó RLS efectiva contra PostgREST.
- Pendiente de Claude: revisión cruzada, suite integrada de BD, carreras entre sesiones, E2E con Mailpit y revisión visual a 360 px y escritorio. Docker denegó el socket y Chromium abortó con `shutdown: Operation not permitted`. Los casos nuevos están en `delegated-admins.test.ts` y `smoke.mjs`.
- El montaje de `.git` impidió crear `codex/request-008`. La entrega quedó en el checkout de trabajo, sin commit.

## REQUEST-007 · Entrega de Codex

- Vitrina con jornada ficticia en HTML, franjas en CSS, recorrido por rol, páginas de precios, nosotros y contacto. Los planes y beneficios conservan su origen en BD. Tienda y Player Plus adoptan el tema compartido. Se aplicó noche a toda la app y se añadió navegación contextual, uso del plan y controles arbitrales con íconos y texto. La lógica offline no se modificó.
- Migración 1100 con formulario por RPC, campo trampa, tres envíos por correo normalizado por hora con bloqueo transaccional, RLS forzado y bandeja exclusiva de superadmin. Los registros de auditoría omiten los campos del mensaje. Tipos sincronizados a mano. Quedan los marcadores de historia, WhatsApp y correo para el propietario.
- Pasaron `pnpm typecheck`, `pnpm build` y 62 unitarias. PostgreSQL 16 independiente con esquema Auth de prueba aplicó migraciones y seed. La comprobación SQL confirmó envío anónimo, campo trampa, límite por correo, acceso exclusivo de superadmin, rechazo de inserción directa y auditoría redactada. Revisión de Claude sobre la migración y pruebas completas con Supabase/Mailpit pendientes.
- Docker denegó el socket y Chromium abortó al iniciar con `shutdown: Operation not permitted`. Pendientes la suite integrada de BD, E2E y capturas en los anchos solicitados. Se prepararon los casos y las capturas mediante `SHOTS_DIR`.
- El montaje de `.git` impidió crear `codex/request-007`. Los cambios quedaron en el checkout de trabajo, sin commit.

- **Auditoría de Claude (2026-12-04):**
  - Migración 1100 revisada: RLS forzado; lectura y estado solo para superadmin; sin inserción directa; honeypot; límite de 3 por correo por hora; auditoría sin el contenido.
  - Correcciones: tracking del titular demasiado negativo (las palabras se pegaban: -0.065em → -0.03em); enlaces legales de vuelta en el pie de la app (se habían perdido dentro de la app); íconos de amarilla y roja con su color real en la captura arbitral; y el E2E del menú espera el evento `close` del `<dialog>` (carrera, no defecto).
  - Pendiente antes de producción: verificación anti-robots gratuita en contacto (el límite es por correo).
  - Resultados reales: typecheck sin errores, **62** unitarias ✔, **105** de BD ✔, **20/20** E2E ✔.

## REQUEST-006 · Entrega de Codex

- Migración 1000 con invitaciones por enlace, roles y alcance, verificación del correo confirmado, reclamo de fichas adultas, alta arbitral y bajas con protección del último propietario. Equipo de trabajo disponible para propietarios y administradores, con gestión por liga cuando el rol está acotado. El permiso de operación deportiva por liga o equipo continúa en T-16.
- Acceso con registro, confirmación y reenvío, recuperación, Inicio por rol, Mi cuenta y cierre global. Se publican tres borradores v1 con recibos inmutables. La BD vuelve a exigir los documentos vigentes al aceptar una invitación o crear una organización. Los usuarios del seed son ficticios y tienen aceptadas las versiones que les corresponden.
- `pnpm typecheck` y build web completados. `pnpm test` aprobó 62 unitarias. En PostgreSQL 16 de modo individual con un esquema Auth de prueba, se aplicaron las migraciones y el seed y se comprobaron con SQL el alcance, la aceptación idempotente, la asignación arbitral, el reclamo adulto y Player Plus, la edad desconocida y el cambio de versión.
- Pendiente de Claude: revisar auth, RLS y datos personales y ejecutar la suite de BD contra Supabase, Mailpit y E2E en 360 px y escritorio. Docker denegó el socket y Chromium falló al arrancar con `shutdown: Operation not permitted`. Quedan pendientes también la revisión legal y el flujo de tutores. Los tipos se actualizaron a mano siguiendo el formato del repositorio.
- El montaje de `.git` en solo lectura impidió crear `codex/request-006`. Los cambios permanecen en el checkout de trabajo, sin commit.

- **Auditoría de Claude (2026-12-04):** migración 1000 revisada.
  - Lo bueno: token solo como hash SHA-256 y entregado una vez, en el fragmento de la URL; correo igual y **confirmado**; quién invita a quién, en la BD; menores rechazados; aceptaciones legales inmutables (también ante `service_role` y `truncate`); versiones publicadas inmutables. Las reescrituras de `is_assigned_referee`, `verify_credential` e `is_org_member` solo **endurecen** (alcance por liga; los roles de equipo ya no cuentan como miembros de toda la organización, lo que también cierra el descuento de tienda indebido).
  - Correcciones en las pruebas, sin relajar ninguna aserción de aislamiento: el reclamo de perfil usa una organización desechable (dejaba jugadores en Liga del Valle y rompía los conteos 360/18); la liga extra del administrador acotado va archivada (cupo del plan); la lista del equipo de trabajo se verifica por alcance (su liga y equipos de su liga) en vez de por número exacto; y en el E2E de recuperación se espera la pantalla antes de escribir (carrera de navegación).
  - Entorno: la confirmación de correo exige **recrear** los contenedores (`supabase stop && supabase start`).
  - Resultados reales: typecheck sin errores, **62** unitarias ✔, **101** de BD ✔ (dos corridas seguidas), **15/15** E2E ✔.
- **Nuevas indicaciones del propietario (2026-12-04, pendientes):** (1) sitio público tipo vitrina muy visual (qué es, cómo funciona, propuesta de valor), con menú Precios, Tienda, Nosotros y Contacto e "Iniciar sesión" en la esquina; (2) la app solo pide iniciar sesión y reconoce el rol; (3) el dueño delega hasta **3 administradores** y asigna permisos por función; (4) el panel y el árbitro deben usar el **mismo diseño oscuro** del sitio (hoy fondo claro, no le gusta); (5) la landing muestra solo los precios, sin leyenda de IVA (hecho).

## Revisión de punta a punta por usuario (2026-12-04, Claude)

- El propietario decidió **solo futbol al lanzar** (~1 año; ADR-0013) y pidió revisar **cada tipo de cuenta y cada proceso**, además de un frente **legal** completo, "parte por parte", con guía de avance porque aún no puede ver la app.
- Documentos nuevos: `PRODUCT_EXPERIENCE.md` (mapa de cuentas, procesos comunes, recorrido por usuario, hallazgos y bloques A–G), `LEGAL.md` (L-01 a L-11 y parte técnica) y `ESTADO.md` (resumen para el propietario).
- Hallazgos críticos: sin invitaciones ni reclamo de perfil de jugador (T-08), panel del organizador de solo lectura, sin recuperación de contraseña, destino al entrar igual para todos y sin aviso de privacidad, términos ni consentimiento de tutores.
- **Siguiente:** bloque A (cuentas, invitaciones y legal básico) y luego REQUEST-005 (armador). Antes de lanzar Codex en A, se redacta REQUEST-006.

## REQUEST-004 · Entrega de Codex

- Migración 0800 con RLS forzado, alta y cancelación simuladas, cotización personal con las reglas de margen existentes, términos versionados y recibos de solo inserción, declaración privada de aptitud y calendario restringido a los equipos del atleta. El calendario reciente usa una RPC separada para mantener my_upcoming_matches limitado a partidos futuros programados.
- Se añadieron /player-plus, /admin/player-plus, el motor semanal con sus seis pruebas unitarias, 14 piezas ficticias en borrador, dos cuentas ficticias y los casos de BD y humo. La tienda utiliza el programa individual de 0800 y las categorías asignadas del catálogo.
- Resultados en Codex: pnpm typecheck sin errores, pnpm test con 58 pruebas aprobadas, build web y regeneración del seed exitosos. Se actualizaron manualmente los tipos porque Supabase local no estaba disponible. También se sincronizó la firma existente de simulate_first_payment de 0900 para el typecheck.
- Pendiente para Claude: auditar 0800, regenerar los tipos desde BD, ejecutar pnpm test:db y pnpm test:e2e y revisar escritorio y móvil a 360 px. Docker rechazó el acceso al socket y Chromium falló al arrancar con shutdown: Operation not permitted. El alcance científico usa solo la lista cerrada y la validación profesional y legal continúa pendiente.
- El montaje de .git en solo lectura impidió crear codex/request-004. La entrega quedó en el checkout sin commit.
- **Auditoría de Claude (2026-12-04):** migración 0800 revisada (RLS forzado en las 5 tablas; consentimientos inmutables incluso para el servicio interno; `wellness_readiness` solo visible para su dueño; contenido `minor` nunca servido; `app.is_minor` endurecido en 0400 trata la fecha desconocida como menor; contenido del seed prudente, sin cifras, dietas ni suplementos). Corrección: `position` es palabra reservada en `returns table` y rompía `db reset`; se entrecomilló (`"position"`) sin cambiar la API. Tipos regenerados desde la BD. Resultados reales: typecheck sin errores, **58** unitarias ✔, **88** de BD ✔ (incluye `player-plus` y `trial-starter`), **11/11** pasos E2E ✔.
- **Prueba de 30 días solo en Starter (Claude, migración 0900):** Pro y Elite nacen `incomplete` y quedan en solo lectura hasta el primer pago (simulado con `simulate_first_payment`, solo el dueño). Tarjeta "Activar suscripción" en el panel.
- **Hallazgos de experiencia para la revisión por usuario:** el aviso fijo de Player Plus ocupa ~1/6 de la pantalla a 360 px; "MD" es jerga (usar "Día de partido", "2 días antes"). El contenido está redactado para futbol (ver ADR de multideporte).

## REQUEST-003 · Entrega de Codex

- Implementados Beneficios Silkka, catálogo, programas y convenios en la migración 0600, con precios y margen calculados en BD, solicitudes aisladas por organización y aprobación de excepciones por superadmin. `league_admin` conserva el rol administrativo existente. Se agregó `finance` con alcance organizacional para cotizaciones.
- La landing muestra beneficios dentro de las tarjetas. `/tienda` consulta el catálogo y recibe solicitudes. El superadmin puede administrar programas, categorías, asignaciones, productos, costos, margen y convenios. El seed es ficticio, con ocho productos y sin convenios activos.
- `pnpm typecheck` sin errores y `pnpm test` con 52 pruebas aprobadas. Se regeneró el seed y se incorporaron pruebas de BD y pasos de humo en escritorio, móvil y tablet.
- El entorno de Codex denegó el socket de Docker y Chromium terminó con un error de permisos al arrancar.
- **Auditoría de Claude (2026-12-04):** migración revisada (RLS forzado, costos solo para superadmin, respuestas iguales para organización ajena o inexistente, auditoría redactada). Correcciones: `p_product` y `p_notes` con valor por omisión en `create_quote_request` (tipos generados desde la BD), 2 errores de tipos en `Store.tsx`, desbordes a 360 px (encabezado y maqueta de la laptop, detectados por la prueba nueva de Codex) y lista de beneficios condensada (condiciones una sola vez). Resultados reales: typecheck sin errores, 52 unitarias ✔, **79** de BD ✔, lint de BD sin hallazgos, **8/8** pasos E2E ✔.
- **Cambios del propietario aplicados por Claude:** migración 0700 (Starter $699, Pro $1,299, Elite $2,099; Player Plus $299 en `benefit_programs.membership_price_cents`), Starter sin Beneficios Silkka con venta cruzada hacia Pro, y "Sports" en Chakra Petch 400 verde junto a las letras del logo.
- El entorno montó `.git` en modo de solo lectura e impidió crear `codex/request-003`. Los cambios quedaron en el checkout de trabajo sin commit.

## Estado actual
- Repositorio `emiiramoos/Silkka-Sports`: estaba **vacío** al iniciar, así que no había trabajo previo que preservar. Es **público** (ADR-0009).
- Supabase local funcionando (Docker) con 7 migraciones aplicadas y seed ficticio.
- App web funcional y conectada al backend local real (sin datos estáticos).
- **Revisiones 001 y 002 de ChatGPT recibidas y atendidas** (0 críticos en ambas). La 002 verificó las correcciones de la 001 y encontró 3 altos nuevos, que ya están corregidos (detalle en §Registro de revisiones).
- Pruebas reales (2026-12-04): 50 unitarias ✔, 65 de aislamiento y permisos ✔, 6 pasos E2E ✔, lint de BD sin hallazgos y typecheck sin errores. CI de GitHub en verde hasta `db06c93`.
- Gasto: **$0**.

## Integración con ChatGPT (estado real)
| Punto | Resultado |
|---|---|
| Plugin en Claude Code | ✅ **Codex** (`/codex:review`, `/codex:rescue`, `codex-dispatch`) |
| CLI de Codex | ✅ `@openai/codex` instalado en el contenedor (gratis) |
| Red | ✅ Entorno `silkka-sports` con los hosts de OpenAI (aprobado por el propietario) |
| Autenticación | ✅ Completada por el propietario con su cuenta de ChatGPT (login por dispositivo, tercer intento). Sin API key y sin costo adicional por API. |
| Comunicaciones | 2 solicitudes (`REQUEST-001`, `REQUEST-002`) y 2 respuestas (`RESPONSE-001`, `RESPONSE-002`), transcritas fielmente. En la 002, Codex no pudo usar Docker (socket denegado) y revisó solo por lectura del código. |

**Canal alterno:** GitHub. Las solicitudes viven en `docs/reviews/REQUEST-NNN.md` y las respuestas en `RESPONSE-NNN.md`.

## Distribución de responsabilidades
| Área | Responsable | Revisor |
|---|---|---|
| Arquitectura, BD, RLS, auth, integraciones, pruebas, CI, control de versiones | Claude | ChatGPT |
| Identidad visual, UX/UI, sistema de diseño v1, frontend de experiencia | ChatGPT | Claude |
| Auditoría de seguridad y de código, revisión de arquitectura | ChatGPT | Claude |
| Estrategia comercial, análisis financiero, investigación de proveedores | ChatGPT | Propietario |
| Gastos, decisiones empresariales, logo oficial, producción | Propietario | — |

## Pendientes del propietario
1. Logotipo oficial (P-02).
2. **Decisión sobre el IVA (P-03).** La revisión mostró que, si los precios incluyen IVA, se necesitan **4** clientes promedio en vez de 3 para superar el 30% de margen tras amortizar (ver `BUSINESS_MODEL.md` §Sensibilidad al IVA).
3. Evaluar volver privado el repositorio (P-04).

## Siguientes pasos (Claude, sin costo)
R-03 (re-revisión de la migración 0500), Q-03 (pruebas concurrentes), S-06 (retirar las señales GUC y UID nulo), T-16 (permisos por liga), T-01/T-02 (CRUD), T-03 (calendario persistido con duración y disponibilidad), T-06 (plantilla del árbitro), T-08 (invitaciones), T-10 (exportación). Ver `BACKLOG.md`.

## Registro de revisiones de ChatGPT
| # | Fecha | Alcance | Observaciones | Acciones |
|---|---|---|---|---|
| 002 | 2026-12-04 | `REQUEST-002`: re-revisión de la migración 0400, sus pruebas, el motor y el IVA (commit `ca4386c`) | `RESPONSE-002.md`: 0 críticos, 3 altos, 8 medios y 4 bajos. Confirmó por lectura H1, H3–H6, M7, M9, M10 y el motor. | Migración `20261204000500`, motor, pruebas endurecidas y 16 casos nuevos (detalle abajo) |
| 001 | 2026-12-04 | `REQUEST-001`: seguridad multi-tenant, arquitectura, motor, finanzas y diseño (commit `1974572`) | `RESPONSE-001.md`: 0 críticos, 6 altos, 8 medios y 4 bajos | Migración `20261204000400`, motor, portal y 36 pruebas nuevas (detalle abajo) |

### Seguimiento de la revisión 001
✅ corregido y probado · 🟡 parcial (el resto está en BACKLOG) · 📝 documentado · ➡️ trasladado

| Hallazgo | Estado | Qué se hizo | Pendiente |
|---|---|---|---|
| H1 API pública expone columnas internas | ✅ | Vistas `public_matches`, `public_match_events` y `public_venues`. Sin lectura anónima de las tablas base. Marcador visible solo si está aprobado. | Proyecciones para el resto de tablas públicas (S-04) |
| H2 Alcance por liga; eventos incoherentes | ✅ | Los roles acotados fallan cerrado. CHECK de alcance válido. Triggers de equipos del partido y de participantes del evento. | Permisos propios por liga (T-16) |
| H3 Escrituras durante la suspensión | ✅ | Bloqueo en `UPDATE/DELETE` de ligas, equipos y jugadores y en altas y bajas de membresías; `organization_id` inmutable | — |
| H4 Cupos por reactivación y concurrencia | ✅ | Se cuentan las reactivaciones. Candado `pg_advisory_xact_lock` por organización. Tenant inmutable. | Prueba concurrente automatizada (Q-03) |
| H5 Vista de jugadores y correlación | ✅ | La edad desconocida cuenta como menor. El nombre de un menor requiere consentimiento y perfil público. Sin `sport_code`. `is_minor` es `STABLE`. | — |
| H6 Flujo de resultados evitable | ✅ | Trigger `protect_match_result`; nuevas RPC `correct_match_result` y `set_match_status`. El árbitro no recaptura. Marcador obligatorio (CHECK y RPC). | — |
| M7 Grants de organización y suscripción | ✅ | `UPDATE` por columna en organizaciones. Sin `UPDATE` directo de suscripciones (ni superadmin). | — |
| M8 Facturación vencida con escritura | 🟡 | `org_is_writable` usa `trial_ends_at` + `grace_days` y `grace_ends_at`. La RPC administrativa usa `grace_days` del plan. | Prestaciones del plan en la BD (T-17); job de transiciones (T-13) |
| M9 Patrocinios y auditoría | ✅ | Importes solo para finanzas (`sponsor_contracts`). La auditoría redacta tokens y datos de contacto, incluido el historial local. | Política de retención (S-05) |
| M10 RPC revelan existencia | ✅ | Misma respuesta para inexistente y ajeno; bloqueo de fila solo tras autorizar | — |
| M11 Límite de filas y mezcla de competiciones | 🟡 | El portal pagina los partidos (sin tope de 1,000) | Selector de competición y paginación del directorio y del superadmin (T-18) |
| M12 Empate decidido por orden alfabético | ✅ | `unresolvedTie`/`tieGroup`. `qualifiers` deja pendientes las plazas en disputa. El enfrentamiento directo se omite con partidos pendientes. | Mostrarlo en la UI (T-20) |
| M13 Localía y choques de cancha | 🟡 | Localía exacta con número impar (orientación cíclica) | Duración, disponibilidad y zona horaria (T-03) |
| M14 IVA y comisiones | 📝 | `BUSINESS_MODEL.md` modela ambos escenarios por separado | Decisión del propietario (P-03); tarifa de Billing por verificar |
| L15 `FORCE RLS` e inventario | 🟡 | `FORCE` en todas las tablas. Pruebas de catálogo (`FORCE`, escritura de `anon`, `search_path`). | Ejecución por función en `app` (S-05) |
| L16 Contratos del cuadro | 🟡 | Se rechazan duplicados | Origen de participantes y desempate de series (T-19) |
| L17 Servicios solo con necesidad | ✅ | Ya era la política (`PROVIDERS.md`); sin cambios | — |
| L18 Identidad visual v1 | ➡️ | Propuesta aceptada como base de D-01 (paleta "noche de estadio", lima con texto tinta, Barlow Condensed autohospedada, contraste validado en el portal) | Implementación con ChatGPT como líder de diseño (D-01) |

### Seguimiento de la revisión 002
| Hallazgo | Estado | Qué se hizo | Pendiente |
|---|---|---|---|
| A1 Lectura interna de roles acotados | ✅ | `is_org_member` solo cuenta membresías sin liga; un admin acotado no lee partidos, eventos, sanciones ni historial | Permisos por liga (T-16) |
| A2 Resultado oficial alterable | ✅ | Nota, equipos, competición, eventos y borrado (también en cascada) protegidos; `void_match_result` con motivo | — |
| A3 Autorización obsoleta bajo bloqueo | ✅ | `app.lock_match_for`: filtro, bloqueo y nueva verificación; matriz de transiciones en las 5 RPC | Prueba de dos sesiones (Q-03) |
| M4 Organización suspendida editable | ✅ | La política del propietario exige `org_is_writable` | — |
| M5 GUC y UID nulo como señales | 📝 | Confirmado sin bypass HTTP en el commit; riesgo condicionado registrado | S-06 |
| M6 Vistas privilegiadas | ✅ | Escritura revocada en todas las vistas para `public`, `anon` y `authenticated`; prueba con `has_table_privilege` | — |
| M7 Candado de cupos | 🟡 | Límite de 5 organizaciones serializado | Prueba concurrente (Q-03); fila atómica si se usa `REPEATABLE READ` (S-07) |
| M8 Padres que invalidan referencias | 🟡 | Se bloquea el cambio de liga, temporada o equipos con dependencias | Pertenencia histórica del jugador (S-07) |
| M9 Escritura con fechas vencidas | 🟡 | Fechas obligatorias; `past_due` limitado por `grace_days` | `active` sin límite hasta el job T-13 |
| M10 Datos personales en auditoría | ✅ | Jugadores con campos permitidos y lista `changed`; historial redactado; prueba de estructura exacta | Retención (S-05) |
| M11 Enfrentamiento directo con calendario incompleto | 🟡 | `headToHeadMeetings` en la configuración | Pasarlo por competición desde el portal (T-18) |
| L12 Pruebas débiles | ✅ | Códigos concretos, identidad, restauración, auditoría verificada e intento de cambiar `status` | — |
| L13 Inventario de ejecución | ⏳ | — | S-05 |
| L14 Contratos del motor | ✅ | `n` validado, vacantes, ID de descanso reservado, slots únicos | Duración y disponibilidad (T-03) |
| L15 Etiquetas del margen | ✅ | "Reserva del 5%, antes de Billing" y márgenes solo con la comisión | — |

## Archivos de este bloque
`supabase/migrations/20261204000400_review_001_hardening.sql`, `supabase/migrations/20261204000500_review_002_hardening.sql`, `supabase/tests/review-001.test.ts`, `supabase/tests/review-002.test.ts`, `docs/reviews/{REQUEST,RESPONSE}-002.md`, `supabase/tests/tenant-isolation.test.ts`, `packages/shared/src/{scheduler,standings,knockout}.ts`, `packages/shared/src/review-001.test.ts`, `packages/types/src/database.ts`, `apps/web/src/lib/league-data.ts`, `docs/reviews/RESPONSE-001.md` y `docs/*`.
