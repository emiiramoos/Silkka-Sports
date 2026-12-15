# Silkka Sports: qué es, qué hace y para quién

**Documento base para diseño** · Actualizado: 2026-12-15

Marcas de estado:
- ✅ ya funciona en el sitio de pruebas
- 🔧 funciona en parte
- 🟡 propuesta o en desarrollo, todavía no existe

---

## 1. Qué es Silkka Sports

Silkka Sports es una **plataforma en internet para administrar ligas y torneos de fútbol amateur en México**. Con ella, cualquier organizador opera su liga como un negocio profesional, desde el celular, sin instalar nada y sin pagar implementación.

- **Problema que resuelve:** hoy las ligas se llevan en libretas, Excel y grupos de WhatsApp. Los resultados se pierden, las tablas se hacen a mano, nadie sabe quién está suspendido, los jugadores "cachirules" se cuelan y el dinero no cuadra.
- **Qué ofrece:** todo en un solo lugar:
  - armar torneos y generar el calendario;
  - credencial con QR y foto para cada jugador;
  - el árbitro captura el partido en su celular, aunque no haya señal;
  - tabla, goleo, liguilla y campeón calculados solos;
  - sanciones automáticas;
  - portal público para la afición;
  - control de dinero.
- **Silkka Pro** permite personalizar una liga y armar torneos ilimitados. El organizador paga por categoría antes de inscribir equipos. Player Plus es una membresía personal opcional.
- **Silkka no maneja el dinero de las ligas:** solo lleva el registro de lo que la liga cobra por su cuenta.
- **Deporte:** solo fútbol en el lanzamiento: soccer, fútbol 7 y rápido. Más adelante podrían venir americano, tocho, voleibol y básquetbol.
- **Funciona en:** cualquier navegador de celular o computadora. Se puede "instalar" como app (PWA) y la parte del árbitro funciona sin internet.

---

## 2. Quién la usa (usuarios y roles)

| Rol | Quién es | Qué hace en Silkka |
|---|---|---|
| **Propietario (dueño de la organización)** | Quien contrata el plan: persona, empresa, academia o complejo de canchas | Todo: arma torneos, paga licencias, invita a su equipo de trabajo, ve el dinero. Es el único que da permisos |
| **Administrador** (hasta 3 por plan) | Socios o empleados del dueño | Lo que el dueño le permita, con 4 perfiles: Control total, Operación deportiva, Finanzas o Personalizado |
| **Coordinador** | Encargado de la operación del día | Maneja equipos, partidos, resultados y registros |
| **Árbitro** | Silbante invitado por la liga | Ve sus partidos, registra jugadores con QR, captura goles y tarjetas y envía el acta |
| **Entrenador / Delegado** | Responsable de un equipo | Ve a su equipo y el resumen de sus partidos |
| **Jugador** | Cada futbolista | Su credencial con QR en el celular, su historial de goles y, si paga, Player Plus |
| **Aficionado / visitante** | Familia, amigos, afición | Ve el portal público sin crear cuenta: tabla, calendario, resultados, goleo e imágenes |
| **Superadmin (equipo Silkka)** | Nosotros | Ve clientes y métricas, edita planes, la tienda y el contenido de Player Plus, y lee los mensajes de contacto |

---

## 3. Sitio público (la vitrina) ✅

Es lo que ve alguien que todavía no tiene cuenta. Estilo **"noche de estadio"**: fondo oscuro, luces verdes y tarjetas de vidrio.

- **Inicio** muestra la cancha, resultados ficticios, un acta con marcador animado, un panel interactivo y ejemplos de roles. El recorrido explica el registro con QR. El póster muestra el podio de goleo y los cinco mejores equipos ficticios. Una jugada de gol acompaña el cierre. Las animaciones se pueden pausar.
- **Cómo funciona:** el recorrido por rol, desde la invitación hasta el resultado.
- **Precios** presenta Player Plus, Silkka Pro destacado y Coach Pro próximamente. Las tarifas provienen de la base de datos.
- **Tienda (Silkka Store):** uniformes, bordados, sublimados y productos de línea Silkka.
  - Muestra el precio público, el descuento según el plan y el ahorro.
  - Botón **"Solicitar cotización"**.
  - Los proyectos especiales se cotizan.
