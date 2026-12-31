# Silkka en App Store

Todo lo que se sube está listo. Falta la cuenta de Apple de la empresa, que cuesta 99 USD al año y la decide el propietario.

## Qué es la app

- App nativa para iPhone (Swift) que abre `https://silkkasports.com` dentro de la app. Los cambios de la página se ven sin subir otra versión.
- Identificador: `com.silkkasports.app`, igual que en Android. **No se puede cambiar después de crear la app en App Store Connect.**
- iPhone con iOS 16 o más nuevo. Solo iPhone: así Apple no pide capturas de iPad.
- Apple pide que se arme con Xcode 26 o más nuevo (desde el 28 de abril de 2026). El flujo de GitHub ya usa Xcode 26.
- Dentro de la app no se vende nada ni se ven precios (regla 3.1.1). La web lo cierra con `?origen=ios` o el agente `SilkkaiOS/`, igual que con Google Play (`inPlayApp()` en `apps/web/src/lib/install.ts`). **Hay que publicar la web con ese cambio antes de mandar la app a revisión.**

### Lo que agrega el teléfono

Apple rechaza una página web metida en una app sin nada más (regla 4.2). Esta versión agrega:

- **Partidos sin señal de verdad:** con los dominios propios (`WKAppBoundDomains`) iOS deja que la web guarde los partidos y el árbitro siga anotando sin internet.
- **Accesos rápidos** al mantener presionado el icono: «Mis partidos» y «Mi credencial».
- **Vibración del teléfono** al escanear credenciales y al anotar (el iPhone no tiene la vibración de la web).
- **Hoja de compartir** del sistema para el portal de la liga y las imágenes de la jornada, y **descargas** que se guardan en Fotos o Archivos.
- **Pantalla propia sin conexión** con «Volver a intentar», jalar hacia abajo para recargar y avisos del sistema para confirmar acciones.
- Cámara para el escáner QR, que pide permiso una sola vez.

Si Apple la rechaza por 4.2, lo siguiente son **avisos de partido** (notificaciones push). Requieren la llave de notificaciones de la cuenta de Apple y un cambio en el servidor.

## Archivos

| Qué | Dónde |
|---|---|
| Proyecto de iPhone | `ios/` (`project.yml` lo convierte en proyecto de Xcode con XcodeGen) |
| Icono 1024 × 1024 | `ios/Silkka/Assets.xcassets/AppIcon.appiconset/icono-1024.png` |
| Capturas para la ficha (datos ficticios) | `docs/tienda/app-store/iphone-6.9/` (1320 × 2868) y `iphone-6.3/` (1206 × 2622) |
| Prueba en simulador | `.github/workflows/ios.yml`: la arma sin firmar, la abre y guarda capturas |
| Subida a Apple | `.github/workflows/ios-subir.yml`: solo a mano y con los secretos de la cuenta |

## Paso 1 · La cuenta de la empresa (propietario)

Va a nombre de **Sublimados Silkka S. de R.L. de C.V.**, como Google Play. Cuesta **99 USD al año** y lo paga el propietario.

1. **El mismo número D-U-N-S** de Google Play. Nombre y domicilio deben coincidir con Dun & Bradstreet.
2. **Apple ID con verificación en dos pasos**, de preferencia con un correo de la empresa (`@silkkasports.com.mx`). Apple pide correo del dominio de la empresa y un sitio web público del mismo nombre: `https://silkkasports.com`.
3. Quien se inscribe debe poder firmar por la empresa (dueño, socio o representante). Si no lo es, Apple pide una referencia.
4. Inscríbete en `developer.apple.com/programs/enroll` como **Organización**. Apple revisa y, cuando aprueba, manda un correo para pagar. Puede pedir documentos de la empresa.

## Paso 2 · Crear la app en App Store Connect

En `appstoreconnect.apple.com` → **Apps → +**:

- Plataforma: iOS
- Nombre: `Silkka Sports: ligas de fútbol` (30 caracteres, el máximo)
- Idioma principal: Español (México)
- Identificador de paquete: `com.silkkasports.app` (si no aparece, regístralo en **Certificates, Identifiers & Profiles → Identifiers**)
- SKU: `silkka-ios`
- Acceso: completo

## Paso 3 · Subir el archivo

**Sin Mac, desde GitHub (recomendado):**

1. En App Store Connect → **Usuarios y acceso → Integraciones → App Store Connect API**, crea una llave con rol **App Manager**. Baja el archivo `.p8` (solo se baja una vez) y anota el **Key ID** y el **Issuer ID**.
2. En **Membresía** de developer.apple.com copia el **Team ID**.
3. En GitHub, repositorio → **Settings → Secrets and variables → Actions**, crea cuatro secretos:
   - `APPLE_TEAM_ID`: el Team ID
   - `ASC_KEY_ID`: el Key ID
   - `ASC_ISSUER_ID`: el Issuer ID
   - `ASC_KEY_P8`: el contenido completo del archivo `.p8`
   Los secretos no se ven en el repositorio aunque sea público. **Nunca subas el `.p8` como archivo.**
4. **Actions → iOS · subir → Run workflow**, con número `1`. La primera versión aparece en **TestFlight** en unos minutos.

