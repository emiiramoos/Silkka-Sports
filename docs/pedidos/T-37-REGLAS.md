# T-37 · Editor de reglas (Claude pide, GPT implementa) · 2026-12-22

El propietario: «las reglas serán las mismas de la FIFA por default; si hay alguna que no aplique se podrá editar en el editor de reglas». Tiene que ser **muy fácil, sin información de más, útil y profesional**. Lee `AGENTS.md` y `CLAUDE.md`.

**Solo toca `apps/web/src/` (menos `help/`, que lo trabaja otro GPT a la vez) y `packages/ui/src/`.** No toques `packages/shared`, `packages/types`, `supabase/`, `tests/`, `docs/`. No hagas commit, no uses Docker ni red. Sin dependencias nuevas.

## Ya está hecho (úsalo, no lo dupliques)
- `packages/shared/src/rulebook.ts`: `resolveRulebook(modality, leagueSettings, competitionRules)` → `{ rules, origin }`; `rulebookChanges`, `ruleText`, `isIfabRule`, `RULEBOOK_DEFAULTS`, `RULE_LIMITS`, `MAX_NOTES`, `MAX_NOTE_LENGTH`.
- RPC `save_rulebook({ p_league, p_competition: string | null, p_rules })`: guarda con `rulebookChanges(rules, base, scope)`. En liga, `base = RULEBOOK_DEFAULTS[modality]`. En torneo, `base = resolveRulebook(modality, league.settings).rules`. Requiere permiso `sports.manage`; los errores llegan con mensaje en español (usa `friendlyError`).
- RPC `match_rulebook({ p_match })`: reglas completas del partido, con `modality`. Si ya empezó, son las de ese momento; `null` si se jugó antes de existir el reglamento (entonces no muestres nada).

## Pantallas
1. **Editor** `pages/Rules.tsx`, ruta `panel/:orgId/reglas` (con `?liga=` y `?torneo=`), con `BackLink`, dentro de `RequireAuth` y `PreviewUnavailable` como sus vecinas.
   - `h1` «Reglas». Selector «Aplican a»: la liga completa o uno de sus torneos (si hay varias ligas, también la liga). Los torneos terminados o deshabilitados no se editan: muéstralos en lectura.
   - Grupos cortos: **Partido** (tiempo de juego, descanso, espera antes del default), **Jugadores y cambios** (en cancha, mínimo para jugar, cambios con «Sin límite», si quien sale puede volver), **En la cancha** (fuera de juego, segundos del portero con el balón en las manos, cuenta para saques de banda y de meta, expulsión temporal por amarilla, balón), **Tarjetas** (roja, doble amarilla, cada cuántas amarillas, partidos por acumulación), **Reglas propias** (lista de textos: agregar, editar, quitar).
   - Cada regla es una fila compacta: nombre, valor actual y control accesible (número con − y +, interruptor o selector). Solo cuando difiere de la base aparece la marca «Cambiada» y un botón «Usar regla FIFA» (si `isIfabRule`), «Usar sugerencia» (otra modalidad u otra regla) o «Usar la de la liga» (torneo). Nada de párrafos por regla.
   - Fútbol 11: una línea «Parte de las reglas oficiales que usa la FIFA». Fútbol 7 y rápido: «La FIFA no regula esta modalidad; estos valores son una sugerencia que puedes cambiar». Nunca digas «regla FIFA» en F7 ni rápido. Enlace a https://www.theifab.com/laws/ (nueva pestaña, `rel="noreferrer"`).
   - `play_minutes` es el total (2 tiempos iguales, valores pares, de 20 a 120): se edita por tiempo, p. ej. «45 min por tiempo».
   - Un solo «Guardar cambios», visible solo si hay cambios sin guardar (barra fija en celular que no tape contenido ni el botón flotante de ayuda), con «Descartar». Aviso al terminar: «Reglas guardadas. Aplican a los partidos que empiecen desde ahora.» Avisa antes de salir o cambiar de liga/torneo con cambios sin guardar. Tras guardar, recarga y conserva la selección. Los límites salen de `RULE_LIMITS`.
   - Sin permiso `sports.manage`: lectura, sin controles.
2. **Entradas**: «Reglas» en el menú del panel junto a Sanciones (mismo patrón y permisos), en `LeagueEditor.tsx` y en la sección `reglas` de `TournamentEditor.tsx` (muestra el resumen con `ruleText` en vez de solo suspensión y minutos; deja Puntos y Desempate; el enlace «Editar reglas» abre el torneo). En `Sanctions.tsx` agrega un enlace al editor sin quitar el formulario actual (lo usan pruebas).
3. **Árbitro** (`Referee.tsx`): descarga `match_rulebook` junto con la plantilla y guárdalo en el `CaptureSnapshot` para que funcione **sin señal**; una copia vieja sin el campo no debe fallar. Un `<details>` cerrado «Reglas del partido» bajo el marcador, con las reglas en una lista compacta y primero las propias. No debe estorbar la captura.
4. **Acta** (`MatchReportView.tsx` / `match-report.ts`): `loadMatchReport` trae también `match_rulebook`; si esa consulta falla, el resumen sigue. En la pestaña Resumen, un `<details>` «Reglas con las que se jugó». En el resumen público no se muestra.
5. **Portal** (`LeaguePortal.tsx`): `<details>` o sección «Reglas» con las del torneo elegido (`resolveRulebook` con `league.settings` y las reglas de la competencia; agrega `rules` a lo que carga `loadLeague` si falta). Respeta el diseño oscuro.

Un solo componente para mostrar reglas (`components/RulesList.tsx`) reutilizado en 2, 3, 4 y 5. En la interfaz blanca del panel usa los componentes de `packages/ui` y las clases existentes. 44 px mínimo por control, foco visible, etiquetas reales, sin desborde a 320 px, `prefers-reduced-motion`.

Conserva todos los nombres accesibles que ya usa `tests/e2e/smoke.mjs`. Agrega una prueba unitaria del editor (cambiar una regla, volver a la FIFA, guardar solo lo que cambió, reglas propias, lectura sin permiso). Antes de terminar: `pnpm typecheck` y `pnpm test`. Lista al final qué cambiaste por archivo y qué no pudiste comprobar.