- **Player Plus:** la membresía para jugadores.
- **Nosotros:** misión, visión, y "Silkka y sus uniformes".
- **Contacto:** un formulario. Los mensajes llegan al panel de Silkka.
- **Legal:** aviso de privacidad, términos para organizadores y términos para usuarios. Son borradores pendientes de abogado.
- **Iniciar sesión** en la esquina.

---

## 4. Cuentas y acceso ✅

- Crear cuenta con correo, confirmar el correo y "Olvidé mi contraseña".
- **Mi cuenta:** datos personales y cerrar sesión en todos los dispositivos.
- Aceptación del aviso de privacidad y los términos. Se guarda qué versión aceptó cada quien.
- **Invitaciones por WhatsApp:** el organizador manda un enlace a árbitros, staff, entrenadores o jugadores. Es de un solo uso y caduca en 7 días.
- **Cada quien llega a su pantalla** según su rol. Si alguien tiene varios roles, elige dónde continuar ("¿Qué quieres hacer en Silkka?").
- **Alta de organización.** La cuenta se activa en Silkka Pro al crear la organización. Se configura la primera liga al armar el primer torneo.

---

## 5. Panel del organizador

### 5.1 Inicio del panel ✅
- Resumen de la organización: ligas, equipos, jugadores y pendientes.
- **Torneos** reúne los torneos activos, categorías, licencias y equipos inscritos. Los terminados y archivados quedan en una sección plegable.
- **Finanzas:** ingresos cobrados, por cobrar, gastos pagados y balance.
- **Rankings** muestra el póster de cada torneo, con selector de torneo, líderes, medallas y top 5.
- **Equipo de trabajo:** invitar administradores, árbitros, coordinadores, entrenadores y jugadores, y darles permisos.

### 5.2 Armar torneo

Se eligen nombre, portada privada opcional y temporada. Si aún no hay liga, se configura en el mismo flujo. Se pueden preparar categorías sin costo. Antes de inscribir equipos se confirma el pago simulado de la licencia. Los permisos de Deporte y Finanzas se validan en la base de datos.

Para abrir la primera liga con equipos y calendario también existe un asistente de siete pasos.

1. **Liga:** nombre, modalidad, reglas y zona horaria.
2. **Temporada.**
3. **Torneo:** formato, puntos por victoria, empate y derrota, y tiempo de juego.
4. **Canchas / sedes:** con días y horarios disponibles.
5. **Equipos:** se pega la lista y se crean todos de golpe.
6. **Calendario automático:** sin encimar partidos ni canchas.
7. **Publicar.** Con la licencia inicial confirmada se inscriben los equipos y se publica el calendario.

Todo se puede editar después en **Editar liga**: datos y reglas, temporadas, torneos, sedes, equipos y calendario.

### 5.3 Jugadores ✅
- Alta manual o **importación desde Excel/CSV**, con revisión de errores.
- **Foto del jugador.**
- Editar datos, cambiar de equipo (queda el historial), dar de baja, reactivar o borrar (solo si no tiene historial).
- **Inscribir en otra liga:** un mismo jugador puede jugar en varias ligas o torneos con su misma identidad. Nunca puede estar en dos equipos del mismo torneo.
- **Historial por torneo:** partidos y goles en cada torneo donde ha jugado.
- La plantilla muestra "También en…" cuando juega en otras ligas.

### 5.4 Credenciales con QR ✅
- En Silkka Pro se compran en paquetes a **$50 MXN por credencial**. La activación requiere un equipo inscrito en una categoría con licencia vigente. El pago es simulado.
- Cada credencial dura **12 meses** y sirve en todos los torneos de la organización.
- Activar, reemitir el QR (si se lo roban o lo pierde) y **credencial imprimible / PDF**.
- **Sin credencial vigente, el jugador no puede registrarse al partido.**
- El QR no lleva datos personales; solo un código.

