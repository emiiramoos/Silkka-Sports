# Pruebas

## Suites
| Suite | Comando | Qué cubre |
|---|---|---|
| Unitarias de dominio y web | `pnpm test` | Calendario, slots, tabla y desempates, retirados, forfeit, sanciones, eliminatorias, estadísticas, cola offline, ciclo de suscripción, límites, fórmulas de margen, matriz de permisos, decodificación de credenciales por QR y cola de registros |
| Aislamiento y permisos (integración) | `pnpm test:db` | API real local (GoTrue + PostgREST + RLS): anónimo, owner, coordinador, entrenador, árbitro, superadmin, suspensión, autoservicio |
| E2E de humo | `pnpm test:e2e` | Navegador real (Chromium), escritorio y móvil (Pixel 7): landing, portal, paneles y árbitro offline |
| Lint BD | `pnpm exec supabase db lint` | Funciones PL/pgSQL |

## Resultados reales registrados

**2026-12-31, Claude (app de iPhone)**
- Batería completa con la base limpia: unitarias 105 + 431, base de datos 456, E2E 60 de 60 (paso nuevo «L11», que hace el papel del iPhone). Tipos OK.
- Publicada en los dos sitios; `revisar.mjs` en el definitivo: 25 de 25.
- iPhone simulado en GitHub, primera vuelta: compila y pasan 4 de 6. Las otras dos fallaban porque la web publicada todavía no reconocía la app.
- Con la web ya publicada pasan las 6: abre en Entrar respetando la franja de la hora, no vende, guarda la página para abrir sin señal, recibe partidos, programa el aviso una hora antes y solo abre rutas propias. Dos pruebas revisaban la página anterior y podían pasar en falso; corregido.
- El anti-bots se quedaba en «Verificando…». Se comparó con un navegador sin las opciones de la app: en los dos carga y pide un toque. No lo bloquea la app; es el simulador. Quedó como séptima prueba.
- **Sin probar:** iniciar sesión, cámara, vibración, widget, avisos e impresión en un iPhone real, y la subida a App Store Connect.

**2026-12-30, Claude (paquete de Google Play)**
- Batería completa con la base limpia: unitarias 105 + 430, base de datos 456, E2E 59 de 59 (paso nuevo «L10»). Tipos OK.
- Emulador Android 15 en GitHub: la primera versión se cerraba al abrir porque faltaba declarar `ManageDataLauncherActivity`. Corregido; ahora abre `silkkasports.com` y se lee la pantalla de Entrar.
- El emulador usa la firma de desarrollo, así que ahí se ve la barra del navegador. Con la llave de subida, el servicio Digital Asset Links de Google responde `linked: true` para `silkkasports.com`.
- `silkka-1.0.0.aab` firmado y verificado: `com.silkkasports.app`, versión 1, API 36, sin permisos del teléfono.
- **Sin probar:** en un teléfono real, a pantalla completa y con cámara, y la subida a Play Console.

**2026-12-30, Claude (app instalable)**
- Batería completa con la base limpia: unitarias 105 + 429, base de datos 456, E2E 58 de 58 (paso nuevo «L9»). Tipos OK.
- La primera prueba encontró una falla: tras una sola visita la app no abría sin señal, porque los archivos principales llegaban antes de activarse el service worker y la copia no se reconocía por la cabecera `Vary`. Corregido.
- Con la sesión vencida y sin señal pedía entrar o esperaba medio minuto. Ahora se ve en unos 2 segundos (lo que dura la pantalla del logo) y el partido se puede seguir capturando.
- Chrome no reporta errores de instalación en ninguno de los dos sitios publicados. Se emularon iPhone 15, Pixel 7 y 320 px.
- **Sin probar:** la instalación en un Android y un iPhone reales.

**2026-12-30, Claude con el propietario (alta en el definitivo)**
- El propietario creó y confirmó su cuenta en el sitio definitivo. El correo de confirmación tardó unos 19 minutos porque el dominio estaba suspendido.
- `revisar.mjs` en el definitivo: 25 de 25.
- `silkkasports.com` conectado: nueve rutas responden 200 por https con `noindex` y CSP; `www` manda a la dirección principal. `revisar.mjs` con la dirección nueva: 25 de 25. El anti-bots acepta el dominio (comprobado en Cloudflare).
- En navegador (1440 y 390 px, cinco rutas) salió una falla: Cloudflare metía su medidor de visitas al activar el dominio, la CSP lo bloqueaba y la página se recargaba sola hasta mostrar «No pudimos abrir Silkka». Arreglado con `no-transform` y contando solo archivos propios. Simulado en local: script ajeno bloqueado, 1 carga; archivo propio caído, recarga una vez y avisa. Unitarias web 425, tipos OK. En el dominio real, después: las cinco rutas abren y el anti-bots se dibuja; el entorno de prueba no puede completar la casilla.
- `silkkasports.com.mx`: a las 16:33 UTC las consultas aún no eran parejas (de 2/8 a 8/8 según el registro).

**2026-12-29, Claude (links de prueba y publicación del definitivo)**
- Batería completa con la base limpia y la migración 7600: unitarias 105 + 425, base de datos 456, E2E 57 de 57. Tipos OK.
- La primera corrida falló en un caso: el inventario de funciones sin sesión no conocía `trial_link`. Se revisó y se anotó.
- Cuatro cuentas usando el mismo link a la vez, tres rondas: siempre lo ganó una sola.
- GPT revisó la migración (`docs/pedidos/REVISION-7600.md`). Los hallazgos corregidos tienen su prueba; GPT no ha revisado las correcciones.
- Publicado en pruebas y en el definitivo. `revisar.mjs`: 24 de 25; falta la cuenta superadmin. En el definitivo, sin sesión, un link inventado se rechaza y no se pueden crear ni tomar links.
- No probado en el definitivo: crear y activar un link real, porque hace falta la cuenta superadmin.

**2026-12-29, Claude (base del sitio definitivo)**
- `deploy-db.mjs`: 76 de 76 migraciones y ajustes de acceso, sin errores, sobre una base comprobada vacía.
- Permisos del esquema `public` comparados con la base local: 794 iguales. Solo faltan los 3 de actualizar `audit_log_id_seq`, por el ajuste «Grant API access» apagado; ya se había probado así en local.
- `revisar.mjs`: 19 de 25. Los 6 pendientes son superadmin, llave de correos, SMTP, anti-bots (2) y registro.
- Supabase ya tiene el primer respaldo completo.
- `pnpm typecheck` OK y `pnpm test` 105 + 423. No se corrieron `test:db` ni E2E: no cambió el esquema.

**2026-12-23, Claude (árbitro con señal lenta)**
- GitHub falló en «Reloj del árbitro» (54/55, corrida 51404958679): la pantalla se quedó en «Enviando…». Se reprodujo en local retrasando 1.5 s el envío de eventos.
- Dos fallas de la app: lo anotado durante un envío no se mandaba al terminar, y un gol deshecho durante el envío regresaba. Cada una se vio fallar antes de corregirla; el caso quedó en ese mismo paso del E2E.
- Después del arreglo: unitarias 105 + 423, BD 447/447, E2E 56/56 y GitHub en verde.

**2026-12-23, Claude (título LED con glitch y botones con estela en el inicio)**
- `pnpm typecheck` OK, `pnpm test` 105 + 423, y los 2 pasos de «Portada» del E2E. El E2E completo corre en GitHub.
- A 1440, 844×390, 390 y 320 px no hay desborde. Con «reducir movimiento» no hay animación. El lector de pantalla lee el título una sola vez.

**2026-12-23, Claude (pantalla de carga, gol sin pausa, video nítido y lista de seguridad; migración 7500)**
- `pnpm typecheck` OK. `pnpm test`: 105 + 423. BD tras reset: 447/447. E2E completo tras otro reset: 56/56.
- GitHub Actions: primera corrida verde (65d5bab) después de más de 100 sin pasar.
- Contraseña en local con una sesión de 2 días: pide código, rechaza uno falso y acepta el del correo.
- Sitio de pruebas sin sesión: editar o borrar tablas da 401, subir una foto da 403 por RLS, y registrarse o entrar sin anti-bots da `captcha_failed`. `http://` responde 308 a `https://`. `created_by` de los comunicados da 401.
- Inicio publicado: la pantalla de carga dura 2.5 s en computadora y 2.8 s en celular, el video empieza al quitarse y no hay errores de consola. El gol corre 9.5 s seguidos sin un cuadro detenido.
- No se probó el inicio de sesión en el sitio publicado, porque el anti-bots no deja entrar a un navegador automático.

**2026-12-22, Claude (tienda y Player Plus con sesión, migración 7400)**
- `pnpm typecheck` OK. `pnpm test`: 105 + 423. BD tras reset: 446/446.
- E2E completo tras otro reset: 52/56. Tres fallas eran un selector que ahora encontraba dos secciones en el inicio; la cuarta esperaba la dirección completa en el aviso de fallas, que ya solo lleva la sección. Corregidas y repetidas tras otro reset, junto con tienda y Player Plus: 9/9. No se repitió la batería completa.
- Respaldo y restauración en local: 79 tablas y 8,640 filas idénticas y 2 imágenes iguales byte por byte. Se niega con otro proyecto, clave equivocada, base ocupada, foto faltante y base que ya cambió. El primer intento falló en una base limpia; corregido y repetido.
- Instalación limpia en local: solo faltan el superadmin y las llaves de Resend y Turnstile. `instalar.mjs` completo no corre en local a propósito; se probaron sus ajustes.
- Sitio de pruebas, sin sesión, a 1440 y 390 px: inicio, tienda y Player Plus sin errores ni desbordes. Con sesión se probó en local, porque el anti-bots del sitio no se salta.