**Con una Mac:** `brew install xcodegen`, `cd ios && xcodegen generate`, abre `Silkka.xcodeproj`, elige el equipo de la empresa en **Signing & Capabilities** y **Product → Archive → Distribute App**.

Cada archivo nuevo lleva un número más alto (`1`, `2`, `3`…). La versión que ve la gente (`1.0.0`) está en `ios/project.yml`.

## Paso 4 · Ficha de la tienda

**Subtítulo** (máximo 30): `Torneos, árbitros y tablas`

**Texto promocional** (máximo 170, se cambia sin revisión):

> Organiza tu liga desde el celular: torneos, calendario, árbitros, actas, tabla y goleo al día. Las ligas se abren por invitación.

**Descripción:** la misma de Google Play (`docs/GOOGLE_PLAY.md`, Paso 4, descripción completa).

**Palabras clave** (máximo 100, sin repetir las del nombre):

> torneo,árbitro,futbol,tabla,goleo,equipos,partidos,credencial,amateur,calendario,cancha,actas

| Campo | Valor |
|---|---|
| Categoría | Deportes (secundaria: Productividad) |
| URL de soporte | `https://silkkasports.com/contacto` |
| URL de marketing | `https://silkkasports.com` |
| Política de privacidad | `https://silkkasports.com/legal/privacidad` |
| Copyright | `2027 Sublimados Silkka S. de R.L. de C.V.` |
| Capturas | Las siete de `iphone-6.9/`. Si pide el tamaño de 6.3", las de `iphone-6.3/` |
| Precio | Gratis |

## Paso 5 · Privacidad de la app

**¿Recopila datos?** Sí. **¿Rastrea a la gente (publicidad, otras empresas)?** No.

Todos los datos van **ligados a la persona** y se usan para **funciones de la app**:

| Tipo de dato en Apple | Qué es en Silkka |
|---|---|
| Información de contacto → Nombre, Correo, Teléfono | Cuenta y fichas de jugadores. El teléfono es opcional |
| Contenido del usuario → Fotos | Foto de jugador y de perfil (opcional) |
| Contenido del usuario → Otro contenido | Mensajes de contacto y actas de partido |
| Identificadores → ID de usuario | Identificador de la cuenta |
| Otros datos | Fecha de nacimiento y, al inscribirse por enlace, CURP (también para evitar fraude) |
| Diagnóstico → Datos de fallas | Registros de fallas |

Si se abre Player Plus o el cobro, hay que actualizar esta sección.

## Paso 6 · Clasificación por edad

Responde **No** o **Ninguno** en violencia, sexo, drogas, apuestas, lenguaje y terror. No hay chat entre usuarios. Sí hay contenido que otras personas pueden ver: las ligas con portal abierto muestran nombres, fotos de adultos y resultados. Las cuentas son para adultos; a los menores los registra su liga con permiso de su tutor.

## Paso 7 · Información para la revisión

Apple rechaza la app si no puede entrar. Pide **una cuenta de prueba que siempre funcione**, sin códigos de un solo uso.

**Pendiente, lo hace Claude cuando la cuenta de Apple esté abierta:** la misma liga ficticia de Google Play en el sitio definitivo, con tres cuentas (organiza, arbitra, juega). Las contraseñas se escriben en App Store Connect, no en el repositorio.

**Notas para Apple** (en inglés, se pegan tal cual):

> Silkka Sports is a management tool for amateur soccer leagues. Leagues are onboarded by invitation and contracted directly with our company (business-to-business); there are no purchases, prices or payment links inside the app. Use the demo accounts to see the three roles: organizer (tournaments, schedule, referee assignment), referee (live match capture that keeps working offline) and player (QR credential and standings).
> Native features: offline match capture through app-bound domains and service worker storage, home screen quick actions, haptic feedback on QR scanning, system share sheet and downloads, and a native offline screen.
> Account deletion: My account → "Eliminar mi cuenta".

**Exportación:** ya va declarada en la app (`ITSAppUsesNonExemptEncryption = NO`), Apple no lo vuelve a preguntar.

## Paso 8 · Mandar a revisión

1. Publicar la web con el cambio de `?origen=ios` (necesita el visto bueno del propietario).
2. Probar la versión de TestFlight en un iPhone real: entrar, escanear una credencial, anotar sin señal.
3. En App Store Connect, elegir el archivo en la versión 1.0, llenar lo de arriba y **Enviar a revisión**. Apple suele responder en uno o dos días.

## Después de la primera versión

- **Enlaces universales** (que los enlaces de los correos abran la app): con el Team ID se publica `apps/web/public/.well-known/apple-app-site-association` y se agrega el dominio asociado en `ios/project.yml`.
- **Avisos de partido** con notificaciones push, si Apple o las ligas lo piden.

## Fuentes (consultadas el 2026-12-31)

- Versión de Xcode y del SDK: https://developer.apple.com/news/upcoming-requirements/
- Tamaños de capturas: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- Inscripción de empresas: https://developer.apple.com/la/support/enrollment/
- Reglas de revisión (4.2 funcionalidad mínima, 3.1.1 compras, 5.1.1(v) borrar cuenta): https://developer.apple.com/app-store/review/guidelines/
