# Changelog

## App de iPhone para App Store

- La app de iPhone está lista para subirse a App Store en cuanto exista la cuenta de Apple de la empresa. Se puede subir desde GitHub, sin Mac.
- Al mantener presionado el icono aparecen «Mis partidos» y «Mi credencial». El teléfono vibra al escanear una credencial.
- Las imágenes de la jornada y el portal de la liga se comparten con el menú del iPhone, y la app guarda los partidos para anotar sin señal.
- Dentro de la app de iPhone tampoco aparecen precios ni compras, porque Apple exige cobrarlas con su sistema.

## Paquete para Google Play

- La app de Android está lista para subirse a Google Play. Abre Silkka a pantalla completa y se actualiza sola con la página.
- Nueva página «Eliminar mi cuenta», en Mi cuenta y en `silkkasports.com/eliminar-cuenta`. La solicitud llega a los mensajes de Superadmin.
- Dentro de la app de Google Play no aparecen precios ni compras, porque Google exige cobrarlas con su sistema.

## App instalable en Android, iPhone y computadora

- Silkka se instala desde el navegador, gratis y sin tienda. Los pasos para cada celular están en `silkkasports.com/instalar`, un link que se puede mandar por WhatsApp a los árbitros.
- Icono propio para cada sistema. Al abrirla desde el icono entra directo a tu panel o a tus partidos, no al sitio público.
- En el celular, el árbitro y el organizador ven un aviso para instalarla. Se puede cerrar y no regresa.
- Sin señal, la app abre y muestra los partidos que el árbitro ya había abierto en ese teléfono, aunque la sesión haya vencido. Antes podía quedarse sin abrir o pedir la contraseña.

## Links de prueba gratis

- Superadmin puede crear un link de prueba para una liga y mandarlo por WhatsApp. Sirve una sola vez, vence en 15 días si nadie lo usa y se puede cancelar.
- Quien lo abre crea su cuenta y activa su liga sin pagar: un torneo de una categoría y 200 credenciales por 30 días.
- El panel de la liga avisa cuántos días quedan. Al terminar la prueba todo se puede ver, pero no cambiar.
- Superadmin puede alargar la prueba o dejar activa a la liga cuando paga.

## Base del sitio definitivo

- La base definitiva está instalada, sin ligas de demostración y con el registro cerrado.
- Si alguien elige una contraseña que ya se filtró en internet, la página se lo dice y le pide otra (sitio definitivo).

## Pantalla de carga, portada y seguridad

- Al abrir la página y al entrar al panel aparece la pantalla con el logo, al menos 2 segundos. El video del inicio empieza cuando se quita. En las pantallas del árbitro y la credencial no hay espera mínima.
- Cuando una sección tarda en cargar aparece el logo en vez de barras grises.
- El gol del inicio va más rápido y se repite sin detenerse. Se quitó el botón para pausar animaciones.
- El video del inicio es más nítido (1080p en computadora) y va más oscuro.
- Árbitro con señal lenta: lo anotado mientras se envía lo anterior ya no se queda en «Enviando…», y un gol deshecho durante el envío ya no regresa al marcador.
- Inicio: el título va con letra de marcador LED y fallas tipo glitch, sin la frase de abajo. Los dos botones van sin fondo verde y con una estela neón que recorre su contorno.
- Cambiar la contraseña pide un código por correo si la sesión lleva más de un día. Siempre llega un aviso del cambio.
- El servidor exige contraseñas de 10 caracteres con letras y números.
- La dirección con `http://` manda siempre a `https://`.

## Video nuevo del inicio

- El inicio abre con unos ojos y un destello verde. Siguen el túnel, la afición, el silbatazo, la cancha con el logo, el gol en cámara lenta y la copa. Al final los ojos se cierran y el video vuelve a empezar.
- El celular tiene su propia versión vertical.

## Tienda, Player Plus y revisión de seguridad del lanzamiento

- La tienda y Player Plus se ven igual con o sin sesión. Antes, con la sesión abierta, la tienda se abría dentro del panel.
- Player Plus tiene su sección en el inicio, con «Próximamente».
- Regalar categorías o credenciales dos veces por error ya no las duplica. Registrar dos veces la misma devolución tampoco.
- Las tarjetas de un partido se sancionan con las reglas con las que se jugó.
- Los avisos de fallas ya no guardan texto escrito por las personas.
- Los respaldos comprueban cada foto y no reemplazan copias anteriores.

## Sitio público: el panel real y el gol

- Inicio: el balón entra, aparece «GOL» y el panel mueve el marcador, el acta y la tabla. Las tarjetas se animan e iluminan al pasar el cursor.
- Inicio y Cómo funciona muestran pantallas reales de la app.
- Precios con mejor orden y cifras de marcador.
- La tienda está en construcción y Player Plus aparece como «Próximamente».
- Las ligas se quitaron del menú hasta que haya ligas que mostrar. El enlace de cada liga sigue funcionando.
- Pantalla de carga con el logo.
- Iniciar sesión va centrado sobre el video.
- Cinco tutoriales nuevos con el panel actual, explicado por partes.
- En el celular del árbitro, el botón «Deshacer» ya no se corta.

## Preparación del lanzamiento

- Superadmin puede invitar ligas y darles licencias sin costo mientras no haya cobros en línea.
- El sistema se revisa cada 10 minutos y avisa por correo si algo falla. El estado se ve en Superadmin → Negocio.
- Si una pantalla falla, ofrece recargar en vez de mostrar un error técnico.
- El portal público responde más rápido.
- Textos legales actualizados: pagos, contratos y aviso de privacidad.

## Editor de reglas y ayuda que conversa

- Reglas: cada liga ajusta tiempo de juego, cambios, tarjetas, espera y más, y puede agregar reglas propias. Un torneo puede tener excepciones.
- El árbitro ve las reglas en el partido, también sin señal. El acta guarda las reglas con las que se jugó y el portal muestra las vigentes.
- La ayuda conversa. Explica paso a paso cómo armar la liga y responde sobre precios, pagos, privacidad, menores, CURP, credenciales y reglas.
- En preguntas de reglas contesta con las de tu liga. No muestra ni envía datos personales escritos por error.

## Pagos, partidos y portal: cuarta revisión de GPT

- Pagos: al registrar una devolución hecha por fuera de Stripe se escribe el importe, y la tarjeta muestra cuánto falta.
- Un pago cobrado por un importe distinto ya se puede cerrar y seguir hasta su reembolso.
- Si alguien paga varias categorías y luego cambia la cantidad en otra pestaña, recibe las que pagó.
- Un evento no se puede pasar a otro partido, y no se borra al árbitro de un partido en juego.
- La tabla del portal muestra en celular los goles a favor y en contra.

## Sitio público: videos en todas las páginas

- Cada página del menú y el inicio de sesión abren con su propio video de estadio.
- Iniciar sesión, crear cuenta, página no encontrada, textos legales y portal de liga estrenan el diseño «Noche de partido».
- La tabla de posiciones se lee completa en celular.

## Pagos y partidos: tercera revisión de GPT

