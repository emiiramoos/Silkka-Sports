import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import Chat, { Exchange } from "./Chat.tsx";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ask, byId, faq, searchFaq, start } from "./faq.ts";
import { ruleAnswer, ruleGuides, type League } from "./rules.ts";
import { catalog } from "./catalog.ts";

describe("Ayuda local", () => {
  it("cada sugerencia abre su guía y solo recomienda guías existentes", () => {
    expect(byId.size).toBe(faq.length);
    expect(start.length).toBeGreaterThanOrEqual(5);
    expect(start.length).toBeLessThanOrEqual(6);
    for (const id of start) expect(byId.has(id)).toBe(true);
    for (const item of faq) {
      expect(searchFaq(item.question)?.id, item.question).toBe(item.id);
      expect(item.answer.length).toBeGreaterThan(0);
      expect(item.answer.length).toBeLessThanOrEqual(5);
      expect(item.related.length).toBeLessThanOrEqual(3);
      for (const id of item.related) expect(id !== item.id && byId.has(id), id).toBe(true);
    }
  });
  it("todos los destinos existen en el router, incluidos los documentos legales", () => {
    const main = readFileSync(new URL("../main.tsx", import.meta.url), "utf8");
    const routes = new Set([...main.matchAll(/<Route path="([^"]+)"/g)].map(m => "/" + m[1]));
    expect(main).toContain("path={legalPages[kind].path}");
    const legal = readFileSync(new URL("../pages/Legal.tsx", import.meta.url), "utf8");
    for (const m of legal.matchAll(/path: "(\/legal\/[^"]+)"/g)) routes.add(m[1]!);
    for (const path of [...faq.map(g => g.path), "/recuperar", "/panel"]) {
      expect(routes.has(path.replace("@org", "/panel/:orgId").split(/[?#]/)[0]!), path).toBe(true);
    }
  });
  it.each([
    ["¿cómo armo un torneo?", "torneo"], ["como armo un tonreo", "torneo"],
    ["cúanto cuesta una categoria", "precio"], ["licensia", "licencia"], ["¿Cuánto cuesta un torneo?", "precio"],
    ["privasidad", "privacidad"], ["como creo mi liga", "liga"], ["menor de edad", "menores"],
    ["registro con curp", "curp"], ["condiciones de uso", "terminos"], ["limites del plan", "plan"],
    ["contactar a Silkka", "contacto"], ["cuándo vence mi licencia", "licencia"],
    ["quiero crear una cuenta", "cuenta"], ["como me registro en silkka", "cuenta"],
    ["dar de alta mi organizacion", "alta"], ["k onda como hago mi liga", "liga"],
    ["quiero organizar un campeonato", "torneo"], ["cuantos meses dura el torneo", "torneo"],
    ["como agrego otra categoria", "categoria"], ["nueva division", "categoria"],
    ["dar de alta equipo", "equipo"], ["inscribir un equipo", "equipo"],
    ["como les mando el link de inscripcion", "link"], ["link por whatsapp", "link"],
    ["me llego una solicitud como la acepto", "solicitud"], ["como apruebo a un jugador", "solicitud"],
    ["como meto un jugador", "jugador"], ["nuevo futbolista", "jugador"],
    ["subo los jugadores en excel?", "importar"], ["importar mi plantilla", "importar"],
    ["puedo cargar un csv", "importar"], ["donde descargo la plantilla", "importar"],
    ["quiero pasar un jugador a otro equipo", "transferir"], ["traspasar jugador", "transferir"],
    ["dar de baja a un jugador", "baja"], ["reactivar jugador", "baja"],
    ["me pide la curp", "curp"], ["es obligatorio el curp del jugador", "curp"],
    ["un niño se puede inscribir?", "menores"], ["necesito permiso del tutor", "menores"],
    ["se puede publicar la foto de un menor", "imagenMenor"], ["como subo la foto para la credencial", "foto"],
    ["armar el rol de juegos", "calendario"], ["como genero las jornadas", "calendario"],
    ["agrego una cancha", "sedes"], ["donde configuro las sedes", "sedes"],
    ["cambio la fecha del partido", "reprogramar"], ["se puede posponer un partido", "reprogramar"],
    ["como suspendo un juego", "suspender"], ["se cancela por lluvia?", "suspender"],
    ["como asigno al silbante", "asignar"], ["poner arbitro a la jornada", "asignar"],
    ["como invito a un arbitro", "invitar"], ["alta de arbitro", "invitar"],
    ["como anoto un gol", "captura"], ["donde se envia el acta", "captura"],
    ["puedo capturar sin señal", "offline"], ["no tengo internet", "offline"],
    ["como escaneo el qr", "qr"], ["registro manual", "qr"],
    ["donde apruebo las actas", "acta"], ["devolver acta al arbitro", "acta"],
    ["no me deja iniciar el partido", "inicio"], ["no arranca el reloj", "inicio"],
    ["ver resultados", "partidos"], ["criterios de desempate", "tabla"],
    ["tabla de posiciones", "tabla"], ["como se hace la liguilla", "liguilla"],
    ["quedaron empatados en liguilla", "penales"], ["como pongo los penales", "penales"],
    ["quien va de goleador", "goleadores"], ["ranking de goleo", "goleadores"],
    ["como suspendo a un jugador", "sanciones"], ["anular una sancion", "sanciones"],
    ["donde esta el editor de reglas", "reglas"], ["modificar reglamento", "reglas"],
    ["activar credenciales", "credencial"], ["comprar mas credenciales", "paquete"],
    ["imprimir mi credencial", "imprimir"], ["se vencio la credencial", "vigencia"],
    ["como renuevo la licencia", "licencia"], ["mi torneo ya vencio", "vencido"],
    ["el torneo esta en solo lectura", "vencido"], ["cuanto sale la liga", "precio"],
    ["cuanta lana por categoria", "precio"], ["hay descuentos por volumen?", "descuento"],
    ["ya pague y no se refleja", "pago"], ["metodos de pago", "pago"],
    ["quiero mi comprobante", "recibo"], ["necesito factura", "recibo"],
    ["me cobraron doble", "reembolso"], ["como pido devolucion", "reembolso"],
    ["cuantos equipos puedo registrar", "plan"], ["cuantas ligas puedo tener", "plan"],
    ["como invito a otro admin", "permisos"], ["dar permisos", "permisos"],
    ["compartir mi liga", "portal"], ["quiero ocultar la liga", "ocultar"],
    ["imagenes de la jornada", "imagenes"], ["avisos de silkka", "avisos"],
    ["que es player plus", "plus"], ["cotizar uniformes", "tienda"],
    ["tratamiento de datos personales", "privacidad"], ["derechos arco", "arco"],
    ["quiero que borren mis datos", "borrar"], ["eliminar cuenta", "borrar"],
    ["terminos y condiciones", "terminos"], ["quiero hablar con un humano", "contacto"],
    ["cuanto tardan en contestar", "contacto"], ["como cambio mi email", "correo"],
    ["actualizar perfil", "perfil"], ["cerrar sesiones", "seguridad"], ["tienen tutoriales", "videos"],
    ["cuantos cambios puedo hacer", "cambios"], ["hay fuera de lugar?", "fuera"],
    ["cuanto dura el partido", "duracion"], ["con cuantos puedo jugar", "cancha"],
    ["cuantos partidos por roja", "roja"], ["cuanto espero antes del default", "default"],
    ["si sale puede volver a entrar", "reingreso"], ["cuanto tiempo es el descanso", "descanso"],
    ["cuantos segundos tiene el portero", "portero"], ["saque de banda", "saques"],
    ["y por doble amarilla", "doble"], ["cuantas amarillas se acumulan", "amarillas"],
    ["como genero un link para inscribir jugadores", "link"], ["se necesita curp para crear una liga", "datosCurp"],
    ["como hago una liga con equipos y calendario", "liga"], ["quiero crear un torneo en mi liga", "torneo"],
    ["como le cambio el nombre a la liga", "editarLiga"], ["quiero que la liga no sea publica", "ocultar"],
    ["tarjeta de credito", "pago"], ["como pago la categoria", "licencia"], ["ya pague y no aparece mi licencia", "pago"],
    ["cuanto cuesta silkka pro", "precio"], ["donde consulto las reglas de la fifa", "ifab"],
    ["como recupero mi cuenta", "recuperar"], ["no tengo conexion", "offline"],
    ["hay fuera de juego en saque de banda", "fuera"], ["cuanto dura el medio tiempo", "descanso"],
    ["cuanto tiempo tengo que esperar antes de marcar el default", "default"], ["como registro un partido por default", "incomparecencia"],
    ["cuantos jugadores minimo para iniciar un partido", "cancha"], ["quien me contesta en el correo de silkka", "contacto"],
    ["donde ve el arbitro las reglas del partido", "reglasPartido"], ["terminos para jugadores", "usuarios"],
    ["hay expulsion temporal?", "temporal"], ["numero de balon", "balon"],
  ])("%s", (text, expected) => expect(ask(text).id, JSON.stringify(ask(text))).toBe(expected));

  it("solo usa contexto cuando hace falta y respeta un cambio de tema", () => {
    expect(ask("¿y en fútbol 7?", "cambios")).toMatchObject({ id: "cambios", modality: "f7" });
    expect(ask("¿y en rápido?", "fuera")).toMatchObject({ id: "fuera", modality: "rapido" });
    expect(ask("¿y cuánto cuesta?", "credencial").id).toBe("paquete");
    expect(ask("¿y cuánto cuesta?", "torneo").id).toBe("precio");
    expect(ask("y si es menor?", "foto").id).toBe("imagenMenor");
    expect(ask("y si es menor?", "curp").id).toBe("menores");
    expect(ask("¿y cuándo vence?", "imprimir").id).toBe("vigencia");
    expect(ask("¿y cuándo vence?", "categoria").id).toBe("licencia");
    expect(ask("¿y cuánto dura el partido?", "credencial").id).toBe("duracion");
  });
  it("pide aclaración ante un empate", () => {
    for (const query of ["vigencia", "arbitro", "liga o torneo"]) {
      const reply = ask(query);
      expect(reply.message, query).toBe("Quizá te sirva:");
      expect(reply.choices!.length).toBeGreaterThan(1);
      expect(reply.choices!.length).toBeLessThanOrEqual(3);
    }
  });
  it("no devuelve una guía sin coincidencia ni interpola la consulta", () => {
    for (const text of ["", "¿cómo?", "astronomía", "clave secreta", "acta de deshabilitación", "clave de mi liga",
      "que clima habrá en mi liga", "como pinto un coche", "cuanto cuesta una pizza", "ganador del mundial", "pedir una hipoteca", "quien es el mejor jugador del mundo", "cuanto es de inscripcion", "asesoria legal", "el balon pega en el arbitro"]) {
      expect(searchFaq(text), text).toBeUndefined();
    }
    expect(JSON.stringify(searchFaq("CURP ejemplo-ficticio"))).not.toContain("ejemplo-ficticio");
    expect(ask("astronomia").path).toBe("/contacto");
  });
  it.each(["hola", "hola buen dia", "buenas tardes", "gracias", "muchas gracias", "adiós"])("responde a %s", text => {
    expect(ask(text).message!.length).toBeLessThan(35);
  });
  it.each(["XXXX000000HXXXXXX0", "xxxx-000000-xxxxxx00", "ficticio@example.invalid",
    "+52 (000) 000-0000", "0000 0000 0000 0000", "000.000.0000"])("oculta el dato ficticio %s", data => {
    const reply = ask("mi dato es " + data, "liga");
    expect(reply.question).toBe("Dato oculto");
    expect(reply.message).toContain("No hace falta");
    expect(JSON.stringify(reply)).not.toContain(data);
  });
  it.each(["contraseña", "claves", "token", "password", "clave de mi liga"])("protege %s", term => {
    const reply = ask("como cambio mi " + term + " FICTICIO");
    expect(reply.path).toBe("/recuperar");
    expect(reply.message).toContain("nunca");
    expect(JSON.stringify(reply)).not.toContain("FICTICIO");
  });
});

describe("Reglas", () => {
  const league: League = { id: "l", name: "Liga ficticia", modality: "f11",
    settings: { play_minutes: 80, red_card_matches: 3, rulebook: { substitutions: 7, wait_minutes: 0 } },
    tournaments: [
      { id: "a", name: "Copa ficticia", rules: { play_minutes: 70, rulebook: { unlimited_substitutions: true } } },
      { id: "b", name: "Otra ficticia", rules: { red_card_matches: 3 } },
    ] };
  it("prioriza el torneo y conserva lo heredado sin indicar falsas excepciones", () => {
    expect(ruleAnswer("cambios", league)).toEqual([expect.stringMatching(/Liga ficticia.*7 cambios/), expect.stringMatching(/Copa ficticia.*Sin límite/)]);
    expect(ruleAnswer("duracion", league)?.join(" ")).toMatch(/40 minutos.*35 minutos/);
    expect(ruleAnswer("roja", league)).toEqual([expect.stringContaining("3 partidos")]);
    expect(ruleAnswer("default", league)?.[0]).toContain("Sin espera");
    expect(ruleAnswer("duracion", { ...league, settings: {}, tournaments: [] })?.[0]).toContain("30 minutos");
  });
  it("distingue las reglas generales de las sugerencias", () => {
    expect(ruleAnswer("duracion")?.[0]).toMatch(/FIFA.*45 minutos/);
    expect(ruleAnswer("cancha")?.[0]).toMatch(/11 jugadores.*7 jugadores/);
    expect(ruleAnswer("portero")?.[0]).toMatch(/8 segundos.*esquina/);
    expect(ruleAnswer("saques")?.[0]).toMatch(/5 segundos/);
    expect(ruleAnswer("roja")?.[0]).not.toContain("FIFA");
    for (const modality of ["f7", "rapido"] as const) {
      for (const g of ruleGuides) {
        expect(ruleAnswer(g.id, undefined, modality)?.[0]).toContain("Sugerencia de Silkka");
        expect(ruleAnswer(g.id, { ...league, modality })?.join(" ")).not.toContain("FIFA");
      }
      expect(ruleAnswer("fuera", { ...league, modality })?.[0]).toContain("No se marca");
    }
    expect(ask("hay fuera de lugar en futbol 7").modality).toBe("f7");
    expect(ask("cuantos cambios en rapido").modality).toBe("rapido");
  });
});

it("usa el catálogo y el modo de cobro, sin suponer valores si faltan", () => {
  const plan = { category_price_cents: 12345, max_category_teams: 17, max_admins: 4, max_players: 150,
    max_active_competitions: null, max_active_leagues: 2, max_teams: 30 };
  const render = catalog(plan, 8, { mode: "stripe_test", ready: true, loading: false });
  expect(render("{price}")).toContain("123.45");
  expect(render("{limits}")).toMatch(/2 ligas.*sin límite.*17 equipos/);
  expect(render("{billing}")).toContain("Stripe");
  expect(byId.get("torneo")!.answer.map(render).join(" ").match(/El máximo es de 8 meses/g)).toHaveLength(1);
  expect(catalog(undefined, null, { mode: "simulated", ready: true, loading: false })("{billing}")).toContain("sin cargos reales");
  expect(catalog(undefined, null, { ready: false, loading: false })("{price} {term} {limits} {billing}")).not.toMatch(/[0-9{}]|Stripe/);
});

describe("Chat sin conexión con datos ficticios", () => {
  const leagues: League[] = [
    { id: "a", name: "Liga ficticia A", modality: "f11", settings: {}, tournaments: [] },
    { id: "b", name: "Liga ficticia B", modality: "f7", settings: {}, tournaments: [
      { id: "t", name: "Copa ficticia", rules: { rulebook: { unlimited_substitutions: false, substitutions: 4 } } },
    ] },
  ];
  function exchange(text: string, leagueId?: string) {
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Exchange, {
      org: "ficticia", leagues, turn: { ...ask(text), leagueId }, latest: true, loading: false,
      select: () => {}, close: () => {}, questions: ids => ids.map(id => byId.get(id)!.question),
      render: catalog(undefined, 8, { ready: false, loading: false }),
    })));
  }
  it("abre con el buscador y seis sugerencias", () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Chat, { close: () => {} })));
    expect(html).toContain('role="log"');
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-label="Buscar en la ayuda"');
    expect(html).toContain('aria-label="Buscar respuesta"');
    expect(html.match(/<button /g)).toHaveLength(start.length + 1);
  });
  it("muestra un solo plazo y un solo enlace Armar torneo", () => {
    const html = exchange("¿cómo armo un torneo?");
    expect(html.match(/El máximo es de 8 meses/g)).toHaveLength(1);
    expect(html.match(/Armar torneo<svg/g)).toHaveLength(1);
    expect(html).toContain('href="/panel/ficticia/torneos/nuevo"');
  });
  it("ofrece elegir liga sin enseñar valores ajenos y aplica las excepciones de la elegida", () => {
    const before = exchange("cuantos cambios");
    expect(before).toContain("Elige una liga");
    expect(before).not.toContain("4 cambios");
    const selected = exchange("cuantos cambios", "b");
    expect(selected).toContain("Liga ficticia B · Fútbol 7");
    expect(selected).toContain("Copa ficticia · 4 cambios");
    expect(selected).toContain('href="/panel/ficticia/reglas?liga=b"');
    expect(selected).not.toContain("FIFA");
    expect(exchange("cuantos cambios", "a")).not.toContain("Copa ficticia");
  });
  it("solo muestra la versión filtrada de la consulta", () => {
    const html = exchange("ficticio@example.invalid");
    expect(html).toContain("Dato oculto");
    expect(html).not.toContain("example.invalid");
  });
});

