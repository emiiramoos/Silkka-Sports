# REQUEST-006 — Bloque A: Cuentas, invitaciones y legal básico

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa y lidera la UX) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E (Codex no tiene Docker ni Chromium) y corrige.
**Origen:** revisión de punta a punta (`docs/PRODUCT_EXPERIENCE.md` §3 y §5, hallazgos 1, 3, 4 y 5) y frente legal (`docs/LEGAL.md` L-01, L-02, L-04 y parte técnica 1–3). Decisiones del propietario: solo futbol al lanzar, Silkka operada por una **persona moral**, precios **con IVA incluido**.

## Objetivo
Que cada tipo de cuenta pueda **entrar y llegar a lo suyo**: el dueño invita a su staff, árbitros, entrenadores y jugadores con un enlace; cada persona crea su cuenta o usa la que ya tiene; recupera su contraseña sin ayuda; acepta el aviso de privacidad y los términos vigentes; y al entrar llega a su pantalla según su rol.

## Reglas no negociables (AGENTS.md y CLAUDE.md)
1. Una migración nueva: `supabase/migrations/20261204001000_accounts_invitations_legal.sql`. No edites migraciones existentes. (El armador de ligas, REQUEST-005, pasa a `20261204001100_league_builder.sql`.)
2. RLS habilitado **y forzado** en tablas nuevas; `SECURITY DEFINER` con `set search_path = ''` y nombres calificados. Reutiliza `app.has_org_role`, `app.org_is_writable`, `app.is_platform_admin`, `app.is_minor`, `app.audit_trigger`, `app.audit_payload` y `app.touch_updated_at`. No debilites políticas existentes ni el trigger que impide quitar al último propietario.
3. **Sin servicios de pago.** No hay proveedor de correo transaccional: la invitación se entrega como **enlace para copiar o compartir por WhatsApp** (`https://wa.me/?text=`). La recuperación de contraseña usa el correo de Supabase Auth (Mailpit en local). Nada de SMS.
4. Nunca `service_role` en `apps/web`. Datos ficticios. Español de México.
5. El frontend no es la barrera: todo permiso, alcance y validación vive en la BD.

## 1. Invitaciones (BD)
- Tabla `invitations`: `id`, `organization_id`, `role public.org_role`, `league_id null`, `team_id null`, `player_id null`, `email citext` (o `text` normalizado a minúsculas), `token_hash bytea unique`, `invited_by default auth.uid()`, `expires_at` (7 días), `accepted_by null`, `accepted_at null`, `revoked_at null`, `created_at`. CHECKs de coherencia: `player_id` solo con rol `player`; `team_id` obligatorio para `coach` y `player`; `league_id` solo en roles de liga.
- **El token nunca se guarda en claro:** `create_invitation(...)` genera 32 bytes aleatorios (`extensions.gen_random_bytes`), guarda `sha256` y **devuelve el token una sola vez**. Ninguna política ni vista expone `token_hash`.
- **Quién invita a quién** (en la BD):
  - `owner`: cualquier rol, incluidos `owner`, `league_admin` y `finance`.
  - `league_admin`: solo `coordinator`, `referee`, `coach` y `player` (nunca `owner`, `league_admin` ni `finance`).
  - Nadie más invita. Exige `app.org_is_writable`.
- `accept_invitation(p_token text)`:
  - Valida hash, no expirada, no revocada y no aceptada; bloquea la fila.
  - **El correo de la cuenta debe coincidir** con el invitado (sin distinguir mayúsculas) **y estar confirmado** (`auth.users.email_confirmed_at is not null`).
  - Crea la membresía con su alcance. Para `referee` crea o reactiva la fila de `referees` con `user_id`. Para `player` con `player_id` **reclama el perfil**: liga `athletes.user_id` si está vacío; si el atleta ya pertenece a otra cuenta, error claro.
  - **Menores:** si el jugador es menor o su fecha es desconocida (`app.is_minor`), rechaza con "Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente)". No se crean cuentas de menores (L-05 pendiente).
  - Es de un solo uso e idempotente para la misma cuenta. Todos los errores van en español y **no revelan** si una organización o un correo existen.
