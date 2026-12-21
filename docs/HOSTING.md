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

## Avisos de Stripe (modo de prueba) · T-11c

Después de publicar la base de datos y el Worker, una sola vez por entorno (se puede repetir sin problema):

```bash
SUPABASE_PROJECT_REF=xqvyzcrqjkiaiwgtolco CLOUDFLARE_ACCOUNT_ID=77aa67203dcdaba738d276fdc9938394 SITE_URL=https://silkka-pruebas.emiliorp-srch-uni.workers.dev node scripts/hosted/stripe-setup.mjs
```

- Genera la contraseña entre el Worker y la base de datos (nunca se imprime) y le dice a Stripe qué avisos mandar. `--renovar` la cambia sin cortar el servicio (tarda 45 s más); si falla a la mitad, se vuelve a correr.
- Requiere en el Vault `stripe_secret_key` (de prueba) y `stripe_webhook_secret`, y el destino ya creado en Stripe.
- `deploy-worker.mjs` conserva ese secreto en cada publicación.
- La revisión automática corre dentro de la base de datos (`pg_cron`): `select * from cron.job_run_details order by start_time desc limit 5`. Si Supabase pausa el proyecto por falta de uso, también se detiene.

## Anti-bots (Turnstile, gratis) · S-02

Protege registro, inicio de sesión, recuperación, reenvío de correo (captcha nativo de Supabase Auth) y el formulario de contacto (la BD valida el token, migraciones 5000 y 5010).

```bash
CLOUDFLARE_ACCOUNT_ID=77aa67203dcdaba738d276fdc9938394 SUPABASE_PROJECT_REF=xqvyzcrqjkiaiwgtolco node scripts/hosted/setup-turnstile.mjs            # 1) widget + llave pública en .env.hosted
# 2) reconstruir y publicar la web (pasos de «Actualizar») y comprobar que el widget aparece en /entrar y /contacto
CLOUDFLARE_ACCOUNT_ID=77aa67203dcdaba738d276fdc9938394 SUPABASE_PROJECT_REF=xqvyzcrqjkiaiwgtolco node scripts/hosted/setup-turnstile.mjs --enable   # 3) encender
# vuelta atrás: … setup-turnstile.mjs --disable
```

- La llave secreta nunca se imprime ni se versiona: va directo a Supabase Auth y a Vault (`turnstile_secret`).
- El token de Cloudflare del entorno necesita el permiso **Account → Turnstile → Edit** para crear el widget.
- Con el captcha encendido, cualquier script que inicie sesión en la versión de pruebas por API (sin navegador) dejará de funcionar.
