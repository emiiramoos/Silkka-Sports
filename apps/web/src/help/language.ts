import { normalizeText } from "@silkka/shared";

const groups = [
  "crear creo crea crearme armo armar arman hacer hago hacemos montar organizar organizo configuro configurar poner pongo abrir",
  "agregar agrego agregan anadir anado meter meto dar subir subo alta cargar",
  "inscribir inscribo inscriben registrar registro registrarles doy anotar anoto apunto",
  "torneo torneos campeonato campeonatos copa competicion competencia certamen",
  "liga ligas", "categoria categorias division divisiones", "jugador jugadores jugadora jugadoras futbolista futbolistas",
  "equipo equipos club clubes cuadro", "arbitro arbitros arbitra silbante silbantes referi ref",
  "precio precios vale salen sale cuesta cuestan costaria costo costos cobran cobras lana varo feria",
  "licencia licencias", "credencial credenciales carnet carnets gafete", "pago pagos pagar",
  "descuento descuentos", "plan planes", "limite limites topes", "administrador administradores admins admin",
  "partido partidos encuentros encuentro juegos juego", "calendario calendarios", "jornada jornadas fechas",
  "link links enlace enlaces", "foto fotos fotografia fotografias", "imagen imagenes", "video videos tutoriales tutorial",
  "menor menores nino ninos chavito chavitos nina ninas hijo hija chavo chamaco adolescente infantil infante", "tutor tutores papa padres mama tutora madre padre",
  "cambiar cambio cambiarle cambia modificar modifico edito editar actualizo actualizar", "cambios sustituciones sustitucion relevos",
  "borrar borro borren eliminar elimino eliminen quitar quito", "transferir transfiero transferencias transferencia traspasar traspaso pasar paso mover muevo",
  "invitar invito invitan invitacion invitaciones", "asignar asigno asignan designar designo ponerle",
  "escanear escaneo escanean", "programar programo agendar agendo", "horario horarios", "recuperar recupero", "sede sedes", "cancha canchas", "reprogramar reprogramo reprograma reagendar reagendo posponer pospongo aplazo",
  "suspender suspendo suspende suspenden pausar detengo", "cancelar cancelo", "iniciar inicio inicia iniciaremos arranco arrancar arrancan empezar empiezo comenzar",
  "capturar captura capturo capturan", "aprobar apruebo aprueba aprobarla validar valido aceptar acepto",
  "generar genero genera", "empate empatan empatado empatados", "gol goles", "goleador goleadores artilleros", "ranking rankings", "resultado resultados marcadores marcador",
  "sancion sanciones castigo castigos multas", "acta actas cedula cedulas", "reglas regla reglamento reglamentos",
  "metodo metodos", "forma formas", "tarjeta tarjetas", "amarilla amarillas amonestaciones", "tiempo tiempos",
  "saque saques sacar saco", "minutos minuto mins min", "cuantos cuantas", "cuanto cuanta", "privada privado",
  "vence vencen vencimiento caduca caducan expira", "vencido vencida vencio expirado expiro caducado caduco",
  "dura duran duracion durar", "imprimir imprimo imprimirla", "importar importo importarles",
  "activar activarles activo activa activan activacion habilitar habilito", "publicar publico publica",
  "contacto contactar comunicar comunicarme comunico contacten", "tienda store", "uniforme uniformes",
  "derechos derecho", "condiciones condicion", "permiso permisos",
  "correo email mail", "perfil perfiles", "recibo recibos", "factura facturas facturar",
  "desempate desempates desempata desempatan desempatar", "solicitud solicitudes", "aviso avisos", "notificacion notificaciones",
  "enviar envio envia mandan", "descargar descargo bajar bajo", "compartir comparto mando mandar", "renovar renuevo renovacion",
  "cerrar cierro", "ocultar oculto esconder escondo", "contrasena contrasenas password passwords", "legal legales",
  "salir salga salgan", "entrar entro entre entren entrarle ingresar", "acceso acceder accedan",
  "cobrar cobro cobramos recaudar", "cargo cargos", "equivocacion error equivoque incorrecto erroneo mal",
  "corregir corrijo corrige corregirlo correccion rectificar arreglar arregle", "aceptado aceptados acepte firme firmado",
  "terminar termino finalizo finalizar concluir concluyo acabar acabo", "retirar retiro retirarles",
  "dos 2 ambos ambas", "varios varias multiples", "jugar juega juegan jugaron jugaran jugando disputar",
  "telefono telefonico", "persona personas gente", "bot robot asistente chatbot",
  "vender venden vende vendo venta", "excel xls xlsx", "exportar exporto exportan",
  "mexico mexicana mexicano",
  "ver ve veo ven vea vean visualizar consultar consulto", "recibir recibi llego llega llegado",
  "reenviar reenvio reenvian reenviarme", "perder perdi perdio perdido perdida",
  "reemitir reemito reemision", "confirmar confirmacion confirmo",
  "whatsapp whats wats", "suspension suspendido suspendida suspendidos", "roja rojas expulsion expulsado expulsada expulsaron expulsan",
  "balon balones pelota", "portero arquero guardameta", "logo escudo logotipo emblema", "penal penalti penalty penaltis penalties",
  "dia dias", "mano manos", "puntos punto puntaje", "victoria ganar ganado gana",
  "patrocinio patrocinador patrocinadores sponsor sponsors", "dinero fondos", "ingreso ingresos", "gasto gastos egreso egresos",
  "reembolso reembolsos reembolsar devolucion", "duplicado doble duplicada", "revocar revoco",
  "canjear canjeo canje", "espacio espacios", "documento documentos", "minimo minima", "maximo maxima",
  "vigente vigentes", "posicion posiciones", "historial historia",
  "datos dato informacion", "personal personales", "terminos", "mes meses", "gratis gratuito gratuita",
  "robo robar robaron extravie extravio extraviado", "anuncio anuncios", "baja bajas", "anular anulo invalidar", "revisar reviso", "entrenador entrenadora tecnico dt",
  "renombrar renombro", "oficial oficiales", "organizacion organizaciones", "deshabilitado deshabilitada deshabilitar",
  "encontrar buscar busco", "aplicacion app plataforma software", "adeudo adeudos deuda deudas", "nuevo nueva", "hablar platicar chatear",
];
const aliases = new Map<string, string>();
for (const group of groups) {
  const words = group.toLowerCase().split(" ");
  for (const w of words) aliases.set(w, words[0]!);
}

