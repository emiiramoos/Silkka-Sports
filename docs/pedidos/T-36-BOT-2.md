# T-36 · Bot de ayuda, segunda vuelta (Claude pide, GPT implementa) · 2026-12-22

Tu primera versión se ve bien (chat, reglas de la liga, datos ocultos). **Falla el criterio principal: «resolver casi cualquier duda».** Claude probó 54 preguntas que no están en tus pruebas: 22 sin respuesta y unas 9 con la guía equivocada. Aplican las mismas restricciones de `docs/pedidos/T-36-BOT.md`: **solo `apps/web/src/help/`**, sin commit, sin red, sin IA de pago, respuestas cortas, pasos comprobados en el código.

## 1. Guía equivocada (lo peor: corrígelo primero)
| Pregunta | Dio | Debe |
|---|---|---|
| que pasa si un jugador juega en dos equipos | transferir | varias ligas/equipos (guía nueva; lee la regla real en `Players.tsx` y `supabase/migrations/*multi_league*`) |
| como le hago para que mis arbitros entren | asignar | invitar |
| puedo cambiar las reglas de la fifa | ifab | reglas |
| un jugador expulsado cuantos partidos | cancha | roja |
| puedo tener 2 ligas | liga | plan |
| puedo cobrar inscripcion a los equipos / como cobro a mis equipos | link / ambiguo | cobrar a equipos (guía nueva: qué hace y qué no hace Silkka; revisa Finanzas en `Dashboard.tsx` y los términos: Silkka no custodia el dinero de la liga) |
| como doy de baja un equipo | equipo | baja de equipo (lo que exista de verdad) |
| como cambio el logo de un equipo | transferir | escudo del equipo |
| como termino el torneo | vencido | terminar torneo (`Tournament.tsx`) |

## 2. Sin respuesta y debería haberla
aceptan oxxo · se fue el internet en el partido · como meto a los niños de la sub 12 · quien ve la curp · como cancelo mi plan (pago único, no hay suscripción que cancelar) · me equivoque en el marcador · como corrijo un acta aprobada · como borro un gol · que es silkka · quien eres / eres un robot · el portero puede agarrar el balon con la mano · que es la tarjeta azul · donde veo mis ingresos · quiero hablar con una persona · no me llego el correo · la camara no lee el qr · como cambio los puntos por victoria · se puede jugar en domingo (días de juego) · que necesito para empezar · como pongo patrocinadores (si el panel no lo ofrece, dilo y enlaza a contacto) · hay limite de edad.
Sí deben quedar sin respuesta: «quien gano el mundial», astronomía, asesoría legal, etc.

## 3. Cambio de fondo
- La coincidencia exacta de frases es demasiado frágil. Usa una puntuación con peso por rareza de la palabra (tipo IDF sobre pregunta + pistas + texto de la guía), raíces simples en español (plurales, conjugaciones frecuentes, diminutivos) y sinónimos, conservando las frases como bono. No copies las preguntas de esta lista como pistas literales para pasar la prueba: el motor debe generalizar.
- Tres niveles: **segura** → contesta; **dudosa** → «Quizá te sirva:» con las 2 o 3 guías más cercanas; **nada en común con el tema** → «Eso no lo sé todavía…». Cuando haya alguna palabra del tema, casi nunca debe llegar al tercer nivel. Es mejor «dudosa» que una respuesta equivocada.
- Lista las guías que falten mirando **todas** las pantallas del panel, del árbitro, de Mi cuenta y del portal.

## 4. Prueba
Agrega a `faq.test.ts` lo de arriba y **100 preguntas más, escritas antes de ajustar el motor**, repartidas en todos los temas. Informa cuántas acertó el motor en la primera corrida, antes de corregir (número real). Claude volverá a probar con otra lista que no verás.

`pnpm typecheck` y `pnpm test` en verde. Al final: cifras reales, guías nuevas y lo que no pudiste comprobar.
