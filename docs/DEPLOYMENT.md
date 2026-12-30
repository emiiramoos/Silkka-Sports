# Despliegue

> **El sitio definitivo ya está publicado, escondido de los buscadores (2026-12-29): `https://silkkasports.com`.** Superadmin (paso 7) y dominio (paso 6) listos el 2026-12-30; falta abrirlo a los buscadores (paso 9). Crearlo, publicarlo y abrirlo requiere el visto bueno del propietario en cada paso marcado con 🔒.

## Entornos
| Entorno | Infraestructura | Estado |
|---|---|---|
| Local y CI | Supabase CLI (Docker) + Vite; GitHub Actions | ✅ |
| Pruebas | Supabase Free + Worker `silkka-pruebas`, datos ficticios (`docs/HOSTING.md`) | ✅ |
| Definitivo | Supabase Pro + Worker `silkka-sports`, sin datos de demostración | ✅ publicado en `silkkasports.com`, escondido de buscadores (base `mtevxzmpzwpgxlvobjcj`) |

`scripts/hosted/entorno.mjs` decide a cuál va cada script. Sin nada, va a pruebas. Para el definitivo hacen falta `SILKKA_ENTORNO=definitivo` y `SILKKA_APROBADO=si`. Los candados impiden cruzar las bases, cargar el seed en el definitivo y mostrar la versión de pruebas a los buscadores.

## Abrir el sitio definitivo (etapa 1: ligas invitadas, sin cobro en línea)
1. 🔒 El propietario contrata Supabase Pro en una organización **nueva** (la gratuita se queda con el sitio de pruebas) y crea el proyecto en `us-east-2`. El dominio web es `silkkasports.com` (confirmado).
2. Crear `apps/web/.env.definitivo` (no se versiona) con `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (llave publicable) y `VITE_BILLING_MODE=simulated`.
3. Preparar la terminal y la base:
   ```bash
   export SILKKA_ENTORNO=definitivo SILKKA_APROBADO=si SUPABASE_PROJECT_REF=<proyecto> SITE_URL=https://silkkasports.com CLOUDFLARE_ACCOUNT_ID=<cuenta>
   node scripts/hosted/deploy-db.mjs
   node scripts/hosted/instalar.mjs
   ```
   La base definitiva nace con el registro de cuentas cerrado: se abre solo en el paso 5, cuando el anti-bots ya funciona. `instalar.mjs` cierra las compras en línea (`billing.mode = invite`), apaga Player Plus, sube a 8 GB el espacio que vigila el sistema, rechaza contraseñas filtradas, guarda la dirección del sitio, enciende los candados y ajusta el acceso.
4. El propietario pega sus llaves en Supabase: `resend_api_key` en Vault. Nunca pasa por el chat ni por el código. Después, `node scripts/hosted/instalar.mjs --correos` conecta los correos de acceso a Resend.
5. Publicar la web, todavía escondida de los buscadores, y encender el anti-bots:
   ```bash
   node scripts/hosted/setup-turnstile.mjs
   (cd apps/web && npx vite build --mode definitivo --outDir dist-definitivo --emptyOutDir)
   node scripts/hosted/deploy-worker.mjs
   node scripts/hosted/setup-turnstile.mjs --enable
   node scripts/hosted/upload-media.mjs sitio
   ```
   `setup-turnstile.mjs --enable` abre el registro de cuentas y rechaza hacerlo si el anti-bots no quedó listo.
6. Conectar el dominio: agregar `silkkasports.com` a Cloudflare en plan gratuito, cambiar los servidores de nombres donde se compró y asignarlo al Worker `silkka-sports` (Workers → Settings → Domains). Después, repetir `instalar.mjs` con `SITE_URL=https://silkkasports.com`: mientras tanto los correos apuntan a la dirección `workers.dev`. Antes, revisar si el `.com` tiene correos o páginas en uso y copiar esos registros.
7. La persona superadmin crea y confirma su cuenta en el sitio. Después: `node scripts/hosted/instalar.mjs --superadmin <correo>`.
8. `node scripts/hosted/revisar.mjs` debe terminar en «Todo listo». No imprime secretos.
9. 🔒 Con el visto bueno: `node scripts/hosted/deploy-worker.mjs --abrir`. Se niega si queda algún pendiente.

## Respaldos
- **Diarios de Supabase:** incluidos en Pro. No copian las fotos ni los escudos.
- **Propio, cifrado:** `scripts/respaldo/respaldar.mjs` copia datos, cuentas y archivos en un `.tar.gpg` (AES-256). `restaurar.mjs` lo carga en una base **nueva** con las mismas migraciones y compara tabla por tabla. Requiere el cliente de PostgreSQL 17.
- `respaldar.mjs` se detiene si falta una foto; para copiar solo datos hay que pedirlo con `--solo-datos`. Nunca reemplaza un archivo anterior.
- `restaurar.mjs` comprueba todo antes de confirmar la carga y revisa cada foto byte por byte. Si se corta la subida de fotos, se repite con `--archivos`.
- No copia sesiones, códigos de verificación ni llaves de Vault: al restaurar se vuelven a poner y todos entran de nuevo con su contraseña.
- La clave `RESPALDO_CLAVE` va en un gestor de contraseñas del propietario. Sin ella no hay forma de abrir el archivo.
- Horario: `.github/workflows/vigilancia.yml`, apagado. 🔒 Encenderlo guarda copias cifradas de datos reales en GitHub; exige repositorio privado y decisión del propietario.
- Una vez al mes, restaurar el último respaldo en una base temporal y anotar el resultado en `docs/TESTING.md`.

## Avisos de fallas
- Cada 10 minutos `app.check_system()` revisa pagos, tareas automáticas, correos, espacio y fallas de pantalla. Si algo dura 10 minutos, escribe a los superadmins, máximo una vez al día por problema. De una falla de pantalla guarda solo el tipo de error y la sección, nunca texto escrito por alguien. Se ve en Superadmin → Negocio.
- Si se cae la base completa, ella misma no puede avisar. Para eso está la revisión externa por hora de `vigilancia.yml` (apagada) o un servicio gratuito como UptimeRobot que pregunte a `rpc/health`.

## Volver atrás
Las migraciones van solo hacia adelante: un error se corrige con otra migración. La web se regresa a la versión anterior desde Cloudflare → Workers → Deployments.
