# Skills del proyecto

Copiadas de [affaan-m/ECC](https://github.com/affaan-m/ECC) (commit `4adeee6`, licencia MIT; ver `LICENSE-ECC`), **sin modificar** y revisadas antes de incluirlas (2026-12-04): no contienen hooks, no hacen llamadas de red ni ejecutan comandos. El único script (`frontend-design-direction/scripts/check-evidence.js`) solo lee archivos locales.

| Skill | Para qué la usamos |
|---|---|
| `frontend-design-direction` | Dirección de diseño, estados de contenido (carga, vacío, error, parcial, éxito, permiso) y revisión renderizada |
| `design-system` | Auditoría de consistencia visual y de tokens sobre `packages/ui` |
| `accessibility` | WCAG 2.2 AA: contraste, foco, objetivos táctiles de 48 px para el panel arbitral |
| `postgres-patterns` | Índices, RLS y consultas en `supabase/` |
| `ui-ux-pro-max` | Inteligencia de diseño UI/UX para web y móvil: estilos, paletas, tipografías, 141 guías de UX y patrones por stack (React). Búsqueda local: `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<consulta>" --domain <dominio>` |

`ui-ux-pro-max` viene de [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (v2.15.0, commit `0cc7527`, MIT; ver `LICENSE-ui-ux-pro-max`). Se copió solo esa skill, sin `scripts/tests` (ejecutan subprocesos). Sus scripts consultan únicamente los CSV locales, sin red. No se instalaron las otras skills del repositorio: `design` genera logos con APIs de pago y el logo oficial lo entrega el propietario.

Reglas del proyecto que prevalecen sobre las skills:
- **Sin servicios de pago:** la sección opcional de UIZZE MCP de `frontend-design-direction` es de pago y **no se usa**.
- La investigación de competidores de `design-system` se hace solo con fuentes públicas; nunca se suben capturas, código ni datos del proyecto.
- Fuentes **autohospedadas**: no usar los enlaces a Google Fonts que genera `preview.py` de `ui-ux-pro-max` en la app.
- Las búsquedas de `ui-ux-pro-max` no incluyen datos privados del proyecto.
- ChatGPT (Codex) lidera el diseño; estas skills son una herramienta de apoyo, no reemplazan su revisión.
