# Despliegue

> **No hay despliegue en producción.** Publicar requiere aprobación del propietario (gasto y decisión).

## Entornos
| Entorno | Infraestructura | Estado |
|---|---|---|
| Local | Supabase CLI (Docker) + Vite | ✅ |
| CI | GitHub Actions: Supabase local efímero | ✅ (workflow `ci.yml`) |
| Staging | Supabase (Free o rama) + Cloudflare Pages Free | ⏳ Sin costo; requiere crear cuentas (decisión del propietario) |
| Producción | Supabase Pro + Cloudflare Pages + Workers | ⏳ Requiere gasto aprobado |

## Procedimiento previsto (producción)
1. Crear el proyecto de Supabase (región más cercana a MX) y guardar los secretos solo en el gestor de Cloudflare y GitHub.
2. `supabase link` y `supabase db push`, aplicando únicamente migraciones versionadas. El seed **no** se carga en producción.
3. Crear al primer superadmin manualmente (`insert into platform_admins`), con registro en auditoría.
4. Cloudflare Pages: build `pnpm --filter @silkka/web build && node scripts/hosted/write-headers.mjs apps/web/dist`, salida `apps/web/dist`, variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, y fallback SPA. El script genera `_headers` con CSP (hash del script en línea y origen de Supabase calculados del build), HSTS, COOP y demás encabezados; es la misma política que ya usa el sitio de pruebas.
5. Auth: URL del sitio, redirecciones, SMTP (Resend), confirmación de email y rate limits.
6. Respaldos: PITR o diarios en Supabase, más un dump lógico diario cifrado a R2 (Worker con cron).
7. **Restauración probada:** restaurar mensualmente el último dump en un proyecto temporal y verificar conteos (documentar el resultado).
8. Monitoreo: Sentry y alertas de uso de Supabase y Cloudflare.

## Rollback
Las migraciones son solo hacia adelante: un error se corrige con una nueva migración. El frontend se revierte al deploy anterior en Cloudflare Pages (un clic).