### 5.5 Partidos ✅
- 4 pestañas:
  - **Por aprobar:** actas que mandó el árbitro;
  - **Próximos;**
  - **Suspendidos;**
  - **Jugados.**
- Asignar árbitro, poner fecha, reprogramar y suspender (por lluvia, cancha, etc.).
- Resultado administrativo (default) con nota.
- Registrar **penales**.
- **Aprobar el acta:** con eso el resultado se vuelve oficial y cuenta en la tabla.
- **Ver resumen del partido:** el detalle de cada partido terminado.

### 5.6 Registros por revisar ✅
Si el árbitro registró a un jugador **a mano** (sin QR), el organizador lo revisa y lo aprueba o lo rechaza.

### 5.7 Sanciones ✅
- **Automáticas** por tarjetas: la roja, la doble amarilla y la acumulación de amarillas suspenden al jugador. Las reglas se configuran por torneo.
- Sanción manual y **anular** una sanción.
- La sanción se cumple sola cuando el equipo juega los partidos correspondientes.
- Al escanear el QR, el árbitro ve **"Jugador suspendido"**.

### 5.8 Torneo: tabla, liguilla y campeón ✅
- **Tabla de posiciones** calculada sola, con criterios de desempate.
- Aviso de empates sin resolver en el corte.
- **Liguilla:** sembrado automático o manual y cuadro de eliminación a partido único con penales. Las rondas avanzan solas hasta la final y se marca al **campeón**.
- **Terminar torneo** cierra las inscripciones y conserva resultados, tabla y estadísticas.

### 5.9 Finanzas 🔧
- ✅ Resumen con ingresos, adeudos, gastos y balance.
- 🟡 Pantalla para capturar movimientos uno por uno.
- 🟡 **Cobranza a equipos** (ver §10).

### 5.10 Equipo de trabajo y permisos ✅
- Hasta **3 administradores**, cada uno con su perfil de permisos:
  - equipos y calendario;
  - resultados;
  - personal;
  - ver o registrar finanzas;
  - comunicados;
  - cotizaciones en la tienda.
- Los cambios aplican al instante. Solo el dueño los da.
- **La seguridad está en la base de datos, no en la pantalla:** cada liga solo ve lo suyo.

---

## 6. Panel del árbitro (día de partido) ✅

Pensado para usarse **en la cancha, con una mano, a pleno sol y sin señal**.

- **Mis partidos:** los próximos con su hora y cancha.
- **Partidos terminados:** historial con el resumen de cada uno.
- **Descargar la plantilla** antes del partido, para que funcione sin internet.
- **Registro de jugadores:**
  - escanea el QR con la cámara (o desde una foto);
  - se ve **la foto**, el nombre, el equipo y si está suspendido;
  - palomita y sonido al leer;
  - si no trae QR, lo registra a mano y el organizador lo revisa;
  - **solo los registrados pueden meter gol o recibir tarjeta.**
- **Reloj del partido:**
  - solo se puede iniciar **a partir de la hora programada**;
  - tiempo de juego de la liga, tiempo agregado y fin manual.
- **Captura:**
  - una fila por jugador (dorsal) con botones de **gol, amarilla y roja**;
  - autogol y gol de penal;
  - **quitar un gol** mal anotado (queda anulado, no se borra);
  - penales al final si hay empate en liguilla.
- **Enviar el acta:** se sincroniza sola al volver la señal, sin duplicar nada. Después puede ver el **resumen del partido**.

---

## 7. Resumen del partido (historial) ✅

Lo ven el organizador, el árbitro del partido y los entrenadores de ambos equipos.

- Marcador (con penales), estado, árbitro, sede, cancha, hora y torneo.
- **"Cómo fue el partido":** línea de tiempo por minuto con goles, autogoles y tarjetas, cada uno del lado de su equipo.
- Totales por equipo: goles, amarillas, rojas y registrados.
- Lista de jugadores registrados de cada equipo (por QR o a mano).
- Notas del acta.
- En el **portal público** sale una versión corta: solo jugadas aprobadas, sin registrados ni notas.

