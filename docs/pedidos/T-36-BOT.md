# T-36 · Bot de ayuda conversacional (Claude pide, GPT implementa) · 2026-12-22

El propietario: «tener un bot que pueda ayudar a los creadores de ligas con todas las preguntas que puedan surgir: privacidad, legal, tratamiento de datos, menores de edad, registros de CURP, armar ligas, límites, precios, condiciones de uso, armar torneos, contacto de Silkka, y omitir información sensible; en lo de cómo armar, que venga el paso a paso; básicamente que pueda resolver casi cualquier duda». Icono de Silkka que gira como brújula (ya está: consérvalo). **Muy fácil, sin información de más, útil y profesional.** Lee `AGENTS.md` y `CLAUDE.md`.

**Solo toca `apps/web/src/help/`.** Otro GPT trabaja a la vez en el resto de `apps/web/src`. No toques `packages/`, `supabase/`, `tests/`, `docs/`. No hagas commit, no uses Docker ni red. Sin dependencias nuevas, **sin IA de pago ni llamadas a servicios**: todo es búsqueda local.

## Conversación
- El diálogo pasa a ser un chat: saludo breve, preguntas y respuestas en burbujas, desplazamiento a la última respuesta, campo fijo abajo. Se puede seguir preguntando. «Empezar de nuevo» borra. La conversación vive solo en memoria: no se guarda ni se envía.
- Al abrir, 5 o 6 sugerencias (no la lista entera). Tras cada respuesta, hasta 3 preguntas relacionadas y su enlace a la pantalla.
- Una pregunta de seguimiento corta («¿y cuánto cuesta?», «¿y si es menor?») usa el tema anterior cuando por sí sola no alcanza.
- Si varias guías quedan casi empatadas, pregunta «¿Te refieres a…?» con hasta 3 opciones. Sin coincidencia razonable: lo dice y ofrece temas y contacto. **Nunca inventa ni contesta algo lejano.**
- Saludos, «gracias» y «adiós» tienen respuesta corta.
- No respondas sobre claves, contraseñas o tokens: di que Silkka nunca las pide y enlaza a recuperar contraseña o contacto. Si el texto parece una CURP, correo, teléfono o tarjeta, no lo repitas en el chat (muestra «Dato oculto») y avisa que no hace falta escribirlo.
- Respuestas de 1 a 5 pasos cortos. Nada de introducciones.

## Contenido (guías nuevas o corregidas)
Verifica cada paso **leyendo el código de la pantalla** (nombres exactos de botones y rutas); si no lo puedes confirmar, no lo escribas. Al menos: crear la cuenta y la liga; armar torneo; categorías; equipos; link de inscripción; agregar jugadores uno por uno e importar Excel/CSV; transferir o dar de baja jugador; CURP; menores y tutor; fotos; calendario y jornadas; sedes; reprogramar o suspender; asignar árbitro e invitar; cómo captura el árbitro, sin señal, y registro por QR; aprobar actas; por qué no puedo iniciar un partido; tabla y desempates; liguilla y penales; goleadores; sanciones y tarjetas; **editor de reglas**; credenciales, activar, imprimir y vigencia; licencias y vencimiento; precio, descuentos, pagos, recibo, reembolso; límites; administradores y permisos; portal público y ocultar liga; imágenes de jornada; avisos; Player Plus y tienda si están visibles; privacidad, derechos ARCO, datos de menores, borrar datos; términos; contacto y tiempos; cambiar correo, contraseña y perfil; torneo vencido.
- Corrige precio y licencia: ya no hay «Simular pago» ni «cobro simulado». Lee `lib/billing.ts` y `PaymentReturn.tsx`; el texto debe servir según el modo de cobro que tenga la base (si está en prueba, dilo en una línea; no inventes métodos ni facturas).
- **Nada legal nuevo**: resume solo lo que dicen los documentos de `Legal.tsx`/`supabase` y enlaza al documento. No des asesoría legal.
- Precios, meses y límites siguen saliendo de la base (`{price}`, `{limits}`, `{term}`), nunca escritos en el texto.

## Reglas del juego
Contesta con las **reglas reales de la liga** cuando la persona está en una organización: lee `leagues(id,name,modality,settings)` y los torneos activos `competitions(id,name,rules)` bajo RLS y usa `resolveRulebook`, `ruleText`, `isIfabRule` de `@silkka/shared` (ya existen en `packages/shared/src/rulebook.ts`). Ejemplos: «¿cuántos cambios puedo hacer?», «¿hay fuera de juego?», «¿cuánto dura el partido?», «¿con cuántos puedo jugar?», «¿cuántos partidos por roja?», «¿cuánto espero antes del default?».
- Di de qué liga hablas; si un torneo tiene una excepción, dilo; si hay varias ligas, ofrece elegir. Sin organización o sin datos: el valor de la FIFA para Fútbol 11 y que cada liga puede cambiarlo. En F7 y rápido nunca digas «la FIFA»: es una sugerencia de Silkka.
- Datos de las Reglas de Juego que Claude verificó, para guías generales (en nuestras palabras, sin copiar el texto oficial): máximo 11 y mínimo 7 por equipo; hasta 5 cambios en competencias oficiales; en fútbol aficionado puede permitirse que un cambiado vuelva a entrar, con autorización de la autoridad que corresponda; 2 tiempos de 45 y descanso de hasta 15 minutos; el portero no puede controlar el balón con manos o brazos más de 8 segundos: tiro de esquina; si se retrasa un saque de banda o de meta, el árbitro cuenta 5 segundos: pasa al rival el saque de banda o es tiro de esquina. Si usas otro dato del reglamento, que sea básico y estable (p. ej. no hay fuera de juego en saque de banda, de meta ni tiro de esquina; doble amarilla es roja). Enlace a https://www.theifab.com/laws/ para lo demás.

## Restricciones de pruebas E2E
Se conservan: botón «Ayuda de Silkka» con la brújula y su versión de movimiento reducido; diálogo «Ayuda de Silkka»; `type="search"` con etiqueta «Buscar en la ayuda»; botón «Buscar respuesta»; al preguntar «¿cómo armo un torneo?» se ve «El máximo es de 8 meses» **una sola vez** y un enlace «Armar torneo» (único con ese nombre). `openHelp()` sigue igual.

## Calidad
Teclado y lector: respuestas en `role="log"` o `aria-live="polite"`, foco en el campo tras preguntar, 44 px por control, sin desborde a 320 px ni con el teclado del celular abierto (usa `dvh`), movimiento breve y reducido. El contenido y el motor de búsqueda se cargan solo al abrir la ayuda (`lazy`) para no pesar en el panel.
Pruebas en `faq.test.ts`: cada guía responde a su pregunta y **al menos 80 preguntas reales** escritas como escribe la gente (sin acentos, con errores, mexicanismos), seguimiento, empate, sin respuesta, datos sensibles ocultos y reglas por modalidad, liga y torneo. Ninguna guía enlaza a una ruta que no exista en `main.tsx` (ya existe `@org/reglas`, la crea el otro GPT).
Antes de terminar: `pnpm typecheck` y `pnpm test` (si falla algo fuera de `help/`, es del otro GPT: repórtalo, no lo toques). Lista al final qué cambiaste y qué no pudiste comprobar.