- Silkka ya no entrega ni retira una compra si la lista de reembolsos de Stripe llega incompleta o repetida.
- Anular un pago pendiente exige que Stripe confirme que se cerró sin cobrar.
- Pagos muestra cuánto falta por devolver, contando lo que se devolvió por otro medio, y avisa si se devolvió de más.
- Un pago que no se pudo comprobar queda en «Requieren atención».
- El árbitro no se puede cambiar en un partido que ya empezó y un evento no entra mientras se aprueba el acta.

## El sitio público, renovado: «Noche de partido»

- Todas las páginas del menú (Inicio, Cómo funciona, Precios, Ligas, Tienda, Player Plus, Nosotros y Contacto) abren con una escena de estadio de noche hecha para Silkka.
- Inicio: silbato, balón y portería cuentan una jugada. Cae el gol, cambia el marcador, se aprueba el acta y la tabla se reordena. El silbato suena al tocarlo.
- Los 4 pasos se recorren con un balón que avanza por la cancha al bajar la página.
- Tienda: catálogo con ilustraciones y precios, y los servicios por cotización en una lista corta.
- Player Plus: semana de ejemplo, lo que incluye y el descuento.
- Ligas: cada liga con su organización, ciudad y categorías.
- Todo se puede pausar con «Pausar animaciones» y se queda quieto si el dispositivo pide menos movimiento.

## Pagos: segunda revisión de GPT

- Silkka le pregunta a Stripe si hubo un reembolso antes de entregar cualquier compra, y otra vez justo antes de retirarla.
- Si se retiró una compra y el reembolso falla, sigue en «Requieren atención» hasta que el dinero se devuelva. También se puede registrar que se devolvió por otro medio.
- El pago acepta solo tarjeta. Dos personas de la misma organización ya no pueden pagar el mismo torneo extra.
- Un pago con problemas ya no frena la revisión de los demás, y Pagos avisa si Stripe no contesta.
- Mi perfil: si escribías el teléfono antes de que la página terminara de cargar, se guardaba vacío. Corregido.

## Pagos: reembolsos automáticos y revisión sola

- Cuando se reembolsa un pago en Stripe, Silkka se entera sola. Ya no hace falta tocar «Revisar con Stripe».
- Si se reembolsa algo que ya se entregó, Pagos lo muestra y deja elegir: retirar lo comprado (solo si no se ha usado) o dejarlo como está. Nada se quita sin que el superadmin lo decida.
- Cada 2 minutos Silkka revisa los pagos atorados: los que se pagaron y no avisaron, los vencidos y los reembolsos en proceso. Pagos avisa si esa revisión se detiene.
- La entrada de avisos de Stripe solo acepta los que pasan por nuestro servidor, con un límite por minuto.
- Los pagos se conservan aunque se elimine la cuenta de quien pagó.

## Pagos más seguros (revisión de GPT)

- Una categoría no se puede pagar dos veces: si ya hay un pago abierto o hecho, Silkka lo retoma o avisa que otra persona de la organización lo está pagando.
- Al anular una orden pendiente, su enlace de pago se cierra también en Stripe. Si el pago entró justo antes, no se anula.
- Nueva marca «Por reembolsar»: Silkka comprueba con Stripe si ya se devolvió el importe completo. Un pago reembolsado ya no se puede aplicar.
- El aviso «Pago confirmado» ahora dice importe, compra, organización y fecha, y también sale en «Mis organizaciones».

## Pagos que no se pierden

- Si alguien paga en Stripe y cierra la página antes de volver, Stripe le avisa a Silkka. Al entrar de nuevo, la persona ve «Tu pago ya está confirmado» y lo aplica con un clic.
- Nueva sección **Pagos** en el superadmin: ver todas las órdenes, revisarlas con Stripe y anular las que no se deben aplicar (con motivo y código por correo).

## Pagos con tarjeta en modo de prueba (Stripe)

- Las compras (licencia inicial, categorías del alta, licencia de categoría, credenciales y torneo extra) ya pueden pagarse con tarjeta en la página de Stripe, en modo de prueba: no se cobra dinero real.
- Al pagar, Silkka confirma el pago con Stripe y aplica la compra sola. Si se cancela, no se hace ningún cargo.
- Mientras no se configure la llave de prueba, todo sigue con el pago simulado.
- Si se abre el pago en dos pestañas, ambas usan el mismo pago. Ya no se manda el correo a Stripe. Si sales del pago, Silkka revisa la orden antes de decir que no hubo cargo.

## Revisión de seguridad (superadmin, contacto y correos)

- El código de verificación del superadmin ahora vale solo en la sesión donde se pidió y se confirmó.
- Los avisos por correo solo les llegan a quienes los pueden ver en su panel (dueño y administradores generales).
- En el sitio publicado, si faltara la llave del correo o del captcha, el sistema se cierra en vez de abrirse.
- Límite diario de correos para no agotar el plan gratis, mensajes de error propios y más registro en la bitácora.
- La tienda del superadmin guarda cada cambio completo o nada.

## Avisos de Silkka para las ligas

- Desde el superadmin, en cada cliente, Silkka puede mandar avisos a la liga: recordatorio, cobro, fin de plan, malas prácticas o aviso general.
- El dueño y los administradores de la liga los ven en su panel, con una franja de «avisos nuevos» y contador. También les llegan por correo.

## Correos con la marca de Silkka

- Los correos de la cuenta (confirmar correo, recuperar contraseña, invitación, acceso y cambio de correo) ahora llevan el logo de Silkka, una franja oscura con verde y un botón grande.
- El código de verificación del superadmin, las respuestas del buzón de contacto y los avisos a las ligas también llegan con ese diseño.

## Correos desde silkkasports.com.mx

- El sitio de pruebas ya manda correos reales desde `@silkkasports.com.mx` con Resend (plan gratis): respuestas del buzón de contacto, códigos de verificación del superadmin y los correos de inicio de sesión (confirmar cuenta, recuperar contraseña).

## Doble verificación por correo

- Antes de guardar o borrar algo que se ve en la página pública (planes, programas, productos, categorías, convenios y margen), el superadmin confirma «¿Estás seguro?» y escribe un código de 6 dígitos que le llega por correo. El código vence en 10 minutos y tiene 5 intentos. Ya verificado, puede guardar varios cambios durante 15 minutos.
- La regla la aplica la base de datos. Se enciende sola cuando se configure el envío de correos (Resend).

## Planes y productos editables

- En el superadmin, «Planes» deja editar Silkka Pro en pesos: precio por categoría, precio de la credencial, límites y descuentos por volumen. El cambio se ve en la página de precios al guardar.
- Programas vigentes: Silkka Pro, Player Plus y Coach Pro (próximamente). Pro y Elite ya no se ofrecen y se conservan solo para el historial.
- Productos, categorías y convenios se editan desde una lista con botón «Editar». Las categorías con descuento se eligen dentro de cada programa.

## Clientes por dentro

- En el superadmin, «Clientes» tiene buscador y filtro por estado de la suscripción. Al dar clic en una organización se ve por dentro, en solo lectura: suscripción, contacto, equipo de trabajo, ligas, torneos y cada categoría (licencia, equipos, jugadores y partidos jugados), más la actividad reciente.
- De los jugadores solo se muestran cantidades. Cada vez que Silkka abre esta vista queda registrado.

## Superadmin por secciones y bandeja de contacto

