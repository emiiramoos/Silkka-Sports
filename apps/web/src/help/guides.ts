import { EMAILS } from "../lib/contact.ts";

// Las frases son pistas de búsqueda, nunca se interpolan preguntas en las respuestas.
export function guide(id: string, question: string, phrases: string, answer: string[], link: string, path: string, related: string) {
  return { id, question, phrases, answer, link, path, related: related.split(" ") };
}
export type Guide = ReturnType<typeof guide>;

export const guides = [
  guide("cuenta", "¿Cómo creo mi cuenta?", "rfc|crear cuenta rfc|datos registro cuenta|cuenta|registro cuenta|registrarme|darme alta|crear usuario|abrir cuenta", [
    "En Entrar, toca Crear cuenta.",
    "Escribe tu nombre, correo y contraseña en el formulario. No se pide RFC.",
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

  guide("editarLiga", "¿Cómo cambio el nombre de mi liga?", "torneo femenil|torneo varonil|liga femenil|categoria femenil|cambiar modalidad|modalidad|rama|mixta|femenil|varonil|cambiar nombre liga|editar liga|nombre liga|renombrar liga", [
    "En el panel, pulsa Editar liga junto a la liga correspondiente.",
    "Abre Datos y reglas de la liga, revisa Nombre de la liga, Modalidad y Rama. Pulsa Guardar cambios.",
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
    "Para cerrar el registro, toca Desactivar junto al link.",
  ], "Abrir Equipos", "@org/equipos", "solicitud inscribirme menores"),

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

  guide("transferir", "¿Cómo cambio a un jugador de equipo?", "transferir|fichaje|traspaso|cambiar equipo jugador|mover jugador|pasar jugador|transferencia jugador", [
    "En Jugadores, busca al jugador en su plantilla y abre la edición.",
    "Cambia el campo Equipo y revisa el número en el equipo de destino.",
    "Pulsa Transferir y guardar. Conserva la credencial y sus suspensiones. Los goles y tarjetas anteriores se quedan con el equipo de origen.",
  ], "Ver plantillas", "@org/jugadores", "baja jugador equipo"),

  guide("baja", "¿Cómo doy de baja a un jugador?", "baja jugador|baja|borrar jugador|quitar jugador|reactivar|eliminar jugador|sacar jugador", [
    "En Jugadores, abre la edición del jugador.",
    "Pulsa Dar de baja y luego Sí, dar de baja. Se conservan partidos, goles y tarjetas.",
    "Para recuperarlo, abre Dados de baja y pulsa Reactivar.",
    "Borrar es definitivo y solo se permite si no tiene partidos, tarjetas, credencial ni pagos.",
  ], "Ver jugadores", "@org/jugadores", "transferir borrar sanciones"),

  guide("curp", "¿Cómo registro la CURP de un jugador?", "curp|registro curp|curp opcional|cambiar curp|curp jugador|identidad deportiva", [
    "En Jugadores, edita la ficha y llena CURP (opcional). Si ya hay una, pulsa Cambiar CURP.",
    "Verifica que coincida con la fecha de nacimiento y pulsa Guardar cambios.",
    "En la inscripción por link, el adulto debe confirmar su cuenta, ingresar su CURP, aceptar su uso, subir foto y pulsar Enviar solicitud.",
  ], "Abrir Jugadores", "@org/jugadores", "menores datosCurp link"),

  guide("datosCurp", "¿Para qué se usa la CURP?", "seguridad curp|seguro curp|ver curp|visible curp|consulta curp|curp completa|acceso curp|crear liga curp|curp organizador|uso curp|guardan curp|publica curp|para que sirve curp|renapo|protegen curp|tratamiento curp", [
    "No necesitas CURP para crear una liga. La de los jugadores se usa con autorización para identificar duplicados.",
    "El personal autorizado solo ve una versión parcialmente oculta. La CURP completa no se guarda en la ficha ni se publica en el portal.",
    "Silkka no consulta a RENAPO.",
  ], "Leer aviso de privacidad", "/legal/privacidad", "curp privacidad menores"),

  guide("menores", "¿Puedo inscribir a menores de edad?", "tutor no firma|tutor firma|firma tutor|menor|menor anos|categoria infantil|menor edad|tutor|tutora|nino|nina|adolescente|hijo|hija|menor jugador|inscribir menor|datos menor|curp menor|consentimiento tutor|permiso tutor|chavo|chamaco", [
    "El menor no puede usar el link de autoinscripción. La organización gestiona el alta con su representante.",
    "Antes de registrarlo, explica el aviso, comprueba la representación y obtén autorización verificable de quien ejerza la patria potestad o tutela.",
    "En Jugadores, pulsa Nuevo jugador, completa sus datos, elige el equipo y toca Agregar jugador.",
    "En el portal se muestran iniciales y se omite la foto.",
  ], "Leer Menores e imagen", "/legal/menores", "imagenMenor jugador privacidad"),

  guide("imagenMenor", "¿Se puede publicar la foto de un menor?", "quitar foto menor|no salir menor|no quiere salir menor|no aparecer menor|ocultar menor|foto menor|imagen menor|foto nino|publicar menor|foto tutor", [
    "El portal oculta la foto de menores y de quienes no tienen edad acreditada.",
    "El permiso para verificar la credencial no autoriza publicar ni comercializar la foto.",
    "Para pedir el retiro, contacta a la organización o a " + EMAILS.privacy + " sin adjuntar fotos ni identificaciones.",
  ], "Leer Menores e imagen", "/legal/menores", "menores privacidad arco"),

  guide("foto", "¿Cómo subo la foto de un jugador?", "foto|subir foto|foto jugador|foto credencial|cambiar foto|agregar foto", [
    "En Credenciales, busca al jugador y abre su equipo.",
    "Pulsa Agregar foto o Cambiar foto y elige una imagen que tengas permiso de usar.",
    "Para retirarla, toca Quitar.",
  ], "Abrir Credenciales", "@org/credenciales", "imagenMenor credencial perfil"),

  guide("calendario", "¿Cómo genero el calendario de jornadas?", "rol|rol mal|borrar calendario|regenerar calendario|calendario|jornada|rol juegos|rol partido|fixture|programar partido|crear jornada|generar jornada|programar juego", [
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

  guide("reprogramar", "¿Cómo reprogramo un partido?", "cambiar dia partido|cambiar partido|misma hora cancha|partidos encimados|choque horario|reprogramar|posponer|aplazar|cambiar fecha|cambiar hora|cambiar horario|mover partido|cambiar sede|cambiar cancha|poner fecha|recorrer partido", [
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

  guide("asignar", "¿Cómo asigno árbitro a un partido?", "arbitro no llego|falta arbitro|no llego arbitro|sustituir arbitro|otro arbitro|asignar arbitro|poner arbitro|cambiar arbitro|arbitro jornada|asignar jornada|designar arbitro|arbitro", [
    "En Partidos, busca el encuentro y elige a la persona en Árbitro.",
    "Para varios partidos, abre Asignar árbitro a la jornada y elige jornada y árbitro.",
    "Revisa Solo partidos sin árbitro y confirma con Asignar a. Se omiten los cruces de horario.",
  ], "Asignar árbitro", "@org/partidos", "invitar captura calendario"),

  guide("invitar", "¿Cómo invito a un árbitro?", "acceso arbitro|entrar arbitro|invitar arbitro|alta arbitro|registrar arbitro|agregar arbitro|nuevo arbitro|invitar|invitacion arbitro|alta silbante", [
    "En Equipo de trabajo, pulsa Invitar a alguien.",
    "Escribe su correo, elige el rol Árbitro y revisa la liga.",
    "Pulsa Crear enlace de invitación y compártelo solo con la persona invitada. Debe entrar con ese correo confirmado y pulsar Aceptar invitación.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "asignar permisos captura"),

  guide("captura", "¿Cómo captura el árbitro un partido?", "capturar|capturar arbitro|anotar gol|registrar gol|meter gol|llenar acta|enviar acta|capturar partido|pitar|arbitro", [
    "En Mis partidos, abre el encuentro en Hoy o Próximos.",
    "A la hora programada, pulsa Iniciar partido y Sí, iniciar.",
    "Registra los goles y tarjetas del jugador correspondiente.",
    "Usa Terminar 1er tiempo, Iniciar 2º tiempo y Finalizar partido. Confirma cada cambio.",
    "Revisa las jugadas y pulsa Enviar acta con conexión.",
  ], "Mis partidos", "/arbitro", "inicio qr offline"),

  guide("offline", "¿Puedo capturar sin señal?", "pila|bateria|sin pila|celular apagado|conexion|internet|senal|wifi|sin senal|sin conexion|sin internet|capturar sin internet|capturar sin senal|capturar sin conexion|offline|sin datos|sin red|sin wifi|sincronizar|desconectado", [
    "Con señal, abre el partido en el dispositivo que usarás. Espera a que se descargue la plantilla.",
    "Sin conexión, las jugadas se guardan en ese dispositivo.",
    "Al recuperar señal, espera a que se envíe lo pendiente. Si hace falta, pulsa Reintentar sincronización.",
    "Con conexión, toca Enviar acta.",
  ], "Mis partidos", "/arbitro", "qr captura inicio"),

  guide("qr", "¿Cómo registro jugadores con QR?", "sirve qr|que es qr|qr|escanear|lector|asistencia|registro qr|registrar qr|punto empezar|registro manual|escanear credencial", [
    "Abre el partido asignado. Si requiere registro, espera a que se habilite A punto de empezar.",
    "Pulsa A punto de empezar, luego Escanear QR y apunta a la credencial.",
    "Compara la foto con el jugador y pulsa Confirmar registro.",
    "Para registro manual, busca por nombre o número y verifica la credencial. La organización revisará los registros manuales o con suspensión.",
  ], "Mis partidos", "/arbitro", "offline inicio credencial"),

  guide("acta", "¿Cómo apruebo un acta?", "acta|aprobar acta|aprobar resultado|validar resultado|devolver acta|devolver arbitro acta|autorizar acta", [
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

  guide("tabla", "¿Cómo se calcula la tabla y se desempata?", "primer lugar|quien va primero|va ganando|tabla|posiciones|clasificacion|desempate|puntos|criterios|empate puntos|tabla general|diferencia goles", [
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

  guide("penales", "¿Cómo registro penales en liguilla?", "empate semifinal|empate final|empate cuartos|empate eliminatoria|penal|penales|tanda|empate liguilla|penales liguilla|desempate liguilla", [
    "Si hay empate en liguilla, el árbitro captura los penales antes de enviar el acta.",
    "Si faltan, en Partidos abre Por aprobar e indica los penales de ambos equipos. No pueden empatar.",
    "Toca Guardar penales y luego Aprobar acta.",
  ], "Ver partidos", "@org/partidos", "acta liguilla captura"),

  guide("goleadores", "¿Dónde veo a los goleadores?", "goleador|goleo|ranking|tabla goleador|lider goles|campeon goleo", [
    "Abre Rankings y elige el torneo y la categoría.",
    "Consulta Goleo. Si falta un gol, revisa que el acta esté aprobada.",
  ], "Ver Rankings", "@org/rankings", "tabla acta imagenes"),

  guide("sanciones", "¿Cómo aplico o quito una sanción?", "quitar suspension|cumplir suspension|termina suspension|pelea|pelearon|pleito|rina|sancion|suspension|suspendidos|tarjeta|suspender jugador|castigar jugador|anular sancion|tarjetas disciplinarias", [
    "En Sanciones, revisa Suspendidos ahora. Las tarjetas generan sanciones según las reglas al aprobarse el acta.",
    "Para una sanción manual, busca y elige al jugador en Sancionar manualmente.",
    "Indica partidos y motivo y pulsa Suspender.",
    "Para retirarla, pulsa Anular y luego Sí, anular.",
    "Para ver el historial, marca Ver también cumplidas y anuladas.",
  ], "Abrir Sanciones", "@org/sanciones", "roja amarillas reglas"),

  guide("ifab", "¿Dónde consulto las Reglas de Juego oficiales?", "medida cancha|cancha mide|tamano cancha|mide cancha|equipamiento|zapatos|descalzo|espinilleras|ifab|consultar reglas fifa|fifa|consultar reglas oficiales|reglas juego oficiales", [
    "Consulta las Reglas de Juego de la IFAB para Fútbol 11. Para los ajustes de tu liga o torneo, abre Reglas en el panel.",
  ], "Ver reglas", "@org/reglas", "reglas cambios duracion"),

  guide("reglasPartido", "¿Dónde ve el árbitro las reglas del partido?", "reglas arbitro|reglas partido|reglas acta|reglas resumen", [
    "En Mis partidos, abre el encuentro asignado.",
    "Bajo el marcador, despliega Reglas del partido si está disponible.",
    "En el resumen interno, busca Reglas con las que se jugó.",
  ], "Mis partidos", "/arbitro", "captura reglas offline"),

  guide("reglas", "¿Dónde edito las reglas de juego?", "reglas|reglamento|editor|agregar regla|restaurar reglas|editar reglas|cambiar reglas|personalizar reglas|configurar reglas|reglas torneo|reglas liga|reglas propias|modificar reglamento", [
    "Abre Reglas y elige la liga si hay varias.",
    "En Aplican a, selecciona la liga completa o el torneo que tendrá excepciones.",
    "En Reglas propias, toca Agregar regla para escribir una indicación. Para quitar una excepción del torneo, toca Usar la de la liga.",
    "Ajusta los valores y pulsa Guardar cambios. Se aplican a partidos que empiecen después.",
  ], "Editar reglas", "@org/reglas", "cambios duracion sanciones"),

  guide("credencial", "¿Cómo activo credenciales?", "credencial|activar credencial|hacer credencial|crear gafete|sacar credencial|generar credencial|crear credencial", [
    "Revisa el saldo en Credenciales. Si el partido requiere registro, el jugador necesita una credencial vigente.",
    "Busca al jugador por nombre o número y abre su equipo.",
    "Marca a los jugadores y pulsa Activar seleccionadas. Si falta saldo, solicita la compra a quien tenga permiso de Finanzas.",
  ], "Abrir Credenciales", "@org/credenciales", "paquete imprimir vigencia"),

  guide("paquete", "¿Cuánto cuestan las credenciales?", "acabar credencial|acabaron credencial|saldo credencial|sin saldo|mas credencial|precio credencial|comprar credencial|saldo|paquete|pagar credencial", [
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

  guide("vencido", "¿Qué pasa si venció el torneo?", "vencido torneo|vence torneo|solo lectura|expiro torneo|torneo caducado|no registrar partido|licencia torneo vencida", [
    "En Torneos, busca Solo lectura y abre el torneo vencido.",
    "Se conservan resultados e historial para consulta. Ya no puedes programar partidos en ese torneo.",
    "Para una nueva edición, usa Armar torneo.",
  ], "Consultar torneos", "@org/torneos", "licencia torneo calendario"),

  guide("precio", "¿Cuánto cuesta cada categoría?", "periodo prueba|prueba gratis|demo gratis|precio|precio categoria|precio torneo|precio liga|precio licencia|precio equipo|tarifa equipo|plan gratis|precio plan|precio pro|tarifa|pago mes|pago mensual|mensualidad|gratis|mensual|cuota|dinero|cuanto pago", [
    "Silkka Pro cuesta {price} por categoría y torneo. Es un pago único. {billing}",
    "El costo se calcula por categoría, no por equipo. En Precios, escribe cuántas categorías tienes para calcular el total. Las credenciales adicionales se compran aparte.",
  ], "Calcular el precio", "/precios", "descuento licencia plan"),

  guide("descuento", "¿Hay descuentos por varias categorías?", "descuento|promocion|descuento categoria|volumen|ahorro|rebaja", [
    "En Precios, escribe la cantidad total de categorías.",
    "La primera se paga completa. Si alcanzas un descuento por volumen, se aplica a las adicionales.",
    "Revisa el ahorro y el total en MXN.",
  ], "Calcular descuentos", "/precios", "precio alta pago"),

  guide("pago", "¿Cómo pago y qué hago si queda pendiente?", "pago|pagar|pague|pendiente pago|aplicar pago|medio pago|tarjeta credito|tarjeta debito|pague licencia|pague aparece|metodo pago|forma pago|compra pendiente|compra aparece|stripe|tarjeta bancaria|pagar tarjeta|oxxo|efectivo|spei|transferencia bancaria|pago rechazado|no refleja|cobraron", [
    "El pago con Stripe está configurado para tarjeta. No se ofrece OXXO. {billing}",
    "Si aparece Aplicar mi pago, ábrelo y espera la confirmación.",
    "Si sigue pendiente, pulsa Revisar otra vez. Si ya pagaste, no vuelvas a pagar.",
    "Si no se aplica, elige Contactar a Silkka.",
  ], "Contactar a Silkka", "/contacto", "recibo reembolso licencia"),

  guide("recibo", "¿Dónde pido un recibo de pago?", "recibo|comprobante|factura|facturacion|cfdi|recibo pago|comprobante pago", [
    "Para aclarar un comprobante, elige Pagos y facturación en Contacto. {billing}",
    "Incluye la referencia de compra si la tienes. Evita enviar datos de tu tarjeta.",
  ], "Consultar sobre mi pago", "/contacto", "pago reembolso contacto"),

  guide("reembolso", "¿Cómo solicito un reembolso?", "dinero vuelta|regresar dinero|devolver dinero|recuperar dinero|quiero dinero|reembolso|devolucion|tiempo reembolso|regresan dinero|devuelven dinero|cobraron duplicado|cargo duplicado|pago duplicado|cobro duplicado|cobraron doble|cancelar compra|cancelar pago", [
    "Escribe a " + EMAILS.support + " con referencia, fecha, importe, medio de contacto y motivo.",
    "Si falta el folio, da solo lo necesario para ubicar la operación. Nunca envíes fotos de tarjetas ni códigos.",
    "Silkka revisará el caso y te informará si procede. Consulta las condiciones y excepciones en el documento.",
  ], "Pagos y cancelaciones", "/legal/pagos", "recibo pago contacto"),

  guide("plan", "¿Qué límites tiene el plan?", "plan|limite|tope|cupo|capacidad|liga adicional|segunda liga|varios liga|varios torneo|cantidad liga|cantidad equipo|cantidad categoria|cantidad jugador|cantidad torneo|maximo equipo|maximo jugador|cuantos equipo|cuantos jugador registrar|cuantos administrador|cuantas liga|cuantos torneo|cuantas categoria|incluye plan|limite plan|silkka pro", [
    "{limits}",
    "Consulta tu consumo en el panel. Si tienes otro contrato, revisa los límites de tu organización.",
  ], "Ver mi panel", "@org", "precio categoria permisos"),

  guide("permisos", "¿Cómo agrego administradores y cambio permisos?", "administrador|admin|permisos|roles|equipo trabajo|invitar administrador|agregar administrador|dar acceso|colaborador|coordinador", [
    "Como propietario, entra en Equipo de trabajo y toca Invitar administrador.",
    "Escribe el correo, elige el alcance y marca los permisos.",
    "Pulsa Crear enlace de invitación y compártelo con la persona indicada.",
    "Para ajustar el acceso, usa Editar permisos y Guardar permisos. Confirma el cambio.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "invitar plan avisos"),

  guide("portal", "¿Cómo comparto el portal público de mi liga?", "tutor ver partido|tutor seguir partido|familia ver|aficion ver|publico ver partido|portal|publica|publicar liga|compartir liga|link liga|pagina liga|directorio|liga publica", [
    "En Editar liga, marca Liga pública y pulsa Guardar cambios.",
    "Abre Portal público y toca Compartir.",
  ], "Ir al panel", "@org", "ocultar imagenes menores"),

  guide("ocultar", "¿Cómo oculto mi liga?", "nadie ver liga|no ver liga|esconder liga|ocultar|privada|privado|ocultar liga|liga privada|quitar publica|despublicar|cerrar portal", [
    "Abre Editar liga desde el panel.",
    "Desmarca Liga pública y pulsa Guardar cambios.",
  ], "Ir al panel", "@org", "portal privacidad menores"),

  guide("imagenes", "¿Cómo descargo las imágenes de jornada?", "imagen|imagen jornada|foto jornada|poster|arte jornada|compartir resultado|descargar jornada|flyer", [
    "Abre el enlace del portal de tu liga y elige torneo y categoría.",
    "En Imágenes, elige la jornada. Aparece al aprobarse el primer resultado.",
    "Pulsa Descargar o, si está disponible, Compartir.",
  ], "Ver cómo funciona", "/como-funciona", "portal acta goleadores"),

  guide("avisos", "¿Dónde leo los avisos de Silkka?", "avisos|aviso|notificacion|mensajes|comunicado|alertas", [
    "Como dueño o administrador, abre Avisos de Silkka en el panel. Ahí recibes mensajes de Silkka.",
    "Los avisos con la marca Nuevo se marcan como leídos al abrir la página.",
  ], "Leer avisos", "@org/avisos", "contacto permisos"),

  guide("plus", "¿Qué incluye Player Plus?", "player plus|player|plus|entrenamiento|precio player plus|membresia|cancelar membresia|playerplus", [
    "Player Plus muestra un plan semanal de entrenamiento y recuperación. Consulta el precio en su página.",
    "Para activarlo necesitas ser mayor de edad y vincular tu cuenta a una ficha de jugador con fecha de nacimiento.",
    "Abre Activar Player Plus, revisa el cuestionario y los términos antes de decidir.",
    "Si está activa y quieres darla de baja, toca Cancelar membresía simulada.",
  ], "Ver Player Plus", "/player-plus", "tienda menores privacidad"),

  guide("tienda", "¿Cómo cotizo uniformes en la tienda?", "tienda|uniforme|store|cotizacion|cotizar|producto|jersey|precio uniforme", [
    "En Silkka Store, consulta los productos y las condiciones de descuento.",
    "En Por cotización, toca Solicitar cotización e inicia sesión si se solicita.",
    "Con permiso para cotizar, indica la cantidad y pulsa Enviar solicitud.",
  ], "Ver tienda", "/tienda", "plus permisos contacto"),

  guide("privacidad", "¿Cómo se tratan mis datos?", "vender datos|vender informacion|compartir datos|terceros datos|rastreadores|privacidad|tratamiento|tratan datos|datos personales|aviso privacidad|proteccion datos|uso datos|guardan datos|datos jugador", [
    "Silkka no vende tus datos ni usa rastreadores publicitarios.",
    "Silkka gestiona los datos de tu cuenta, compras y soporte. La organización administra tu ficha deportiva.",
    "Consulta el aviso de Silkka y pide a la organización el suyo antes de inscribirte.",
  ], "Leer aviso de privacidad", "/legal/privacidad", "arco menores borrar"),

  guide("arco", "¿Cómo ejerzo mis derechos ARCO?", "copia datos|copia informacion|arco|derechos|rectificacion|oposicion|acceso datos|corregir datos|revocar consentimiento|plazo arco", [
    "Puedes solicitar acceso, rectificación, cancelación u oposición en " + EMAILS.privacy + ".",
    "Incluye tu nombre, medio para notificaciones, derecho y petición. Espera instrucciones para acreditar tu identidad de forma segura.",
    "El aviso prevé hasta 20 días hábiles para la decisión y, si procede, 15 más para hacerla efectiva. Cada plazo puede ampliarse una vez por otro igual con justificación.",
  ], "Consultar el aviso integral", "/legal/privacidad", "borrar privacidad contacto"),

  guide("borrar", "¿Cómo solicito borrar mis datos?", "darme baja|dar baja cuenta|borrar datos|borrar datos personales|eliminar datos|borrar cuenta|eliminar cuenta|cerrar cuenta|cancelacion datos|baja cuenta|olvido datos", [
    "Para eliminar tu cuenta, entra a Mi cuenta y elige Eliminar mi cuenta.",
    "Para otros datos, escribe a " + EMAILS.privacy + " e indica qué quieres borrar y cómo contactarte.",
    "Para la ficha deportiva, contacta también a la organización.",
    "Puede haber obligaciones de conservación que impidan el borrado inmediato.",
  ], "Eliminar mi cuenta", "/eliminar-cuenta", "arco privacidad baja"),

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

  guide("contacto", "¿Cómo contacto a Silkka?", "ubicacion|direccion silkka|ubicados|oficina|dueno|telefono contacto|whatsapp soporte|contacto|contactar|soporte|hablar persona|hablar humano|humano|atencion|asesor|correo soporte|tiempo respuesta|tardan|responden|contestan|telefono soporte|queja", [
    "Escribe a " + EMAILS.support + " o abre Contacto. Por ahora no hay atención por teléfono.",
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

  guide("recuperar", "¿Cómo recupero el acceso a mi cuenta?", "no entrar|no acceder|no poder entrar|bloqueado cuenta|recuperar cuenta|no puedo entrar cuenta|iniciar sesion|recuperar acceso|olvide acceso", [
    "Abre Recupera tu contraseña, escribe tu correo en el formulario y pulsa Enviar enlace.",
    "Si hay una cuenta con ese correo, recibirás el enlace. Silkka nunca te pide tus claves por chat.",
  ], "Recuperar contraseña", "/recuperar", "seguridad contacto correo"),

  guide("seguridad", "¿Dónde reviso la seguridad de mi cuenta?", "hackearon|hackeo|hackearon cuenta|robaron cuenta|segura|seguro cuenta|plataforma segura|seguridad|sesiones|cerrar sesion|seguridad cuenta", [
    "En Mi cuenta, abre Contraseña y seguridad. Ahí encontrarás Cambiar contraseña y Cerrar sesión en todos los dispositivos.",
    "Silkka nunca te pide claves, contraseñas ni tokens por chat.",
  ], "Contraseña y seguridad", "/cuenta/seguridad", "correo perfil contacto"),

  guide("videos", "¿Dónde veo los tutoriales?", "tutorial|video|guia paso paso|videotutorial", [
    "En Cómo funciona, abre el tutorial que te interesa.",
  ], "Ver tutoriales en video", "/como-funciona#tutoriales", "liga torneo calendario"),

  // Acceso, organización y equipo de trabajo
  guide("silkka", "¿Para qué sirve Silkka Sports?", "silkka|silkka sports|plataforma|software ligas", [
    "Silkka Sports te ayuda a organizar ligas de fútbol, desde el registro de jugadores hasta el calendario, las actas y la tabla.",
    "Una organización puede gestionar varias ligas según su plan.",
  ], "Cómo funciona", "/como-funciona", "empezar precio bot"),

  guide("bot", "¿Quién responde en este chat?", "eres|robot|bot|chat|asistente|inteligencia artificial", [
    "Soy el asistente de ayuda de Silkka. Busco en las guías y, si tienes una liga activa en el panel, consulto sus reglas.",
    "La conversación se borra al cerrar la ayuda. No escribas datos personales.",
  ], "Contactar a una persona", "/contacto", "contacto empezar privacidad"),

  guide("empezar", "¿Por dónde empiezo como organizador?", "empezar|primeros pasos|principiante|requisitos|desde cero", [
    "Crea tu cuenta y confirma tu correo.",
    "Elige Organizar una liga. Ten a mano el nombre de la organización y los datos de la liga.",
    "Revisa el precio de la licencia inicial y completa el alta. {billing}",
    "En el panel, abre Armar torneo.",
  ], "Crear cuenta", "/entrar?modo=registro", "alta liga precio"),

  guide("confirmacion", "¿Cómo reenvío la confirmación de mi cuenta?", "recibir codigo|codigo correo|no recibir codigo|reenviar correo|confirmacion correo|confirmar correo|correo pendiente|correo perdido|recibir correo", [
    "En Revisa tu correo para confirmar tu cuenta, pulsa Reenviar correo.",
    "Abre el enlace del mensaje para continuar. Si sigue sin llegar, contacta a soporte.",
  ], "Pedir ayuda", "/contacto", "cuenta recuperar correo"),

  guide("espacios", "¿Cómo cambio de organización o de rol?", "espacios|cambiar organizacion|cambiar rol|mis organizaciones|otro panel", [
    "Abre Mi cuenta y toca Mis espacios.",
    "Elige la organización y el rol con el que quieres continuar.",
  ], "Mis espacios", "/inicio?espacios=1", "permisos aceptarInvitacion cuenta"),

  guide("documentos", "¿Dónde consulto lo que acepté al registrarme?", "documentos|documentos aceptados|firma|acepte terminos|constancia consentimiento", [
    "En Mi cuenta, abre Privacidad y datos y toca Documentos que aceptaste.",
    "Revisa el título, la versión y la fecha de aceptación de cada documento.",
  ], "Documentos que aceptaste", "/cuenta/documentos", "terminos usuarios privacidad"),

  guide("codigos", "¿Cómo uso un pase de Coach Pro?", "coach pro|pase coach|canjear|regalar codigo|codigo coach", [
    "En Mi cuenta, abre Coach Pro. En Mis códigos para regalar puedes copiar un pase disponible.",
    "Para usar uno, abre Tengo un código, ingrésalo en el formulario, revisa tu correo y toca Canjear código.",
    "El canje reserva el pase. Recibirás un aviso cuando esté listo.",
  ], "Ir a Mi cuenta", "/cuenta", "espacios contacto plus"),

  guide("aceptarInvitacion", "¿Cómo entro con una invitación que recibí?", "aceptar invitacion|recibi invitacion|me invitaron|abrir invitacion|pegar invitacion|invitacion vencida", [
    "Abre el enlace recibido o pégalo en Enlace de invitación y toca Abrir invitación.",
    "Entra con la cuenta confirmada que recibió la invitación y pulsa Aceptar invitación.",
    "Si ya no está disponible, pide otra a la organización.",
  ], "Abrir invitación", "/invitacion", "confirmacion espacios contacto"),

  guide("revocar", "¿Cómo retiro un acceso o cancelo una invitación?", "revocar|cancelar invitacion|invitacion pendiente|quitar miembro|quitar administrador|retirar acceso|baja arbitro|quitar arbitro", [
    "En Equipo de trabajo, busca la invitación pendiente y pulsa Revocar.",
    "Si ya se aceptó, usa Quitar miembro o Quitar administrador cuando esté disponible.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "permisos invitar aceptarInvitacion"),

  guide("miembros", "¿Cómo doy acceso a un entrenador o coordinador?", "entrenador|coordinador liga|invitar entrenador|agregar coordinador|invitar miembro", [
    "En Equipo de trabajo, pulsa Invitar a alguien. Escribe el correo y elige el rol.",
    "Para un entrenador selecciona el equipo. Para un coordinador revisa el alcance de la liga.",
    "Pulsa Crear enlace de invitación y comparte el enlace de un solo uso con la persona indicada.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "aceptarInvitacion permisos revocar"),

  guide("vincular", "¿Cómo vinculo una cuenta a un jugador?", "vincular jugador|reclamar perfil|invitar jugador|perfil jugador|vincular cuenta", [
    "En Equipo de trabajo, pulsa Invitar a alguien. Escribe el correo y elige el rol de jugador.",
    "Selecciona Equipo y Perfil de jugador. Solo se pueden reclamar perfiles de adultos con edad confirmada.",
    "Toca Crear enlace de invitación y compártelo con la persona indicada.",
  ], "Equipo de trabajo", "@org/equipo-de-trabajo", "aceptarInvitacion miCredencial menores"),

  // Liga, torneos y equipos
  guide("logoLiga", "¿Cómo agrego la imagen de la liga?", "logo liga|foto liga|imagen liga|escudo liga|redes sociales|ciudad liga", [
    "Durante el alta, junto al nombre de la liga, pulsa Subir imagen o Cambiar imagen y selecciona un JPG, PNG o WebP.",
    "En el paso de los días de juego puedes agregar las redes sociales.",
    "Si ya completaste el alta, Editar liga no muestra estos campos. Solicita el cambio en Contacto.",
  ], "Contactar a Silkka", "/contacto", "escudo dias editarLiga"),

  guide("archivo", "¿Cómo archivo una liga o torneo?", "archivar liga|archivar torneo|borrar torneo|eliminar liga|borrar categoria|estado archivado", [
    "Para archivar una liga, entra en Editar liga y abre Datos y reglas de la liga.",
    "Para un torneo editable, entra en Configuración del torneo y abre Datos del torneo.",
    "Elige Archivado en Estado y pulsa Guardar cambios. El panel no ofrece borrado definitivo de ligas, torneos o categorías.",
  ], "Abrir el panel", "@org", "terminar ocultar contacto"),

  guide("portada", "¿Puedo cambiar las fechas o la portada de un torneo?", "imagen torneo|portada torneo|logo torneo|cambiar fechas torneo|ampliar torneo|extender torneo", [
    "En Armar torneo, revisa las fechas antes de continuar. Quedan fijas cuando se crea el torneo.",
    "En el paso de la portada, pulsa Elegir imagen o Cambiar imagen. Para seguir sin portada, pulsa Omitir.",
    "Si falla la carga después de crear el torneo, pulsa Reintentar imagen.",
  ], "Armar torneo", "@org/torneos/nuevo", "torneo formato vencido"),

  guide("dias", "¿Dónde elijo los días de juego?", "dias juego|fin semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo", [
    "Al dar de alta la liga, marca los días en Días de juego. Para domingo, marca Dom.",
    "Para programar partidos, entra en Editar liga y abre Sedes de la organización.",
    "Elige la sede, pulsa Agregar horario, selecciona Día de la semana y las horas. Guarda los cambios.",
  ], "Abrir el panel", "@org", "sedes calendario fechas"),

  guide("zona", "¿Dónde ajusto la zona horaria?", "zona horaria|huso horario|desfase horario|horario organizacion", [
    "Abre Editar liga y entra en Sedes de la organización.",
    "Elige Zona horaria de la organización y pulsa Guardar zona horaria.",
  ], "Abrir el panel", "@org", "sedes reprogramar dias"),

  guide("temporada", "¿Cómo creo o archivo una temporada?", "temporada|nueva temporada|archivar temporada", [
    "En Editar liga, abre Temporadas y elige Nueva temporada o una existente.",
    "Revisa el nombre, las fechas y el Estado. Para archivarla elige Archivado.",
    "Pulsa Guardar cambios.",
  ], "Abrir el panel", "@org", "torneo terminar editarLiga"),

  guide("editarTorneo", "¿Dónde edito el nombre del torneo?", "cambiar nombre torneo|nombre torneo|renombrar torneo|editar torneo", [
    "Abre el torneo y entra en Configuración del torneo.",
    "En Datos del torneo, edita Nombre de la competición y pulsa Guardar cambios. Si aparece Solo lectura, ya no se puede editar.",
  ], "Ver torneos", "@org/torneos", "formato portada terminar"),

  guide("formato", "¿Cómo elijo el formato del torneo?", "formato|grupos|ida vuelta|todos contra todos|eliminatoria directa|numero grupos", [
    "Abre Configuración del torneo y entra en Datos del torneo.",
    "En Formato elige Todos contra todos, Ida y vuelta, Grupos o Eliminatoria.",
    "Si usas Grupos, indica el número. Revisa cuántos equipos clasifican y pulsa Guardar cambios.",
  ], "Ver torneos", "@org/torneos", "calendario liguilla fechas"),

  guide("fechas", "¿Cómo bloqueo fechas del calendario?", "bloquear fecha|fecha bloqueada|feriado|festivo|dias entre jornadas|hora fija|fechas sin partidos", [
    "Abre Configuración del torneo y entra en Datos del torneo.",
    "En Fechas sin partidos, pulsa Agregar fecha bloqueada y elige el día.",
    "Revisa Días entre jornadas y Horas de inicio fijas. Pulsa Guardar cambios antes de generar el calendario.",
  ], "Ver torneos", "@org/torneos", "calendario dias reprogramar"),

  guide("puntos", "¿Dónde defino cuánto vale ganar o empatar?", "editar puntos|puntuacion|puntos victoria|puntos derrota|valor empate|puntos ganar|valor victoria", [
    "En Editar liga, abre Datos y reglas de la liga.",
    "En Puntos por resultado, ajusta Victoria, Empate y Derrota.",
    "Pulsa Guardar cambios.",
  ], "Abrir el panel", "@org", "tabla reglas liguilla"),

  guide("terminar", "¿Cómo cierro un torneo antes de la fecha final?", "terminar torneo|cerrar campeonato|fin anticipado|finalizar torneo", [
    "En Torneos, pulsa Abrir torneo. Resuelve los partidos en juego y las actas pendientes de todas las categorías.",
    "Toca Terminar torneo. Los partidos sin jugar se cancelan y se cierran inscripciones y licencias. La tabla y los resultados se conservan.",
    "Si estás de acuerdo, pulsa Sí, terminar torneo.",
  ], "Ver torneos", "@org/torneos", "vencido licencia acta"),

  guide("carta", "¿Qué hago si Silkka deshabilitó mi torneo o categoría?", "carta|deshabilitado|deshabilitacion torneo|categoria bloqueada", [
    "Abre el torneo y busca el aviso de deshabilitación. Pulsa Ver carta para leer el aviso completo.",
    "Puedes elegir Imprimir o guardar PDF. Para aclaraciones, contacta a Silkka.",
  ], "Ver torneos", "@org/torneos", "contacto licencia vencido"),

  guide("extra", "¿Cómo compro un torneo adicional?", "torneo extra|comprar torneo|torneo adicional|sin cupo torneo", [
    "En el panel, revisa Torneos de tu plan. Si llegaste al límite puedes terminar un torneo o, si aparece, pulsar Comprar torneo extra.",
    "Revisa el importe antes de pulsar Confirmar compra. {billing}",
    "El extra se usa en el próximo torneo que crees.",
  ], "Ver mi panel", "@org", "plan terminar pago"),

  guide("nombreEquipo", "¿Cómo renombro un equipo?", "cambiar nombre equipo|nombre equipo|renombrar equipo|editar equipo", [
    "En Equipos, busca el club en Lista de equipos y toca Editar equipo.",
    "Corrige el nombre y pulsa Guardar nombre.",
  ], "Abrir Equipos", "@org/equipos", "escudo bajaEquipo equipo"),

  guide("escudo", "¿Cómo subo o quito el escudo de un club?", "escudo|logo equipo|emblema|escudo equipo|cambiar escudo", [
    "En el panel, entra en Editar liga y abre Equipos. Selecciona Equipo a editar.",
    "Pulsa Subir escudo o Cambiar escudo y elige un PNG, JPG o WebP de hasta 8 MB.",
    "Para retirarlo, pulsa Quitar escudo.",
  ], "Ir al panel", "@org", "nombreEquipo bajaEquipo terminos"),

  guide("bajaEquipo", "¿Cómo retiro o reactivo un equipo?", "baja equipo|retirar equipo|eliminar equipo|reactivar equipo|equipo retirado", [
    "En Editar liga, abre Equipos y selecciona Equipo a editar.",
    "Marca Dar de baja al equipo y pulsa Guardar cambios.",
    "Para reactivarlo, selecciona el equipo con la marca (baja), desmarca la casilla y guarda.",
  ], "Ir al panel", "@org", "nombreEquipo baja transferir"),

  guide("variasLigas", "¿Puede una persona jugar en varios equipos a la vez?", "credencial otra liga|usar credencial liga|jugar varias ligas|jugar varios equipos|jugar cantidad liga|jugar cantidad equipo|jugador cantidad equipo|jugador cantidad liga|jugador varios equipos|varias ligas jugador|jugar equipos|misma persona|inscribir jugador otra liga|jugador otra categoria|jugador otra liga|dos torneos jugador|simultaneo", [
    "Solo puede tener un equipo activo por liga. Puede jugar en otra liga al mismo tiempo. Para cambiar de equipo en la misma liga, usa Transferir.",
    "En Jugadores, abre su ficha y despliega Inscribir en otra liga.",
    "Elige el equipo, revisa el número y pulsa Inscribir. Cada inscripción ocupa un lugar del plan y tiene su propia foto y credencial.",
  ], "Ver jugadores", "@org/jugadores", "transferir historial plan"),

  guide("ficha", "¿Cómo corrijo los datos de un jugador?", "editar jugador|numero jugador|dorsal|apodo|posicion jugador|nacimiento|nombre jugador", [
    "En Jugadores, abre la plantilla y edita al jugador.",
    "Revisa nombre, apellidos, apodo, número, posición y fecha de nacimiento. Pulsa Guardar cambios.",
  ], "Ver jugadores", "@org/jugadores", "curp transferir foto"),

  guide("historial", "¿Dónde veo las estadísticas de un jugador por torneo?", "ver gol|jugador ver estadisticas|historial jugador|historial torneo|estadisticas jugador|goles por torneo|cuantos goles|mi historial", [
    "En Jugadores, abre la ficha y despliega Historial por torneo para ver partidos, goles y tarjetas.",
    "Como jugador, abre Mi credencial con conexión y consulta Mi historial.",
    "En el portal, toca un nombre en Goleadores para ver sus goles en torneos públicos.",
  ], "Ver jugadores", "@org/jugadores", "miCredencial goleadores variasLigas"),

  guide("inscribirme", "¿Cómo envío o cancelo mi solicitud por enlace?", "enviar solicitud|cancelar solicitud|estado solicitud|link vencido|inscribirme enlace", [
    "Abre el enlace completo de tu equipo y entra con tu cuenta confirmada. Si venció, pide otro a tu equipo.",
    "Si eres mayor de edad, completa la ficha, autoriza el uso de tu CURP, agrega la foto y pulsa Enviar solicitud.",
    "Vuelve al enlace para consultar el estado. Mientras esté pendiente puedes pulsar Cancelar solicitud.",
  ], "Entrar", "/entrar", "link menores solicitud"),

  guide("edad", "¿Qué edades se admiten para participar?", "mayor anos|mayor edad jugar|veteranos|adulto mayor|edad minima|edad maxima|limite edad|restriccion edad|mayoria edad|desde cuantos anos", [
    "Consulta con la organización qué edades admite tu categoría.",
    "Para contratar o inscribirte por enlace debes ser mayor de edad. Si eres menor de 18 años, tu madre, padre o tutor gestiona el alta con la organización.",
  ], "Menores e imagen", "/legal/menores", "menores imagenMenor plus"),

  // Partido, árbitro y portal
  guide("deshacerLiguilla", "¿Se pueden corregir los cruces de liguilla?", "deshacer liguilla|cancelar liguilla|rearmar liguilla|cambiar cruces", [
    "Abre el torneo, elige la categoría y busca Liguilla.",
    "Si todos sus partidos siguen programados y tienes permiso, puedes pulsar Deshacer liguilla.",
    "Revisa el orden antes de armarla de nuevo.",
  ], "Ver torneos", "@org/torneos", "liguilla penales tabla"),

  guide("agregado", "¿Cómo pongo tiempo de compensación?", "tiempo agregado|compensacion|descuento reloj|minutos extra|tiempo anadido", [
    "En la captura del partido, cuando aparezca la pregunta sobre tiempo agregado, elige los minutos o Sin agregado.",
    "Puedes tocar el tiempo agregado en el reloj para cambiarlo. Al terminar el tiempo, el árbitro decide cuándo cerrar la mitad.",
  ], "Mis partidos", "/arbitro", "captura duracion descanso"),

  guide("resumen", "¿Cómo consulto el resumen de un partido?", "resumen partido|ver acta|acta pdf|descargar acta|imprimir acta|reporte partido", [
    "En Partidos, busca el encuentro y pulsa Ver resumen si está disponible.",
    "Como árbitro, abre Mis partidos y busca el encuentro terminado. En el portal, entra en Resultados y toca Ver resumen.",
    "La vista del resumen no ofrece un botón para descargar el acta en PDF.",
  ], "Ver partidos", "@org/partidos", "acta directorio agenda"),

  guide("agenda", "¿Dónde veo qué partidos me toca arbitrar?", "partidos asignados|agenda|arbitrar|proximos partidos|partidos hoy|rol arbitro", [
    "Abre Mis partidos. Revisa Hoy y Próximos. Si aparecen filtros, elige torneo, categoría o fecha.",
    "Toca un encuentro para capturarlo. En Partidos terminados puedes abrir su resumen.",
    "Si falta un encuentro, pide al organizador que revise la asignación.",
  ], "Mis partidos", "/arbitro", "captura asignar espacios"),

  guide("correccion", "¿Qué hago si el resultado es incorrecto?", "editar marcador|editar acta|cambiar resultado|corregir acta|corregir marcador|corregir resultado|error marcador|anular resultado|acta aprobada|resultado aprobado|marcador mal", [
    "Antes de enviar el acta, el árbitro puede quitar las jugadas incorrectas.",
    "Si está por aprobar, en Partidos abre Más opciones y pulsa Devolver al árbitro. Confirma con Devolver acta.",
    "Si ya se aprobó, no hay edición directa. Anular resultado cancela el partido y retira el resultado de la tabla y las sanciones automáticas.",
    "Solo si buscas anularlo, indica el motivo y confirma con Anular resultado.",
  ], "Abrir Partidos", "@org/partidos", "quitarGol acta contacto"),

  guide("quitarGol", "¿Cómo deshago una jugada mal capturada?", "quitar gol|deshacer|corregir gol|quitar jugada|quitar tarjeta|gol error|gol duplicado", [
    "Antes de enviar el acta, toca Deshacer en el aviso de la jugada.",
    "También puedes ir a Jugadas del partido, pulsar Quitar junto al gol o tarjeta y confirmar con Sí, quitar.",
    "Revisa el marcador antes de enviar.",
  ], "Mis partidos", "/arbitro", "correccion captura acta"),

  guide("azul", "¿Se puede registrar una tarjeta azul?", "azul|tarjeta azul", [
    "Silkka permite registrar amarillas y rojas. La azul no aparece entre las tarjetas disponibles.",
    "Si tu liga usa una expulsión temporal, revisa en Reglas cuánto dura la que se aplica por amarilla.",
  ], "Ver reglas", "@org/reglas", "temporal roja amarillas"),

  guide("lector", "¿Qué hago si falla el escáner de la credencial?", "camara|falla escaner|leer qr|qr invalido|linterna|permiso camara|qr foto", [
    "Permite el acceso a la cámara en el sitio. Cierra el escáner y vuelve a tocar Escanear QR.",
    "Prueba Leer QR desde una foto con buena luz.",
    "También puedes usar Registro manual. Busca por nombre o número, verifica la credencial vigente y pulsa Confirmar registro.",
  ], "Mis partidos", "/arbitro", "qr revisionQr reemitir"),

  guide("revisionQr", "¿Cómo apruebo o rechazo registros de asistencia?", "registros revisar|revisar registro|registro suspendido|registro sin qr|rechazar registro|aprobar registro|conflicto suspension", [
    "En el panel, abre Registros por revisar y comprueba el jugador, el partido y el motivo.",
    "Añade una nota si hace falta y pulsa Aprobar o Rechazar.",
    "Si rechazas, revisa el acta. Las jugadas del jugador siguen registradas.",
  ], "Registros por revisar", "@org/registros-por-revisar", "qr sanciones correccion"),

  guide("miCredencial", "¿Cómo muestro mi QR al árbitro?", "mi credencial digital|mostrar credencial|mostrar qr|sacar qr|credencial celular|credencial sin conexion", [
    "Como jugador, abre Mi credencial con conexión antes de ir al partido.",
    "Si tienes varias, elige la del equipo y sube el brillo para que se lea el QR.",
    "Si no aparece una credencial vigente, consulta a tu organización.",
  ], "Mi credencial", "/mi-credencial", "historial vigencia vincular"),

  guide("reemitir", "¿Cómo reemplazo el QR de un jugador?", "perdida credencial|credencial no sirve|no sirve credencial|credencial danada|credencial rota|reemitir|reemision|sustituir qr|nuevo qr|cambiar qr|credencial perdida|robo credencial", [
    "En Credenciales, busca al jugador con credencial vigente.",
    "Toca Reemitir QR y luego Confirmar reemisión.",
  ], "Ver credenciales", "@org/credenciales", "imprimir miCredencial lector"),

  guide("directorio", "¿Dónde busco una liga pública y sus partidos?", "buscar liga|encontrar liga|descubre ligas|resultados publicos|resumen publico|calendario publico", [
    "Abre el enlace del portal que te comparte tu liga y elige torneo y categoría.",
    "Consulta Calendario para ver próximos encuentros o Resultados para abrir Ver resumen.",
    "Despliega Reglas para consultar el reglamento del torneo. También puedes ver Tabla, Rankings, Equipos y Goleadores.",
  ], "Ver cómo funciona", "/como-funciona", "portal imagenes historial"),

  guide("estadisticas", "¿Dónde consulto la mejor defensa y las asistencias?", "mejor ataque|mejor defensa|mejor ofensiva|mas asistencias|estadisticas equipo", [
    "Abre Rankings y elige torneo y categoría. Los rankings aparecen al aprobarse el primer partido.",
    "Consulta Mejor ofensiva, Mejor defensa y, si hay datos, Más asistencias.",
  ], "Ver Rankings", "@org/rankings", "goleadores tabla directorio"),

  // Pagos de la organización y compras en Silkka
  guide("cobros", "¿Cómo manejo las cuotas de los equipos?", "cobrar equipo|cobrar inscripcion|cuota equipo|cuota inscripcion|cobrar jugador|dinero liga|cobranza|cobrar arbitraje", [
    "Tu organización cobra las inscripciones y cuotas por fuera y se encarga de comprobantes, premios y devoluciones. Silkka no custodia el dinero de la liga.",
    "Finanzas de la organización muestra un resumen de pagos externos. El link de inscripción solo recibe solicitudes.",
  ], "Términos para organizadores", "/legal/terminos", "finanzas link precio"),

  guide("finanzas", "¿Dónde consulto el balance de mi organización?", "finanzas|ingresos|gastos liga|ingresos liga|adeudo equipo|adeudos|gastos|balance|por cobrar|deudas|egresos", [
    "Como propietario o administrador con acceso a las finanzas de la organización, abre el panel.",
    "En Finanzas de la organización revisa Ingresos cobrados, Por cobrar (adeudos) y Gastos pagados.",
    "El balance resta los gastos pagados de los ingresos cobrados.",
  ], "Ver el panel", "@org", "cobros permisos recibo"),

  guide("cancelacion", "¿La licencia de mi liga se renueva automáticamente?", "cancelar plan|cancelar licencia|suscripcion|renovacion automatica|cobro recurrente|baja plan", [
    "Cada categoría de torneo se paga una sola vez. No hay una suscripción de liga que cancelar.",
    "Si quieres solicitar una devolución, revisa Pagos, reembolsos y cancelaciones.",
  ], "Consultar condiciones de pago", "/legal/pagos", "reembolso licencia plus"),

  guide("anuncios", "¿Puedo enviar avisos a los equipos desde el panel?", "anuncio|comunicado equipos|enviar aviso|publicar aviso|mensaje equipos|aviso portal", [
    "El portal puede mostrar anuncios de la liga. El panel no incluye un editor para publicarlos o enviar mensajes a los equipos.",
    "Avisos de Silkka es la bandeja donde recibes mensajes de la plataforma.",
  ], "Consultar con Silkka", "/contacto", "avisos portal contacto"),

  guide("patrocinio", "¿Puedo anunciar patrocinadores en el portal?", "patrocinadores|patrocinio|publicidad|sponsor|anunciantes", [
    "El portal puede mostrar Patrocinadores. El panel no ofrece una opción para agregarlos.",
    "En Contacto, elige Alianzas y patrocinios y envía tu consulta.",
  ], "Abrir Contacto", "/contacto", "portal imagenes contacto"),

  guide("app", "¿Hay aplicación para el celular?", "aplicacion|app celular|celular|iphone|android|ios|instalar|descargar aplicacion|tablet|computadora", [
    "Sí. Silkka se instala desde el navegador, gratis y sin tienda de apps. Queda con su icono en Android, iPhone y computadora.",
    "En Android, abre el menú de Chrome y elige Agregar a la pantalla principal o Instalar app.",
    "En iPhone, abre Silkka en Safari, toca Compartir y elige Agregar a inicio.",
    "La primera vez, entra con tu correo y contraseña desde el icono.",
  ], "Instalar app", "/instalar", "empezar offline cuenta"),

  guide("exportar", "¿Puedo descargar la tabla o los resultados?", "exportar|exportar tabla|exportar excel|tabla excel|descargar tabla|descargar excel|excel resultados|exportar resultado", [
    "No hay descarga de la tabla en Excel. Puedes compartir el portal público, que se actualiza al aprobar cada acta.",
    "En el portal, abre Imágenes para descargar los resultados de la jornada.",
  ], "Ver cómo funciona", "/como-funciona", "imagenes portal tabla"),

  guide("lesiones", "¿Quién responde si alguien se lesiona?", "lesion|lesiona|lesionado|lesionar|accidente|golpe|medico|seguro medico|seguro jugador|ambulancia", [
    "Silkka no organiza los partidos ni ofrece seguro médico. Las lesiones corresponden a quien las cause o deba atenderlas.",
    "Acuerda con tu liga la atención en cancha y si contratará un seguro. No escribas información médica en las notas del partido.",
  ], "Términos para organizadores", "/legal/terminos", "reglas edad contacto"),

  guide("identidad", "¿Cómo evito que juegue alguien no registrado?", "cachirul|cachirules|suplantacion|suplantar|presto credencial|prestar credencial|credencial prestada|jugador falso|jugador no registrado|verificar identidad", [
    "Pide credencial para jugar. En el registro, el árbitro escanea el QR y compara la foto con la persona.",
    "Registra la CURP con autorización para detectar fichas duplicadas.",
    "Si alguien jugó con la credencial de otra persona, revisa Registros por revisar y aplica las reglas de tu liga.",
  ], "Registros por revisar", "@org/registros-por-revisar", "qr curp sanciones"),

  guide("impar", "¿Qué pasa si hay un número impar de equipos?", "impar|numero impar|equipos impares|descansar equipo|descanso equipo|jornada descanso|descanso calendario", [
    "El calendario reparte los descansos. En una vuelta de todos contra todos, cada equipo descansa una jornada.",
  ], "Ver torneos", "@org/torneos", "calendario formato equipo"),

  guide("sancionEquipo", "¿Puedo sancionar o quitar puntos a un equipo?", "quitarle puntos equipo|sancionar equipo|quitar puntos equipo|castigar equipo|multa equipo|restar puntos|quitar puntos", [
    "Las sanciones de Silkka son por jugador. No hay una opción para restar puntos a un equipo.",
    "Si un equipo no se presenta, resuelve el partido según las reglas de tu liga.",
  ], "Abrir Sanciones", "@org/sanciones", "sanciones default bajaEquipo"),

  guide("retencion", "¿Cuánto tiempo se guardan mis datos?", "tiempo guardan|tiempo conservan|conservacion datos|retencion|guardan tiempo|tiempo datos", [
    "Se conservan mientras dure la relación y el tiempo necesario para cada fin. Después se eliminan o se bloquean si la ley obliga a guardarlos.",
    "Los plazos específicos están en Conservación y protección, dentro del aviso de privacidad.",
  ], "Leer aviso de privacidad", "/legal/privacidad", "borrar arco privacidad"),

  guide("fotoPublicidad", "¿Puedo usar fotos de jugadores en publicidad?", "foto publicidad|foto promocion|foto redes|publicar foto|publicar foto partido|foto partido|uso imagen", [
    "Necesitas permiso de cada persona para ese uso. El permiso para la credencial no incluye publicidad.",
    "Con menores, la autorización la da quien ejerce la patria potestad o tutela.",
  ], "Leer Menores e imagen", "/legal/menores", "imagenMenor foto imagenes"),
];
