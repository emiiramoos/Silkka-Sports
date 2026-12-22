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

  guide("alta", "¿Cómo doy de alta mi organización?", "organizacion|alta organizacion|contratar|primera licencia|empezar silkka|alta liga", [
    "Confirma tu correo y escribe el nombre de la organización que contrata Silkka.",
    "Revisa el importe y paga la licencia inicial. {billing}",
    "Completa los datos del creador y el nombre de la liga.",
    "Elige modalidad, rama y días de juego.",
    "Indica las categorías, toca Revisar y confirma la compra o pulsa Terminar alta.",
  ], "Completar el alta", "/onboarding", "liga precio descuento"),

  guide("liga", "¿Cómo creo mi primera liga?", "liga|crear liga|primera liga|organizar liga|montar liga|abrir liga|configurar liga", [
    "Durante el alta, activa la primera licencia y completa los datos de tu liga.",
    "En Armar torneo, si aparece, elige Configurar primera liga con equipos y calendario.",
    "Revisa modalidad, rama, reglas y visibilidad. Define la temporada y la competición.",
    "Agrega sedes, horarios y equipos. Revisa el calendario.",
    "Confirma la licencia cuando se solicite y pulsa Publicar liga o Crear liga privada.",
  ], "Configurar mi primera liga", "@org/armar-liga", "alta torneo reglas"),

  guide("torneo", "¿Cómo armo un torneo?", "torneo|crear torneo|nuevo torneo|organizar torneo|duracion torneo|dura torneo|meses torneo|fechas torneo", [
    "En Armar torneo, escribe el nombre y las fechas de inicio y fin. {term}",
    "Si excedes el plazo, se guardan las fechas y Silkka revisa la duración.",
    "Pulsa Continuar. Elige una imagen o toca Omitir.",
    "Elige liga y temporada. Revisa las fechas, que quedarán fijas, y toca Crear torneo.",
    "Crea y activa las categorías para inscribir equipos.",
  ], "Armar torneo", "@org/torneos/nuevo", "categoria calendario precio"),

  guide("categoria", "¿Cómo agrego una categoría?", "categoria|crear categoria|nueva categoria|division|agregar categoria", [
    "En Torneos, pulsa Abrir torneo y busca Categorías.",
    "Toca Nueva categoría, escribe el nombre y pulsa Crear categoría.",
    "Si tienes una licencia sin asignar, se aplicará al crearla. Si queda pendiente, actívala antes de inscribir equipos.",
  ], "Ver torneos", "@org/torneos", "licencia equipo descuento"),

  guide("equipo", "¿Cómo registro un equipo?", "equipo|crear equipo|nuevo equipo|agregar equipo|inscribir equipo|alta equipo|registrar equipo", [
    "Abre Equipos y toca Nuevo equipo.",
    "Elige liga, competición y categoría con licencia vigente.",
    "Completa los datos y pulsa Crear equipo.",
    "Si ya existe en la liga, selecciónalo en la categoría del torneo y pulsa Inscribir equipos.",
  ], "Abrir Equipos", "@org/equipos", "categoria link jugador"),

  guide("link", "¿Cómo comparto el link de inscripción?", "link|enlace|inscripcion|link inscripcion|inscripcion linea|autoinscripcion|inscriban solos|whatsapp", [
    "En Equipos, abre Inscripción en línea y elige el equipo.",
    "Pulsa Crear link. Esto desactiva el anterior y conserva las solicitudes.",
    "Toca Copiar o Compartir por WhatsApp. El link completo se muestra una sola vez.",
    "Solo los mayores de edad pueden inscribirse por su cuenta.",
  ], "Abrir Equipos", "@org/equipos", "solicitud curp menores"),

  guide("solicitud", "¿Cómo apruebo una inscripción?", "solicitud|aprobar inscripcion|aceptar jugador|rechazar inscripcion|aprobar jugador", [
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

  guide("importar", "¿Cómo importo jugadores desde Excel o CSV?", "excel|csv|xlsx|importar|importar jugador|subir lista|carga masiva|jugador masivo|muchos jugador|descargar plantilla", [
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

  guide("curp", "¿Cómo registro la CURP de un jugador?", "curp|registro curp|curp jugador|identidad deportiva", [
    "En Jugadores, edita la ficha y llena CURP (opcional).",
    "Verifica que coincida con la fecha de nacimiento y pulsa Guardar cambios.",
    "En la inscripción por link, el adulto debe ingresar su CURP, aceptar su uso, subir foto y pulsar Enviar solicitud.",
  ], "Abrir Jugadores", "@org/jugadores", "menores privacidad link"),

  guide("menores", "¿Puedo inscribir a menores de edad?", "menor|menor edad|tutor|tutora|nino|nina|adolescente|hijo|hija|menor jugador|inscribir menor|datos menor|consentimiento tutor|chavo|chamaco", [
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

  guide("calendario", "¿Cómo genero el calendario de jornadas?", "calendario|jornada|rol juegos|rol partido|fixture|programar partido|armar rol|crear jornada|generar jornada", [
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

  guide("reprogramar", "¿Cómo reprogramo un partido?", "reprogramar|posponer|aplazar|cambiar fecha|cambiar hora|mover partido|cambiar sede|cambiar cancha|poner fecha|recorrer partido", [
    "En Partidos, busca el equipo y pulsa Reprogramar o Poner fecha.",
    "Indica fecha y hora de la liga, sede y cancha. Escribe el motivo si se solicita.",
    "Pulsa Guardar nueva fecha o Guardar fecha.",
  ], "Abrir Partidos", "@org/partidos", "suspender asignar sedes"),

  guide("suspender", "¿Cómo suspendo un partido?", "suspender partido|suspender juego|cancelar partido|lluvia|suspender|partido suspendido", [
    "En Partidos, busca el encuentro programado o en juego y toca Suspender.",
    "Escribe el motivo y pulsa Suspender partido.",
    "Si necesitas cancelar uno programado, elige Cancelar, indica el motivo y pulsa Cancelar partido.",
  ], "Abrir Partidos", "@org/partidos", "reprogramar default partidos"),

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

  guide("offline", "¿Puedo capturar sin señal?", "sin senal|sin conexion|sin internet|offline|sin datos|no internet|sin red|sin wifi|sincronizar|desconectado", [
    "Con señal, abre el partido en el dispositivo que usarás para descargar la plantilla.",
    "Sin conexión, las jugadas se guardan en ese dispositivo.",
    "Al recuperar señal, espera a que se envíe lo pendiente. Si hace falta, pulsa Reintentar sincronización.",
    "Con conexión, toca Enviar acta.",
  ], "Mis partidos", "/arbitro", "qr captura inicio"),

  guide("qr", "¿Cómo registro jugadores con QR?", "qr|escanear|lector|asistencia|registro qr|registrar qr|punto empezar|registro manual|escanear credencial", [
    "Abre el partido asignado. Si requiere registro, espera a que se habilite A punto de empezar.",
    "Pulsa A punto de empezar y escanea el QR de la credencial.",
    "Compara la foto con el jugador y pulsa Confirmar registro.",
    "Para registro manual, busca por nombre o número y verifica la credencial.",
  ], "Mis partidos", "/arbitro", "offline inicio credencial"),

  guide("acta", "¿Cómo apruebo un acta?", "acta|aprobar acta|aprobar resultado|validar resultado|devolver acta|por aprobar|autorizar acta", [
    "En Partidos, entra en Por aprobar y toca Ver resumen.",
    "Comprueba el marcador y regresa a Partidos para pulsar Aprobar acta.",
    "Para pedir una corrección, abre Más opciones, elige Devolver al árbitro y confirma con Devolver acta.",
  ], "Revisar partidos", "@org/partidos", "penales captura sanciones"),

  guide("inicio", "¿Por qué no puedo iniciar el partido?", "iniciar partido|iniciar juego|arrancar partido|empezar partido|iniciar reloj|boton iniciar|no inicia|no arranca|hora programada", [
    "Verifica que el partido esté asignado y tenga fecha y hora. Si faltan, pide al organizador que lo programe.",
    "Iniciar partido se habilita desde la hora programada. Antes puedes registrar jugadores cuando se active A punto de empezar.",
    "A la hora indicada, toca Iniciar partido y Sí, iniciar.",
  ], "Mis partidos", "/arbitro", "qr reprogramar captura"),

  guide("partidos", "¿Dónde reviso los resultados?", "resultado|marcador|partido terminado|historial partido", [
    "En Partidos, busca el equipo y elige Terminados.",
    "Pulsa Ver resumen para consultar el detalle.",
  ], "Abrir Partidos", "@org/partidos", "acta tabla goleadores"),