// Segunda vuelta. Un acierto requiere respuesta directa, no basta incluirla entre las opciones.
const revision = [
  ["que pasa si un jugador juega en dos equipos", "variasLigas"],
  ["como le hago para que mis arbitros entren", "invitar"],
  ["puedo cambiar las reglas de la fifa", "reglas"],
  ["un jugador expulsado cuantos partidos", "roja"],
  ["puedo tener 2 ligas", "plan"],
  ["puedo cobrar inscripcion a los equipos", "cobros"],
  ["como cobro a mis equipos", "cobros"],
  ["como doy de baja un equipo", "bajaEquipo"],
  ["como cambio el logo de un equipo", "escudo"],
  ["como termino el torneo", "terminar"],
  ["aceptan oxxo", "pago"],
  ["se fue el internet en el partido", "offline"],
  ["como meto a los niños de la sub 12", "menores"],
  ["quien ve la curp", "datosCurp"],
  ["como cancelo mi plan", "cancelacion"],
  ["me equivoque en el marcador", "correccion"],
  ["como corrijo un acta aprobada", "correccion"],
  ["como borro un gol", "quitarGol"],
  ["que es silkka", "silkka"],
  ["quien eres", "bot"],
  ["eres un robot", "bot"],
  ["el portero puede agarrar el balon con la mano", "portero"],
  ["que es la tarjeta azul", "azul"],
  ["donde veo mis ingresos", "finanzas"],
  ["quiero hablar con una persona", "contacto"],
  ["no me llego el correo", "confirmacion"],
  ["la camara no lee el qr", "lector"],
  ["como cambio los puntos por victoria", "puntos"],
  ["se puede jugar en domingo", "dias"],
  ["que necesito para empezar", "empezar"],
  ["como pongo patrocinadores", "patrocinio"],
  ["hay limite de edad", "edad"],
] as const;