- El panel de Silkka se divide en apartados: Negocio, Mensajes, Clientes, Planes, Vigencia de torneos, Beneficios y tienda, y Player Plus.
- Los mensajes de contacto se separan por tipo (organizador, jugador, soporte, pagos, privacidad, queja, alianzas, otro). Cada uno muestra tipo, fecha y hora; luego nombre y correo; luego el mensaje.
- Se responde desde el panel. Mientras se conecta el envío automático (Resend), se abre Gmail con la respuesta lista. Al atenderse, el mensaje lleva palomita verde.
- «Tickets abiertos» incluye los mensajes de contacto sin atender.

## Anti-bots

- Registro, inicio de sesión, recuperación de contraseña y formulario de contacto quedan listos para una verificación invisible de Cloudflare (gratis) que frena a los bots. Ya está encendida en la página de pruebas.

## Textos legales finales

- El aviso de privacidad, los términos y las guías ya no dicen «borrador»: son las versiones vigentes, con domicilio, RFC y tribunales de Quintana Roo.
- Al entrar, cada quien acepta una sola vez la versión nueva del aviso y de los términos que le tocan.
- Los pagos y compras del panel siguen en modo de prueba.

## Seguridad 4700 · 4800 y pruebas de dos sesiones

- Quien intenta escribir en otra organización recibe un rechazo genérico: ya no se entera del cupo, de la suscripción ni de equipos y ligas ajenos.
- El formulario de contacto limita los mensajes por conexión y en total para frenar el spam. La IP no se guarda, solo un hash.
- Nuevas pruebas con dos sesiones simultáneas (último cupo, torneo extra, límite de organizaciones) y un inventario de permisos que avisa si algo se abre por error.
- Los precios de torneo extra y credenciales ya no llevan leyenda de impuestos: solo el total en MXN.

## L-2026-12 · Privacidad y condiciones de uso

- Ocho borradores para revisión, con resúmenes y enlaces en el pie y Mi cuenta. El aviso breve acompaña el registro, la inscripción, el contacto y Player Plus.
- La aceptación vuelve a solicitarse para el aviso integral y los contratos aplicables. Las guías son de consulta. El contrato del organizador incluye el encargo de datos y la continuidad de los torneos pagados.
- El portal conserva solo iniciales y omite la foto de menores y personas sin edad confirmada aun con autorización y perfil público.

## Tutoriales en video

- Cinco tutoriales en HD con la app real: crear torneo y licencia; equipos, jugadores y link; calendario y árbitros; el árbitro el día del partido; resultados, tabla y portal.
- Están en «Cómo funciona» (sección «Tutoriales en video») y la Ayuda tiene un acceso directo. Solo se descargan cuando les das «play».

## Seguridad · Cierre de la revisión D-16

- Partidos: con dos categorías en común hay que elegir una; un partido con asistencia registrada ya no se borra al regenerar el calendario.
- Licencias: cuentan por liga; los links ya enviados dejan de pedir datos si la licencia vence; un equipo dado de baja no se reactiva sin licencia.
- Perfil: la ruta de tu foto ya no la ven tus compañeros de liga.

## T-45 · Liguilla por categoría

- Cada categoría puede armar su liguilla al terminar su fase regular. El panel y el portal muestran su cuadro y su campeón.
- Los torneos con una categoría conservan el cierre automático al aprobar la final. Con varias, el organizador decide cuándo terminar el torneo completo.

## D-16b · Primero se paga la licencia

- Sin licencia pagada ya no se pueden crear equipos, agregar jugadores ni sacar links de inscripción. La regla vive en la base de datos.
- Editar liga ya no crea equipos sueltos: los equipos nuevos se crean en la configuración del torneo, dentro de una categoría pagada.

## D-15b · Mi cuenta y «A punto de empezar»

- Mi cuenta: cada opción abre su propia página. Tocar tu tarjeta abre tu perfil con foto, nombre, correo y teléfono, que solo tú ves.
- «Ayuda y soporte» abre el bot de ayuda.
- Árbitro: 20 minutos antes del partido se enciende «A punto de empezar» para registrar a los jugadores con QR. El partido se inicia hasta su hora.

## D-16a · Torneos ordenados por categoría

- Nuevo editor del torneo con un botón luminoso «Configuración del torneo». Tiene datos, categorías, equipos, jugadores, calendario y reglas de la liga, todo por categoría.
- Cada partido pertenece a una categoría. El calendario se arma por categoría y ya no cruza equipos de categorías distintas.
- La tabla del torneo se ve por categoría. Partidos se filtra por torneo, categoría y jornada.
- Equipos y Credenciales se ordenan por «Liga (todo)» o por torneo, y dentro del torneo por categoría.
- El árbitro ve primero sus partidos de hoy y puede filtrar los demás por torneo y categoría.

## Sin publicar · D-15a Panel y equipos

- El panel abre sin transición de página. Próximos partidos y Resultados tienen un fondo de vidrio más transparente. En computadora se puede seguir desplazando el menú sin ver la barra.
- Atrás recupera la pantalla anterior. Cada sección de Editar liga tiene su propia dirección.
- Desde Equipos puedes inscribir un equipo en una categoría, abrir su plantilla, agregar jugadores y compartir su link. Hay muestras de color con confirmación, una sugerencia de nombre corto y una lista de zonas horarias de México.
- Cada equipo conserva un solo link activo, con hasta 25 lugares y 14 días de vigencia por defecto. Crear otro desactiva el anterior y conserva las solicitudes.

## Sin publicar · D-14e Licencia primero y descuentos por categoría

- Primero confirmas tu correo y activas tu licencia de $2,500 MXN (panel, liga, primer torneo y una categoría). Luego viene la bienvenida, que ya no se puede saltar.
- Ya no pedimos CURP a quien crea la liga. La CURP solo se usa para jugadores. Publicamos la versión 3 del aviso de privacidad.
- Si tu torneo tiene de 3 a 10 categorías, las extra llevan 10% de descuento; con 11 o más, 20%. La calculadora de Precios y el cuestionario muestran cuánto ahorras.
- La bienvenida tiene animaciones en loop: el gol con el marcador subiendo, el escáner de credenciales y el reloj de inicio.

## Sin publicar · D-14d Alta guiada y pases de Coach Pro

- Las ligas nuevas pasan por una bienvenida animada y un cuestionario corto: tus datos y CURP, la liga, cómo se juega y cuántas categorías calculas. Para entrar al panel compras al menos una categoría de $2,500 MXN (hasta 20 equipos). El pago sigue siendo simulado.
- Cada categoría da 10% de descuento en uniformes y productos y un pase de regalo de Coach Pro: un código de 12 números que puedes copiar desde Mi cuenta. Quien lo recibe lo canjea en «Tengo un código» con su correo, una sola vez.
- La primera categoría de tu torneo usa la licencia que ya pagaste.

## Sin publicar · D-14c Vigencia, avisos y ayuda

- Al crear un torneo debes indicar inicio y fin. Si supera ocho meses, puedes guardarlo con esas fechas y Silkka recibe un aviso semanal. La licencia de cada categoría se paga una vez y vence al terminar el último día. Los resultados y el historial siguen disponibles.
- La deshabilitación de un torneo o categoría requiere un acta interna y la aprobación de una segunda persona de Silkka. El panel muestra la carta con motivos, fecha y contacto para aclaraciones. Puedes imprimirla o guardarla como PDF.
- El ícono de Silkka abre una ayuda con preguntas sugeridas y enlaces directos. La búsqueda funciona en el dispositivo y reconoce acentos y errores de escritura.

