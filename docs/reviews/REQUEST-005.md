# REQUEST-005 — Implementación: Armador de ligas

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa y diseña la UX) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E y corrige.
**Origen:** el propietario pidió "desarrollar bien el armador de ligas". Cubre BACKLOG T-01, T-03 y parte de T-02 y M13.

## Actualización (2026-12-07)
- **Prioridad: funcionalidad primero.** El propietario pidió terminar toda la funcionalidad y adaptar el diseño al final. Usa los componentes y estilos existentes del tema `day` de la app, limpios y accesibles, sin efectos nuevos.
- **Sedes:** la organización no es dueña de las canchas, sino que las renta o tiene convenios. Una sede tiene **una o varias canchas numeradas** (`venues.fields_count` ya existe). Captura nombre, dirección opcional, número de canchas y disponibilidad. Los convenios de Silkka con canchas (descuentos) son otro bloque y quedan fuera.
- **Permisos delegados (REQUEST-008):** usa `app.can(org, 'sports.manage')` donde aplique, además de `owner`/`league_admin`.
- **Router de datos (REQUEST-011):** registra las rutas nuevas en `main.tsx` con el router actual y agrega lo necesario a la vista previa (`apps/web/src/preview`) para que `build:preview` siga funcionando sin red.
- **E2E:** los 27 pasos existentes deben seguir pasando.

## Objetivo
Que un organizador, desde el celular o la computadora, arme una liga completa en minutos y sin ayuda: liga → temporada → competición → sedes y horarios → equipos → calendario → publicar. Después puede editar todo, y el calendario es regenerable mientras no haya partidos jugados.

## Reglas no negociables (AGENTS.md y CLAUDE.md)
1. Una migración nueva: `supabase/migrations/20261207001300_league_builder.sql`. Claude escribe en paralelo `20261207001400_credentials_checkin.sql` (credenciales y registro por QR): no la toques. No edites migraciones existentes.
2. RLS habilitado y forzado en tablas nuevas; `SECURITY DEFINER` con `set search_path = ''`. Revisa y reutiliza las políticas existentes de `leagues`, `seasons`, `competitions`, `venues`, `teams` y `matches`, los triggers de cupos (`app.enforce_plan_limits`), de escritura (`app.enforce_writable`), de integridad de partidos (`validate_match_teams`, `protect_match_result`, `block_reparent`) y `app.lock_match_for`. **No los debilites.**
3. Permisos: `owner` y `league_admin` de alcance organizacional crean y editan; `coordinator` no crea ligas; nadie fuera de la organización ve borradores. El frontend no es la barrera.
4. Límites del plan siempre desde la BD (`plans`), con mensajes claros ("17 de 20 equipos de tu plan").
5. El servidor **valida** el calendario: no confía en el cliente.
6. Solo datos ficticios. Sin servicios de pago.

## Modelo de datos (migración 1000)
- `organizations.timezone text not null default 'America/Mexico_City'` (zona IANA; CHECK contra `pg_timezone_names` o lista validada).
- `venue_availability`: `id`, `organization_id`, `venue_id`, `weekday smallint (0-6)`, `starts_at time`, `ends_at time`, CHECK `ends_at > starts_at`. RLS por organización.
- `matches.field_number smallint null` (cancha dentro de la sede; ≤ `venues.fields_count`, validado por trigger).
- En `competitions.rules` (jsonb, documentado): `match_duration_minutes` (por omisión 60 en F7 y 105 en F11, con descanso), `days_between_rounds`, `blackout_dates` (fechas sin partidos), `kickoff_slots` y `qualifiers` (equipos que pasan a liguilla).
- RPC `public.save_schedule(p_competition uuid, p_fixtures jsonb, p_replace boolean default false)`, transaccional:
  - Exige rol y escritura (`org_is_writable`). Bloquea la competición.
  - Si ya hay partidos y `p_replace`: solo si **ninguno** está en curso, capturado, aprobado o con eventos; borra los programados y vuelve a crear. Si no, error claro.
  - Valida cada partido: equipos activos de la liga de la competición, sede de la organización, `field_number` dentro de `fields_count`, horario dentro de la disponibilidad de la sede (en la zona de la organización), sin traslape en la misma sede y cancha considerando la duración, y ningún equipo con dos partidos que se traslapen. Error con el partido y el motivo.
  - Devuelve el número de partidos creados.