const adicionales = [
  // Acceso y Mi cuenta
  ["quiero abrir mi cuenta de organizador", "cuenta"],
  ["me reenvian el email de confirmación?", "confirmacion"],
  ["se me olvido como entrar a mi cuenta", "recuperar"],
  ["editar mi numero de telefono", "perfil"],
  ["cerrar la sesion en todos mis dispositivos", "seguridad"],
  ["donde veo los documentos que firme", "documentos"],
  ["como canjeo el codigo de coach pro", "codigos"],
  ["en que parte acepto una invitacion", "aceptarInvitacion"],
  ["donde encuentro mis espacios", "espacios"],
  ["puedo modificar el correo con el que entro", "correo"],
  // Organización y ligas
  ["quiero dar de alta otra organizacion", "alta"],
  ["por donde empiezo si soy nuevo", "empezar"],
  ["me ayudan a montar una liguita de fut 7", "liga"],
  ["quiero renombrar mi liga de futbol", "editarLiga"],
  ["cambiar de zona horaria", "zona"],
  ["como agrego una temporada nueva", "temporada"],
  ["queremos jugar los sabados y domingos", "dias"],
  ["en donde añado otra sede", "sedes"],
  ["puedo hacer privada mi liga", "ocultar"],
  ["como hago publica la liga para compartirla", "portal"],
  // Equipos y jugadores
  ["quiero inscribir a un club nuevo", "equipo"],
  ["como edito el nombre del club", "nombreEquipo"],
  ["se puede quitar el escudo del equipo", "escudo"],
  ["quiero retirar un equipo de la liga", "bajaEquipo"],
  ["puede la misma jugadora estar en dos ligas al mismo tiempo", "variasLigas"],
  ["como se hace un traspaso de futbolista", "transferir"],
  ["quiero reactivar a una jugadora dada de baja", "baja"],
  ["cargar todos mis jugadores desde un archivo xlsx", "importar"],
  ["se puede agregar futbolistas uno por uno", "jugador"],
  ["necesito el historial por torneo de un jugador", "historial"],
  // Inscripción, privacidad y menores
  ["enviar por whats el enlace de registro del equipo", "link"],
  ["como rechazo la solicitud de un jugador", "solicitud"],
  ["se guarda completa mi curp?", "datosCurp"],
  ["es opcional la curp en la ficha", "curp"],
  ["puedo registrar niños sin el permiso de los padres", "menores"],
  ["sale la foto de mi hija en el portal", "imagenMenor"],
  ["donde consulto el aviso integral de privacidad", "privacidad"],
  ["quiero ejercer mis derechos de acceso y rectificacion", "arco"],
  ["como solicito que eliminen mi cuenta", "borrar"],
  ["donde leo los terminos para organizadores", "terminos"],
  // Torneos y calendario
  ["como organizo un torneito relampago", "torneo"],
  ["quiero crear otra division en el torneo", "categoria"],
  ["se puede cerrar el campeonato antes de tiempo", "terminar"],
  ["mi campeonato caduco y solo puedo leer", "vencido"],
  ["generar de nuevo el calendario de partidos", "calendario"],
  ["como le muevo la hora a un encuentro", "reprogramar"],
  ["que hago si se suspende el partido por lluvia", "suspender"],
  ["quien puede marcar un juego por default", "incomparecencia"],
  ["asignar el mismo arbitro a toda la fecha", "asignar"],
  ["como se programan las semifinales de liguilla", "liguilla"],
  // Árbitro y actas
  ["como le doy acceso a un silbante", "invitar"],
  ["soy arbitro y no puedo arrancar el juego", "inicio"],
  ["donde registro los goles durante el encuentro", "captura"],
  ["se me perdio la señal a medio juego", "offline"],
  ["no funciona la camara para escanear", "lector"],
  ["como hago el registro manual de jugadores", "qr"],
  ["donde reviso los registros sin qr", "revisionQr"],
  ["anote un gol de mas como lo quito", "quitarGol"],
  ["devolver al arbitro la cedula para que la arregle", "acta"],
  ["se puede anular un resultado ya aprobado", "correccion"],
  // Reglas del partido
  ["cuantas sustituciones permite el reglamento", "cambios"],
  ["puede reingresar alguien que ya salio", "reingreso"],
  ["se marca offside en fut siete", "fuera"],
  ["de cuantos minutos es cada tiempo", "duracion"],
  ["cuanto dura el receso entre tiempos", "descanso"],
  ["minimo de futbolistas en el campo para jugar", "cancha"],
  ["cuantos minutos de tolerancia si llega tarde el rival", "default"],
  ["cuanto puede tener la pelota el arquero", "portero"],
  ["cuantos segundos hay para el saque de meta", "saques"],
  ["que tamaño de pelota se necesita", "balon"],
  // Disciplina, tabla y estadísticas
  ["cuantos juegos me suspenden por roja directa", "roja"],
  ["que pasa si me sacan dos amarillas", "doble"],
  ["suspension por acumulacion de tarjetas amarillas", "amarillas"],
  ["como funciona la expulsion temporal", "temporal"],
  ["donde veo que jugadores estan suspendidos", "sanciones"],
  ["quiero editar los puntos por empate", "puntos"],
  ["si empatan en puntos como se desempata", "tabla"],
  ["en donde anoto la tanda de penaltis", "penales"],
  ["quien es el lider de goleo del torneo", "goleadores"],
  ["como personalizo el reglamento de un torneo", "reglas"],
  // Credenciales, equipo de trabajo y portal
  ["como habilito los carnets de mis jugadores", "credencial"],
  ["cuanto cuesta un paquete de gafetes", "paquete"],
  ["quiero la credencial en pdf para imprimirla", "imprimir"],
  ["como saber si ya caduco el carnet", "vigencia"],
  ["quiero reemitir el qr de la credencial", "reemitir"],
  ["como cambio la fotografia del futbolista", "foto"],
  ["como agrego a otro administrador con permisos", "permisos"],
  ["como revoco una invitacion pendiente", "revocar"],
  ["donde estan las notificaciones de silkka", "avisos"],
  ["quiero bajar la imagen con los resultados de la jornada", "imagenes"],
  // Compras y soporte
  ["cuantos clubes admite mi plan", "plan"],
  ["cuanto vale una licencia por categoria", "precio"],
  ["hay rebaja si compro varias categorias", "descuento"],
  ["como activo la licencia pendiente", "licencia"],
  ["pague con tarjeta y sigue pendiente", "pago"],
  ["necesito un recibo de mi compra", "recibo"],
  ["me hicieron un cargo duplicado", "reembolso"],
  ["que trae la membresia player plus", "plus"],
  ["como solicito cotizacion de jerseys", "tienda"],
  ["me pueden comunicar con soporte tecnico", "contacto"],
] as const;