const filler = new Set(("como que para puedo donde cuando cual cuales quien quiero necesito me mi mis tu tus de del al desde con por a e y o el la " +
  "los las un una unos unas le se lo les su sus este esta estos estas tengo hay son es si no mas ya en eso seria puede pueden debe debo " +
  "deja hacerle hace explicame aqui ahi favor quisiera saber dime hola buenas buen tardes noches oye gracias ayuda ayuden ayudame " +
  "podrian podria podrias puedes paro onda ocupo pa q k xfa porfa primera primero solo tambien silkka futbol fut " +
  "rapido f7 f11 futbol7 futbol11 fut7 fut11 vez cada otro otra algun alguien muy mucho tanto siquiera quedaron tiene tienen falta quieren pide piden dan va soy ustedes haria antes ponerme pedir pido solicitar solicito funciona hiciera usar tener estan hacen dejan puesto quedo aqui pro todo todos").split(" "));

// Solo reducir una terminación si la raíz reconstruida pertenece al vocabulario.
// Así «liguita» y «torneitos» conservan el mismo significado que liga y torneo.
function root(word: string, known: Set<string>) {
  if (aliases.has(word)) return aliases.get(word)!;
  const forms = [
    word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/ces$/, "z"),
    word.replace(/(?:ec|c)?it([oa])s?$/, "$1").replace(/gu([oa])$/, "g$1"),
    word.replace(/(?:ando|amos|aron|aste|arian?|an|as|o|a|en|e|arlo|arla|arme|arles|arse)$/, "ar"),
    word.replace(/(?:iendo|imos|ieron|iste|o|en|e|irlo|irse)$/, "ir"),
    word.replace(/(?:iendo|emos|ieron|iste|o|en|e|erlo|erse)$/, "er"),
  ];
  for (const form of forms) {
    if (form !== word && (aliases.has(form) || known.has(form))) return aliases.get(form) ?? form;
  }
  return word;
}

function split(text: string) {
  return normalizeText(text)
    .replace(/\b(?:sub ?(?:[5-9]|1[0-7])|infantiles)\b/g, "menor")
    .replace(/\b(?:ya (?:se )?termino|ha terminado|finalizado)\b/g, "vencido")
    .replace(/\b(?:dos|2) veces\b/g, "duplicado")
    .replace(/\b(?:cuanto cobra|cuanto cobran)\b/g, "precio")
    .replace(/\b(?:le )?hago para\b/g, " ")
    .replace(/\b(?:donde|como) encuentro\b/g, "buscar")
    .replace(/\b(?:cuanto|precio|costo) (?:es |vale |cuesta )?(?:de |la )?inscripcion\b/g, "precio inscripcion")
    .replace(/\b(?:al mismo tiempo|a la vez|simultaneamente)\b/g, "simultaneo")
    .replace(/\b(?:se me )?(?:perdio|perdi|se fue|se cayo) (?:el |la )?(internet|conexion|senal|red)\b/g, "sin $1")
    .replace(/\bno (?:sea |es |este )?publica\b/g, "privada")
    .replace(/\bno (?:se )?(?:presenta|llega) (?:el |un )?equipo\b/g, "incomparecencia equipo")
    .replace(/\bque pasa\b/g, " ")
    .replace(/\bno (?:tengo |hay )?(internet|conexion|senal|datos)\b/g, "sin $1")
    .replace(/\b(?:futbol|fut) (?:7|11|siete|once)\b/g, " ")
    .replace(/\b(?:dos|tres|cuatro|cinco|\d+) (?=ligas|torneos|equipos|clubes|categorias|jugadores|administradores|campeonatos)\b/g, "cantidad ")
    .replace(/\botra liga\b/g, "adicional liga")
    .replace(/\bpor cobrar\b/g, "adeudo")
    .split(" ").filter(w => w && !filler.has(w));
}

// Un error de teclado. Una palabra desconocida solo se corrige si hay una interpretación única.
function near(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 4 || Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) return near(b, a);
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

// Las erratas se corrigen contra el vocabulario editorial. El texto de las
// respuestas sirve para recuperar temas, nunca para inventar correcciones.
export function tokenizer(sources: string[]) {
  const vocabulary = new Set([...aliases.keys(), ...sources.flatMap(split)]);
  const known = new Set([...vocabulary].map(w => root(w, vocabulary)));
  function correct(word: string) {
    if (known.has(word) || word.length < 5 || word.length > 24) return word;
    const options = new Set<string>();
    for (const candidate of vocabulary) {
      if (word.length === 5 && !candidate.startsWith(word.slice(0, 2))) continue;
      if (near(word, candidate)) options.add(root(candidate, vocabulary));
      if (options.size > 1) return word;
    }
    return options.size === 1 ? [...options][0]! : word;
  }
  return (text: string, query = false) => split(text).map(word => {
    const term = root(word, vocabulary);
    return query ? correct(term) : term;
  });
}
