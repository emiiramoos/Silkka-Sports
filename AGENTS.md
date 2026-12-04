# AGENTS.md — Reglas para todos los agentes (Claude, ChatGPT/Codex y otros)

## Contexto
Silkka Sports es un SaaS multi-tenant comercial para ligas de fútbol. Una **organización** (cliente que paga) puede tener **varias ligas**; no confundir organización con liga. Producto en español (es-MX), importes en MXN y almacenados en **centavos**.

## Fuente de verdad
- GitHub es la fuente única de verdad. Lee primero `docs/HANDOFF.md`.
- Esquema y seguridad: `supabase/migrations/*.sql`. Lógica de dominio: `packages/shared`.
- Decisiones: `docs/DECISIONS.md` (ADR). No reabrir una decisión sin un ADR nuevo.

## Coordinación
- Antes de tocar un archivo, revisa `docs/BACKLOG.md` (columna Responsable) para evitar ediciones simultáneas.
- Trabaja en ramas propias (`claude/*`, `codex/*`). Nunca hagas push directo a `main`.
- Cambios críticos (migraciones, RLS, auth, facturación, datos personales) requieren revisión del otro agente.
- Registra en `docs/HANDOFF.md` lo que hiciste, lo que falta y las observaciones de revisión.
- **Claude es responsable final del código (acuerdo del propietario, 2026-12-04).** Claude puede editar cualquier parte del código cuando sea necesario, incluido el que proponga o escriba Codex. Todo cambio de Codex pasa por la revisión de Claude y por las pruebas (`typecheck`, `test`, `test:db`, E2E). Si no cumple, Claude lo devuelve con observaciones concretas o lo corrige directamente, hasta que quede bien. Los desacuerdos de fondo se registran en HANDOFF y, si son de negocio, los decide el propietario.

## Prohibido
- Generar gastos, activar servicios de pago o cobros reales.
- Compartir secretos, llaves o datos personales (tampoco por el plugin de integración).
- Usar datos de personas reales. Los datos de prueba deben ser ficticios y marcados como tales.
- Desactivar u omitir pruebas para que la CI pase.
- Inventar resultados de pruebas, métricas o comunicaciones.
- Inyectar HTML de usuarios (`dangerouslySetInnerHTML`) sin sanitizar.
- Sustituir el logotipo oficial de Silkka por uno inventado: usar la marca provisional señalada.

## Calidad mínima por cambio
`pnpm typecheck`, `pnpm test`, `pnpm test:db` (si toca BD) y, para UI, una revisión en móvil (360px) y escritorio, más la prueba de humo `pnpm test:e2e`.
