# Seguridad

## Controles implementados (verificados con pruebas)
| Control | Implementación | Prueba |
|---|---|---|
| Aislamiento multi-tenant | RLS en todas las tablas de cliente, FK compuestas `(organization_id, id)` y `FORCE RLS` | `tenant-isolation.test.ts` (27 casos) |
| Mínimo privilegio | Se revocan los grants por defecto de Supabase y se otorgan por tabla y operación | idem |
| Escalada de privilegios | Membresías: solo owner/league_admin; no se puede crear un owner desde league_admin; protección del último owner | "no puede auto-asignarse un rol" |
| Suscripción no editable por el cliente | Solo superadmin (RPC auditada) o backend con service role | "no puede cambiar su propia suscripción" |
| Funciones privilegiadas seguras | `SECURITY DEFINER` + `set search_path = ''` + nombres calificados; `supabase db lint` sin hallazgos | CI |
| Inyección SQL | Solo API parametrizada (PostgREST/RPC); sin SQL dinámico con datos de usuario | revisión |
| XSS | React escapa por defecto; los comunicados se renderizan como texto plano; prohibido `dangerouslySetInnerHTML` (AGENTS.md) | revisión |
| Datos de menores | Vista pública con iniciales y sin foto si no hay consentimiento | "protección de menores" |
| QR sin PII | Token opaco aleatorio; validación solo intra-organización | "valida credenciales QR" |
| Idempotencia offline | `UNIQUE (match_id, client_event_id)` | test BD + E2E |
| Auditoría | Triggers en tablas críticas e intervenciones de superadmin | "bloquea escrituras…" |
| Secretos | `.env*` ignorados; llaves locales leídas de `supabase status`; sin service role en frontend | `.gitignore` |
| Contraseñas | Mínimo 10 caracteres con letras y dígitos (GoTrue) | config |

## Pendiente antes de producción (BACKLOG)
- **Rate limiting:** límites de GoTrue (configurables en `config.jsonc`), más Cloudflare (WAF/rate limit) frente a los endpoints públicos y un límite por usuario en las RPC sensibles.
- Validación de archivos en Storage: tipos MIME permitidos, tamaño máximo, ruta `org_id/…` y políticas por organización.
- Headers de seguridad (CSP estricta, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) mediante `_headers` de Cloudflare Pages.
- MFA opcional para propietarios y obligatorio para superadmins.
- Verificación de email obligatoria en producción (`enable_confirmations`).
- Monitoreo (Sentry plan gratuito) y alertas.
- Dependabot y `pnpm audit` en la CI.
- Revisión externa de seguridad (presupuesto $5,000 MXN, Fase 7) y pentest de RLS.
- Política de retención y derechos ARCO (LFPDPPP), aviso de privacidad, consentimiento de tutores: revisión legal (Fase 7).

## Reporte de vulnerabilidades
Durante el desarrollo, reportar al propietario por un canal privado. No abrir issues públicos con detalles explotables (el repositorio es público).