- `revoke_invitation(p_id)` y lista de pendientes para quien puede invitar, sin el hash.
- Auditoría de crear, aceptar y revocar; el token nunca entra a `audit_log`.
- Límite anti-abuso: máximo 50 invitaciones pendientes por organización (configurable en `platform_settings`).

## 2. Legal básico (BD + páginas)
- `legal_documents`: `id`, `kind` (`privacy_notice | terms_organizer | terms_user`), `version`, `title`, `body` (Markdown sencillo), `status` (`draft | approved`), `legal_review_pending bool default true`, `published_at`. Única por (`kind`, `version`). Lectura **pública** (`anon` y `authenticated`) solo de versiones publicadas; escritura solo superadmin; una versión publicada es **inmutable** (mismo patrón que `wellness_documents`).
- `legal_acceptances`: solo inserción (`user_id default auth.uid()`, `document_id`, `accepted_at`). Sin `UPDATE` ni `DELETE` para nadie, ni para `service_role`. Lectura: el propio usuario y superadmin.
- RPC `accept_current_legal()` registra la aceptación de las versiones vigentes que la persona aún no tiene. RPC `my_pending_legal()` devuelve las que le faltan.
- **Requeridos:** `privacy_notice` y `terms_user` para todos; además, `terms_organizer` para quien es `owner` de alguna organización o la está creando. `create_organization` debe exigir que el dueño haya aceptado `terms_organizer` vigente.
- **Borradores (seed y migración con la v1 publicada):** redacta L-01 (aviso de privacidad integral), L-02 (términos para organizadores) y L-04 (términos de uso para usuarios), siguiendo `docs/LEGAL.md` §1 y §2:
  - Silkka como **responsable** de los datos de cuenta y Player Plus, y como **encargado** de los datos que el organizador captura.
  - Datos que se recaban y para qué; transferencias y remisiones (proveedores de infraestructura fuera de México); derechos de acceso, rectificación, cancelación y oposición, y cómo ejercerlos; menores; seguridad; cambios al aviso.
  - En los términos: Silkka es una plataforma de software y **no organiza partidos, no custodia fondos ni responde por lesiones, sedes o conducta de terceros**; planes, precios con IVA incluido, prueba, suspensión en solo lectura, exportación de datos al terminar, limitación de responsabilidad, y ley y tribunales mexicanos.
  - Encabezado de cada documento: **"Borrador pendiente de revisión legal"**. Datos de la empresa como `[POR DEFINIR: razón social]`, `[POR DEFINIR: domicilio]`, `[POR DEFINIR: correo de privacidad]`, `[POR DEFINIR: ciudad y estado]`. **No afirmes cumplimiento** de ninguna ley ni cites artículos.
- Páginas públicas `/legal/privacidad`, `/legal/terminos`, `/legal/terminos-usuarios` (texto desde la BD, versión y fecha visibles) y enlaces en el pie de página y en el registro.

## 3. Acceso (frontend)
1. **Registro:** casilla obligatoria "Acepto el Aviso de privacidad y los Términos de uso" con enlaces. Si llega desde un plan, también "Términos para organizadores". Si Supabase no devuelve sesión (confirmación de correo activa), muestra **"Revisa tu correo para confirmar tu cuenta"** con la opción de reenviar.
2. **Confirmación de correo encendida en local** (`supabase/config.jsonc`, `enable_confirmations: true`) para que la app maneje el caso real. Las cuentas del seed ya nacen confirmadas.
3. **"¿Olvidaste tu contraseña?"** → `resetPasswordForEmail` con `redirectTo` a `/restablecer`. En `/restablecer`, la persona escribe la nueva contraseña (mismas reglas: 10 caracteres, letras y números). El mensaje es el mismo exista o no el correo.
4. **Aceptación pendiente:** si `my_pending_legal()` devuelve documentos, una pantalla intermedia pide aceptarlos antes de continuar (también cuando cambie una versión).
5. **Destino al entrar** (`/inicio`):
   - superadmin → `/admin`;
   - una sola organización con rol de staff → `/panel/:org`;
   - solo árbitro → `/arbitro`;
   - solo jugador → `/player-plus` (hasta que exista "Mi perfil" en el bloque D);
   - varias organizaciones o roles → selector con tarjetas (organización, rol y a dónde lleva);
   - sin roles → elegir intención: "Organizar una liga" (onboarding), "Me invitaron" (pegar enlace) o "Soy jugador" (Player Plus).
