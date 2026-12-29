# L8 · Revisión de seguridad de los links de prueba gratis (solo lectura)

No cambies archivos, no corras pruebas ni toques la base de datos. Lee `CLAUDE.md` y `AGENTS.md`.

Revisa `supabase/migrations/20261231007600_trial_links.sql` contra lo que ya existe (invitaciones en 6900 y posteriores, `start_license`,
`app.use_invite`, `app.my_invite`, `app.require_step_up`, `app.org_is_writable`, limpieza diaria, borrado de cuentas), y las pantallas
`apps/web/src/pages/TrialLink.tsx`, `AdminCourtesies.tsx`, `AdminTrial.tsx`, `apps/web/src/lib/account-flow.ts`, `components/TrialNotice.tsx`.

El propietario exige que cada link sea único, irrepetible y de UN SOLO uso. Busca, con un caso concreto para cada hallazgo:
1. Cualquier forma de usar un link dos veces, o de activar dos ligas con él: concurrencia, reintentos, cancelar y reabrir, borrar la cuenta, cambiar el correo de la cuenta, dos cuentas con el mismo correo.
2. Cualquier forma de adivinar, recuperar o filtrar un link (bitácora, errores, lista del superadmin, referrer, almacenamiento del navegador).
3. Que una liga siga escribiendo con la prueba vencida, o pueda moverse la fecha o el estado.
4. Permisos de las funciones nuevas (anon, authenticated, service_role), `search_path`, código por correo del superadmin.
5. Interbloqueos entre `claim_trial_link`, `start_license`, `admin_invite_league` y `admin_cancel_invite`.

Entrega una lista por gravedad (alta, media, baja) con archivo:línea, el caso y la corrección mínima. Si no hay hallazgos en un punto, dilo. No inventes.