---

## 8. Portal público de la liga ✅

Cada liga tiene su página propia (`/l/organización/liga`) con **los colores de la organización**. No pide cuenta.

- Selector de torneo.
- Pestañas:
  - **Tabla** de posiciones;
  - **Liguilla:** el cuadro, cuando ya hay liguilla;
  - **Calendario:** próximos partidos;
  - **Resultados:** con **Ver resumen** de cada partido;
  - **Goleadores:** al tocar uno se ven sus goles por torneo;
  - **Imágenes:** por jornada se generan imágenes de **Resultados, Tabla general y Goleo individual**, en tamaño para redes (1080 × 1350) y con los colores de la liga, para **descargar o compartir**;
  - **Equipos.**
- **Comunicados** y **patrocinadores** de la liga. 🔧 Se muestran, pero falta la pantalla para que el organizador los capture.
- **Directorio de ligas** (`/ligas`).
- **Privacidad.** El portal y el sitio muestran iniciales de los jugadores en una estrella de cuatro puntas. Las fotos siguen privadas.

---

## 9. Para el jugador ✅

- **Mi credencial:** su QR en el celular, que **funciona sin señal**.
- **Mi historial:** goles por torneo en todas sus ligas.
- **Player Plus** ($299/mes, solo mayores de 18; el pago hoy es simulado):
  - **cuestionario de aptitud** y aceptación de términos;
  - **plan semanal** de entrenamiento, alimentación, hidratación, recuperación y sueño, que se ajusta a sus próximos partidos y a su posición;
  - cada recomendación trae su **"por qué"** y su **fundamento** (estudios citados: OMS, ACSM, UEFA, FIFA 11+, etc.). Es contenido de ejemplo pendiente de validación profesional;
  - **métricas personales:** partidos, tarjetas y promedios;
  - **5% de descuento** en la tienda, para uso personal.

---

## 10. Propuestas y lo que sigue 🟡

Ninguno existe todavía. Es útil diseñarlos desde ya.

| Qué | Para qué sirve | Estado |
|---|---|---|
| **Identidad única por CURP** | Que una persona no pueda hacerse otra cuenta para brincarse una expulsión. Un CURP = una identidad en todo Silkka | Propuesto; espera aprobación |
| **Historial disciplinario entre ligas** | Que otra liga vea al escanear el QR: "Expulsado por Liga X · fecha · razón". Con razones fijas, evidencia, apelación y vencimiento | Propuesto; espera aprobación |
| **Validación del CURP contra RENAPO** | Confirmar que el CURP existe y es de esa persona | Requiere gasto (≈ US$0.20 por persona) |
| **Inscripción en línea por link del equipo** | El jugador se inscribe solo, con cuenta y foto obligatoria. El organizador aprueba y se genera su QR | Propuesto; esperan 3 respuestas del dueño |
| **Cobranza a equipos** | **Formato de cuotas** que llena el organizador. Cada concepto (inscripción, arbitraje, multa por tarjeta…) lleva su precio o **"No aplica"**. Se puede editar **una vez cada 7 días**. Estado de cuenta por equipo y comprobantes | Definido por el dueño; por construir |
| **Gastos de la liga** | Formulario de gastos (canchas, árbitros, transporte, etc.) con **cada cuánto se repiten**, recordatorios y un **total del mes**: plan, fijos, variables y multas | Definido por el dueño; por construir |
| **Coach Pro** | Planeador de entrenamientos con IA para entrenadores. Cuestionario del grupo (edades, nivel, habilidades), calendario con días de entreno, sesiones por posición de lo particular a lo general, descansos e hidratación, todo con estudios citados. Próximamente, sin venta habilitada. | Idea; requiere IA de pago y aprobación de gasto |
| **Pagos reales** | Cobrar la suscripción con Stripe (primero en modo prueba) | Pendiente |
| **Facturación (CFDI)** | Facturas de la suscripción | Pendiente; requiere proveedor |
| **Asignar árbitros por jornada** | Asignar toda una jornada de un jalón | Pendiente |
| **Aviso de jugadores sin credencial** | Que el panel avise antes del partido | Pendiente |
| **Logos** de la organización y de los equipos | Portal y credenciales con escudo | Pendiente |
| **Exportar datos** | Descargar todo en Excel o CSV | Pendiente |
| **Fotos profesionales de partidos** | Para Player Plus | "Próximamente" |
| **Minuto en vivo en el portal** | La afición ve el partido en tiempo real | Pendiente |
| **Pedidos de la tienda** | Pasar de cotización a pedido | Pendiente |
| **Player Plus para menores** | Con el tutor | No iniciar sin revisión legal |

