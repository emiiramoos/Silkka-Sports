# Silkka en la App Store (iPhone)

La app está armada y se prueba sola en un iPhone simulado. Falta la cuenta de Apple, que cuesta **99 USD cada año** y la decide el propietario. No se ha pagado ni registrado nada.

## Qué es la app

- Muestra `https://silkkasports.com` y le agrega lo que solo el iPhone puede hacer. Los cambios de la página se ven sin subir otra versión.
- Identificador: `com.silkkasports.app`. **No se puede cambiar después de subirla.** iOS 17 o más nuevo, solo iPhone.
- Dentro de la app no hay precios, compras, links de contratación ni códigos.

| Función propia del iPhone | Para quién |
|---|---|
| Aviso una hora antes de cada partido, aunque no haya internet | Árbitros |
| Widget «Próximo partido» en la pantalla de inicio y en la de bloqueo | Árbitros |
| Brillo al máximo al mostrar la credencial, para que el QR se lea al sol | Jugadores |
| Vibración al anotar y al leer un QR | Árbitros |
| Mantener presionado el icono: Mis partidos, Mi credencial | Todos |
| Guardar imágenes e imprimir con las hojas del iPhone | Organizadores |

## El riesgo: Apple puede rechazarla

La regla 4.2 de Apple rechaza las apps que son «una página web empaquetada». Las funciones de arriba se hicieron para eso y ayudan, pero **no garantizan que la acepten**. Lo decide una persona de Apple. Si la rechazan, se contesta o se agregan funciones y se vuelve a mandar, sin pagar otra vez.

Mientras tanto Silkka ya se instala gratis en el iPhone desde `silkkasports.com/instalar`.

## Paso 1 · La cuenta de la empresa (propietario)

A nombre de **Sublimados Silkka S. de R.L. de C.V.**, igual que la de Google.

1. **D-U-N-S:** es el mismo número gratis que pide Google. Se tramita una sola vez (ver `GOOGLE_PLAY.md`, paso 1a).
2. **Apple Account** con verificación en dos pasos, creada con un correo de la empresa (`@silkkasports.com.mx`). Apple no acepta uno personal.
3. Quien la abre debe poder firmar contratos a nombre de la empresa.
4. Entra a `developer.apple.com/programs/enroll`, elige **Company / Organization** y escribe la razón social y el D-U-N-S tal como están registrados.
5. Apple puede llamar para confirmar. Al aprobarla pide el pago de 99 USD al año. Si no se renueva, la app sale de la tienda.

El sitio `silkkasports.com` tiene que seguir abriendo: Apple lo revisa. Que esté escondido de Google no estorba.

## Paso 2 · Darle a GitHub permiso para subirla

No hace falta tener una Mac: GitHub la arma y la manda.

1. En `appstoreconnect.apple.com`, acepta los contratos pendientes en **Business**.
2. En **Users and Access → Integrations → Team Keys**, genera una llave con acceso **Admin** (la app se firma con ella). Se descarga una sola vez.
3. En GitHub, **Settings → Secrets and variables → Actions**, guarda estos cuatro secretos. Nunca por chat ni en el repositorio, que es público.

| Secreto | Qué es |
|---|---|
| `APPLE_TEAM_ID` | Team ID, en `developer.apple.com/account` → Membership |
| `ASC_KEY_ID` | Key ID de la llave |
| `ASC_ISSUER_ID` | Issuer ID, arriba de la lista de llaves |
| `ASC_KEY_P8` | El contenido completo del archivo `.p8` |

## Paso 3 · Crear la app y subirla

1. En `developer.apple.com/account` → **Identifiers** se registran `com.silkkasports.app`, `com.silkkasports.app.widget` y el grupo `group.com.silkkasports.app`, y se asigna el grupo a los dos.
2. En App Store Connect, **Apps → +**: iOS, nombre, idioma Español (México), identificador `com.silkkasports.app`, SKU `silkka-ios`.
3. En GitHub, **Actions → iPhone → Run workflow** con «Subir a App Store Connect» marcado.
4. La versión aparece en **TestFlight**. Ahí se instala en iPhones reales antes de mandarla a revisión.

**La subida no se ha probado:** necesita la cuenta. Puede pedir ajustes la primera vez.

## Paso 4 · Ficha

