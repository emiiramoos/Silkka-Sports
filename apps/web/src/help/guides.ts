import { EMAILS } from "../lib/contact.ts";

// Las frases son pistas de búsqueda, nunca se interpolan preguntas en las respuestas.
export function guide(id: string, question: string, phrases: string, answer: string[], link: string, path: string, related: string) {
  return { id, question, phrases, answer, link, path, related: related.split(" ") };
}
export type Guide = ReturnType<typeof guide>;

export const guides = [
  guide("cuenta", "¿Cómo creo mi cuenta?", "cuenta|registro cuenta|registrarme|darme alta|crear usuario|abrir cuenta", [
    "En Entrar, toca Crear cuenta.",
    "Escribe tu nombre, correo y contraseña en el formulario.",
    "Lee y acepta los documentos que aparecen. Pulsa Crear cuenta.",
    "Abre el enlace de confirmación de tu correo. Si no llegó, toca Reenviar correo.",
  ], "Crear cuenta", "/entrar?modo=registro", "alta liga privacidad"),

  guide("alta", "¿Cómo doy de alta mi organización?", "organizacion|alta organizacion|contratar|alta liga", [
    "Confirma tu correo y escribe el nombre de la organización que contrata Silkka.",
    "Revisa el importe y paga la licencia inicial. {billing}",
    "Completa los datos del creador y el nombre de la liga.",
    "Elige modalidad, rama y días de juego.",
    "Indica las categorías, toca Revisar y confirma la compra o pulsa Terminar alta.",
  ], "Completar el alta", "/onboarding", "liga precio descuento"),

  guide("liga", "¿Cómo creo mi primera liga?", "liga|crear liga|crear liga equipo calendario|primera liga|organizar liga|montar liga|abrir liga|configurar liga|crear liga cero", [
    "Durante el alta, activa la primera licencia y completa los datos de tu liga.",
    "En Armar torneo, si aparece, elige Configurar primera liga con equipos y calendario.",
    "Revisa modalidad, rama, reglas y visibilidad. Define la temporada y la competición.",
    "Agrega sedes, horarios y equipos. Revisa el calendario.",
    "Confirma la licencia cuando se solicite y pulsa Publicar liga o Crear liga privada.",
  ], "Configurar mi primera liga", "@org/armar-liga", "alta torneo reglas"),

  guide("editarLiga", "¿Cómo cambio el nombre de mi liga?", "cambiar nombre liga|editar liga|nombre liga|renombrar liga", [
    "En el panel, pulsa Editar liga junto a la liga correspondiente.",
    "Abre Datos y reglas de la liga, edita Nombre de la liga y pulsa Guardar cambios.",
  ], "Abrir el panel", "@org", "portal reglas sedes"),

  guide("torneo", "¿Cómo armo un torneo?", "torneo|crear torneo|nuevo torneo|organizar torneo|duracion torneo|dura torneo|meses torneo|cuantos meses torneo|fechas torneo", [
    "En Armar torneo, escribe el nombre y las fechas de inicio y fin. {term}",
    "Si excedes el plazo, se guardan las fechas y Silkka revisa la duración.",
    "Pulsa Continuar. Elige una imagen o toca Omitir.",
    "Elige liga y temporada. Revisa las fechas, que quedarán fijas, y toca Crear torneo.",
    "Crea y activa las categorías para inscribir equipos.",
  ], "Armar torneo", "@org/torneos/nuevo", "categoria calendario precio"),

  guide("categoria", "¿Cómo agrego una categoría?", "categoria|crear categoria|nueva categoria|division|agregar categoria", [
    "En Torneos, pulsa Abrir torneo y busca Categorías.",
    "Toca Nueva categoría y escribe el nombre. Revisa si se asignará una licencia ya pagada.",
    "Pulsa Crear categoría. Si la licencia queda pendiente, actívala antes de inscribir equipos.",
  ], "Ver torneos", "@org/torneos", "licencia equipo descuento"),

  guide("equipo", "¿Cómo registro un equipo?", "equipo|crear equipo|nuevo equipo|agregar equipo|inscribir equipo|alta equipo|registrar equipo", [
    "Abre Equipos y toca Nuevo equipo.",
    "Elige liga, competición y categoría con licencia vigente.",
    "Completa los datos y pulsa Crear equipo.",
    "Si ya existe en la liga, selecciónalo en la categoría del torneo y pulsa Inscribir equipos.",
  ], "Abrir Equipos", "@org/equipos", "categoria link jugador"),

  guide("link", "¿Cómo comparto el link de inscripción?", "link|enlace|inscripcion|link inscripcion|link inscribir jugador|generar link|crear link|inscripcion linea|autoinscripcion|registrar jugador linea|inscripcion jugador linea|inscriban solos|whatsapp", [
    "En Equipos, abre Inscripción en línea y elige el equipo.",
    "Pulsa Crear link. Esto desactiva el anterior y conserva las solicitudes.",
    "Toca Copiar o Compartir por WhatsApp. El link completo se muestra una sola vez.",
    "Solo los mayores de edad pueden inscribirse por su cuenta.",
  ], "Abrir Equipos", "@org/equipos", "solicitud curp menores"),

  guide("solicitud", "¿Cómo apruebo una inscripción?", "solicitud|aprobar solicitud|aprobar inscripcion|aceptar jugador|rechazar inscripcion|aprobar jugador", [
    "Abre Jugadores y busca Solicitudes por aprobar.",
    "Pulsa Actualizar solicitudes y revisa los datos y la foto.",
    "Elige Aprobar o Rechazar. Si la rechazas, pulsa Confirmar rechazo.",
  ], "Ver solicitudes", "@org/jugadores", "link credencial curp"),

  guide("jugador", "¿Cómo agrego un jugador a mano?", "jugador|alta jugador|agregar jugador|registrar jugador|inscribir jugador|jugador mano|uno por uno|nuevo jugador|plantilla", [
    "Inscribe el equipo en una categoría con licencia pagada.",
    "En Jugadores, pulsa Nuevo jugador.",
    "Escribe nombre y apellidos, revisa el número y elige el equipo.",
    "Toca Agregar jugador.",
  ], "Abrir Jugadores", "@org/jugadores", "importar link menores"),

  guide("importar", "¿Cómo importo jugadores desde Excel o CSV?", "excel|csv|xlsx|importar|importar jugador|importar plantilla|jugador excel|jugador csv|jugador xlsx|subir lista|carga masiva|jugador masivo|muchos jugador|descargar plantilla", [
    "En Jugadores, pulsa Importar Excel y, si lo necesitas, Descargar plantilla.",
    "Elige el equipo o incluye una columna Equipo para asignarlo por fila.",
    "Pulsa Subir Excel o CSV y elige tu archivo .xlsx o .csv.",
    "Revisa las columnas y corrige o desmarca las filas con error.",
    "Pulsa Importar con el número de jugadores listos. Los ya registrados se omiten.",
  ], "Importar jugadores", "@org/jugadores", "jugador equipo curp"),

  guide("transferir", "¿Cómo cambio a un jugador de equipo?", "transferir|fichaje|traspaso|cambiar equipo jugador|mover jugador|pasar jugador|jugador otro equipo|cambiar equipo", [
    "En Jugadores, busca al jugador en su plantilla y abre la edición.",
    "Cambia el campo Equipo y revisa el número en el equipo de destino.",
    "Pulsa Transferir y guardar.",
  ], "Ver plantillas", "@org/jugadores", "baja jugador equipo"),

  guide("baja", "¿Cómo doy de baja a un jugador?", "baja jugador|baja|borrar jugador|quitar jugador|reactivar|eliminar jugador|sacar jugador", [
    "En Jugadores, abre la edición del jugador.",
    "Pulsa Dar de baja y luego Sí, dar de baja. Se conservan partidos, goles y tarjetas.",
    "Para recuperarlo, abre Dados de baja y pulsa Reactivar.",
  ], "Ver jugadores", "@org/jugadores", "transferir borrar sanciones"),

  guide("curp", "¿Cómo registro la CURP de un jugador?", "curp|registro curp|curp opcional|curp jugador|identidad deportiva", [
    "En Jugadores, edita la ficha y llena CURP (opcional).",
    "Verifica que coincida con la fecha de nacimiento y pulsa Guardar cambios.",
    "En la inscripción por link, el adulto debe confirmar su cuenta, ingresar su CURP, aceptar su uso, subir foto y pulsar Enviar solicitud.",
  ], "Abrir Jugadores", "@org/jugadores", "menores datosCurp link"),

  guide("datosCurp", "¿Para qué se usa la CURP?", "crear liga curp|curp organizador|uso curp|guardan curp|publica curp|para que sirve curp|renapo|protegen curp|tratamiento curp", [
    "No necesitas CURP para crear una liga. La de los jugadores se usa con autorización para identificar duplicados.",
    "Se guardan una huella y una versión parcialmente oculta. La ficha no conserva la CURP completa ni se publica en el portal.",
    "Silkka no consulta a RENAPO.",
  ], "Leer aviso de privacidad", "/legal/privacidad", "curp privacidad menores"),

  guide("menores", "¿Puedo inscribir a menores de edad?", "menor|menor edad|tutor|tutora|nino|nina|adolescente|hijo|hija|menor jugador|inscribir menor|datos menor|curp menor|consentimiento tutor|permiso tutor|chavo|chamaco", [
    "La organización gestiona el alta directamente. El menor no puede usar el link de autoinscripción.",
    "Antes de registrarlo, explica el aviso, comprueba la representación y obtén autorización verificable de quien ejerza la patria potestad o tutela.",
    "En el portal se muestran iniciales y se omite la foto.",
  ], "Leer Menores e imagen", "/legal/menores", "imagenMenor jugador privacidad"),

  guide("imagenMenor", "¿Se puede publicar la foto de un menor?", "foto menor|imagen menor|foto nino|publicar menor|foto tutor", [
    "El portal oculta la foto de menores y de quienes no tienen edad acreditada.",
    "El permiso para verificar la credencial no autoriza publicar ni comercializar la foto.",
    "Para pedir el retiro, contacta a la organización o a " + EMAILS.privacy + " sin adjuntar fotos ni identificaciones.",
  ], "Leer Menores e imagen", "/legal/menores", "menores privacidad arco"),

  guide("foto", "¿Cómo subo la foto de un jugador?", "foto|subir foto|foto jugador|foto credencial|cambiar foto|agregar foto", [
    "En Credenciales, busca al jugador y abre su equipo.",
    "Pulsa Agregar foto o Cambiar foto y elige una imagen que tengas permiso de usar.",
    "Para retirarla, toca Quitar.",
  ], "Abrir Credenciales", "@org/credenciales", "imagenMenor credencial perfil"),

  guide("calendario", "¿Cómo genero el calendario de jornadas?", "calendario|jornada|rol juegos|rol partido|fixture|programar partido|crear jornada|generar jornada|programar juego", [
    "Abre el torneo y entra en Configuración del torneo. Elige la categoría y abre Calendario.",
    "Selecciona sedes con horarios y pulsa Regenerar calendario.",
    "Revisa las jornadas y toca Guardar calendario. Se sustituyen los partidos programados de esa categoría.",
    "Si ya hay partidos iniciados o con resultado, no se puede regenerar.",
  ], "Ver torneos", "@org/torneos", "sedes reprogramar asignar"),

  guide("sedes", "¿Cómo agrego sedes y horarios?", "sede|cancha|campo|horarios|sede horario|agregar cancha|nueva sede", [
    "En el panel, abre Editar liga y busca Sedes de la organización.",
    "Elige Nueva sede o una existente. Completa los datos.",
    "Pulsa Agregar horario, indica la disponibilidad y toca Guardar cambios.",
  ], "Ir al panel", "@org", "calendario reprogramar liga"),

  guide("reprogramar", "¿Cómo reprogramo un partido?", "reprogramar|posponer|aplazar|cambiar fecha|cambiar hora|cambiar horario|mover partido|cambiar sede|cambiar cancha|poner fecha|recorrer partido", [
    "En Partidos, busca el equipo y pulsa Reprogramar o Poner fecha.",
    "Indica fecha y hora de la liga, sede y cancha. Escribe el motivo si se solicita.",
    "Pulsa Guardar nueva fecha o Guardar fecha.",
  ], "Abrir Partidos", "@org/partidos", "suspender asignar sedes"),

  guide("suspender", "¿Cómo suspendo un partido?", "suspender partido|suspender juego|cancelar partido|lluvia|suspender|partido suspendido", [
    "En Partidos, busca el encuentro programado o en juego y toca Suspender.",
    "Escribe el motivo y pulsa Suspender partido.",
    "Si necesitas cancelar uno programado, elige Cancelar, indica el motivo y pulsa Cancelar partido.",
  ], "Abrir Partidos", "@org/partidos", "reprogramar default partidos"),

  guide("incomparecencia", "¿Cómo registro un partido por default?", "registrar default|declarar default|poner default|resultado default|marcar default|ganar default", [
    "En Partidos, busca el encuentro y pulsa Por default. Si el acta está por aprobar, abre Más opciones.",
    "Elige el equipo ganador y escribe el motivo.",
    "Pulsa Guardar resultado por default.",
  ], "Abrir Partidos", "@org/partidos", "default suspender tabla"),

  guide("asignar", "¿Cómo asigno árbitro a un partido?", "asignar arbitro|poner arbitro|cambiar arbitro|arbitro jornada|asignar jornada|designar arbitro|arbitro", [
    "En Partidos, busca el encuentro y elige a la persona en Árbitro.",
    "Para varios partidos, abre Asignar árbitro a la jornada y elige jornada y árbitro.",
    "Revisa Solo partidos sin árbitro y confirma con Asignar a. Se omiten los cruces de horario.",
  ], "Asignar árbitro", "@org/partidos", "invitar captura calendario"),

  guide("invitar", "¿Cómo invito a un árbitro?", "invitar arbitro|alta arbitro|registrar arbitro|agregar arbitro|nuevo arbitro|invitar|invitacion arbitro", [
    "En Equipo de trabajo, pulsa Invitar a alguien.",
    "Escribe su correo, elige el rol Árbitro y revisa la liga.",
    "Pulsa Crear enlace de invitación y compártelo solo con la persona invitada.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "asignar permisos captura"),

  guide("captura", "¿Cómo captura el árbitro un partido?", "capturar|capturar arbitro|anotar gol|registrar gol|meter gol|llenar acta|enviar acta|capturar partido|pitar|arbitro", [
    "En Mis partidos, abre el encuentro en Por capturar.",
    "A la hora programada, pulsa Iniciar partido y Sí, iniciar.",
    "Registra los goles y tarjetas del jugador correspondiente.",
    "Usa Terminar 1er tiempo, Iniciar 2º tiempo y Finalizar partido. Confirma cada cambio.",
    "Revisa las jugadas y pulsa Enviar acta con conexión.",
  ], "Mis partidos", "/arbitro", "inicio qr offline"),

  guide("offline", "¿Puedo capturar sin señal?", "sin senal|sin conexion|sin internet|capturar sin internet|capturar sin senal|capturar sin conexion|offline|sin datos|sin red|sin wifi|sincronizar|desconectado", [
    "Con señal, abre el partido en el dispositivo que usarás. Espera a que se descargue la plantilla.",
    "Sin conexión, las jugadas se guardan en ese dispositivo.",
    "Al recuperar señal, espera a que se envíe lo pendiente. Si hace falta, pulsa Reintentar sincronización.",
    "Con conexión, toca Enviar acta.",
  ], "Mis partidos", "/arbitro", "qr captura inicio"),

  guide("qr", "¿Cómo registro jugadores con QR?", "qr|escanear|lector|asistencia|registro qr|registrar qr|punto empezar|registro manual|escanear credencial", [
    "Abre el partido asignado. Si requiere registro, espera a que se habilite A punto de empezar.",
    "Pulsa A punto de empezar, luego Escanear QR y apunta a la credencial.",
    "Compara la foto con el jugador y pulsa Confirmar registro.",
    "Para registro manual, busca por nombre o número y verifica la credencial.",
  ], "Mis partidos", "/arbitro", "offline inicio credencial"),

  guide("acta", "¿Cómo apruebo un acta?", "acta|aprobar acta|aprobar resultado|validar resultado|devolver acta|autorizar acta", [
    "En Partidos, entra en Por aprobar y toca Ver resumen.",
    "Comprueba el marcador y regresa a Partidos para pulsar Aprobar acta.",
    "Para pedir una corrección, abre Más opciones, elige Devolver al árbitro y confirma con Devolver acta.",
  ], "Revisar partidos", "@org/partidos", "penales captura sanciones"),

  guide("inicio", "¿Por qué no puedo iniciar el partido?", "iniciar partido|iniciar juego|arrancar partido|empezar partido|iniciar reloj|boton iniciar|no inicia reloj|no arranca reloj|hora programada", [
    "Verifica que el partido esté asignado y tenga fecha y hora. Si faltan, pide al organizador que lo programe.",
    "Iniciar partido se habilita desde la hora programada. Antes puedes registrar jugadores cuando se active A punto de empezar.",
    "A la hora indicada, toca Iniciar partido y Sí, iniciar.",
  ], "Mis partidos", "/arbitro", "qr reprogramar captura"),

  guide("partidos", "¿Dónde reviso los resultados?", "resultado|marcador|partido terminado|historial partido", [
    "En Partidos, busca el equipo y elige Terminados.",
    "Pulsa Ver resumen para consultar el detalle.",
  ], "Abrir Partidos", "@org/partidos", "acta tabla goleadores"),

  guide("tabla", "¿Cómo se calcula la tabla y se desempata?", "tabla|posiciones|clasificacion|desempate|puntos|criterios|empate puntos|tabla general|diferencia goles", [
    "Abre el torneo y elige la categoría para consultar la Tabla de la fase regular.",
    "Se comparan primero los puntos y luego los criterios de la liga, en orden.",
    "En Editar liga, revisa Puntos por resultado y Desempate en orden de prioridad.",
    "Usa Agregar criterio, Subir o Quitar y pulsa Guardar cambios.",
  ], "Ver torneos", "@org/torneos", "liguilla goleadores reglas"),

  guide("liguilla", "¿Cómo armo la liguilla?", "liguilla|playoff|playoffs|eliminatorias|cruces|semifinal|clasifican|crear liguilla", [
    "Verifica que los partidos de fase regular tengan resultado aprobado o estén cancelados.",
    "Abre el torneo, elige la categoría y busca Armar la liguilla.",
    "Elige cuántos equipos clasifican y revisa el orden.",
    "Pulsa Armar liguilla con el número de equipos y confirma con Sí, armar liguilla.",
    "En Partidos, asigna fecha, cancha y árbitro a cada cruce.",
  ], "Ver torneos", "@org/torneos", "penales tabla asignar"),

  guide("penales", "¿Cómo registro penales en liguilla?", "penal|penales|tanda|empate liguilla|penales liguilla|desempate liguilla", [
    "Si hay empate en liguilla, el árbitro captura los penales antes de enviar el acta.",
    "Si faltan, en Partidos abre Por aprobar e indica los penales de ambos equipos. No pueden empatar.",
    "Toca Guardar penales y luego Aprobar acta.",
  ], "Ver partidos", "@org/partidos", "acta liguilla captura"),

  guide("goleadores", "¿Dónde veo a los goleadores?", "goleador|goleo|ranking|tabla goleador|lider goles|campeon goleo", [
    "Abre Rankings y elige el torneo y la categoría.",
    "Consulta Goleo. Si falta un gol, revisa que el acta esté aprobada.",
  ], "Ver Rankings", "@org/rankings", "tabla acta imagenes"),

  guide("sanciones", "¿Cómo aplico o quito una sanción?", "sancion|suspension|suspendidos|tarjeta|suspender jugador|castigar jugador|anular sancion|quitar tarjeta", [
    "En Sanciones, revisa Suspendidos ahora. Las tarjetas generan sanciones según las reglas al aprobarse el acta.",
    "Para una sanción manual, busca y elige al jugador en Sancionar manualmente.",
    "Indica partidos y motivo y pulsa Suspender.",
    "Para retirarla, pulsa Anular y luego Sí, anular.",
  ], "Abrir Sanciones", "@org/sanciones", "roja amarillas reglas"),

  guide("ifab", "¿Dónde consulto las Reglas de Juego oficiales?", "ifab|reglas fifa|reglas oficiales|reglas juego oficiales", [
    "Consulta las Reglas de Juego de la IFAB para Fútbol 11. Para los ajustes de tu liga o torneo, abre Reglas en el panel.",
  ], "Ver reglas", "@org/reglas", "reglas cambios duracion"),

  guide("reglasPartido", "¿Dónde ve el árbitro las reglas del partido?", "reglas arbitro|reglas partido|reglas acta|reglas resumen", [
    "En Mis partidos, abre el encuentro asignado.",
    "Bajo el marcador, despliega Reglas del partido si está disponible.",
    "En el resumen interno, busca Reglas con las que se jugó.",
  ], "Mis partidos", "/arbitro", "captura reglas offline"),

  guide("reglas", "¿Dónde edito las reglas de juego?", "reglas|reglamento|editor|editar reglas|cambiar reglas|configurar reglas|reglas torneo|reglas liga|reglas propias|modificar reglamento", [
    "Abre Reglas y elige la liga si hay varias.",
    "En Aplican a, selecciona la liga completa o el torneo que tendrá excepciones.",
    "Ajusta los valores y pulsa Guardar cambios. Se aplican a partidos que empiecen después.",
  ], "Editar reglas", "@org/reglas", "cambios duracion sanciones"),

  guide("credencial", "¿Cómo activo credenciales?", "credencial|activar credencial|hacer credencial|sacar credencial|generar credencial|crear credencial", [
    "Revisa el saldo en Credenciales. Si el partido requiere registro, el jugador necesita una credencial vigente.",
    "Busca al jugador por nombre o número y abre su equipo.",
    "Marca a los jugadores y pulsa Activar seleccionadas. Si falta saldo, solicita la compra a quien tenga permiso de Finanzas.",
  ], "Abrir Credenciales", "@org/credenciales", "paquete imprimir vigencia"),

  guide("paquete", "¿Cuánto cuestan las credenciales?", "precio credencial|comprar credencial|saldo|paquete|pagar credencial", [
    "Con permiso de Finanzas, abre Credenciales y pulsa Comprar más.",
    "Selecciona el paquete para ver el precio unitario y el total en MXN.",
    "Para continuar, pulsa Comprar paquete y revisa la confirmación. {billing}",
  ], "Ver saldo", "@org/credenciales", "credencial vigencia pago"),

  guide("imprimir", "¿Cómo imprimo una credencial?", "imprimir|pdf|impresion|imprimir credencial|descargar credencial", [
    "En Credenciales, elige Vigentes y busca al jugador.",
    "Toca Imprimir credencial y luego Imprimir o guardar como PDF.",
  ], "Ver credenciales", "@org/credenciales", "vigencia foto qr"),

  guide("vigencia", "¿Cuándo vence una credencial?", "vigencia credencial|vence credencial|dura credencial|renovar credencial|vencida credencial|caduca credencial|vigencia|vence", [
    "En Credenciales, busca al jugador. Junto a Vigente o Vence pronto aparece la fecha.",
    "Si ya permite renovarla, marca al jugador y pulsa Activar seleccionadas con saldo disponible.",
    "Si ya se renovó, revisa la fecha de Renovación programada.",
  ], "Ver vigencias", "@org/credenciales", "credencial imprimir paquete"),

  guide("licencia", "¿Cómo activo una licencia y cuándo vence?", "licencia|activar licencia|comprar licencia|pagar licencia|pagar categoria|vigencia licencia|vence licencia|dura licencia|vencida licencia|renovar licencia|vigencia|vence", [
    "Antes de crear la categoría, revisa si se asignará una licencia ya pagada.",
    "Si aparece Licencia pendiente, abre la categoría y elige Usar licencia ya pagada si está disponible.",
    "Si falta comprarla, revisa el importe y confirma con permisos de Deporte y Finanzas. {billing}",
    "La licencia vence al terminar el último día del torneo. También se cierra si lo terminas antes.",
  ], "Ver torneos y licencias", "@org/torneos", "precio categoria vencido"),

  guide("vencido", "¿Qué pasa si venció el torneo?", "vencido torneo|vence torneo|termino torneo|solo lectura|expiro torneo|torneo caducado|no registrar partido|licencia torneo vencida", [
    "En Torneos, busca Solo lectura y abre el torneo vencido.",
    "Se conservan resultados e historial para consulta. Ya no puedes programar partidos en ese torneo.",
    "Para una nueva edición, usa Armar torneo.",
  ], "Consultar torneos", "@org/torneos", "licencia torneo calendario"),

  guide("precio", "¿Cuánto cuesta cada categoría?", "precio|precio categoria|precio torneo|precio liga|precio licencia|precio plan|precio pro|tarifa|mensualidad|gratis|mensual|cuota|dinero|cuanto pago", [
    "Silkka Pro cuesta {price} por categoría y torneo. Es un pago único. {billing}",
    "En Precios, escribe cuántas categorías tienes para calcular el total. Las credenciales adicionales se compran aparte.",
  ], "Calcular el precio", "/precios", "descuento licencia plan"),

  guide("descuento", "¿Hay descuentos por varias categorías?", "descuento|promocion|descuento categoria|volumen|ahorro|rebaja", [
    "En Precios, escribe la cantidad total de categorías.",
    "La primera se paga completa. Si alcanzas un descuento por volumen, se aplica a las adicionales.",
    "Revisa el ahorro y el total en MXN.",
  ], "Calcular descuentos", "/precios", "precio alta pago"),

  guide("pago", "¿Cómo pago y qué hago si queda pendiente?", "pago|pagar|pague|pendiente pago|aplicar pago|medio pago|tarjeta credito|tarjeta debito|pague licencia|pague aparece|metodo pago|forma pago|stripe|tarjeta bancaria|pagar tarjeta|pago rechazado|no refleja|cobraron", [
    "Revisa el importe antes de confirmar la compra. {billing}",
    "Si aparece Aplicar mi pago, ábrelo y espera la confirmación.",
    "Si sigue pendiente, pulsa Revisar otra vez. Si ya pagaste, no vuelvas a pagar.",
    "Si no se aplica, elige Contactar a Silkka.",
  ], "Contactar a Silkka", "/contacto", "recibo reembolso licencia"),

  guide("recibo", "¿Dónde pido un recibo de pago?", "recibo|comprobante|factura|facturacion|cfdi|recibo pago|comprobante pago", [
    "Para aclarar un comprobante, elige Pagos y facturación en Contacto. {billing}",
    "Incluye la referencia de compra si la tienes. Evita enviar datos de tu tarjeta.",
  ], "Consultar sobre mi pago", "/contacto", "pago reembolso contacto"),

  guide("reembolso", "¿Cómo solicito un reembolso?", "reembolso|devolucion|regresan dinero|devuelven dinero|cobro duplicado|cobraron doble|cancelar compra|cancelar pago", [
    "Escribe a " + EMAILS.support + " con referencia, fecha, importe, medio de contacto y motivo.",
    "Si falta el folio, da solo lo necesario para ubicar la operación. Nunca envíes fotos de tarjetas ni códigos.",
    "Silkka revisará el caso y te informará si procede. Consulta las condiciones y excepciones en el documento.",
  ], "Pagos y cancelaciones", "/legal/pagos", "recibo pago contacto"),

  guide("plan", "¿Qué límites tiene el plan?", "plan|limite|tope|cupo|capacidad|maximo equipo|maximo jugador|cuantos equipo|cuantos jugador registrar|cuantos administrador|cuantas liga|cuantos torneo|cuantas categoria|incluye plan|limite plan|silkka pro", [
    "{limits}",
    "Consulta tu consumo en el panel. Si tienes otro contrato, revisa los límites de tu organización.",
  ], "Ver mi panel", "@org", "precio categoria permisos"),

  guide("permisos", "¿Cómo agrego administradores y cambio permisos?", "administrador|admin|permisos|roles|equipo trabajo|invitar administrador|agregar administrador|dar acceso|colaborador|coordinador", [
    "Como propietario, entra en Equipo de trabajo y toca Invitar administrador.",
    "Escribe el correo, elige el alcance y marca los permisos.",
    "Pulsa Crear enlace de invitación y compártelo con la persona indicada.",
    "Para ajustar el acceso, usa Editar permisos y Guardar permisos. Confirma el cambio.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "invitar plan avisos"),

  guide("portal", "¿Cómo comparto el portal público de mi liga?", "portal|publica|publicar liga|compartir liga|link liga|pagina liga|directorio|liga publica", [
    "En Editar liga, marca Liga pública y pulsa Guardar cambios.",
    "Abre Portal público y toca Compartir.",
  ], "Ir al panel", "@org", "ocultar imagenes menores"),

  guide("ocultar", "¿Cómo oculto mi liga?", "ocultar|privada|privado|ocultar liga|liga privada|quitar publica|despublicar|cerrar portal", [
    "Abre Editar liga desde el panel.",
    "Desmarca Liga pública y pulsa Guardar cambios.",
  ], "Ir al panel", "@org", "portal privacidad menores"),

  guide("imagenes", "¿Cómo descargo las imágenes de jornada?", "imagen|imagen jornada|foto jornada|poster|arte jornada|compartir resultado|descargar jornada|flyer", [
    "Abre la liga pública y elige torneo y categoría.",
    "En Imágenes, elige la jornada. Aparece al aprobarse el primer resultado.",
    "Pulsa Descargar o, si está disponible, Compartir.",
  ], "Buscar liga pública", "/ligas", "portal acta goleadores"),

  guide("avisos", "¿Dónde leo los avisos de Silkka?", "avisos|aviso|notificacion|mensajes|comunicado|alertas", [
    "Como dueño o administrador, abre Avisos de Silkka en el panel. Ahí recibes mensajes de Silkka.",
    "Los avisos con la marca Nuevo se marcan como leídos al abrir la página.",
  ], "Leer avisos", "@org/avisos", "contacto permisos"),

  guide("plus", "¿Qué incluye Player Plus?", "player plus|player|plus|entrenamiento|precio player plus|membresia|playerplus", [
    "Player Plus muestra un plan semanal de entrenamiento y recuperación. Consulta el precio en su página.",
    "Para activarlo necesitas ser mayor de edad y vincular tu cuenta a una ficha de jugador con fecha de nacimiento.",
    "Abre Activar Player Plus, revisa el cuestionario y los términos antes de decidir.",
  ], "Ver Player Plus", "/player-plus", "tienda menores privacidad"),

  guide("tienda", "¿Cómo cotizo uniformes en la tienda?", "tienda|uniforme|store|cotizacion|cotizar|producto|jersey|precio uniforme", [
    "En Silkka Store, consulta los productos y las condiciones de descuento.",
    "En Por cotización, toca Solicitar cotización e inicia sesión si se solicita.",
    "Con permiso para cotizar, indica la cantidad y pulsa Enviar solicitud.",
  ], "Ver tienda", "/tienda", "plus permisos contacto"),

  guide("privacidad", "¿Cómo se tratan mis datos?", "privacidad|tratamiento|tratan datos|datos personales|aviso privacidad|proteccion datos|uso datos|guardan datos|datos jugador", [
    "Silkka gestiona los datos de tu cuenta, compras y soporte. La organización administra tu ficha deportiva.",
    "Consulta el aviso de Silkka y pide a la organización el suyo antes de inscribirte.",
  ], "Leer aviso de privacidad", "/legal/privacidad", "arco menores borrar"),

  guide("arco", "¿Cómo ejerzo mis derechos ARCO?", "arco|derechos|rectificacion|oposicion|acceso datos|corregir datos|revocar consentimiento|plazo arco", [
    "Puedes solicitar acceso, rectificación, cancelación u oposición en " + EMAILS.privacy + ".",
    "Incluye tu nombre, medio para notificaciones, derecho y petición. Espera instrucciones para acreditar tu identidad de forma segura.",
    "El aviso prevé hasta 20 días hábiles para la decisión y, si procede, 15 más para hacerla efectiva. Cada plazo puede ampliarse una vez por otro igual con justificación.",
  ], "Consultar el aviso integral", "/legal/privacidad", "borrar privacidad contacto"),

  guide("borrar", "¿Cómo solicito borrar mis datos?", "borrar datos|eliminar datos|borrar cuenta|eliminar cuenta|cerrar cuenta|cancelacion datos|baja cuenta|olvido datos", [
    "Solicita la cancelación a " + EMAILS.privacy + " e indica qué datos quieres borrar y cómo contactarte.",
    "Para la ficha deportiva, contacta también a la organización.",
    "Puede haber obligaciones de conservación que impidan el borrado inmediato.",
  ], "Consultar el aviso integral", "/legal/privacidad", "arco privacidad baja"),

  guide("terminos", "¿Cuáles son las condiciones de uso?", "terminos|condiciones|contrato|legal|responsabilidad|obligaciones|terminos uso|condiciones uso", [
    "Como organizador, administras las competencias y eres responsable de tus cuotas, premios y comprobantes.",
    "Verifica que tengas los permisos necesarios para usar fotos, escudos y otros materiales.",
    "Revisa los términos completos para consultar las condiciones del servicio.",
  ], "Términos para organizadores", "/legal/terminos", "usuarios privacidad reembolso"),

  guide("usuarios", "¿Qué términos aplican a jugadores y árbitros?", "terminos usuarios|terminos jugador|condiciones jugador|terminos arbitro|obligaciones arbitro|terminos entrenador", [
    "Tu cuenta es personal. Usa solo las funciones autorizadas y protege los datos y las plantillas.",
    "Los jugadores deben usar su propia credencial. El árbitro verifica participantes y revisa el acta antes de enviarla.",
    "Dirige las aclaraciones deportivas a la organización y las fallas técnicas a soporte.",
  ], "Leer Términos de uso", "/legal/terminos-usuarios", "terminos privacidad contacto"),

  guide("contacto", "¿Cómo contacto a Silkka?", "contacto|contactar|soporte|hablar|humano|atencion|asesor|correo soporte|tiempo respuesta|tardan|responden|contestan|telefono soporte|queja", [
    "Escribe a " + EMAILS.support + " o abre Contacto.",
    "Completa nombre, correo, tipo de consulta y mensaje. Pulsa Enviar mensaje sin incluir datos de jugadores.",
    "La respuesta llega por correo. El formulario no indica un plazo fijo.",
  ], "Hablar con Silkka", "/contacto", "pago privacidad perfil"),

  guide("correo", "¿Puedo cambiar mi correo de acceso?", "cambiar correo|actualizar correo|editar correo|cambiar email|correo acceso|correo cuenta", [
    "En Mi perfil puedes consultar el correo de acceso. Ese campo es de solo lectura.",
    "Para solicitar ayuda, elige Soporte de la app en Contacto.",
  ], "Contactar a Silkka", "/contacto", "perfil seguridad contacto"),

  guide("perfil", "¿Cómo actualizo mi perfil?", "perfil|foto perfil|subir foto perfil|cambiar nombre|cambiar telefono|editar perfil|numero telefono", [
    "Abre Mi perfil, edita tu nombre o teléfono y toca Guardar perfil.",
    "Para tu imagen, elige Agregar foto o Cambiar foto. Solo tú la ves.",
  ], "Mi perfil", "/cuenta/perfil", "correo seguridad privacidad"),

  guide("recuperar", "¿Cómo recupero el acceso a mi cuenta?", "recuperar cuenta|no puedo entrar cuenta|iniciar sesion|recuperar acceso|olvide acceso", [
    "Abre Recupera tu contraseña, escribe tu correo en el formulario y pulsa Enviar enlace.",
    "Si hay una cuenta con ese correo, recibirás el enlace. Silkka nunca te pide tus claves por chat.",
  ], "Recuperar contraseña", "/recuperar", "seguridad contacto correo"),

  guide("seguridad", "¿Dónde reviso la seguridad de mi cuenta?", "seguridad|sesiones|cerrar sesion|seguridad cuenta", [
    "En Mi cuenta, abre Contraseña y seguridad. Ahí encontrarás Cambiar contraseña y Cerrar sesión en todos los dispositivos.",
    "Silkka nunca te pide claves, contraseñas ni tokens por chat.",
  ], "Contraseña y seguridad", "/cuenta/seguridad", "correo perfil contacto"),

  guide("videos", "¿Dónde veo los tutoriales?", "tutorial|video|guia paso paso", [
    "En Cómo funciona, abre el tutorial que te interesa.",
  ], "Ver tutoriales en video", "/como-funciona#tutoriales", "liga torneo calendario"),
];