## Sin publicar · D-14b Partidos, panel y precios

- Las tarjetas de partido tienen fondo verde oscuro, iniciales en estrella y marcador grande. El verde brillante identifica al ganador y al enlace «Ver resumen». Los resultados muestran los penales cuando hay desempate.
- El panel comparte tipografía y controles redondeados con el menú lateral. Se corrigieron el texto blanco sobre blanco en partidos, el borde de Organizaciones y las medallas que tapaban las iniciales en Rankings.
- En Precios puedes calcular el total por categoría y consultar qué incluye la licencia. Silkka Pro cuesta $2,500 MXN por categoría en un solo pago que cubre todo el torneo. Las credenciales digitales cuestan $50 MXN cada una por separado. Los pagos siguen siendo simulados.

## Sin publicar · D-14 Silkka Pro, torneos y rankings

- El panel y la app usan vidrio blanco con tarjetas sólidas, la marca de agua oficial e iniciales en estrella. El menú sigue oscuro y los marcadores conservan el verde de estadio.
- Armar torneo permite crear la primera liga y abrir torneos ilimitados. La bandeja muestra los equipos y las licencias de cada categoría. Rankings permite cambiar de torneo.
- Silkka Pro sustituye las ofertas anteriores para nuevas organizaciones. La licencia simulada cuesta $2,500 MXN por categoría y torneo. Las credenciales cuestan $50 MXN. El historial sigue disponible.
- La portada oscura incorpora un marcador animado, rankings ficticios, escaneo QR y una jugada de gol. Se puede pausar el movimiento. Precios presenta Player Plus, Silkka Pro y el próximo Coach Pro.

## Sin publicar · D-13 Panel, rankings y torneos

- El panel reúne los torneos por liga y da acceso directo a crear uno nuevo. Las tarjetas muestran el ícono de Silkka como marca de agua.
- El ranking destaca puntos, goles, partidos y asistencias del líder. El podio de goleo y los tres primeros equipos lucen oro, plata y bronce. El brillo respeta la preferencia de movimiento reducido.
- El portal muestra iniciales. Dentro del panel, quienes tienen permiso pueden ver la foto del jugador.
- El asistente permite crear un torneo en tres pasos y después formar categorías con los inscritos. La imagen del torneo es opcional y privada. Los importes se muestran en MXN y los pagos son simulados.
- Se corrigió el cálculo del líder de asistencias para incluir a quienes no anotaron goles y se amplió la consulta de datos en organizaciones con historiales extensos.

## Sin publicar · D-12 Cada cosa en su lugar

- **Partidos**: cada partido es su propia tarjeta (más grande, redondeada, con sombra y brillo verde al pasar). Próximos y Resultados van separados; tocar un resultado abre su resumen. En Partidos ya no hay carrusel y las acciones del acta quedan en un botón y "…".
- **Panel**: sin tarjetas repetidas; Equipo de trabajo y Equipos tienen su propia página; la foto del estadio da fondo al resumen de la liga; tipografía Geist y números en Anton.
- **Ajustes** al estilo iPhone: perfil, contraseña, privacidad y datos, ayuda y cerrar sesión. El aviso legal ya no aparece abajo en cada pantalla de la app (el sitio público lo conserva).
- **Jugadores**: cada plantilla es una tarjeta y al tocarla se abre la página del equipo. Importar, agregar e inscripción en línea van detrás de botones.
- **Credenciales**: equipos plegados con búsqueda y filtros; cada jugador en su tarjeta; la compra aparece al tocar "Comprar más". **Credencial nueva**: negra con verde Silkka, ícono y logo, foto, nombre completo, ID de jugador y QR (en el celular y la imprimible).
- **Equipo de trabajo**: cada persona en su tarjeta con iniciales, rol y acciones; la invitación se abre con un botón.
- **Rankings** en el portal de la liga: líder, top 5, podio de goleo, mejor ofensiva, mejor defensa y más asistencias, en formato póster con la marca Silkka para compartir.
- **Sitio público**: menos espacio vacío entre secciones, "Para cada quien" con 4 perfiles y el cierre solo con "$0" y "30 días".
- Ícono oficial de Silkka (diamante con S) en la app.

## Sin publicar · Identidad por CURP e inscripción por equipo

- El organizador puede registrar el CURP desde el editor de jugador y consultar su versión enmascarada.
- Las personas mayores de edad pueden abrir el link de su equipo, confirmar su cuenta y enviar CURP y foto. El organizador revisa la solicitud en Jugadores. Al aprobarla se habilita Mi credencial y se conserva el historial entre ligas.

## Sin publicar · Marcador premium compacto

- **Toda la app con la referencia nueva y nuestro verde**: filas de partido compactas con escudos en círculo, hora arriba y sede abajo; tira de días en píldoras; tarjeta EN VIVO con degradado verde; partidos agrupados por torneo.
- **Resumen del partido**: marcador grande con escudos, goleadores con minuto, pestañas (Resumen, Jugadas, Estadísticas) y estadísticas por equipo.
- **Para todos**: organizador, árbitro, jugador, entrenador y portal público. Bordes finos, sombras suaves y vidrio solo en las barras.
- **Celular**: barra inferior con botones redondos.
- **Árbitro**: la lista muestra las horas en la zona horaria de la liga.
- **Partidos**: asignar un árbitro a toda una jornada de un jalón; se saltan los partidos que coinciden de hora.
- **Seguridad**: el sitio de pruebas envía política de contenido (CSP) y HSTS.

## Sin publicar · D-08 Estadio nocturno, escudos y correos con dominio

- **Todo en oscuro con nuestro verde**: app, panel y sitio público (inicio, precios, contacto, cómo funciona, nosotros, ligas, tienda, Player Plus) con fondo casi negro, tarjetas de vidrio y brillo verde. Animaciones suaves que respetan "reducir movimiento".
- **Partidos**: píldora EN VIVO, selector de día, carrusel destacado, lista agrupada por competencia y búsqueda que salta a la pestaña donde está el partido.
- **Resumen del partido**: cancha dibujada con la sede, marcador con muescas y jugadas de cada equipo a su lado.
- **Escudos**: cada equipo puede subir su escudo (PNG, JPG o WebP) al armar o editar la liga; se ve en partidos, tablas, campeón y portal. Mientras no haya escudo se muestran las iniciales.
- **Captura del árbitro**: en celular vuelven a caber 10 jugadores; tarjetas amarilla y roja con su color real para no confundirlas.
- **Contacto**: correos `admin+contacto`, `+ventas`, `+soporte` y `+privacidad` @silkkasports.com.mx en contacto, pie de página y documentos legales.

## Sin publicar · Panel con el diseño de referencia del propietario

- Panel de la organización igual a la imagen enviada: bienvenida, cinco indicadores, resumen de la liga con jornada y avance, equipos con escudos de color, próximos partidos, jugadores, pendientes, acciones rápidas y credencial del jugador a la derecha.
- Menú lateral con logo grande, selección verde con brillo y tarjeta para armar liga.

## Sin publicar · D-07 fase 4: dashboards claros por rol

