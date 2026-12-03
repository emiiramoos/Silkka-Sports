# Sistema de diseño (v0 — PROVISIONAL)

> ⚠️ La identidad actual es **provisional** y está marcada en la UI ("Identidad provisional"). Pendiente: 1) archivos oficiales del logotipo de Silkka (propietario) y 2) propuesta de identidad de ChatGPT (responsable de UX/UI, BACKLOG D-01).

## Concepto provisional: "noche de estadio"
Tinta profunda, verde cancha y un acento lima de alta visibilidad, legible a pleno sol en la cancha. Las líneas de cal sirven como recurso gráfico (hero dibujado solo con CSS, sin imágenes).

## Tokens (`packages/ui/src/tokens.css`)
| Grupo | Tokens |
|---|---|
| Color de marca | `--sk-ink-*`, `--sk-pitch-*`, `--sk-volt-*`, `--sk-chalk-*` |
| Semánticos | `--sk-success`, `--sk-warning`, `--sk-danger`, `--sk-info`, `--sk-focus` |
| Superficies | `--sk-bg`, `--sk-surface`, `--sk-surface-2`, `--sk-border`, `--sk-text`, `--sk-text-muted` (con modo oscuro automático) |
| Marca del organizador | `--org-primary`, `--org-accent` (se sobrescriben por portal desde la BD) |
| Tipografía | `--sk-font-sans` (sistema), `--sk-font-display` (condensada; "Barlow Condensed" si se autohospeda) y escala `xs…hero` |
| Espaciado | Escala de 4 px: `--sk-space-1…8` |
| Forma y elevación | `--sk-radius-*`, `--sk-shadow-*` |
| Movimiento | `--sk-ease`, `--sk-dur*` (se anulan con `prefers-reduced-motion`) |
| Táctil | `--sk-touch: 48px` (objetivo mínimo en el panel arbitral) |

## Componentes (`packages/ui`)
Button (primary, accent, ghost, danger; lg; block) · Card · Badge (success, warning, danger, provisional) · Field (label + ayuda + error accesible) · Alert · EmptyState · Skeleton · ProvisionalBrand · tablas `.sk-table` (con números tabulares y `caption`) · marcador `.sk-score`.

## Accesibilidad (mínimos)
- Contraste AA en texto. Foco visible (3 px). Enlace para saltar al contenido.
- Tablas con `caption` y `th scope`. Pestañas con `role="tab"` y `aria-selected`.
- El marcador del árbitro usa `aria-live`.
- Respeta `prefers-reduced-motion` y `prefers-color-scheme`.
- Pendiente: auditoría automatizada con axe y prueba con lector de pantalla.

## Pendiente para ChatGPT (diseño)
Logotipo final (con el original del propietario), tipografía autohospedada, iconografía propia (sustituir emojis), gráficas, ilustraciones, motion, plantillas de redes sociales (OG images) y guía de voz y tono.
