# Versión de pruebas en internet (gratis)

Aprobada por el propietario el 2026-12-07. Solo datos ficticios. No es producción.

| Pieza | Servicio (plan gratis) | Identificador |
|---|---|---|
| Base de datos y acceso | Supabase, organización en plan Free | proyecto `xqvyzcrqjkiaiwgtolco` (us-east-2) |
| Página web | Cloudflare Worker gratuito | `silkka-pruebas` → https://silkka-pruebas.emiliorp-srch-uni.workers.dev |

- La página no se indexa (`X-Robots-Tag: noindex`). Solo lleva la llave **publicable** de Supabase.
- Las cuentas demo del seed tienen una contraseña distinta a la del código. El propietario la tiene; no se versiona. Se volvió a rotar el 2026-12-10 (a petición del propietario) y se le compartió solo por el chat.
- Auth: `mailer_autoconfirm` activado (el correo gratis de Supabase solo envía a miembros del equipo). Site URL y redirecciones apuntan al Worker.
- Supabase Free pausa el proyecto tras ~7 días sin uso; se reactiva desde el panel.
- Cloudflare Pages no se usa: su subida directa necesita un JWT temporal en `Authorization`, que el proxy del entorno reemplaza. El Worker incrusta los archivos y se sube solo con la llave de la cuenta.

## Actualizar
Desde un entorno con las llaves de `api.supabase.com` y `api.cloudflare.com` como secretos de red:

```bash
export NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt
SUPABASE_PROJECT_REF=xqvyzcrqjkiaiwgtolco node scripts/hosted/deploy-db.mjs   # migraciones nuevas
cd apps/web && npx vite build --mode hosted --outDir dist-hosted && cd ../..   # requiere apps/web/.env.hosted
CLOUDFLARE_ACCOUNT_ID=77aa67203dcdaba738d276fdc9938394 node scripts/hosted/deploy-worker.mjs
```

`apps/web/.env.hosted` (no versionado) lleva `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (llave publicable) y `VITE_BILLING_MODE=simulated`.