- **Panel de la organización**: tarjetas claras tipo bento con ícono, valor y uso del plan con estado escrito (Disponible, Próximo al límite, Límite alcanzado). "Resultados por aprobar" en verde cuando hay actas pendientes.
- **Menú lateral**: solo el destino actual en verde; el logo ya no se encima con el botón de contraer.
- **Mis partidos (árbitro)**: resumen de por capturar y terminados, y filtro por fecha deslizable.
- **Inicio, organizaciones y superadmin**: tarjetas con íconos. Los emojis de jugadas, trofeos y estados vacíos ahora son íconos.

## Sin publicar · Rediseño de la app con detalles de cristal (D-06)

- **Laptop**: barra lateral oscura fija con la marca, las secciones generales y los accesos de la organización (Partidos con contador de actas, Jugadores, Credenciales, Sanciones, Registros por revisar con contador, Equipo de trabajo, Ver ligas y **Armar liga** en verde). La cuenta y Salir quedan abajo. El selector de organización y rol vive en una barra de cristal arriba.
- **Celular y tableta**: barra inferior flotante de cristal con botón central verde según el rol: **Actas** para el organizador (con globo de pendientes), **Partidos** para el árbitro y **Credencial** para el jugador.
- **Panel de la organización**: tarjeta principal oscura con el nombre, plan e indicadores en placas de cristal; en celular, accesos rápidos en mosaico (en laptop están en la barra lateral).
- **Mis partidos (árbitro)**: tarjetas tipo marcador con escudos de iniciales, hora destacada y "Capturar →"; terminados con marcador y ganador resaltado.
- **Partidos (organizador)**: tarjetas blancas con marcador en placa oscura. **Mi credencial**: pase oscuro con el QR sobre placa de cristal.
- Fondo bruma, tarjetas blancas con esquinas amplias y sombra suave en toda la app. Respeta "reducir transparencia" del sistema.
- **Portada**: el panel de ejemplo y los teléfonos de "Cómo funciona" ahora copian estas pantallas (barra lateral, tarjeta principal, barra inferior con botón central, credencial y Mis partidos).
- Archivos nuevos: `src/shell.css` y `src/lib/orgAccess.ts` (permisos y accesos de la organización compartidos entre la barra lateral y el panel).

## Sin publicar · Nueva portada del sitio público

- Portada rehecha con las referencias del propietario: foto de cancha de noche y "Administra tu liga de fútbol **como un profesional**", con **Crear mi liga gratis** y **Ver cómo funciona**, más la franja Organiza / Arbitra / Juega.
- Una sección por pantalla: **El acta arbitral, del silbatazo al resultado oficial** (acta de ejemplo aprobada 2–1), **Silkka Sports para tu liga** (panel de ejemplo con pestañas Tabla / Calendario / Goleo y 8 funciones), **Para cada quien en tu liga** (7 roles y panel del equipo de trabajo con permisos), **Cómo funciona Silkka, en 4 pasos** (credencial, registro con QR y tabla en teléfonos), **Planes para organizadores** (precios desde la tabla `plans`, Player Plus y Silkka Store), **Preguntas sobre planes, señal y pagos** y un cierre dentro del pie con las cifras del plan Starter, que ruedan una vez.
- En celular: planes deslizables de lado, funciones con su título y el encabezado normal. En computadora el encabezado flota sobre la foto.
- Todos los datos de ejemplo son ficticios. No se usa ninguna foto de terceros.
- Archivos nuevos: `pages/Home.tsx` y `pages/home.css`; el kit de movimiento de la guía de diseño (sin cambios) vive en `public/assets/`. Se quitó la portada anterior de `Landing.tsx`.

## Sin publicar · Resumen de partidos terminados (T-34)

- **Resumen del partido**: marcador (y penales), estado, árbitro, sede y hora; "Cómo fue el partido" con goles, autogoles y tarjetas por minuto, del lado de cada equipo; totales por equipo (goles, amarillas, rojas, registrados); jugadores registrados por equipo (QR o manual) y notas del acta.
- **Árbitro** → Mis partidos: nueva sección **Partidos terminados** (acta enviada, finalizados y por default) que abre el resumen. Al enviar el acta aparece **Ver resumen del partido**.
- **Organizador** → Partidos: en Por aprobar y Jugados, **Ver resumen del partido**.
- **Portal público** → Resultados: **Ver resumen** en cada partido, solo con jugadas aprobadas y nombres protegidos (sin registrados ni notas).
- Migración 2500: RPC `match_report` (personal con permiso deportivo o de resultados, árbitro asignado, entrenadores de los dos equipos y superadmin). Ruta `/partido/:id/resumen`.

## Sin publicar · Imágenes de jornada en el portal (T-33)

- Portal público → pestaña **Imágenes**: tres imágenes por jornada (Resultados, Tabla general y Goleo individual), en formato vertical de 1080 × 1350 para redes, con los colores de la organización.
- Se generan solas en el navegador con los datos públicos (solo resultados aprobados o por default). No se suben archivos ni se usa ningún servicio externo. Botones **Descargar** y **Compartir** (este último en celulares compatibles).
- Se puede elegir cualquier jornada ya jugada. La tabla y el goleo se cortan en esa jornada. Si faltan resultados, la imagen dice "Parcial".
- Archivos nuevos: `lib/matchday.ts` (resumen, con pruebas unitarias), `lib/matchday-image.ts` (dibujo) y `components/MatchdayImages.tsx`.

## Sin publicar · Torneos por plan, torneo extra y credenciales por torneo (T-28, T-29)

- **Ligas ilimitadas** en todos los planes. Lo que limita el plan son los **torneos en curso al mismo tiempo**: Starter 1, Pro 3, Elite 10.
- Un torneo **terminado** (con campeón o cerrado con el botón nuevo **Terminar torneo**) o **archivado** libera su lugar y queda guardado como registro. Sus partidos ya no se pueden iniciar.
- **Torneo extra**: $300 MXN con IVA incluido, pago único (simulado hasta Stripe). Se usa en el siguiente torneo que se crea, queda ligado a ese torneo y no se reutiliza.
- **Credenciales incluidas por torneo**: cada torneo en curso, o jugado en los últimos 12 meses, suma las credenciales del plan (40, 120 o 300). Uno archivado sin jugar no suma.
- Panel: recuadro **Torneos de tu plan** con el uso, el torneo extra disponible y la compra; el indicador "Ligas activas" cambia a "Torneos en curso". Página del torneo: **Terminar torneo**, que cancela los partidos sin jugar. Precios, preguntas frecuentes, Credenciales y Superadmin muestran los nuevos límites.
- Migración 2400: columnas `max_active_competitions` y `extra_competition_price_cents` en `plans`, tabla `competition_extras`, `competitions.extra_id`, disparadores `competitions_plan_slots` y `matches_guard_competition_open`, y las RPC `competition_slots`, `purchase_extra_competition` y `finish_competition`. Se reescriben `credential_counts` y `credential_balance`.

## Sin publicar · Un jugador en varias ligas e historial por torneo (T-27)

