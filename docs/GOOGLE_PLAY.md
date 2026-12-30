# Silkka en Google Play

Todo lo que se sube está listo. Falta abrir la cuenta de Google, que cuesta y la decide el propietario.

## Qué es la app

- Abre `https://silkkasports.com` a pantalla completa (Trusted Web Activity). Los cambios de la página se ven sin subir otra versión.
- Identificador: `com.silkkasports.app`. **No se puede cambiar después de subirla.**
- Android 7 o más nuevo. Apunta a Android 16 (API 36), lo que Google pide desde el 31 de agosto de 2026.
- Dentro de la app no se vende nada ni se ven precios. Google exige cobrar con su sistema lo digital que se venda en la app. Las licencias se contratan fuera.

## Archivos

| Qué | Dónde |
|---|---|
| Proyecto de Android | `android/` |
| Archivo para subir (`silkka-1.0.0.aab`) y llave | Se entregan en privado al propietario. **Nunca van al repositorio: es público** |
| Icono, gráfico y capturas (datos ficticios) | `docs/tienda/google-play/` |
| Enlace entre la app y el dominio | `apps/web/public/.well-known/assetlinks.json` |

## Paso 1 · La cuenta de la empresa (propietario)

Decidido el 2026-12-30: va a nombre de **Sublimados Silkka S. de R.L. de C.V.** Cuesta 25 USD, una sola vez, y lo paga el propietario.

**1a. Número D-U-N-S (gratis).** Sin él Google no deja crear la cuenta de empresa.

1. Entra a `https://www.dnb.com/duns/get-a-duns.html`. Primero busca la empresa: puede que ya tenga número.
2. Si no aparece, pide uno nuevo con la razón social y el domicilio **tal como están en la constancia de situación fiscal**.
3. Puede tardar hasta 30 días. Si ofrecen un trámite rápido o un paquete de pago, no hace falta.

**1b. Ten a la mano**

- Constancia de situación fiscal o acta constitutiva, con el mismo nombre que en Dun & Bradstreet.
- Identificación oficial de quien representa a la empresa.
- Correo para entrar a la cuenta: uno de la empresa, no uno personal.
- Correo y teléfono públicos: se verifican con un código y se ven en la tienda. Correo sugerido: `soporte@silkkasports.com.mx`.
- Sitio web: `https://silkkasports.com`.

**1c. Abre la cuenta** en `play.google.com/console/signup`, tipo **Organización**. Nombre y dirección deben quedar **idénticos** a los de Dun & Bradstreet.

La regla de 12 personas probando 14 días es para cuentas personales nuevas. En el foro de Google hay quien reporta que también se la pidieron a su empresa, así que conviene tener la lista a la mano.

## Paso 2 · Crear la app

En Play Console, **Crear app**:

- Nombre: `Silkka Sports: ligas de fútbol`
- Idioma: Español (Latinoamérica)
- Tipo: App. Gratis. **Una app gratis no puede volverse de pago después.**

## Paso 3 · Subir el archivo

1. **Pruebas → Prueba interna → Crear versión.** Acepta la firma de apps de Google Play.
2. Sube `silkka-1.0.0.aab`.
3. Agrega los correos de quienes van a probar y guarda.
4. Entra a **Integridad de la app → Firma de apps** y copia la huella **SHA-256 del certificado de la clave de firma de la app**. Pásala a Claude por chat: no es secreta.

El punto 4 importa. Google vuelve a firmar la app con su propia llave, y hasta que esa huella esté en `assetlinks.json` la app se ve con la barra del navegador arriba.

## Paso 4 · Ficha de la tienda

**Descripción breve** (máximo 80 caracteres)

> Administra tu liga de fútbol: torneos, partidos, árbitros, tablas y goleo.

**Descripción completa**

> Silkka Sports reúne en un solo lugar lo que necesita una liga de fútbol amateur.
>
> PARA QUIEN ORGANIZA
> • Arma torneos por categoría y genera el calendario.
> • Registra equipos y jugadores.
> • Asigna árbitros y aprueba las actas.
> • Consulta tablas, goleo y sanciones al día.
>
> PARA ÁRBITROS
> • Ve tus partidos del día.
> • Anota goles y tarjetas desde la cancha.
> • Sigue anotando sin señal: se guarda en tu teléfono y se envía cuando regresa.
>
> PARA JUGADORES Y EQUIPOS
> • Lleva tu credencial con código QR.
> • Consulta tus partidos y la tabla de posiciones.
>
> Para usar Silkka necesitas una cuenta. Las ligas se abren por invitación: si quieres la tuya, escríbenos a contacto@silkkasports.com.mx.