---

## 11. Planes y precios

| Oferta | Para quién | Condiciones |
|---|---|---|
| Player Plus | Jugadores mayores de edad | Membresía personal de $299 MXN al mes con 5% de descuento personal |
| **Silkka Pro** | Organizaciones | Una liga activa y torneos ilimitados. **$2,500 MXN por categoría y torneo** desde la primera categoría. Credenciales a $50 MXN cada una |
| Coach Pro | Entrenadores | Próximamente. Requiere aprobación del servicio de IA |

La cuenta, personalización y creación de torneos no tienen costo. El pago de la licencia se simula antes de inscribir equipos. Se considera un pago único durante ese torneo, pendiente de confirmación del propietario. El calendario, la liguilla y las estadísticas se calculan por torneo.

Silkka Pro no tiene mensualidad, periodo de prueba ni compra de torneos extra. Se respetan las suscripciones y ligas anteriores. Las tarifas de organización viven en `plans` en centavos y la membresía de jugador en `benefit_programs`. No se hacen cargos reales.

---

## 12. Lineamientos de diseño actuales

- **Dos ambientes:**
  - **Sitio público** en negro y verde Silkka `#8bfb1b`, con fotos y gráficos de estadio.
  - **App y panel** en blanco con contenedores de vidrio, tarjetas sólidas y texto oscuro. Se conservan el menú gris oscuro y el marcador verde. Las iniciales van en estrella y los escudos o fotos en círculo.
- **Tipografía:**
  - **Plus Jakarta Sans** para titulares (peso 800) y texto;
  - **Geist** para cifras y precios;
  - **Chakra Petch** solo en la palabra "Sports" del logo.
- **Marca de agua** con el ícono oficial de Silkka, grande, tenue y descentrado.
- **Íconos:** Lucide.
- **Botones:** píldora verde con texto oscuro (principal) y píldora con contorno (secundario).
- **Celular primero:**
  - la navegación va **abajo** en el celular y lo activo se queda en verde;
  - botones de al menos 44–48 px (el árbitro usa la app con una mano);
  - nada de desbordes horizontales a 390 px.
- **Colores de cada liga:** el portal y las imágenes de jornada usan los colores de la organización.
- **Accesibilidad:**
  - contraste AA y foco visible;
  - respeta "menos movimiento";
  - funciona con lector de pantalla.
- **Honestidad:** no se inventan testimonios ni cifras de uso. Los datos de ejemplo llevan la etiqueta "Ejemplo".
- **Tono:** profesional, competitivo y tecnológico. Mayúscula solo al inicio de los títulos.

---

## 13. Lo que nos hace diferentes (propuesta de valor)

1. **Adiós a los cachirules:** QR con foto, registro obligatorio y sanciones automáticas. En camino: identidad por CURP y expulsiones visibles entre ligas.
2. **El árbitro captura en la cancha, sin señal,** y el resultado se vuelve oficial cuando el organizador lo aprueba.
3. **Tabla, goleo, liguilla y campeón se calculan solos.**
4. **Portal e imágenes listas para redes** con los colores de la liga.
5. **Todo desde el celular**, sin cobro por implementación.
6. **Seguridad real:** cada liga ve solo lo suyo y los menores van protegidos.
7. **El jugador lleva su historial a todas las ligas** donde juegue.