| Campo | Texto |
|---|---|
| Nombre (máx. 30) | `Silkka Sports: ligas de fútbol` |
| Subtítulo (máx. 30) | `Torneos, árbitros y tablas` |
| Palabras clave (máx. 100) | `liga,futbol,torneo,arbitro,tabla,goleo,cancha,equipo,calendario,resultados,credencial,amateur` |
| Categoría | Deportes |
| Soporte | `https://silkkasports.com/contacto` |
| Privacidad | `https://silkkasports.com/legal/privacidad` |
| Copyright | `2027 Sublimados Silkka S. de R.L. de C.V.` |
| Precio | Gratis |

**Descripción**

> Silkka Sports reúne en un solo lugar lo que necesita una liga de fútbol amateur.
>
> PARA ÁRBITROS
> • Recibe un aviso una hora antes de cada partido.
> • Pon tu próximo partido en la pantalla de inicio.
> • Anota goles y tarjetas desde la cancha, también sin señal.
>
> PARA QUIEN ORGANIZA
> • Arma torneos por categoría y genera el calendario.
> • Registra equipos y jugadores.
> • Asigna árbitros y aprueba las actas.
> • Consulta tablas, goleo y sanciones al día.
>
> PARA JUGADORES
> • Lleva tu credencial con código QR.
>
> Para usar Silkka necesitas una cuenta de tu liga.

**Capturas:** las siete de `docs/tienda/app-store/`, en orden. Miden 1320 × 2868; Apple las reduce para los demás iPhone. Datos ficticios. La franja de la hora es dibujada.

## Paso 5 · Privacidad de la app

«¿Recopilas datos?» **Sí.** Apple pide declarar también lo que recopila la página que se ve dentro de la app. En todos: **ligado a la persona**, **no se usa para rastreo**, propósito **App Functionality**.

| Tipo en Apple | En Silkka |
|---|---|
| Name, Email Address, Phone Number | Cuenta, contacto |
| User ID | Cuenta |
| Photos or Videos | Fotos de perfil y de jugadores |
| Customer Support | Mensajes de contacto |
| Other Diagnostic Data | Registros de fallas |
| Other Data Types | Fecha de nacimiento, CURP al inscribirse por link, actas de partido |

Lo mismo está en `ios/App/PrivacyInfo.xcprivacy`; si cambia uno, cambia el otro. Al abrir Player Plus se agregan datos de salud.

**Edad:** contestar «no» a violencia, sexo, drogas, apuestas y mensajes entre usuarios.

## Paso 6 · Revisión

Apple pide una cuenta de prueba que funcione. **Pendiente, lo hace Claude cuando exista la cuenta:** la misma liga ficticia que se usará para Google, con tres cuentas (organiza, arbitra, juega). Las contraseñas se escriben en App Store Connect.

**Notas para quien revisa** (en inglés, se pegan tal cual):

> Silkka Sports is a tool for amateur soccer leagues in Mexico: organizers, referees and players of leagues that already use our web service. There are no purchases, prices or purchase links in the app.
>
> Native iOS features to try with the referee account:
> 1. On "Mis partidos", turn on "Avisarme una hora antes de cada partido". The app schedules local notifications for each match.
> 2. Add the "Próximo partido" widget to the Home Screen or Lock Screen.
> 3. Long-press the app icon for quick actions.
> 4. Open a match, turn on Airplane Mode and keep recording goals and cards. They are sent when the connection returns.
>
> With the player account, open "Mi credencial": the screen brightness goes up so the QR code can be scanned on the field, and returns to normal when you leave. The referee account uses the camera to scan it.
>
> Account deletion: Cuenta > Eliminar mi cuenta.

## Cómo está hecha (Claude)

- `ios/project.yml` describe el proyecto; `xcodegen` arma el de Xcode en GitHub. Sin librerías de terceros.
- `ios/App/WebViewController.swift` muestra la página; `apps/web/src/lib/native.ts` es el lado de la web.
- El flujo «iPhone» la compila y la prueba en un simulador cada vez que cambia `ios/`.
- **Falta con el Team ID:** que los links de `silkkasports.com` abran la app (`apple-app-site-association`).

## Fuentes (consultadas el 2026-12-31)

- Reglas de revisión: https://developer.apple.com/app-store/review/guidelines/
- Xcode 26 obligatorio desde el 28 de abril de 2026: https://developer.apple.com/news/upcoming-requirements/?id=04282026a
- Inscripción y D-U-N-S: https://developer.apple.com/programs/enroll/ y https://developer.apple.com/help/account/membership/D-U-N-S/
- Privacidad: https://developer.apple.com/app-store/app-privacy-details/
- Capturas: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/