6. **Invitación** `/invitacion#t=<token>` (el token va en el **fragmento**, que no viaja al servidor ni en el Referer): muestra organización, rol y alcance; si no hay sesión, "Crear cuenta" o "Ya tengo cuenta" con el correo prellenado; tras confirmar el correo y entrar, acepta y lleva al destino del rol. Si el correo no coincide, explícalo sin revelar el correo invitado completo.
7. **Panel → "Equipo de trabajo"** (dueño y admin. de liga): miembros con rol y alcance; invitar (correo, rol, liga o equipo, y jugador si aplica) → enlace con **Copiar** y **Compartir por WhatsApp**; pendientes con caducidad y **Revocar**; quitar miembros (respetando al último dueño). Muestra solo los roles que la persona puede invitar.
8. **Mi cuenta** `/cuenta`: nombre, correo (solo lectura), cambiar contraseña, **cerrar sesión en todos los dispositivos** (`signOut({ scope: "global" })`), documentos aceptados con versión y fecha, y enlaces legales.
9. Diseño: estilo actual (fondo oscuro, `--sk-volt-400`, Plus Jakarta Sans, botones píldora, `lucide-react`), **móvil primero**, sin desbordes a 360 px, objetivos táctiles de al menos 44 px, accesible con teclado y lector de pantalla. Tú lideras la UX: textos cortos y humanos.

## Pruebas obligatorias
- **BD** (`supabase/tests/invitations-legal.test.ts`):
  - El token funciona una sola vez.
  - Rechaza invitaciones expiradas, revocadas, con correo distinto o con correo sin confirmar.
  - `league_admin` no invita `owner` ni `finance`; coordinador, árbitro y usuario ajeno no invitan.
  - Organización ajena o sin escritura: error.
  - `token_hash` es ilegible para todos.
  - El árbitro aceptado ve sus partidos asignados (`app.is_assigned_referee`).
  - El jugador adulto reclama su perfil y después puede activar Player Plus.
  - El menor y la fecha desconocida se rechazan.
  - El atleta de otra cuenta no se reclama.
  - Las aceptaciones legales son inmutables (incluido `service_role`).
  - La versión publicada no se edita.
  - `create_organization` sin `terms_organizer` falla.
  - `anon` lee los documentos publicados y no los borradores.
- **Unitarias:** la función pura que decide el destino al entrar según roles (en `packages/shared`).
- **E2E** (`tests/e2e/smoke.mjs`; el buzón de Mailpit está en `http://127.0.0.1:54324`):
  - El dueño invita a un árbitro ficticio; el árbitro abre el enlace, crea su cuenta, confirma el correo desde Mailpit, acepta los documentos y llega a `/arbitro`.
  - "Olvidé mi contraseña" de punta a punta con Mailpit.
  - Todo a 360 px y en escritorio, sin desbordes.
- Ajusta los pasos E2E existentes si la pantalla de aceptación los interrumpe (el seed puede dejar aceptadas las versiones vigentes para las cuentas de demostración).

## Documentación
Actualiza `DATABASE`, `PERMISSIONS` (quién invita a quién), `SECURITY` (token con hash, correo confirmado, fragmento), `LEGAL` (estado de L-01, L-02, L-04 y parte técnica 1–3), `PRODUCT_EXPERIENCE` (marca lo resuelto), `BACKLOG` (T-08 resuelto en parte: correo transaccional pendiente como gasto), `CHANGELOG` y `HANDOFF`.

## Entrega
`pnpm typecheck` y `pnpm test`. Actualiza `packages/types/src/database.ts` a mano con el mismo formato. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