**Gráficos:** `icono-512.png`, `grafico-1024x500.png` y las siete `captura-*.png`. Categoría: Deportes. Correo: `soporte@silkkasports.com.mx`. Sitio: `https://silkkasports.com`.

## Paso 5 · Contenido de la app

| Pregunta | Respuesta |
|---|---|
| Política de privacidad | `https://silkkasports.com/legal/privacidad` |
| Anuncios | No |
| Acceso a la app | Hay que entrar con cuenta. Ver «Cuentas para la revisión» |
| Público objetivo | 18 años o más. Las cuentas son para adultos; los menores juegan, pero los registra su liga con permiso de su tutor |
| App de noticias, salud, finanzas, gobierno | No |
| Identificador de publicidad | No se usa |

**Clasificación de contenido:** categoría «Todos los demás tipos de apps». Sin violencia, sexo, drogas ni apuestas. No hay chat entre usuarios ni se comparte la ubicación. Si pregunta por contenido o información personal que otras personas pueden ver, la respuesta es sí: las ligas con portal abierto muestran nombres, fotos de adultos y resultados.

**Seguridad de los datos**

| Pregunta | Respuesta |
|---|---|
| ¿Recopila datos? | Sí |
| ¿Van cifrados en tránsito? | Sí |
| ¿Se puede crear cuenta? | Sí, con correo y contraseña |
| Enlace para eliminar la cuenta | `https://silkkasports.com/eliminar-cuenta` |
| ¿Comparte datos con terceros? | No. Supabase, Cloudflare, Resend y Google Workspace trabajan por encargo de Silkka |

| Dato | Obligatorio | Para qué |
|---|---|---|
| Nombre, correo, identificador de usuario | Sí | Funciones de la app, administración de la cuenta |
| Teléfono | No | Funciones de la app |
| Fotos (jugador y perfil) | No | Funciones de la app |
| Otra información personal: fecha de nacimiento y, al inscribirse por enlace, CURP | No | Funciones de la app, prevención de fraude |
| Mensajes de contacto (otro contenido del usuario) | No | Atención |
| Registros de fallas | Sí | Diagnóstico |

Si se abre Player Plus o el cobro dentro de la app, hay que actualizar esta sección: agregan datos de salud y de compras.

### Cuentas para la revisión

Google rechaza la app si no puede entrar. Pide cuentas de prueba que siempre funcionen, una por cada tipo de usuario, sin códigos de un solo uso.

**Pendiente, lo hace Claude cuando la cuenta de Google esté abierta:** una liga ficticia en el sitio definitivo con tres cuentas (organiza, arbitra, juega). Las contraseñas se escriben en Play Console, no en el repositorio.

## Paso 6 · Mandar a revisión

Primero **Prueba interna**, y con eso se instala en teléfonos reales. Si la cuenta es personal, sigue **Prueba cerrada** con 12 personas por 14 días. Al final, **Producción**.

## La llave de subida

- Es `silkka-subida.p12` y su contraseña. Guárdalas en dos lugares, por ejemplo un gestor de contraseñas y una memoria USB.
- Solo sirve para mandar versiones nuevas. Si se pierde o alguien la ve, se pide otra en **Integridad de la app**; la app publicada no se pierde.

## Subir otra versión (Claude)

Solo hace falta si cambia el icono, el nombre o la versión de Android que pide Google. Sube `versionCode` en `android/app/build.gradle`. El flujo «Android» la arma sin firmar y la abre en un emulador. Se firma fuera de GitHub con `jarsigner`.

## Fuentes (consultadas el 2026-12-30)

- Versión de Android: https://support.google.com/googleplay/android-developer/answer/11926878
- Tipos de cuenta y D-U-N-S: https://support.google.com/googleplay/android-developer/answer/13628312
- 12 probadores: https://support.google.com/googleplay/android-developer/answer/14151465
- Cobros: https://support.google.com/googleplay/android-developer/answer/10281818
- Eliminar cuenta: https://support.google.com/googleplay/android-developer/answer/13327111
- Datos de acceso para la revisión: https://support.google.com/googleplay/android-developer/answer/15748846
- Imágenes: https://support.google.com/googleplay/android-developer/answer/9866151
