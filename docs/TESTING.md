# Pruebas

## Suites
| Suite | Comando | Qué cubre |
|---|---|---|
| Unitarias de dominio | `pnpm test` | Calendario, slots, tabla y desempates, retirados, forfeit, sanciones, eliminatorias, estadísticas, cola offline, ciclo de suscripción, límites, fórmulas de margen, matriz de permisos |
| Aislamiento y permisos (integración) | `pnpm test:db` | API real local (GoTrue + PostgREST + RLS): anónimo, owner, coordinador, entrenador, árbitro, superadmin, suspensión, autoservicio |
| E2E de humo | `pnpm test:e2e` | Navegador real (Chromium), escritorio y móvil (Pixel 7): landing, portal, paneles y árbitro offline |
| Lint BD | `pnpm exec supabase db lint` | Funciones PL/pgSQL |

## Resultados reales registrados
**2026-12-03** (Supabase CLI 3.5.0, Postgres 17.12, Node 22):
- Unitarias: **36/36** ✔
- Aislamiento y permisos: **27/27** ✔. La primera ejecución detectó una recursión infinita de RLS (`42P17`) entre `players` y `athletes`; se corrigió con helpers `SECURITY DEFINER` y ahora pasa.
- E2E: **6/6** ✔. Las dos fallas iniciales eran selectores ambiguos de la prueba, no de la app.
- `supabase db lint`: sin hallazgos.
- Typecheck de todo el monorepo: sin errores.

**2026-12-04**, tras la revisión 001 de ChatGPT (migración 0400):
- Unitarias: **46/46** ✔ (10 nuevas: localía con impares, duplicados en el cuadro, empates sin resolver y enfrentamiento directo incompleto).
- Aislamiento y permisos: **53/53** ✔ (26 nuevas en `review-001.test.ts`). Un caso anterior se actualizó a propósito: `verify_credential` con un token ajeno ya no devuelve `42501`, sino cero filas, igual que un token inexistente (M10).
- E2E: **6/6** ✔ con el portal leyendo las vistas públicas.
- `supabase db lint`: sin hallazgos. Typecheck: sin errores.
- **No probado todavía:** la carrera por el último cupo entre dos transacciones simultáneas (el candado está implementado, pero no existe una prueba concurrente; Q-03).

## Datos ficticios
`pnpm seed:generate` → `supabase/seed/seed.sql` (determinista, semilla 20261203):
3 organizaciones (una por plan), 3 ligas, 60 equipos, 1,080 jugadores (~5% menores ficticios), 30 árbitros, 570 partidos (5 jornadas aprobadas por liga y la 6.ª capturada), ~800 eventos, finanzas, patrocinadores y comunicados.

### Cuentas de prueba (SOLO LOCAL)
Contraseña común: `SilkkaDemo2026`. Es una credencial **solo para el entorno local**, ya publicada en el seed; no debe existir en producción.

| Rol | Correo |
|---|---|
| Superadmin | `superadmin@demo.silkka.test` |
| Propietario | `owner.liga-del-valle@demo.silkka.test` (también `owner.academia-cumbres@…`, `owner.complejo-alameda@…`) |
| Coordinador | `coordinador.liga-del-valle@demo.silkka.test` |
| Entrenador | `entrenador.liga-del-valle@demo.silkka.test` |
| Árbitro | `arbitro.liga-del-valle@demo.silkka.test` |

## Pendientes (ver BACKLOG)
- Pruebas de carga (k6, gratuito) contra el entorno de staging: perfil de 10,000 visitantes al mes y 130 partidos al mes. **No se afirma capacidad hasta ejecutarlas.**
- Accesibilidad automatizada (axe-core) en E2E.
- Pruebas de regresión visual responsive (360/768/1366).
- Pruebas del ciclo de suscripción con webhooks de Stripe en modo test (requiere cuenta de Stripe, gratuita en modo test).
