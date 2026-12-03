# Silkka Sports

Plataforma SaaS multi-tenant para crear, administrar, organizar y monetizar ligas de fútbol (F7/F11). Los organizadores contratan una suscripción, sin costo de implementación. Jugadores, entrenadores, árbitros y aficionados la usan gratis.

> **Estado:** Fase 0 completada y Fase 1 en curso. Corre en desarrollo local con datos 100% ficticios. **No hay nada en producción ni cobros activos.**
> **Propiedad intelectual:** el repositorio es actualmente **público** por decisión del propietario (ver `docs/DECISIONS.md`, ADR-0009). Todos los derechos reservados (`UNLICENSED`).

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + Vite + TypeScript, PWA |
| Backend | Supabase (PostgreSQL 17, Auth, PostgREST, Storage) |
| Seguridad de datos | Row Level Security, RPC `SECURITY DEFINER`, auditoría por triggers |
| Lógica de dominio | `packages/shared` (calendarios, tablas, eliminatorias, estadísticas, cola offline, facturación) |
| Monorepo | pnpm workspaces |
| CI | GitHub Actions (plan gratuito) |

## Estructura

```text
apps/web/            App web (landing, portal público, paneles de organizador, árbitro y superadmin)
packages/shared/     Motor de dominio puro, con pruebas
packages/ui/         Sistema de diseño (tokens y componentes)
packages/types/      Tipos generados desde el esquema de la BD
supabase/migrations/ Migraciones SQL versionadas (fuente de verdad del esquema y la seguridad)
supabase/seed/       Datos ficticios (generados por scripts/generate-seed.ts)
supabase/tests/      Pruebas de aislamiento multi-tenant contra la API local real
tests/e2e/           Prueba de humo en navegador (Playwright)
docs/                Documentación oficial del proyecto
```

## Puesta en marcha local (gratis)

Requisitos: Node 22+, pnpm 10 y Docker.

```bash
pnpm install
```

```bash
pnpm db:start
```

```bash
pnpm db:reset
```

```bash
cp .env.example apps/web/.env.local
```

Completa `VITE_SUPABASE_ANON_KEY` con el valor de `pnpm exec supabase status -o env` (llave LOCAL). Luego:

```bash
pnpm dev
```

Abre http://localhost:5173. Las cuentas de prueba están en `docs/TESTING.md`.

## Pruebas

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm test:db
```

```bash
pnpm --filter @silkka/web build && pnpm --filter @silkka/web preview --port 4173
```

```bash
pnpm test:e2e
```

## Documentación

Empieza por [`docs/HANDOFF.md`](docs/HANDOFF.md) (estado actual) y [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Las instrucciones permanentes para agentes están en [`CLAUDE.md`](CLAUDE.md) y [`AGENTS.md`](AGENTS.md).