**2026-12-22, Claude (D-20, sitio público según el propietario, migración 7300)**
- `pnpm typecheck` OK. `pnpm test`: 105 + 423. BD tras reset: 444/444. E2E completo tras otro reset: 56/56.
- Una corrida anterior dio 47 fallas de BD porque se lanzaron dos suites a la vez sobre la misma base. Se repitió sola y pasó.
- Tutoriales: `capturar.mjs` 5/5 guiones (22, 19, 13, 16 y 12 pasos) y 5 videos de 1920×1080 a 30 fps (1:48, 1:33, 1:10, 1:25 y 1:07). Cada paso se revisó en imagen; la primera pasada tenía dos pantallas a medio cargar, fechas en mm/dd y una dirección local a la vista, ya corregidas.
- Si el archivo principal no llega, la pantalla de carga recarga una vez y luego ofrece hacerlo a mano: probado bloqueando el archivo.
- Tras los tutoriales y ese arreglo: `pnpm typecheck` y unitarias web OK, y 18/18 pasos de E2E relacionados tras reset (no se repitió la batería completa).
- Revisión visual de las 8 páginas públicas a 1440 y 390 px: sin desbordes ni errores de consola. Pantalla de carga: 0.36 s en red rápida; con red lenta muestra el logo.

**2026-12-22, Claude (L1–L5, preparación del lanzamiento, migraciones 6900–7200)**
- `pnpm typecheck` OK. `pnpm test`: 105 + 421. BD tras reset: 443/444; la falla era la lista de tareas programadas, que ahora incluye `silkka-vigilancia`. Corregida la prueba y repetida sola: OK.
- E2E completo tras reset: 52/55. Las tres fallas esperaban textos anteriores (versión 5 del aviso de privacidad y «licencia ya pagada»). Corregidas y repetidas tras otro reset: 3/3. No se repitió la batería completa.
- Instalación limpia en local (`db reset --no-seed` + `instalar.mjs` + `revisar.mjs`): sin cuentas de demostración. Quedaron como pendientes solo superadmin, llaves de Resend y Turnstile, y la tarea de vigilancia, que se agregó después.
- Respaldo y restauración en local: 76 tablas y 9,271 filas idénticas, más dos imágenes ficticias (una comparada byte por byte). Con otra clave no abre y sobre una base con cuentas se niega. **No se ha probado contra un proyecto en internet** ni se ha ejecutado `vigilancia.yml`.
- Carga en local (`tests/load/carga.mjs`, 4 núcleos compartidos con la prueba, 6 s por nivel, personas sin pausas y hasta 6 consultas a la vez cada una), tras la migración 7200, 0 errores en todos los niveles:

| Personas a la vez | Portal p50 / p95 | Portal, pantallas por segundo | Panel p50 / p95 | Panel, pantallas por segundo |
|---|---|---|---|---|
| 10 | 0.09 / 0.19 s | 99 | 0.42 / 0.78 s | 22 |
| 50 | 0.50 / 1.11 s | 95 | 1.97 / 3.81 s | 25 |
| 100 | 0.94 / 1.54 s | 108 | 4.01 / 7.50 s | 29 |
| 200 | 2.08 / 2.97 s | 120 | 6.79 / 11.23 s | 42 |

- Antes de 7200 el portal daba 24–35 pantallas por segundo, aunque esa corrida no limitaba las consultas por persona. La consulta del directorio, medida sola, bajó de 109 a 6 ms.
- Publicado en el sitio de pruebas: migraciones OK, portal con 570 partidos y sin errores de consola.

**2026-12-22, Claude (T-36 bot de ayuda y T-37 editor de reglas, migración 6800; pantallas y motor de GPT)**
- `pnpm typecheck` OK. `pnpm test`: 105 + 418. BD tras reset: 435/435 (8 nuevas en `rulebook`). E2E completo tras reset: 54/54, con un paso nuevo para cada tarea.
- La primera corrida completa dio 51/53. Las reglas del árbitro quitaban espacio a la plantilla a 360 px (corregido en la pantalla) y el paso de T-37 dependía de datos de otros pasos (corregido en la prueba).
- Bot con preguntas que el motor no había visto: en la primera vuelta, 54 preguntas dieron cerca de 31 fallas. Tras corregir, una lista final de 30 dio unas 20 respuestas directas, 6 con opciones y 4 equivocadas o sin respuesta. Tres de esas cuatro ya quedaron corregidas; «como veo quien va primero» sigue sin respuesta.
- Sitio de pruebas: migración 6800 aplicada, `anon` sin permiso para `save_rulebook` ni `match_rulebook`, y el portal muestra Reglas a 390 px. El editor y el bot no se probaron ahí con sesión, porque el acceso pide Turnstile.
- Sin claves privadas en el paquete web: la única coincidencia es el prefijo `sb_secret_` dentro de la librería de Supabase.

**2026-12-22, Claude (SEC-6700: cierre de REVISION-6600, migración 6700; pantallas de GPT)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 80. BD tras reset: 427/427. E2E completo tras reset: 52/52.
- Las carreras de compras detienen el Stripe simulado a media petición y comprueban en `pg_locks` que la otra sesión espera.
- Tabla del portal a 320, 360, 390 y 1440 px sin desborde. Acceso con un solo `h1` y foco en el título al cambiar de formulario (390 y 1440 px).
- En la primera corrida fallaron tres pruebas nuevas por errores de la propia prueba (llamada sin iniciar, contador y partido sin fecha); corregidas, pasan.
- Sin prueba propia: filas 8, 11, 15, 16, 21, 26 y 27 de `REVISION-6600.md`.