- Una misma persona puede jugar en varias ligas y torneos. Lo único que no se permite es estar en dos equipos de la misma liga (y por tanto del mismo torneo) al mismo tiempo; para cambiar de equipo dentro de la liga está **Transferir**.
- Jugadores → Editar → **Inscribir en otra liga**: solo muestra equipos de otras ligas; se elige equipo y número. Cada inscripción tiene su propio número, credencial (QR), foto y sanciones, y ocupa un lugar en el plan.
- **Historial por torneo** en el editor: torneo, liga, equipo, partidos jugados, goles y tarjetas, con la marca "Actual". La plantilla muestra "También en…".
- **Portal público**: al tocar a un goleador se ven sus goles en cada torneo (solo torneos públicos).
- **Mi credencial** (jugador con cuenta): "Mi historial" con goles por torneo; partidos jugados, tarjetas y promedio de goles solo con **Player Plus**.
- Migración 2300: el disparador `players_guard_league` y las RPC `register_player_in_team`, `player_history`, `public_player_history`, `my_player_history` y `my_player_metrics`.

## Sin publicar · Los partidos solo se inician desde su hora programada

- Nadie (árbitro, organizador ni administrador) puede iniciar un partido antes de su fecha y hora: el inicio sigue siendo manual (lo marca el árbitro), pero solo desde la hora calendarizada. Un partido sin fecha y hora no se puede iniciar.
- Pantalla del árbitro: antes de la hora, el botón **Iniciar partido** queda deshabilitado con el aviso "Podrás iniciarlo desde la hora programada (…). Mientras, ya puedes registrar a los jugadores". Se habilita solo al llegar la hora.
- Sin señal: si el reloj del teléfono marca un inicio anterior a la hora programada, el servidor lo rechaza al sincronizar y el reloj vuelve a cero.
- Migración 2200: trigger `matches_guard_kickoff` (aplica a cualquier camino: `referee_set_clock`, `set_match_status`).
- Datos ficticios: el calendario del seed se recorre a la fecha en que se carga (en semanas completas, siempre en sábado): la jornada 7 fue el sábado pasado y la 8 es la próxima. El árbitro de demostración pita dos partidos de la jornada 7.

## Sin publicar · Editar, transferir, dar de baja y borrar jugadores (T-26)

- Plantillas: cada jugador tiene **Editar** (nombre, apellidos, apodo, número, posición, fecha de nacimiento y equipo).
- **Transferir** = cambiar el equipo. Antes de guardar avisa: sus goles y tarjetas ya jugados se quedan con el equipo anterior, las suspensiones pendientes lo siguen y su credencial sigue válida. El historial de equipos se conserva y la cuenta del jugador (si la vinculó) pasa al equipo nuevo; invitaciones pendientes se anulan.
- **Dar de baja**: conserva partidos, goles y tarjetas, deja de aparecer en la plantilla y libera su lugar en el plan. Sección "Dados de baja" con **Reactivar** (vuelve a revisar cupo y número).
- **Borrar** solo si todavía no tiene partidos, tarjetas, credencial ni pagos; si los tiene, ofrece darlo de baja.
- Números repetidos y nombres duplicados se detectan en la pantalla y en la BD.
- Migración 2100: RPC `update_player`, `set_player_active`, `delete_player` con registro en bitácora.

## Sin publicar · Temporada completa: liguilla, penales y campeón

- Recorrido completo de una temporada con cuentas ficticias: registro → liga → jugadores → credenciales → árbitro → partido → tabla → liguilla → campeón. Huecos encontrados y corregidos abajo.
- **Liguilla** (nueva pantalla del torneo en el panel): tabla de la fase regular con la línea de clasificados, elegir cuántos pasan (2 a 32), ordenar sembrados y ver los cruces (1 vs 4, 2 vs 3…) antes de armarla. Con número impar de equipos, los mejores sembrados descansan la primera ronda. "Deshacer liguilla" mientras no se haya jugado nada.
- Las rondas siguientes se crean solas al aprobar los resultados; al terminar la final el torneo muestra al **campeón**. Si se corrige un resultado y la siguiente ronda aún no se juega, se rehace; si ya se jugó, se avisa y no se cambia.
- **Penales**: un empate de liguilla no se puede aprobar sin registrar quién ganó en penales. El árbitro los captura al finalizar; el organizador también desde Partidos.
- **Asignar árbitro** a cada partido desde Partidos (antes solo existía en el seed). **Poner fecha** a partidos sin horario.
- Portal público: selector de torneo, pestaña **Liguilla** con el cuadro, "(3-4 pen.)" y aviso de campeón. La tabla, goleadores y partidos ya no mezclan torneos.
- Panel: cada liga lista sus torneos con su fase (Fase regular / Liguilla / Terminado).
- Correos de la app en español (confirmación, recuperación, invitación, enlace mágico y cambio de correo) en local. En el sitio de pruebas Supabase gratis no permite cambiar plantillas sin SMTP propio: siguen en inglés.
- Ya no se piden dos veces los documentos legales: lo aceptado al registrarse se aplica al confirmar el correo.
- Liga nueva: dirección pública limpia (`/l/org/libre-varonil`, sin sufijo raro; `-2` solo si se repite). F7: tiempo reservado de cancha 70 min para juego de 60.
- Migración 2000: columnas de liguilla y penales, motor del cuadro en la BD, RPC `start_playoffs`, `cancel_playoffs`, `set_match_shootout`, `org_referees`, `assign_match_referee`.

## Sin publicar · Reloj del partido, quitar goles y tiempo agregado

- Árbitro: botón **Iniciar partido** (con confirmación). Antes de iniciarlo no se pueden anotar goles ni tarjetas; en el medio tiempo solo tarjetas.
- Reloj por tiempos con medio tiempo. Dos minutos antes del final de cada tiempo pregunta si habrá tiempo agregado (+3, +5, +7 o sin agregado) y vibra. El partido termina solo cuando el árbitro toca **Finalizar partido**; el acta se envía después.
- **Quitar gol o tarjeta**: "Deshacer" justo después de anotar y la lista "Jugadas del partido" con "Quitar". Funciona sin señal; en el servidor se marca como anulado, no se borra.
- Captura más fluida: los botones ya no se bloquean mientras sincroniza, no se recarga la plantilla tras cada gol y el aviso de guardado es una etiqueta fija ("Todo guardado", "Sin señal · N por enviar"). El marcador da un pequeño rebote y el teléfono vibra al anotar.
- Cada evento guarda el minuto del reloj. La pantalla se mantiene encendida mientras corre el reloj (si el teléfono lo permite).
- Ligas y torneos: nuevo **Tiempo de juego**: 40, 50, 60 (1 hora, por omisión), 70, 80 o 90 minutos. El torneo puede usar el de la liga o el suyo.
- Migración 1900: `matches.clock`, `referee_set_clock`, `match_play_minutes`, `void_match_events`. El árbitro solo inserta eventos con el partido en juego y solo envía el acta con el partido finalizado.

## Sin publicar · Reprogramar y suspender partidos (T-04)

- Nueva pantalla **Partidos** en el panel: pestañas Por aprobar / Próximos / Suspendidos / Jugados y búsqueda por equipo.
- Acciones: aprobar acta, devolverla al árbitro, reprogramar (fecha y hora en la zona de la liga, sede y cancha), suspender, cancelar, resultado por default 3-0 y anular resultado. Todas piden motivo.
- Migración 1800: RPC `reschedule_match`. Rechaza el cambio si uno de los equipos ya juega a esa hora o si la cancha está ocupada (choque por duración del partido). Guarda cada cambio en `match_schedule_changes` (fecha y sede anterior y nueva, estado previo, motivo y quién lo hizo).
- El panel muestra "Partidos (N por aprobar)".