describe("Segunda vuelta", () => {
  it.each(revision)("revisión · %s", (text, id) => expect(ask(text).id, JSON.stringify(ask(text))).toBe(id));
  it.each(adicionales)("adicional · %s", (text, id) => expect(ask(text).id, JSON.stringify(ask(text))).toBe(id));
  it.each(["quien gano el mundial", "astronomía", "asesoría legal"])("fuera de alcance · %s", text => {
    expect(ask(text).message).toMatch(/^Eso no lo sé todavía/);
  });
});

// Preguntas escritas por Claude sin haber visto el motor. Sirven para que no se pierdan los aciertos.
const revisionClaude = [
  ["necesito rfc para registrarme", "cuenta"], ["como cambio el dia de los partidos", "reprogramar"],
  ["dos partidos quedaron a la misma hora en la misma cancha", "reprogramar"], ["el arbitro no llego al partido", "asignar"],
  ["los papas pueden ver los partidos", "portal"], ["quiero que nadie vea mi liga", "ocultar"],
  ["un papa no quiere que salga su hijo", "imagenMenor"], ["venden mis datos", "privacidad"],
  ["quiero mi dinero de vuelta", "reembolso"], ["la credencial ya no sirve", "reemitir"], ["para que sirve el qr", "qr"],
  ["no me deja entrar", "recuperar"], ["funciona en iphone", "app"], ["tienen numero de telefono", "contacto"],
  ["se puede exportar la tabla a excel", "exportar"], ["que pasa si empatan en semifinal", "penales"],
  ["tengo numero impar de equipos", "impar"], ["un jugador presto su credencial", "identidad"], ["como evito cachirules", "identidad"],
  ["puedo usar mi credencial en otra liga", "variasLigas"], ["como sanciono a un equipo", "sancionEquipo"],
  ["quiero quitarle puntos a un equipo", "sancionEquipo"], ["quien responde si alguien se lesiona", "lesiones"],
  ["cuanto tiempo guardan mis datos", "retencion"], ["como pido una copia de mis datos", "arco"],
  ["puedo usar la foto de los jugadores en mi publicidad", "fotoPublicidad"], ["soy arbitro como entro", "aceptarInvitacion"],
  ["se acabaron mis credenciales", "paquete"], ["el rol salio mal", "calendario"],
] as const;

describe("Revisión de Claude", () => {
  it.each(revisionClaude)("%s", (text, id) => expect(ask(text).id, JSON.stringify(ask(text))).toBe(id));
  it.each(["receta de tacos", "cuanto es 5 mas 5", "quien es el presidente de mexico"])("fuera de tema · %s", text => {
    expect(ask(text).message).toMatch(/^Eso no lo sé todavía/);
  });
});