## Motor (packages/shared)
- Amplía `assignSlots` sin romper sus pruebas: duración de partido, varias canchas por sede, ventanas de disponibilidad por día de la semana, fechas bloqueadas y zona IANA (calcula el desfase con `Intl.DateTimeFormat`, considerando que México ya no usa horario de verano pero algunas zonas fronterizas sí). Si no cabe, error que diga cuántos partidos faltan por acomodar y sugiera agregar horarios o canchas.
- Formatos: todos contra todos, ida y vuelta (`roundRobin` existente), grupos (reparto serpentina con semilla y todos contra todos por grupo) y eliminatoria (`buildBracket`). La liguilla posterior a la fase regular queda fuera de esta entrega (BACKLOG).
- Pruebas unitarias de lo nuevo (traslapes, disponibilidad, fechas bloqueadas, zonas, grupos).

## Frontend
1. **Asistente** `/panel/:org/armar-liga` (pasos con progreso visible, botones Atrás/Siguiente, validación por paso, borrador guardado en `localStorage` para no perder lo capturado):
   1. Liga: nombre, F7/F11, rama, pública o privada, reglas (puntos por victoria, empate y derrota; criterios de desempate en orden; aprobación de resultados; amarillas para suspensión) con valores por omisión sensatos.
   2. Temporada: nombre y fechas.
   3. Competición: nombre, categoría y formato con explicación breve de cada uno.
   4. Sedes: elegir o crear, número de canchas, disponibilidad por día y horario, duración del partido y fechas bloqueadas.
   5. Equipos: alta rápida (pegar una lista, uno por renglón), color y nombre corto automáticos editables, contador contra el límite del plan.
   6. Calendario: vista previa por jornada (fecha, hora, sede, cancha), botón "Regenerar" (otra semilla), y aviso si no cabe con la sugerencia del motor.
   7. Revisión y publicación: resumen, crear todo (liga, temporada, competición, sedes, equipos y `save_schedule`) y enlace al portal público.
   Si un paso falla en el servidor, muestra el error en español y no deja datos a medias (usa RPC transaccional para la creación completa o deshaz lo creado).
2. **Edición posterior** desde el panel: ligas, temporadas, competiciones, sedes con disponibilidad y equipos (alta, edición y baja con `withdrawn`), y "Regenerar calendario" cuando se permita.
3. Diseño: estilo actual (fondo oscuro donde aplique, `--sk-volt-400`, Plus Jakarta Sans, botones píldora, `lucide-react`), **móvil primero**, sin desbordes a 360 px, objetivos táctiles ≥ 44 px, accesible con teclado y lector de pantalla. Tú lideras la UX: propón la experiencia más clara posible.

## Pruebas obligatorias
- BD (`supabase/tests/league-builder.test.ts`): `save_schedule` rechaza equipos de otra liga, sede ajena, cancha inexistente, horario fuera de disponibilidad, traslape de cancha y equipo con dos partidos simultáneos; no reemplaza un calendario con partidos jugados o con eventos; respeta `org_is_writable` y el rol (coordinador y usuario ajeno no); cupo de equipos del plan.
- Unitarias del motor.
- E2E: un organizador arma una liga F7 de 8 equipos con el asistente en 390 px y la ve en el portal público.

## Entrega
`pnpm typecheck` y `pnpm test`. Actualiza `packages/types/src/database.ts` y los documentos (DATABASE, PERMISSIONS, BACKLOG, CHANGELOG). **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