## Sin publicar · Suspensiones automáticas por tarjetas

- Migración 1700: al aprobar un acta (o resolverla por mesa) se crean solas las sanciones: roja directa, doble amarilla y acumulación de amarillas. Reglas por torneo (`competitions.rules`) con respaldo en la liga; por defecto roja = 1, doble amarilla = 1, 5 amarillas = 1 partido.
- Un partido cuenta como cumplido si es del equipo del jugador, se aprobó después de la sanción y se jugó después de la tarjeta. Anular un resultado retira sus sanciones automáticas; anular una sanción la conserva en el historial y no se recrea.
- Nueva pantalla **Sanciones**: suspendidos ahora (con partidos pendientes), historial, sanción manual, anulación y reglas por torneo.
- Escáner del árbitro: si el jugador está suspendido o su credencial venció, aviso ámbar "Jugador suspendido"/"Credencial vencida" en lugar de la palomita verde.

## Sin publicar · Importar jugadores desde Excel/CSV (T-02)

- Nueva pantalla **Jugadores** en el panel: subir Excel (.xlsx) o CSV, revisar fila por fila y guardar; también alta de un jugador a mano y plantillas por equipo.
- Detecta columnas por su encabezado (Número/No./#/Dorsal, Nombre, Apellido paterno/materno, Nombre completo/Jugador, Apodo/Alias/Sobrenombre, Fecha de nacimiento, Posición, Equipo, Correo, Teléfono) aunque haya títulos arriba; sin encabezados, adivina por contenido.
- Separa nombres completos con la convención mexicana ("Juan Carlos Pérez López", "Pérez López, Juan Carlos", partículas "de la") y saca el apodo de comillas, paréntesis o "alias".
- Migración 1600: RPC `import_players` todo o nada (permiso `sports.manage`, suscripción activa, hasta 500 filas, cupo del plan, números de playera sin repetir por equipo; omite jugadores ya registrados).
- Escáner: 1 s de "Verificando credencial…" y luego una palomita verde animada (X roja si el QR no es válido).

## Sin publicar · Fotos de jugadores (T-09) y señal al escanear

- Migración 1500: bucket privado `player-photos` con políticas por organización. Lectura para staff, entrenador, el propio jugador y el árbitro asignado (partido de -1 a +7 días). Escritura solo para staff. Menores o fecha de nacimiento desconocida: requiere consentimiento del tutor. `players.photo_path` solo acepta fotos subidas de ese jugador.
- Credenciales: "Agregar / Cambiar / Quitar foto" por jugador (recorte cuadrado de 320 px, ~20 KB). El árbitro descarga las fotos con la plantilla para verlas sin señal.
- Escáner: vibración, tono y destello verde al leer un QR. La pantalla baja sola a la tarjeta con la foto.

## Sin publicar · Versión de pruebas en internet

- Primera versión de pruebas en internet, gratis y con datos ficticios: Supabase Free + Cloudflare Worker (ver `docs/HOSTING.md`).
- La vista previa en claude.ai ya no cambia la URL al navegar ni usa transiciones de vista; en la app móvil de Claude se trababa.

## Sin publicar · Lectura de QR desde foto

- El escáner del árbitro agrega "Leer QR desde una foto": sirve cuando el navegador bloquea la cámara en vivo (vista previa en claude.ai, permisos denegados o celulares viejos). Usa el mismo lector jsQR y la misma validación por hash.
- La vista previa ahora permite probar el registro: el QR de "Mi credencial" (Camila Ficticia) se reconoce en el partido demo "Jornada 7" y queda como "Por sincronizar" solo en pantalla.

## Sin publicar · REQUEST-012

- El panel permite consultar saldo, comprar paquetes simulados, activar o renovar en lote, reemitir el QR e imprimir credenciales. Mi credencial muestra el QR de la cuenta con respaldo local.
- El árbitro descarga la plantilla, valida el QR sin señal y puede registrar manualmente a jugadores con credencial vigente. La sincronización envía los registros antes del acta. La bandeja del organizador permite resolver los registros pendientes.
- Academia Cumbres incorpora un partido, una jugadora con cuenta y credenciales ficticias. La vista previa incluye los recorridos de credenciales y registro en solo lectura.

## Sin publicar · REQUEST-005

- El asistente guarda un borrador local y publica liga, temporada, competición, sedes, equipos y calendario en una transacción.
- El calendario admite una o dos vueltas, grupos y eliminatorias con plazas pendientes. Usa los horarios y canchas disponibles en la zona de la organización y muestra ambos datos en el portal.
- El panel permite editar datos deportivos y regenerar calendarios antes de que haya partidos iniciados, con resultados o con eventos.

## Sin publicar · REQUEST-011

- Inicio incorpora tres escenas con cortina, jornada lateral, reflectores, una jugada ligada al scroll y el marcador de paletas.
- Las funciones se exploran desde una órbita y los espacios por rol enlazan a un recorrido con teléfonos en coverflow.
- Los enlaces del catálogo comparten la tarjeta con Precios mediante View Transitions. La franja volt acompaña la navegación y la cinta muestra resultados ficticios.
- La primera escena se entrega en HTML y se respetan el movimiento reducido, la pausa ambiental y el uso por teclado.

## Sin publicar · REQUEST-010

- Portada con foto aérea local, vidrio, cifras del producto, demostraciones por rol, carrusel accesible y movimiento adaptable. Precios con tarjetas blancas sobre una banda degradada.
- Geist, tarjetas neón con gráficas de ejemplo y medidores compartidos para temporada, cupos, arbitraje y Player Plus. La vista previa empaqueta las dos resoluciones de la foto.

## Sin publicar · REQUEST-009

- App con tema claro, navegación inferior según el rol y estados activos en verde. Vitrina oscura con ola de luz y funciones que se presentan al hacer scroll.
- Captura arbitral en una fila por jugador, marcador en tinta, estado del partido separado de la conectividad y contadores de goles y tarjetas.
- Compilación estática de vista previa con datos ficticios y formularios sin envío. Se retiran los marcadores de contacto e historia de las páginas públicas.

## Sin publicar · REQUEST-008

- El propietario puede delegar administración por función con perfiles editables. El cupo del plan cuenta administradores de organización o liga e invitaciones vigentes.
- Los permisos se aplican en RLS y RPC. Equipo de trabajo muestra los lugares, el catálogo y la consulta de permisos propios. Se añade la edición del nombre de equipos desde el panel.
- Se bloquean las invitaciones de propietario. Se conserva el alcance previo de coordinación, del rol de finanzas y de las membresías administrativas existentes.

## Sin publicar · REQUEST-007

- Vitrina pública con demostraciones ficticias, páginas Cómo funciona, Precios, Nosotros y Contacto, menú móvil y navegación de sesión. Precios y beneficios proceden de la base de datos.
- Tema noche compartido por el sitio y la app, cupos del plan en el panel y captura arbitral con controles de alto contraste. Player Plus usa etiquetas de jornada en español y aviso fijo desplegable.
- Formulario público de contacto y bandeja de superadministración con RLS forzado, límite por correo y auditoría sin datos del formulario.

## Sin publicar · REQUEST-006

- Alta por invitación de un solo uso, por enlace o WhatsApp, con alcance por organización, liga o equipo. Equipo de trabajo permite invitar, revocar pendientes y quitar miembros.
- Registro con confirmación de correo, recuperación de contraseña con Supabase Auth, inicio por rol y Mi cuenta con cierre de sesiones global.
- Aviso de privacidad y términos como borradores v1. Aceptación por versión, historial personal y control en la BD para crear organizaciones o aceptar invitaciones.

## [0.2.2] — 2026-12-04
### Agregado (REQUEST-004)

- Player Plus ofrece activación simulada de $299 MXN por 30 días y 5% de descuento para uso personal en Silkka Store. Incluye plan semanal por partido y posición, consentimiento versionado y declaración privada de aptitud para jugadores adultos.
- Superadministración de contenido y revisión profesional, versiones de términos y membresías. Seed ficticio con contenido en borrador y cuentas de demostración adulta y menor.

- Prueba gratuita de 30 días solo en Starter; Pro y Elite requieren el primer pago (simulado) para activarse (estado `incomplete`).

### Corregido (auditoría de Claude, REQUEST-004)
- `"position"` entrecomillado en las funciones de Player Plus (rompía la aplicación de migraciones).

### Agregado (REQUEST-003)
- Beneficios desplegables por plan y sección de convenios públicos vigentes.
- Silkka Store con catálogo, cálculo de precio y ahorro desde la BD y solicitudes de cotización.
- Administración de programas, categorías, asignaciones, productos, costos, margen mínimo y convenios. Las excepciones de cotización requieren un motivo.
- Seed ficticio, pruebas de permisos y precios, y pasos E2E de apertura y cierre de beneficios.
### Cambiado (propietario)
- Planes Starter $699, Pro $1,299 y Elite $2,099 (antes Organizador, Profesional y Empresarial); Player Plus $299. Starter sin Beneficios Silkka (se activan desde Pro); Pro 10% y Elite 15%.
- "Sports" en Chakra Petch 400 verde junto a las letras del logo.
- Corregidos desbordes horizontales a 360 px.

### Cambiado (diseño, indicación del propietario)
- Tipografía Plus Jakarta Sans (sustituye a Saira e Inter); titulares en negrita sin mayúsculas sostenidas y "de fútbol" en itálica verde.
- Paleta muestreada de la referencia original: `#8BFB1B` (botones), `#7AF521` (acento), `#011A1D` (fondo noche).
- Hero con la foto aérea de la cancha del propietario (WebP de 1672 px y 960 px para móvil).
- Se retiraron la etiqueta del hero, la insignia "Identidad provisional" y el logotipo improvisado; la marca queda en texto simple hasta recibir el archivo oficial.
- Encabezado móvil en una sola fila.
- Encabezado con las letras "SILKKA" del logotipo oficial (vectorizadas de la imagen del propietario; se sustituirán por el SVG original cuando llegue) y "SPORTS" en verde.
- Botón principal de toda la app (portal, panel y acceso) como píldora verde con texto oscuro.
- Pruebas: 50 unitarias ✔ y 6/6 pasos E2E ✔.

## [0.2.1] — 2026-12-04
### Seguridad (re-revisión 002 de ChatGPT/Codex)
- Migración `20261204000500_review_002_hardening.sql`: los roles acotados a una liga ya no leen datos internos de la organización.
- Resultados oficiales protegidos frente a la escritura directa y al borrado, incluido el borrado en cascada; nueva RPC `void_match_result`.
- Las RPC de resultados bloquean la fila y vuelven a verificar autorización y estado, con una matriz de transiciones explícita.
- El propietario de una organización suspendida no edita su identidad.
- Fechas de suscripción obligatorias y `past_due` con plazo.
- Límite de organizaciones serializado y auditoría de jugadores con campos permitidos.
- Vistas de solo lectura y protección contra el cambio de padre en registros con dependencias.
### Motor
- `headToHeadMeetings` (el enfrentamiento directo exige el calendario esperado).
- `qualifiers` valida `n` y reporta vacantes.
- Se rechaza el ID reservado del descanso y los horarios o canchas duplicados.
### Docs
- Márgenes etiquetados como "reserva del 5%, antes de Billing".

## [0.2.0] — 2026-12-04
### Seguridad (revisión independiente 001 de ChatGPT/Codex)
- Migración `20261204000400_review_001_hardening.sql` (no se editaron migraciones anteriores).
- Lectura pública por vistas (`public_matches`, `public_match_events`, `public_venues`); se retiró la lectura anónima de las tablas base de partidos, eventos y sedes.
- Roles acotados a liga o equipo fallan cerrado. Restricción de alcance válido en membresías.
- Validación de equipos de partido y de participantes de eventos.
- `organization_id` inmutable. Bloqueo por suscripción en todas las escrituras, según las fechas reales de prueba y gracia.
- Cupos: reactivaciones contadas y candado por organización.
- Resultados solo por RPC; nuevas `correct_match_result` y `set_match_status`; marcador obligatorio; el árbitro no recaptura un partido enviado.
- Grants por columna en organizaciones y patrocinios (`sponsor_contracts` para finanzas). Sin actualización directa de suscripciones; la RPC usa `grace_days` del plan.
- Auditoría sin tokens ni datos de contacto (y se redactó el historial local).
- Errores indistinguibles en RPC. `public_players` trata la edad desconocida como menor y ya no expone `sport_code`.
- `FORCE RLS` en todas las tablas.
### Motor
- Localía exactamente balanceada con número impar de equipos.
- `buildBracket` rechaza duplicados.
- Empates no resueltos marcados (`unresolvedTie`, `tieGroup`); `qualifiers` deja pendientes las plazas en disputa. El enfrentamiento directo no decide si falta un partido entre los empatados.
### Web
- El portal usa las vistas públicas y pagina los partidos (sin el tope de 1,000).
### Pruebas
- 26 casos de BD y 10 unitarios nuevos, más una comprobación de catálogo (`FORCE RLS`, grants de `anon` y `search_path`).

## [0.1.0] — 2026-12-03
### Agregado
- Monorepo pnpm: `apps/web`, `packages/{shared,ui,types}` y `supabase/`.
- Esquema multi-tenant con RLS, auditoría, planes configurables, suscripciones con solo lectura por impago y límites de plan en la BD.
- Dominio deportivo completo en la BD: ligas, temporadas, competiciones, sedes, equipos, identidad deportiva, jugadores, historial, árbitros, partidos, eventos idempotentes, sanciones, comunicados, patrocinadores y finanzas.
- RPC: crear organización, capturar y aprobar resultado, verificar credencial, métricas de plataforma y cambio auditado de suscripción.
- Motor de competiciones: round-robin, slots, tabla con desempates, eliminatorias, estadísticas y cola offline.
- App web: landing con precios desde la BD, registro y onboarding, portal público, panel del organizador, panel arbitral offline y superadmin.
- PWA base (manifest + service worker con caché controlada).
- Seed ficticio determinista (3 orgs, 1,080 jugadores).
- Pruebas: 36 unitarias, 27 de aislamiento y permisos, 6 pasos E2E. CI en GitHub Actions.
- Documentación oficial en `docs/`.

### Corregido
- Recursión infinita de RLS entre `players` y `athletes` (detectada por las pruebas).