**2026-12-22, Claude (SEC-6400b: cierre de REVISION-6400, migraciones 6500 y 6600; páginas D-19e)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 76. BD tras reset: 422/422 (11 nuevas). E2E completo tras reset: 52/52.
- Pruebas nuevas: 8 de pagos en `stripe-test`, 1 de sedes, partidos y eventos ajenos, y 2 de carreras (evento contra aprobación del acta, árbitro contra cambio de estado).
- Sitio de pruebas, 9 páginas a 1440 y 390 px (18 vistas): el video de portada avanza en todas. El 401 de Turnstile en acceso y contacto sale con el navegador automático.
- Sin prueba propia: espera tras un cierre fallido (#9), `needs_decision` sin NULL (#18) y el límite de cobros sin orden (#19).
- `AdminPayments.test.tsx` falló dos veces por datos y texto esperados en la propia prueba; corregida, pasa.

**2026-12-21, Claude (SEC-6400: cierre de REVISION-6300, migración 6400)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 71. BD tras reset: 411/411 (`stripe-test` tiene 61, 8 nuevas). Lint: solo `import_players`. E2E completo tras reset: 52/52.
- Pruebas nuevas: aviso perdido con 125 reembolsos en dos páginas, parcial con otro en proceso, reembolso que falla justo antes de retirar, licencia inicial con suscripción suspendida u otras compras, retiro a la vez que se termina el alta (4 rondas), error de una sola orden, pago en proceso y torneo extra pagado por dos personas.
- La prueba nueva atrapó un error de la propia migración: una licencia sin asignar impedía retirar. Corregido antes de publicar.
- T-11 se corrió dos veces sobre la misma base. La primera repetición falló porque la prueba buscaba un texto repetido; ajustada, pasa.
- En la primera vuelta del E2E falló D-15b («El teléfono no quedó guardado»). Era un defecto real de Mi perfil: lo escrito antes de cargar se perdía. Corregido y repetido 3 veces; la vuelta completa siguiente dio 52/52.
- Sitio de pruebas: migración y Worker publicados. La contraseña del Worker se renovó con `--renovar`; después, una firma falsa da 400 (`bad_origin` daría 503). La vuelta automática de las 22:50 UTC consultó en Stripe las 4 órdenes existentes sin errores: 3 aplicadas sin reembolsos y 1 anulada con el reembolso completo. Falta probar ahí un reembolso de una compra ya aplicada.

**2026-12-21, Claude (T-11c: pendientes de pagos, migración 6300)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 71. BD tras reset: 403/403 (`stripe-test` tiene 53, 16 nuevas). Lint: solo `import_players`. E2E completo tras reset: 52/52; el paso T-11 ahora incluye un reembolso de algo entregado.
- Reembolsos: tres avisos seguidos hacen una sola consulta; reembolso que falla después de darse por hecho; reembolso ajeno; pagada sin aplicar; pago nunca avisado que ya se había reembolsado.
- Compras entregadas: las cinco clases se retiran solo sin uso y con reembolso total. Se probó el bloqueo por credenciales asignadas, torneo usado, categoría con equipos, pase canjeado y otras categorías activas. Tras retirar la licencia inicial, la organización pudo volver a comprar. Dos decisiones a la vez: gana una.
- Revisión automática: espaciado, tope, Stripe caído, sesión vencida o inexistente, y 4 rondas en paralelo con el regreso y el webhook (una sola licencia).
- Webhook: directo a la BD con firma válida y sin contraseña se rechaza; el Worker con contraseña mala recibe 503; límite de frecuencia 429.
- Cuenta borrada: las órdenes se conservan, nadie más las aplica y la organización puede pagar otra vez cuando se anula.
- Sitio de pruebas: migración, Worker y `stripe-setup.mjs` aplicados. `silkka-pagos` corrió (`succeeded`). Firma falsa por el Worker: 400; directo a la BD: `bad_origin`. Un pago interno de $10 MXN en modo de prueba (sin orden de Silkka) se reembolsó, y Stripe entregó solo `refund.created`, `charge.refunded` y `refund.updated` en segundos (`unknown_refund`). Falta que el propietario reembolse una orden real de Silkka ya aplicada y decida en Pagos.

**2026-12-21, Claude (SEC-6200: cierre de REVISION-6100, migración 6200)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 69. BD tras reset: 387/387 (`stripe-test` tiene 37, 20 nuevas). Lint: solo `import_players`.
- Pruebas nuevas de BD: pago tardío tras anular o vencer, anular cuando el pago ya entró, Stripe caído o sesión inexistente, reembolso antes de aplicar, parcial y completo, minuto 26, cambio de compra, dos personas pagando la misma categoría, aviso sin orden y su reproceso, páginas, privacidad del motivo, varias firmas, fecha futura y tamaño en bytes.
- Carreras con conexiones simultáneas: webhook, regreso y anulación (6 rondas), y aplicar contra anular (6 rondas). Siempre un solo resultado y como mucho una licencia.
- Ruta HTTP del Worker contra la BD local: 200, 400 y 503, con respuestas vacías, 401, 404, 429, red caída y tiempo agotado.
- E2E completo: 52/52. Después se amplió el paso T-11 (retomar el pago tras entrar y menú del superadmin a 390 px) y se corrió solo ese paso: 1/1.
- Sitio de pruebas, contra el sandbox de Stripe: la sesión y los reembolsos de la orden aplicada se leen con el formato esperado. Una sesión interna de $10 MXN se creó y se venció sin pagarse, y Stripe entregó por su cuenta el aviso `checkout.session.expired` a través del Worker (queda `unknown_order`, sin orden asociada). Firma falsa o ausente: 400.
- El propietario pagó y cerró la pestaña en el sitio publicado: el aviso de Stripe marcó la orden y se aplicó unos 3 min después. También anuló una orden pagada con código por correo (queda «Por reembolsar»). Después reembolsó $1,250.00 MXN en el panel de Stripe (modo de prueba) y «Revisar con Stripe» lo confirmó: orden `void`, `refund_status = done`, 125000 centavos. Quedaron 4 órdenes: 3 aplicadas con 3 compras y 1 reembolsada; ninguna por atender.
- En esa prueba el formulario de motivo seguía visible después de anular (filtro «Requieren atención»). Corregido; el paso T-11 ahora anula desde «Todas» y comprueba que el formulario desaparezca. Web 69/69 y T-11 1/1.

**2026-12-21, Claude (T-11b: webhook de Stripe, migración 6100)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 64.
- BD tras reset: 367/367. `stripe-test` tiene 17 pruebas (5 nuevas):
  - Sin secreto el webhook no está disponible; firma de otra llave, vieja, alterada o vacía se rechaza; un evento `livemode` se rechaza.
  - Pagar sin regresar: el webhook marca la orden una sola vez (un reenvío no hace nada) y al volver se aplica sin consultar a Stripe.
  - Eventos vencidos, con importe distinto, de otra sesión, de orden desconocida o de otro tipo.
  - Superadmin: lista, revisa con Stripe, anula (motivo obligatorio) y una orden anulada no se aplica. Lo aplicado no se anula, y no-superadmin recibe 42501.
- `grants-inventory` ahora incluye `stripe_webhook` entre las RPC sin sesión. Lint: solo `import_players`.
- E2E completo: 52/52. El paso T-11 ahora incluye:
  - Pagar y quedarse en Stripe → webhook firmado → aviso en el panel (390 px) → aplicar → Credenciales.
  - El superadmin revisa con Stripe una orden abierta, la anula con motivo y la ve en «Anuladas» (1366 y 390 px).
- Sitio de pruebas: el endpoint de Stripe está registrado. Un evento firmado pasó por el Worker con 200 y una firma falsa recibió 400.

**2026-12-21, propietario (sitio de pruebas, Stripe sandbox)**
- Compra de 25 credenciales con la cuenta demo de Academia Cumbres y la tarjeta de prueba 4242.
- En la BD publicada quedó una orden `credentials` `applied` por $1,250.00 MXN (18:15 a 18:16 UTC) y una compra `stripe|25|125000`.
- Sin errores y sin dinero real. La salida del pago (cancelar) no se probó en el sitio publicado; está cubierta en el E2E local.

**2026-12-21, Claude (SEC-5900: arreglos de la revisión de GPT, migración 6000)**
- `pnpm typecheck` OK. `pnpm test`: 101 + 64 (web: plazo de 30 s con una consulta que no responde, una sola consulta al cancelar, error de Stripe con motivo y rechazo de ligas `cs_live`).
- BD tras reset: 362/362. `stripe-test` tiene 12 pruebas: dos confirmaciones simultáneas aplican una sola compra, las consultas se espacian a una cada 3 s, otra pestaña reutiliza la sesión, se guardan solo los parámetros previstos y no se manda el correo. Una sesión ajena vencida no cierra la orden, y sin la fila de modo las compras se cierran.
- Lint: solo `import_players`. E2E completo: 52/52. El paso T-11 ahora sale del pago, vuelve a pagar y reutiliza la misma orden (queda una sola orden `applied`).

**2026-12-21, Claude + GPT (T-11: Stripe en modo de prueba, migración 5900)**
- `pnpm typecheck` OK. `pnpm test`: 101 (shared) + 62 (web; 14 nuevas de GPT para `billing.ts` y `PaymentReturn`).
- BD tras `supabase db reset`: 360/360 en 46 archivos. `stripe-test.test.ts` (10 nuevas) usa un Stripe simulado local y cubre:
  - Llaves `sk_live`/`rk_live` y el modo `stripe_live` se rechazan.
  - Comprar directo en modo Stripe da `checkout_required`.
  - Ciclo completo de `start_license` y credenciales. Monto, moneda o referencia distintos se quedan pendientes. Sesión vencida. Otro usuario no ve ni aplica la orden.
  - Si falla al aplicar, la orden queda pagada y se reintenta. Un alta gratis no pasa por Stripe. Una sesión `cs_live` se rechaza.
  - RLS forzado y solo lectura.
- `trial-starter` se ajustó: usaba `billing.mode = 'live'`, que ahora rechaza la restricción, así que la prueba no cambiaba de modo.
- Lint: solo el falso positivo conocido de `import_players`.
- E2E completo: 52/52. Paso nuevo «T-11» a 390 px con Stripe simulado (la página de pago la hace Playwright):
  - Cancelar deja «Pago cancelado · No se hizo ningún cargo» y ninguna compra.
  - Pagar muestra «¡Pago aplicado!» y regresa a Credenciales. Queda una compra `stripe|25` y las órdenes `pending,applied`.
- No se hizo ningún cobro ni se llamó al Stripe real.

**2026-12-21, Claude + GPT (SEC-5600: migraciones 5700 y 5800)**
- `pnpm typecheck` OK. `pnpm test`: 101 (shared) + 48 (web).
- BD tras `supabase db reset`: 350/350 en 45 archivos (14 nuevas). Cubren:
  - Dos sesiones del mismo superadmin: B no usa el código de A ni hereda su ventana; una sesión nueva tampoco.
  - `security_enforced`: sin Resend no se guardan precios; sin Turnstile el contacto devuelve `captcha`.
  - Bloqueo por intentos en `audit_log`.
  - Administrador de una sola liga: ni correo ni panel.
  - Títulos con saltos de línea rechazados.
  - Cupo diario y por destinatario.
  - Captcha con `success` ausente, texto o nulo.
  - Sin IP: cubeta compartida.
  - Error del proveedor con datos reflejados: no se copian.
  - Bitácora de respuestas.
  - Correos de contacto con `?`, `&` o `%` rechazados.
  - De GPT: rechazos iguales entre organizaciones en jugadores y torneos, y reversión completa de la tienda.
- Primera corrida de las suites afectadas: 4 fallas esperadas (mensajes de error ahora propios y destinatarios de avisos). Se actualizaron las pruebas.
- `db lint --level error`: solo el falso positivo de `import_players`.
- E2E completo: 51/51.
- Sitio de pruebas, tras desplegar 5700: el propietario pidió el código desde el superadmin (17:07 UTC). Resend lo entregó; la fila de `app.admin_step_up` quedó con `code_session` (el JWT del sitio publicado sí trae `session_id`), y el envío quedó en `app.email_log`.

**2026-12-21, Claude (D-18b correos del sistema con HTML, 5600)**
- BD tras `db reset`: 336/336.
  - Nueva prueba en `org-notices`: el HTML escapa `<script>`, `<img onerror>`, comillas y `%%URL%%`; el enlace y el logo usan `site_url`; no queda ningún `%%…%%`.
  - Más aserciones de HTML en `contact-inbox` (saltos de línea a `<br>`, logo) y en `admin-step-up` (el código va en el HTML).
- `db lint`: solo el falso positivo de `import_players`. `pnpm typecheck` OK.
- E2E: pasos del superadmin, D-17c, D-17d (código por correo con Resend simulado) y D-17e: 6/6.
- Revisé en Chromium el HTML que genera la BD para una respuesta del buzón.

**2026-12-21, Claude (D-17e avisos a las ligas, 5500; D-18 plantillas de correo)**
- `pnpm typecheck` OK. `pnpm test`: 101 (shared) + 48 (web).
- BD tras `supabase db reset`: 335/335 en 45 archivos, con el nuevo `org-notices.test.ts` (8). Cubre:
  - Lectura solo para propietario y `league_admin` de la organización; coordinador, entrenador, árbitro, otra organización y anónimo no ven nada.
  - Sin escritura directa. Validaciones.
  - Lectura por persona.
  - Un correo por destinatario con Resend simulado (`site_url` de Vault en el enlace) y estado `partial` si uno falla.
  - RLS forzado.
- Primera corrida: 2 pruebas fallaron porque otras pruebas agregan administradores a la misma liga. Ahora los destinatarios esperados se calculan desde la BD.
- `db lint --level error`: solo el falso positivo conocido de `import_players`.
- E2E completo: 48/51.
  - Fallaron 3 pasos del árbitro: «captura sin conexión», «panel y captura arbitral 360/768/1366» y «Resumen de partidos terminados». Timeouts y un resumen sin jugadas, en pantallas que este cambio no toca.
  - Al repetirlos tras `db reset` con `STEP`: 3/3 OK.
  - El paso nuevo «D-17e» pasa: el superadmin envía, el dueño a 390 px ve la franja y el contador, abre los avisos, el contador baja y el superadmin ve «Ya lo leyeron».
- Plantillas de correo: revisadas en Chromium a 375 y 640 px con datos ficticios.
- 2026-12-21, sitio de pruebas: el propietario pidió el código de doble verificación desde `/admin/planes`. `app.admin_step_up` registró el envío aceptado por Resend (16:28 UTC) y el propietario confirmó que llegó a la bandeja de `admin@silkkasports.com.mx` (Google Workspace) y se ve bien. No se metió el código, así que los precios no cambiaron. Falta Outlook y modo oscuro.

**2026-12-21, Claude (D-17f Resend en el sitio de pruebas)**
- Sitio de pruebas: `app.email_configured()` = true; la llave en Vault empieza con `re_` (solo se revisó el prefijo y la longitud).
- `app.send_email` desde `seguridad@silkkasports.com.mx` a `delivered@resend.dev` → `{ok:true, id:…}`.
- `PATCH /config/auth` → 200: SMTP `smtp.resend.com:465`, usuario `resend`, contraseña puesta, remitente `no-responder@silkkasports.com.mx`, límite de 30 correos/hora.
- Superadmin real: `POST /auth/v1/admin/users` → 200, insert en `platform_admins` → ok, `generate_link` (recovery) → 200, `app.send_email` a `admin@silkkasports.com.mx` → `ok:true`. El propietario confirmó que le llegó y entró (`last_sign_in_at` registrado, es superadmin).
- Sin cambios de código: no se corrieron typecheck, unitarias ni E2E.

**2026-12-17, Claude (D-17d doble verificación por correo, 5400)**
- `db reset` limpio; BD 327/327 en 44 archivos (nuevo `admin-step-up`, 8 pruebas con Resend simulado: sin llave no se pide código; con llave la BD rechaza 8 tipos de escritura pública sin código; el código llega al correo de la cuenta y solo se guarda el hash; abre 15 min y vence la ventana; 5 fallos bloquean; vence a los 10 min; límite de envíos; Resend caído no deja código; dueño sin acceso; psql sin usuario no se bloquea). `db lint --level error`: solo el falso positivo conocido de `import_players`.
- `pnpm typecheck` OK; `pnpm test` 101 + 48; E2E 50/50 (nuevo: con Resend simulado, guardar un precio pide «¿Estás seguro?», manda el código, rechaza uno equivocado con «Te quedan 4 intentos», guarda con el correcto y no lo vuelve a pedir dentro de 15 min). Una primera corrida falló 49 pasos porque el servidor de vista previa llegó a su límite de tiempo; se reinició y se repitió completa.

**2026-12-17, Claude (D-17c planes y programas editables, 5300)**
- `db reset` limpio; BD 319/319 en 43 archivos (nuevo `editable-plans`, 7 pruebas: el cambio de precio se lee como anónimo y queda en bitácora, escalones inválidos → 23514, plan con clientes no se oculta → 22023, dueño de liga sin acceso, programas públicos = Silkka Pro/Player Plus/Coach Pro, asignación de categorías, límite de viñetas). `db lint --level error`: solo el falso positivo conocido de `import_players`.
- `pnpm typecheck` OK; `pnpm test` 101 + 48; E2E 49/49 (nuevos: superadmin cambia el precio a $2,600 y `/precios` lo muestra, luego lo regresa; programas vigentes y «Editar» de productos).

**2026-12-17, Claude (D-17b clientes por dentro, 5200)**
- `db reset` limpio; BD 312/312 en 42 archivos (nuevo `admin-org-overview`: conteos cuadran con la BD, sin datos personales de jugadores, bitácora por consulta, dueño/anónimo rechazados, organización inexistente P0002).
- `pnpm typecheck` OK; `pnpm test` 101 + 48; E2E 47/47 (nuevo paso: superadmin busca «valle», abre la organización, ve «Solo lectura» y ningún botón de edición).

**2026-12-17, Claude (D-17a bandeja de contacto, 5100)**
- `db reset` limpio; BD 307/307 en 41 archivos (nuevo `contact-inbox`, 6 pruebas con servidor Resend simulado: envío, error 422 sin filtrar la llave, respuesta manual, permisos y métricas por tipo).
- `pnpm typecheck` OK; `pnpm test` 101 + 48; E2E 46/46 (el paso de contacto ahora entra como superadmin, filtra «Organizador de liga» y marca el mensaje como atendido; las actas se buscan en `/admin/torneos`).

**2026-12-17, Claude (S-02 Turnstile 5000 + 5010)**
- `db reset` limpio; BD 301/301 en 40 archivos (nuevo `contact-captcha`, 6 pruebas con verificador simulado que la BD alcanza por la red de Docker). La prueba de concurrencia falla con 5000 (1219 ms en fila) y pasa con 5010.
- `pnpm typecheck` OK; `pnpm test` 101 + 48 (nuevo `Captcha.test.tsx`); E2E 46/46 con 5000 (sin llave de sitio no hay widget).

**2026-12-17, Claude (4900 legal final)**
- `npx supabase db reset` limpio; BD 295/295 en 39 archivos; `pnpm typecheck` OK; `pnpm test` 101 + 46; E2E `smoke.mjs` 46/46 (recibo «Versión 5»).

**2026-12-17, Claude (4600 + 4700 + 4800 + Q-03)**
- `npx supabase db reset` limpio; `cd supabase/tests && npx vitest run`: 295/295 en 39 archivos. Nuevos: `inherited-triggers` (4), `concurrency` (3), `grants-inventory` (4), `contact-throttle` (2), `legal-package`.
- Comprobación de que las pruebas detectan el problema: con los disparadores previos a 4700 fallan 3 casos de `inherited-triggers`; sin el candado por organización falla el caso de equipos de `concurrency`.
- `pnpm typecheck` OK; `pnpm test` 101 + 46 OK; E2E `tests/e2e/smoke.mjs` 46/46 tras reset limpio.

**2026-12-17, L-2026-12 (Codex)**
- Pasaron `pnpm seed:generate`, `pnpm typecheck`, `pnpm test` (101 de dominio y 46 web), builds web normal y preview, `node --check tests/e2e/smoke.mjs` y `git diff --check`. Vite advierte del tamaño de un paquete en el build normal.
- Dos pruebas web nuevas renderizan en servidor los textos de 4600, contrastan rutas y comprueban el enlace al integral y el escape de HTML. Revisión estática de los ocho encabezados, resúmenes y cinco marcadores pendientes.
- Sin ejecución de BD ni navegador. El entorno tampoco permitió preparar un clúster temporal con usuario de PostgreSQL. Claude debe verificar reset con seed, `pnpm test:db`, `pnpm test:e2e` y presentación en 360 px y escritorio. Casos de BD en `legal-package`, `invitations-legal` y `review-001`. El humo espera el recibo v4 y la casilla de salud.

**2026-12-16, Tutoriales en video (Claude)**
- `pnpm typecheck` ✅. `pnpm test`: 101 shared + 44 web ✅. E2E `smoke.mjs` con `db reset` limpio: 46/46 ✅ (sin cambios de BD).
- `capturar.mjs`: 5/5 guiones (15, 14, 9, 12 y 10 pasos). `render.mjs`: 5/5 videos 1920×1080 a 30 fps (68.7, 61.8, 45.6, 60.7 y 53.7 s), revisados con hojas de cuadros. Se corrigieron 2 subtítulos que no coincidían con la pantalla (tutoriales 1 y 4) y se volvieron a renderizar.
- Sección `/como-funciona#tutoriales` en Playwright a 1440 y 390 px: sin errores de página; al elegir el tutorial 4 se carga `04-arbitro.mp4` y se reproduce.
- Migración 4500 (`site-media`): `pnpm test:db` con `db reset` limpio 276/276 ✅ (site-media 3). Sitio de pruebas: migración aplicada, 10 archivos subidos, sección sin errores y el tutorial 4 se reproduce desde el bucket.

**2026-12-16, Seguridad 4300 (GPT) + 4400 (Claude), con `db reset` limpio (Claude)**
- `pnpm typecheck` ✅. `pnpm test`: 101 shared + 44 web ✅. `pnpm test:db`: 273/273 ✅ (match-hardening 8, license-first 9, account-profile 6). E2E `smoke.mjs`: 46/46 ✅.

**2026-12-16, T-45 + D-16b endurecido + D-15b (Claude, con `db reset` limpio)**
- `pnpm typecheck` ✅. `pnpm test`: 101 shared + 44 web ✅. `pnpm test:db`: 260/260 ✅ (license-first 4, account-profile 5, category-playoffs 7). E2E `smoke.mjs`: 46/46 ✅. `supabase db lint --level error`: solo el falso positivo conocido de `import_players` (tabla temporal).

**2026-12-16, T-45 (Codex)**
- Pasaron `pnpm typecheck` y `pnpm test`. Vitest confirmó 101/101 en shared y 44/44 en web, incluidas dos pruebas del portal por categoría.
- Las siete pruebas de `category-playoffs.test.ts` compilan. Quedan pendientes la ejecución de BD con Docker, E2E y las vistas de 360 px y escritorio a cargo de Claude.

**2026-12-16, D-16a (Claude)**
- `pnpm typecheck` ✅. `pnpm test`: 101 de shared y 40 de web ✅.
- `pnpm test:db`: 244/244 ✅, con 5 nuevas en `category-matches.test.ts`:
  - inferencia y rechazo de cruces;
  - exigir categoría;
  - regenerar una categoría sin tocar la otra;
  - directorio aislado;
  - contexto solo del árbitro asignado.
- E2E completo: 45/45 ✅. El paso de la liga publicada ahora regenera el calendario desde el editor del torneo.
- Capturas a 390 y 1440 px de:
  - el torneo con el botón luminoso;
  - el editor;
  - Partidos con filtros;
  - Equipos y Credenciales con pestañas;
  - el árbitro con «Hoy».
  Sin desbordes horizontales.

**2026-12-16, D-15a (Codex)**
- Pasaron `pnpm typecheck`, `pnpm test` (101 compartidas y 40 web, incluidas tres nuevas con renderizado estático), los builds web normal y preview, `node --check tests/e2e/smoke.mjs` y `git diff --check bb01844`. Vite avisa que el paquete principal supera los 500 kB.
- `pnpm test:db` se detuvo durante la inicialización de las 28 suites en `npx supabase status -o env`. Docker denegó acceso al socket. Sin casos ejecutados ni aplicación local de 3800.
- `pnpm test:e2e` se detuvo al arrancar Chromium (`sandbox_host_linux.cc:41`, `Operation not permitted`). Sin capturas. Quedan por correr los recorridos ampliados de panel, categoría, alta, link y regreso con filtros. Validar los anchos 360, 390, 1280 y 1440 px, foco, contraste y la reanudación en Safari.

**2026-12-16, D-15a verificación de Claude (GPT implementó)**
- `pnpm typecheck` ✅, `pnpm test` 101 + 40 ✅, `pnpm test:db` 239/239 ✅ (migración 3800: tope de 25 por link, un link activo por equipo, alta de equipo en categoría), E2E `smoke.mjs` 45/45 ✅.
- Cuadro blanco: causa confirmada con captura del propietario en Edge/Windows (GPU): `backdrop-filter` en `.bento--fixtures` con tarjetas `.match-glass` recortadas y con máscara. Se quitó el filtro de fondo de las tarjetas del panel; el vidrio ahora es con degradados. Headless Chromium no lo reproduce; falta confirmación del propietario en su Edge.
- Capturas a 1440 y 390: panel, Equipos (Nuevo equipo, Inscripción en línea), formulario de equipo con colores y nombre corto, «← Atrás».

**2026-12-16, compra simulada en el sitio de pruebas (Claude)**
- Recorrido real en el sitio de pruebas a 390 px con una cuenta ficticia: Precios (4 categorías = $9,250) → registro → licencia $2,500 → bienvenida → cuestionario → 4 categorías ($6,750) → panel. La BD del sitio de pruebas registra 4 licencias (250000, 225000 ×3 centavos), 4 códigos de Coach Pro, 1 liga, suscripción activa y alta en paso 6 ✅.
- Encontró un desborde real en «Tu liga» a 390 px (campo de foto nativo, en inglés). Corregido con un selector propio. La revisión de desbordes del E2E no lo veía porque solo medía la página y no los contenedores fijos `.signup`/`.welcome`; ahora sí. E2E 45/45 ✅ con la revisión nueva.
- Con confirmación obligatoria y el SMTP por defecto, Supabase rechaza correos que no son del equipo del proyecto («Email address … is invalid»). El mensaje ahora sale en español.

**2026-12-15, D-14e alta v2 (Claude; Codex sin uso)**
- `pnpm typecheck` ✅, `pnpm test` 101 + 37 ✅, `pnpm test:db` 234/234 ✅ (`onboarding-passes.test.ts` 9/9: correo sin confirmar rechazado, precio incorrecto rechazado, panel cerrado hasta terminar sin CURP, descuentos 10% y 20%, alta sin extras con total 0, códigos y precios por licencia).
- E2E `smoke.mjs` 45/45 ✅ (corrida completa 43/45; los 2 fallos eran la aserción del aviso «Versión 2», ahora v3; repetidos 2/2 ✅). El paso del organizador recorre licencia → bienvenida sin «Saltar» → cuestionario sin CURP → 4 categorías = $6,750 → 2 categorías = $2,500 → panel.
- Capturas a 1440 y 390 px de todo el flujo. Sitio de pruebas: calculadora de Precios muestra «Ahorras $750 MXN» con 4 categorías ✅.

**2026-12-15, D-14d verificación de Claude (Codex se quedó sin uso a la mitad)**
- `pnpm typecheck` ✅, `pnpm test` 101 + 36 ✅, `pnpm test:db` 232/232 ✅ (28 suites, 7 nuevas en `onboarding-passes.test.ts`), E2E `smoke.mjs` 45/45 ✅.
- El E2E encontró la liga del cuestionario sin opción de publicarse; se corrigió en `LeagueBuilder.tsx`. Se ajustaron las aserciones de la versión 2 del aviso y del enlace «Tengo un código».
- Capturas a 1440 y 390 px de las 7 pantallas de bienvenida, los 5 pasos del cuestionario, «Que empiece el juego», el panel y los códigos.

**2026-12-15, D-14c Vigencia, actas y ayuda (Codex)**
- Pasaron `pnpm typecheck`, `pnpm test` (101 compartidas y 36 web), Vite normal y preview, y `node --check tests/e2e/smoke.mjs`. El build normal advierte por el tamaño del JS principal.
- `pnpm test:db` se detuvo en `npx supabase status -o env` por falta de acceso a Docker. Ninguna de las 27 suites ejecutó casos. Pendientes reset con seed y revisión de las migraciones 3200, 3300 y 3400. `tournament-review.test.ts` cubre límites de mes, vencimiento por zona, avisos, doble aprobación, auditoría, inmutabilidad y aislamiento.
- `pnpm test:e2e` se detuvo en el arranque de Chromium por `Operation not permitted`. Sin capturas de D-14c. Verificar aviso, ayuda, acta, carta y ausencia de desbordes a 360 y 1440 px. En local el segundo superadmin ficticio del seed es `aprobacion@demo.silkka.test`.

**2026-12-15, D-14c verificación de Claude**
- El seed fallaba (`users_pkey` duplicado): el aprobador ficticio reutilizaba el id del jugador de Cumbres. Se le asignó `d1000000-…-000000000004`.
- `pnpm typecheck` ✅, `pnpm test` 101 + 36 ✅, `pnpm test:db` 225/225 ✅ (27 suites), E2E `smoke.mjs` 44/44 ✅.
- Capturas a 1440 y 390 px: formulario con fechas, ayuda (lista y respuesta), bandeja «Vigencia de torneos» con alerta semanal forzada en local.

**2026-12-15, D-13 Panel, rankings y torneos (Codex)**
- Pasaron `pnpm typecheck`, `pnpm test` (101 shared y 13 web), `pnpm --filter web exec vite build` y `pnpm --filter web exec vite build --mode preview`. El build normal advierte por tamaño del JS principal. Pasaron la revisión de sintaxis del E2E y `git diff --check`.
- `pnpm test:db` se detuvo al ejecutar `npx supabase status -o env` por falta de acceso a Docker. Ninguna de las 26 suites llegó a ejecutar casos. Migración 3000 pendiente de aplicar y verificar en local.
- `pnpm test:e2e` se detuvo al arrancar Chromium (`sandbox_host_linux.cc:41`, `Operation not permitted`). Sin capturas ni validación de anchos o contraste. Se agregaron dos recorridos de Rankings a 360 y 1440 px y un alta de torneo y categoría con datos ficticios. Se conservan los escenarios previos.

**2026-12-15, D-13 Rediseño lumin, rankings animados y creador de torneos (Codex implementa; Claude verifica)**
- `npx supabase db reset` con la migración 3000 ✅. `pnpm typecheck` ✅. `pnpm test`: shared 101, web 13 ✅. `pnpm test:db`: **217/217** (26 archivos, incluye `tournament-builder.test.ts`).
- E2E completo: **42/43**. Falló "Crear torneo y categoría": al abrir un torneo recién creado, sin equipos, la página se caía con "Se requieren al menos 2 equipos", porque `PlayoffSetup` armaba la liguilla vacía. Claude lo corrigió en `Tournament.tsx`: la liguilla solo se ofrece con 2 o más equipos activos. Tras un reset, `STEP="D-13"`: **3/3** ✅.
- Capturas de rankings a 390 y 1440 px sin scroll horizontal.

**2026-12-14, D-12 Cada cosa en su lugar (Claude)**
- `npx supabase db reset` con la migración 2900 ✅. `pnpm typecheck` ✅. `pnpm test`: shared 101, web 10 ✅. `pnpm test:db`: **211/211** (25 archivos; `credentials-demo` ahora verifica `full_name` y `photo_path`).
- E2E completo, 1.ª corrida: **30/40**. 6 fallas eran un bug real: sin el pie legal en la app, la barra inferior tapaba los últimos botones; se agregó `padding-bottom` en `.app-main`. Las otras 4 eran pruebas desactualizadas por el rediseño (Ajustes, equipos plegados, importación en panel nuevo) y se ajustaron.
- E2E completo, 2.ª corrida: **38/40**. Fallaban las 2 de invitación porque el título y la versión del documento aceptado ahora van en renglones separados; con la prueba ajustada pasan **2/2** (`STEP="Invitación, confirmación"`).
- Capturas a 390 y 1440 px (Playwright): credenciales, credencial nueva, imprimible, jugadores, equipo de trabajo, partidos, cuenta, inicio público y rankings. Sin errores de JavaScript ni scroll horizontal.

**2026-12-14, CURP y T-31 (Codex)**

- Pasaron `pnpm typecheck`, `pnpm test` y el build de Vite en modo normal y preview.
- Se agregaron `curp-identity.test.ts` y `team-registration.test.ts` para la API local. Al correr `pnpm test:db`, la preparación falló en `npx supabase status -o env`. Docker denegó el acceso al socket y las 25 suites terminaron sin ejecutar casos.
- Quedan pendientes el reset local con ambas migraciones, la suite de BD, E2E y la revisión en móvil y escritorio por Claude.

**2026-12-14, CURP y T-31 (Claude, tras corregir)**
- `npx supabase db reset` con 2700 y 2800 ✅ (tras corregir `position`).
- `pnpm test:db`: **211/211** (25 archivos; 8 casos nuevos de CURP e inscripción). `pnpm typecheck` ✅. `pnpm test`: shared 101, web 10 ✅.
- Prueba en navegador (`scratchpad/t31.mjs`, Playwright, datos ficticios): el organizador crea el link → jugador nuevo a 390 px crea cuenta, confirma correo (Mailpit), llena CURP (aviso de dígito verificador incorrecto y fecha tomada del CURP), sube foto y envía → el organizador ve la solicitud con foto y CURP enmascarado; un número ocupado da "El número 9 ya lo usa otro jugador del equipo" → aprueba → el jugador ve "¡Aprobada!" y su QR vigente en Mi credencial. Sin scroll horizontal; único 400 esperado: `my_player_metrics` sin Player Plus.
- E2E completo tras reset: **40/40** ✅.

**2026-12-13**, D-09 marcador premium compacto (GPT-6.2-Astra hizo el diseño; Claude revisó)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. Sin cambios de esquema.
- E2E tras reset, primera corrida: **37/40**. Los 3 pasos del árbitro fallaban por modo estricto: GPT puso `sk-score__value` en los marcadores chicos de las listas. Se quitó; los 3 pasos pasan solos.
- E2E completa tras la corrección (incluye T-24): **40/40**.
- T-23 (árbitro por jornada): 2 pruebas unitarias nuevas (web: 9). Prueba en navegador a 390 y 1440 px: la jornada 7 asignó 8 partidos; la 8 asignó 5 y omitió 5 simultáneos. E2E completa después: **40/40**.
- CSP del sitio de pruebas: páginas públicas (11) y con sesión (organizador en panel, partidos, jugadores, credenciales, sanciones, cuenta, tienda, Player Plus; árbitro en lista y captura) sin violaciones ni errores, servidas con la misma política.

**2026-12-12**, D-08 Estadio nocturno + escudos (GPT fase 1 y parte de la 2; Claude terminó)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. `pnpm test:db` tras reset: **203/203** (incluye 6 nuevas de `team-logos.test.ts`).
- E2E fase 1: 38/40. Fallaron "árbitro no puede iniciar antes de su hora" (la jornada 8 del seed cae hoy; el paso ahora fija el reloj al 11 de diciembre) y "Partidos: suspende y reprograma" (la pestaña por defecto ocultaba el resultado de la búsqueda; ahora la búsqueda elige la pestaña).
- E2E fase 2: 39/40. Falló "panel y captura arbitral… 360 px": solo cabían 7-9 jugadores. Se compactó el marcador en celular; medido: la fila 10 termina en 829 px y la barra inferior empieza en 834 px.
- E2E completa tras esos ajustes: **40/40**.
- Prueba manual en navegador: subir un escudo PNG desde Editar liga → aparece en la tabla del torneo y en la tarjeta de campeón (WebP 256 px desde el bucket público).
- Nota: correr `pnpm test:db` justo después de la E2E sin `supabase db reset` da falsos fallos por los datos que deja la E2E.

**2026-12-10**, D-07 panel según la imagen de referencia del propietario (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. Sin cambios de esquema.
- E2E completa tras reset: **39/40**. Falló "organizador ve su panel con límites del plan y finanzas": las nuevas píldoras solo mostraban el % y ya no se veía "N de 400 en tu plan". Se agregó esa línea con el estado escrito; el paso y "sin errores de JavaScript en escritorio" pasan en una corrida filtrada tras reset. No se repitió la suite completa después de ese ajuste (solo cambió el texto de las píldoras).
- Publicado en el sitio de pruebas (Cloudflare Workers, sin migraciones).

**2026-12-10**, D-07 fase 4, dashboards claros por rol (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. Sin cambios de esquema.
- E2E con `CHECKIN_CAMERA=1` tras `supabase db reset`: **40/40**. Se ajustó la espera del aviso de deshacer gol (`/^Gol de .* · 5'$/`) porque ya no lleva emoji.

**2026-12-10**, Rediseño de la app con detalles de cristal, D-06 (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. Sin cambios de esquema (no se corrió `test:db`).
- E2E con `CHECKIN_CAMERA=1` tras reset: **40/40** (incluye Temporada, que en la corrida anterior falló de forma intermitente).
- Corrida intermedia 39/40: "Credenciales Cumbres" no encontraba el enlace "Registros por revisar (1)". En la barra lateral el contador en flex daba el nombre accesible "( 1 )"; se corrigió con `aria-label` explícito.
- Nota: "panel y captura" corrido solo cuenta 8 jugadores a 360 px porque el partido aún no está iniciado (la tarjeta de inicio es más alta). En la suite completa pasa.

**2026-12-10**, Nueva portada del sitio público (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web. `pnpm test:db` tras reset: 197/197 (sin cambios de esquema).
- E2E con `CHECKIN_CAMERA=1` tras reset: 39/40. Pasos nuevos o reescritos de la portada (panel con pestañas, acta, equipo de trabajo, preguntas con teclado, cifras del plan, "Elegir Starter" y movimiento reducido) a 360 y 1366 px: correctos. Falla **Temporada** en la corrida completa (un clic que no responde en 30 s). Ese paso pasa solo y junto con "Torneos del plan" tras reset, y no toca la portada. Se agregó una espera a las semifinales; queda en observación.
- Guía de diseño `design-taste-frontend`: OPEN 4 tras 3 rondas (alturas en celular), 2 excepciones registradas. Detalle en HANDOFF.

**2026-12-09**, Resumen de partidos terminados (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web.
- `pnpm test:db` tras `supabase db reset`: 197/197 (22 archivos). Nuevo `match-report.test.ts` (3): el organizador ve marcador, jugadas por minuto sin el gol anulado, tarjetas y registrados; lo ven el árbitro asignado y el entrenador de un equipo; no lo ven otro árbitro, un jugador ni otra organización.
- E2E con `CHECKIN_CAMERA=1` tras reset: 42/42. Paso nuevo a 390 px: resumen desde Mis partidos del árbitro, desde Partidos → Jugados del organizador y dentro de Resultados del portal (sin registrados).

**2026-12-09**, Imágenes de jornada en el portal (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 7 de web (3 nuevas en `matchday.test.ts`: jornadas con resultado, corte de tabla y goleo por jornada, jornada parcial sin contar liguilla).
- `pnpm test:db`: 194/194 (21 archivos), sin cambios de esquema.
- E2E con `CHECKIN_CAMERA=1` tras reset: 41/41. Paso nuevo a 390 px: "Imágenes de jornada": tres imágenes de 1080 × 1350, texto alternativo con los marcadores, descarga del PNG y cambio a la jornada 1.

**2026-12-09**, Torneos por plan, torneo extra y credenciales por torneo (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 4 de web, todas pasan.
- `pnpm test:db` tras `supabase db reset`: 194/194 (21 archivos). El archivo nuevo `competition-slots.test.ts` tiene 6 pruebas:
  - Starter con ligas ilimitadas y un solo torneo en curso;
  - el torneo extra: compra, doble clic, ligado al torneo, no se mueve a mano y no se libera al borrar;
  - archivar libera el lugar y reactivar revisa el límite;
  - terminar torneo: espera actas, cancela lo no jugado y bloquea el inicio;
  - credenciales por torneo;
  - aislamiento.
- Ajustes a pruebas existentes:
  - `tenant-isolation` ahora comprueba ligas ilimitadas con un solo torneo;
  - `league-builder` usa un plan oculto de pruebas sin límite de torneos;
  - `season-flow` y `multi-league-players` usan Elite;
  - `trial-starter` solo lista los planes públicos.
- E2E con `CHECKIN_CAMERA=1` tras reset: 40/40. Paso nuevo a 390 px: "Torneos del plan: comprar un torneo extra y terminar un torneo". El paso de Temporada compra su torneo extra si no lo hay.

**2026-12-08**, Un jugador en varias ligas e historial por torneo (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 188/188 (20 archivos). El archivo nuevo `multi-league-players.test.ts` tiene 7 pruebas:
  - inscripción en otra liga;
  - bloqueo en la misma liga por inscripción, transferencia, reactivación e insert directo;
  - validaciones;
  - otra organización (42501);
  - membresía de la cuenta;
  - historial del staff, público y propio;
  - métricas solo con Player Plus.
- E2E con `CHECKIN_CAMERA=1` tras reset: 39/39. Paso nuevo: "Jugadores en varias ligas: inscribir en otra liga, historial por torneo y goles en el portal" (390 px).
- `supabase db lint`: sin avisos en las funciones nuevas.
- Ajuste visual encontrado en la captura: el historial en tabla no cabía a 390 px. Se cambió a una lista y se limitó la cuadrícula de la plantilla a sus filas directas.

**2026-12-08**, Inicio de partido solo desde su hora programada (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 181/181. Prueba nueva en `match-clock.test.ts`: árbitro y organizador no inician antes de la hora; sin fecha tampoco; reloj sin señal con inicio previo, rechazado; en su hora, sí.
- Las pruebas que iniciaban partidos programados a futuro se ajustaron a partidos cuya hora ya pasó (`playClock` adelanta la hora del partido de prueba).
- E2E con `CHECKIN_CAMERA=1` tras reset: 38/38, con el paso nuevo "el árbitro no puede iniciar un partido antes de su hora programada" (390 px, zona horaria de CDMX).
- Encontrado en el camino: dos partidos a la misma hora hacían inestable el orden de "Mis partidos" en el E2E. El seed ahora da al árbitro de demostración dos partidos de la jornada 7 a horas distintas.

**2026-12-08**, Editar, transferir, baja y borrar jugadores (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 180/180 (19 archivos; nuevo `player-management.test.ts` con 10 pruebas).
- E2E con `CHECKIN_CAMERA=1` tras reset: 37/37, incluido "Jugadores: editar, transferir, dar de baja, reactivar y borrar" a 390 px.
- Bug encontrado por el E2E y corregido: los botones "Dar de baja" y "Borrar" dentro del formulario lo enviaban (faltaba `type="button"`).

**2026-12-08**, Temporada completa con liguilla (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 98 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 170/170 (18 archivos).
- E2E con `CHECKIN_CAMERA=1` tras reset: 36/36, incluido "Temporada: tabla, liguilla con penales, final automática y campeón en el portal".
- Recorrido manual con Playwright y cuentas ficticias (registro, liga, jugadores, credenciales, árbitro invitado, partido en la app del árbitro, 14 partidos simulados, liguilla, penales, final y campeón en el portal a 390 px): sin errores de JavaScript.


**2026-12-08**, Reloj del partido y quitar goles (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 95 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 165/165.
- E2E con `CHECKIN_CAMERA=1` tras reset: 35/35. El paso nuevo es "Reloj del árbitro: iniciar, quitar gol, tiempo agregado y finalizar", con `page.clock`.
- Sitio de pruebas: la captura del árbitro de Cumbres muestra "Iniciar partido" y "Tiempo de juego: 1 hora", sin errores.


**2026-12-07**, Reprogramar/suspender partidos (Claude)

- `pnpm typecheck` correcto. `pnpm test`: 89 de shared y 4 de web, todas pasan. `pnpm test:db` tras `supabase db reset`: 159/159 (16 archivos).
- E2E con `CHECKIN_CAMERA=1` tras reset: 34/34, incluido "Partidos: el organizador suspende y reprograma un partido sin choques".
- Sitio de pruebas: la pantalla Partidos carga con la cuenta de organizador sin errores de JavaScript. Vista previa: "Aprobar acta" funciona en pantalla.


**2026-12-07**, REQUEST-012 (Codex)

- Typecheck completo, 76 unitarias, ambos builds y sintaxis del E2E correctos. PostgreSQL 16 aislado aplicó migraciones y seed. Se comprobaron compra, renovación, plantilla, registro manual, filtro de captura y aprobación.
- Claude ejecutará `pnpm test:db` y el humo E2E con el seed recién cargado. Para incluir la cámara ficticia, ejecuta `CHECKIN_CAMERA=1 pnpm test:e2e`. El paso genera un Y4M temporal a partir del QR ficticio y fuerza `jsQR` con Chromium sin red. `SHOTS_DIR` guarda las capturas. La cámara real, impresión y revisión visual a 360 px y escritorio requieren navegador.


**2026-12-07**, REQUEST-005 (Codex)

- Typecheck completo, 71 unitarias, builds normal y de vista previa y sintaxis del script E2E correctos.
- PostgreSQL 16 independiente aplicó las migraciones hasta 1300 y el seed ficticio. La comprobación SQL cubrió publicación, zona de Tijuana, cupo, cancha inválida, rollback, reintento, regeneración y las vistas públicas.
- Preparadas las pruebas de integración `league-builder.test.ts` y el paso E2E del armador a 390 px. La suite de BD en Supabase y la ejecución E2E con Chromium quedan para Claude, junto con la revisión visual a 360 px y en escritorio.

**2026-12-04**, REQUEST-011 (Codex):

- Typecheck, 62 unitarias y builds normal y de vista previa correctos. Se comprobó el hash CSP del HTML, la existencia de recursos relativos, la identidad de las dos fotos y la separación de los datos de vista previa.
- Se añadieron casos de teclado, pausa, jornada, órbita, teléfono activo, enlace de plan, movimiento reducido y errores de JavaScript. Chromium falló antes de ejecutar pasos con `shutdown: Operation not permitted`. Las capturas y la revisión visual quedan pendientes.


**2026-12-04**, REQUEST-009 (Codex):

- Typecheck del monorepo, 62 unitarias y compilaciones normal y de vista previa correctos.
- Comprobación estática de la vista previa correcta. El HTML y las hojas de estilo resuelven sus recursos dentro de `dist-preview`. La compilación normal no incluye los datos de demostración y la vista previa no contiene la configuración de Supabase.
- Chromium abortó por una restricción de permisos al iniciar. Quedan pendientes los recorridos E2E, la validación en navegador con movimiento reducido, la inspección de red y las capturas del propietario. Docker no está accesible desde Codex.
**2026-12-03** (Supabase CLI 3.5.0, Postgres 17.12, Node 22):
- Unitarias: **36/36** ✔
- Aislamiento y permisos: **27/27** ✔. La primera ejecución detectó una recursión infinita de RLS (`42P17`) entre `players` y `athletes`; se corrigió con helpers `SECURITY DEFINER` y ahora pasa.
- E2E: **6/6** ✔. Las dos fallas iniciales eran selectores ambiguos de la prueba, no de la app.
- `supabase db lint`: sin hallazgos.
- Typecheck de todo el monorepo: sin errores.

**2026-12-04**, tras la revisión 001 de ChatGPT (migración 0400):
- Unitarias: **46/46** ✔ (10 nuevas: localía con impares, duplicados en el cuadro, empates sin resolver y enfrentamiento directo incompleto).
- Aislamiento y permisos: **53/53** ✔ (26 nuevas en `review-001.test.ts`). Un caso anterior se actualizó a propósito: `verify_credential` con un token ajeno ya no devuelve `42501`, sino cero filas, igual que un token inexistente (M10).
- E2E: **6/6** ✔ con el portal leyendo las vistas públicas.
- `supabase db lint`: sin hallazgos. Typecheck: sin errores.
- **No probado todavía:** la carrera por el último cupo entre dos transacciones simultáneas (el candado está implementado, pero no existe una prueba concurrente; Q-03).

**2026-12-04**, tras la re-revisión 002 (migración 0500):
- Unitarias: **50/50** ✔.
- Aislamiento y permisos: **65/65** ✔ (10 nuevas en `review-002.test.ts` y 2 en `review-001.test.ts`, que además se endureció: códigos de error concretos, identidad verificada al iniciar sesión, restauración del valor original y estructura exacta de la auditoría).
- Las pruebas nuevas detectaron un error real antes del commit: `block_reparent` usaba `and` para elegir la rama de cada tabla, pero PL/pgSQL no hace corto circuito al resolver campos de `NEW` (`42703`). Se corrigió con un `case` por tabla.
- E2E: **6/6** ✔. Lint y typecheck limpios.
- **Siguen sin prueba automatizada:** las carreras entre dos sesiones (último cupo, reasignación de árbitro, aprobación contra cambio operativo) (Q-03).

## Datos ficticios
`pnpm seed:generate` → `supabase/seed/seed.sql` (determinista, semilla 20261203):
3 organizaciones (una por plan), 3 ligas, 60 equipos, 1,080 jugadores (~5% menores ficticios), 30 árbitros, 570 partidos (5 jornadas aprobadas por liga y la 6.ª capturada), ~800 eventos, finanzas, patrocinadores y comunicados.

### Cuentas de prueba (SOLO LOCAL)
Contraseña común: `SilkkaDemo2026`. Es una credencial **solo para el entorno local**, ya publicada en el seed; no debe existir en producción.

| Rol | Correo |
|---|---|
| Superadmin | `superadmin@demo.silkka.test` |
| Propietario | `owner.liga-del-valle@demo.silkka.test` (también `owner.academia-cumbres@…`, `owner.complejo-alameda@…`) |
| Coordinador | `coordinador.liga-del-valle@demo.silkka.test` |
| Entrenador | `entrenador.liga-del-valle@demo.silkka.test` |
| Árbitro | `arbitro.liga-del-valle@demo.silkka.test` |
| Jugador adulto (Player Plus) | `player-plus-adulto@demo.silkka.test` |
| Jugador menor (Player Plus) | `player-plus-menor@demo.silkka.test` |

## Pendientes (ver BACKLOG)
- Pruebas de carga (k6, gratuito) contra el entorno de staging: perfil de 10,000 visitantes al mes y 130 partidos al mes. **No se afirma capacidad hasta ejecutarlas.**
- Accesibilidad automatizada (axe-core) en E2E.
- Pruebas de regresión visual responsive (360/768/1366).
- Pruebas del ciclo de suscripción con webhooks de Stripe en modo test (requiere cuenta de Stripe, gratuita en modo test).


## REQUEST-003 · Beneficios Silkka y tienda

`pnpm typecheck` terminó sin errores y `pnpm test` aprobó 52 pruebas unitarias. Se añadieron casos de integración en `supabase/tests/benefits-store.test.ts` y secciones de humo para comprobar el despliegue independiente mediante teclado y clic en escritorio y en anchos de 360, 390 y 768 px.

La ejecución de `pnpm test:db` queda pendiente en Supabase local con la migración 0600 y el seed regenerado. Docker denegó el acceso al socket en Codex. El intento de `pnpm test:e2e` terminó al arrancar Chromium, con `shutdown: Operation not permitted`. La revisión visual queda pendiente.

## REQUEST-004 · Player Plus

- pnpm typecheck y el build web terminaron correctamente. pnpm test aprobó 58 pruebas, incluidas seis reglas de calendario, recuperación, posición y audiencia de Player Plus.
- pnpm test:db se detuvo antes de ejecutar los casos porque falló supabase status. El entorno de Codex denegó acceso al socket de Docker. pnpm test:e2e se detuvo al arrancar Chromium con shutdown: Operation not permitted.
- Quedan pendientes las pruebas de BD, el humo de activación con cuenta adulta y restricción con cuenta menor, y la revisión visual a 360 px y en escritorio. El humo verifica que el ancho de la página no desborde y que el plan muestre el motivo, el fundamento y el aviso de borrador.

## REQUEST-006 · Acceso, invitaciones y legal básico

- `pnpm typecheck` completado, `pnpm test` con 62 unitarias aprobadas y build web exitoso. La función pura de destino incluye casos de superadmin, árbitro, jugador, staff, múltiples roles y ausencia de roles.
- PostgreSQL 16 en modo individual aplicó las migraciones y el seed con un esquema Auth de prueba. Se ejecutaron comprobaciones SQL de invitación y reintento, alcance de liga y equipo, acceso arbitral, reclamo adulto, bloqueo por edad desconocida, activación de Player Plus, exigencia de términos de organizador, nueva versión legal y privilegios de recibos y hash.
- `pnpm test:db` se detuvo al consultar `supabase status`, porque Docker denegó el acceso al socket. `pnpm test:e2e` se detuvo al arrancar Chromium por un error de permisos en `shutdown`. La suite `invitations-legal.test.ts` y los recorridos de Mailpit en 360 px y escritorio están añadidos y pendientes de ejecución contra el stack local.

## REQUEST-007 · 2026-12-04

- `pnpm typecheck`, `pnpm build` y `pnpm test` completados. Las 62 unitarias pasaron.
- PostgreSQL 16 independiente con esquema Auth de prueba aplicó todas las migraciones y el seed. La comprobación SQL confirmó el envío anónimo, el descarte del campo trampa, el límite por correo normalizado, el acceso exclusivo de superadmin, el rechazo de inserción directa y la auditoría redactada.
- `pnpm test:db` se detuvo en `supabase status`. Docker denegó el socket. `pnpm test:e2e` se detuvo al arrancar Chromium con `shutdown: Operation not permitted`. Pendientes la verificación de las suites integradas, el menú con teclado, la revisión visual y las capturas de `SHOTS_DIR`.

## REQUEST-008 · 2026-12-04

- `pnpm typecheck`, `pnpm test` (62 pruebas) y el build web terminaron correctamente. PostgreSQL 16 en modo independiente aplicó todas las migraciones y el seed, comprobó el camino de actualización desde 1100 y ejecutó comprobaciones SQL de capacidad, aceptación y auditoría. Se validaron los predicados y las vistas, sin verificar RLS a través de PostgREST.
- `pnpm test:db` se detuvo al consultar el estado del Supabase local. Docker no concedió acceso a su socket. La suite añade cupo concurrente por invitaciones, inserción directa, acceso financiero y deportivo, retiro inmediato, cambios por el propietario, resultados y roles anteriores.
- `pnpm test:e2e` abortó al iniciar Chromium por `shutdown: Operation not permitted`. El recorrido de delegación de Finanzas y Operación deportiva incluye controles y capturas a 360 y 1366 px. La ejecución con Mailpit y la inspección visual quedaron pendientes.

## REQUEST-010 · Verificación de Codex

- Pasaron `pnpm typecheck`, las 62 pruebas de `pnpm test`, `pnpm build` y `pnpm --filter @silkka/web build:preview`. La revisión estática de ambos builds confirmó las fotos locales idénticas al original, las referencias relativas de la vista previa, su CSP sin conexiones y la separación de los datos de muestra.
- `pnpm test:e2e` con `SHOTS_DIR` se detuvo en el arranque de Chromium por `shutdown: Operation not permitted`. Docker denegó el socket. Quedan pendientes las capturas, la comprobación visual a los tres anchos y la ejecución del humo con Supabase y Mailpit.

## Importar jugadores y palomita al escanear · Claude (2026-12-07)

- `pnpm typecheck` OK. `pnpm test`: 86 (shared, incluye 14 nuevas de importación y lectura de CSV/XLSX) + 4 (web).
- `pnpm test:db` tras `supabase db reset`: 150/150 (5 nuevas en `player-import.test.ts`).
- E2E con `CHECKIN_CAMERA=1`: 31/32. Falló solo "Escenas, órbita y teléfonos con teclado a 1366 px" (foco), intermitente conocido: aislado pasó 2/2 y luego 1/2. El paso nuevo "Importar jugadores" pasó (requiere BD recién reiniciada: usa números 66/77/88).
- Sitio de pruebas: detección comprobada con un CSV ficticio sin importar.

## Suspensiones por tarjetas · Claude (2026-12-07)

- `pnpm typecheck` OK; `pnpm test` 86 + 4; `pnpm test:db` tras reset 155/155 (5 nuevas en `card-suspensions.test.ts`: roja, doble amarilla, acumulación, cumplimiento, anulación de resultado y de sanción, sanción manual, permisos, plantilla del árbitro).
- E2E con `CHECKIN_CAMERA=1` tras reset: 33/33.

## D-19 · Sitio público «Noche de partido» · Claude (2026-12-22)

- `pnpm typecheck` OK. `pnpm test`: 101 (shared) + 76 (web, 5 nuevas de Tienda y Player Plus).
- E2E con `CHECKIN_CAMERA=1` tras `supabase db reset`: 52/52. Sin cambios en la BD, por eso no se repitió `test:db`.
- Sitio de pruebas: las 8 páginas públicas a 1440, 1024, 768, 390 y 320 px, sin desbordes ni errores de JavaScript propios (Contacto muestra mensajes de consola del widget de Turnstile).

## D-22 · Video del inicio «Los ojos» · Claude (2026-12-22)

- `pnpm typecheck` OK. `pnpm test`: 105 (shared) + 423 (web). Sin cambios en la BD ni en flujos: no se repitieron `test:db` ni el E2E.
- Sitio de pruebas a 1440 y 390 px: carga `hero.mp4?v=2` y `hero-m.mp4?v=2`, se reproducen, sin errores de JavaScript. A 1440 px el loop vuelve a empezar y no hay desborde horizontal.
- Con «menos movimiento» no se descarga ningún video y queda la imagen fija.
- Revisado en Chromium con capturas. No probado en un iPhone ni con datos móviles.
