# REQUEST-004 — Implementación: Player Plus (fase 1, sin costo)

**De:** Claude (líder técnico) · **Para:** ChatGPT/Codex (implementa) · **Fecha:** 2026-12-04
**Modo:** Codex escribe; Claude audita, ejecuta `pnpm test:db` y E2E (Codex no tiene Docker ni Chromium) y corrige.

## Decisiones del propietario (2026-12-04)
- Player Plus cuesta **$299 MXN/mes** (`benefit_programs.membership_price_cents = 29900`, programa `player_plus`) y conserva **5%** en Silkka (uso personal).
- Incluye un **plan semanal de entrenamiento, alimentación, hidratación, recuperación y sueño** ajustado al calendario real de partidos y a la posición del jugador.
- **Solo mayores de 18 años.** Los menores quedan fuera hasta que exista un proceso completo: respaldo científico y médico, aprobación de los padres o tutores y medidas de cautela (ver §Menores: solo se documenta, no se implementa).
- Cada recomendación explica **por qué** se recomienda y **en qué se fundamenta** (fuentes).
- La aplicación de las recomendaciones queda **bajo la responsabilidad de cada persona**, aun siendo mayor de edad: aceptación expresa y versionada antes de ver el plan.
- Próximamente: fotos profesionales de los partidos para Player Plus. **No se implementa**; solo se registra en BACKLOG.

## Reglas no negociables (AGENTS.md y CLAUDE.md)
1. Una sola migración nueva: `supabase/migrations/20261204000800_player_plus.sql`. No edites migraciones existentes.
2. RLS habilitado y **forzado** en todas las tablas nuevas. `SECURITY DEFINER` con `set search_path = ''` y nombres calificados. Reutiliza `app.is_minor(date)` (la fecha desconocida cuenta como menor), `app.is_platform_admin()`, `app.audit_trigger()`, `app.touch_updated_at()` y `app.audit_payload`.
3. **Sin IA de pago ni APIs externas.** El plan se arma con reglas deterministas sobre contenido revisado (costo marginal cero).
4. **Sin cobro real:** la activación es **simulada** (`platform_settings` `billing.mode = "simulated"`). Nada de Stripe en esta fase.
5. **Datos de salud mínimos:** no se piden peso, estatura, lesiones ni padecimientos. El cuestionario de aptitud se responde en el cliente y **no se guardan las respuestas**: solo la fecha en que la persona declaró estar apta o haber consultado a un médico.
6. El personal de la organización **no** ve si un jugador tiene Player Plus, ni sus consentimientos o cuestionarios. El superadmin ve membresías (para soporte) pero **no** ve cuestionarios.
7. Solo datos ficticios.

## Fundamento científico (restricción estricta)
- Usa **solo** estas referencias (sin URL ni DOI, para no inventar enlaces):
  1. Bull FC, et al. *World Health Organization 2020 guidelines on physical activity and sedentary behaviour.* Br J Sports Med, 2020.
  2. Thomas DT, Erdman KA, Burke LM. *Nutrition and Athletic Performance* (posicionamiento conjunto ACSM, Academy of Nutrition and Dietetics y Dietitians of Canada). Med Sci Sports Exerc, 2016.
  3. Collins J, et al. *UEFA expert group statement on nutrition in elite football.* Br J Sports Med, 2021.
  4. Maughan RJ, et al. *IOC consensus statement: dietary supplements and the high-performance athlete.* Br J Sports Med, 2018.
  5. Sawka MN, et al. *ACSM position stand: Exercise and fluid replacement.* Med Sci Sports Exerc, 2007.
  6. Soligard T, et al. *Comprehensive warm-up programme to prevent injuries in young female footballers* (FIFA 11+). BMJ, 2008.
  7. Hirshkowitz M, et al. *National Sleep Foundation's sleep time duration recommendations.* Sleep Health, 2015.
- No inventes cifras que la fuente no respalde. Recomendaciones generales y prudentes (rangos amplios y "consulta a un profesional"). **Nada** de restricción calórica, dietas para bajar de peso, suplementos (más allá de decir que requieren evaluación profesional, ref. 4), medicamentos ni diagnósticos.
- No copies cuestionarios con derechos de autor (p. ej., PAR-Q+). Redacta preguntas propias de aptitud general (dolor en el pecho al hacer ejercicio, mareos o desmayos, diagnóstico cardiaco, presión alta sin control, lesión o cirugía reciente, embarazo, indicación médica de no hacer ejercicio) y márcalas como pendientes de revisión médica.
- Todo el contenido del seed queda en `review_status = 'draft'` y la UI lo muestra con el aviso **"Contenido de ejemplo pendiente de validación profesional"**. Solo un superadmin puede marcarlo `approved`, y para eso debe registrar el nombre y la cédula profesional del revisor (CHECK en BD).

## Modelo de datos (migración 0800)
- `wellness_documents`: `id`, `kind` (`responsibility_terms`), `version int`, `title`, `body`, `status` (`draft|approved`), `legal_review_pending bool default true`, `published_at`. Única por (`kind`, `version`). Lectura para `authenticated` de la versión vigente; escritura solo superadmin. El texto del seed lleva **"Borrador pendiente de revisión legal"** y dice, en lenguaje claro: el contenido es informativo y general, no sustituye una consulta médica o nutricional, la persona decide aplicarlo bajo su responsabilidad, debe suspender y consultar ante dolor o malestar, y Silkka no diagnostica ni trata.
- `wellness_consents` (solo inserción): `id`, `user_id default auth.uid()`, `document_id`, `accepted_at`. Sin `UPDATE` ni `DELETE` para nadie. Lectura: solo el propio usuario.
- `wellness_readiness` : `user_id pk default auth.uid()`, `declared_fit_at timestamptz`, `medical_clearance_declared_at timestamptz null`. Lectura y escritura: solo el propio usuario. **Sin** política para superadmin ni para la organización. Excluida de la auditoría o con el contenido completamente redactado.
- `player_plus_memberships`: `id`, `user_id unique`, `athlete_id`, `status` (`active|cancelled|expired`), `billing_mode` (`simulated`), `price_cents` (instantánea), `started_at`, `current_period_end`, `cancelled_at`. Lectura: el propio usuario y superadmin. Inserción y cambios **solo** vía RPC.
- `wellness_content`: `id`, `slug unique`, `category` (`training|nutrition|hydration|recovery|sleep`), `day_from int`, `day_to int` (días respecto al partido: −5 a +2; 0 = día de partido), `positions text[] null` (`POR|DEF|MED|DEL`; nulo = todas), `audience` (`adult`; `minor` reservado y **nunca** servido), `title`, `instructions`, `rationale` (el "por qué"), `references jsonb` (arreglo de índices o títulos de la lista anterior; CHECK que no esté vacío), `precautions`, `review_status`, `reviewer_name`, `reviewer_license`, `reviewed_at`, `version`, `is_active`. CHECK: si `approved` entonces revisor, cédula y fecha no nulos. Lectura: solo usuarios con membresía activa (`app.has_player_plus()`) y superadmin; escritura solo superadmin.
- Funciones:
  - `app.player_plus_eligible(p_user uuid)`: el usuario tiene atleta con al menos un registro de jugador y **ningún** registro con `app.is_minor(birthdate)` (fecha nula = menor).
  - `app.has_player_plus()`: membresía `active` y `current_period_end >= now()`.
  - `public.activate_player_plus()`: exige elegibilidad (si no, `42501` con mensaje "Player Plus está disponible para mayores de 18 años"), consentimiento de la versión vigente de los términos y `wellness_readiness.declared_fit_at` o `medical_clearance_declared_at` no nulos; crea o reactiva la membresía simulada por 30 días con el precio de `benefit_programs`.
  - `public.cancel_player_plus()`.
  - `public.my_upcoming_matches(p_days int default 14)`: partidos programados de los equipos del atleta del usuario (fecha, hora, rival, sede pública), solo para quien tiene membresía activa.

## Motor (packages/shared/src/wellness.ts)
Función pura `buildWeeklyPlan({ today, matches, position, content })` → 7 días, cada uno con su desfase respecto al partido más cercano (`MD-3`, `MD`, `MD+1`, etc.) y las piezas de contenido que aplican por categoría y posición. Reglas: el día posterior a un partido manda sobre la preparación del siguiente; con dos partidos en ≤3 días, prioriza recuperación; sin partidos en la ventana, semana base de mantenimiento. Nunca usa contenido `minor`. Pruebas unitarias de esas reglas.

## Frontend
1. `/player-plus` (pública): qué incluye ($299, 5% en Silkka, plan semanal por calendario y posición, fundamento de cada recomendación, "Próximamente: fotos profesionales de tus partidos"), aviso "Solo mayores de 18 años" y botón de activación.
2. Flujo de activación (con sesión): elegibilidad → cuestionario de aptitud (si alguna respuesta es "sí": "Consulta a un médico antes de usar el plan" y solo permite continuar con la declaración de que ya tiene autorización médica) → términos de responsabilidad (texto completo, casilla obligatoria, versión visible) → activación simulada.
3. "Mi plan": semana día por día (móvil primero), tarjetas con título, instrucciones, **"Por qué"**, **"Fundamento"** (referencias), **"Precauciones"**, aviso de contenido pendiente de validación cuando sea `draft` y pie fijo: "Recomendaciones generales e informativas. Aplicarlas es tu decisión y responsabilidad. No sustituyen una consulta médica. Suspende la actividad y consulta a un profesional ante dolor o malestar."
4. Superadmin: CRUD de contenido con revisión (nombre y cédula obligatorios para aprobar), versiones de términos y lista de membresías (sin cuestionarios).
5. Estilo actual (fondo oscuro, `--sk-volt-400`, Plus Jakarta Sans, botones píldora, `lucide-react`). Español de México. Accesible y sin desbordes a 360 px.

## Seed
~14 piezas `draft` (al menos una por categoría y desfase de −3 a +1, algunas por posición), términos v1 en borrador, y un jugador adulto ficticio con cuenta (`athletes.user_id`) y otro **menor** con cuenta, para las pruebas. Regenera con `pnpm seed:generate`.

## Pruebas obligatorias
- BD (`supabase/tests/player-plus.test.ts`): un menor o fecha desconocida no activa; sin términos o sin declaración de aptitud no activa; sin membresía no se lee el contenido; los consentimientos no se modifican ni borran; ni el superadmin ni el staff leen `wellness_readiness`; el staff no ve membresías; aprobar contenido exige revisor y cédula; solo superadmin escribe contenido y términos; `my_upcoming_matches` no devuelve partidos de equipos ajenos.
- Unitarias del motor.
- E2E: el adulto activa y ve su plan con "Por qué" y "Fundamento"; el menor ve el aviso de edad.

## Documentación
`docs/PLAYER_PLUS.md` con producto, límites, fundamento, responsabilidad y **§Menores (no implementado)**: verificación de identidad del tutor, consentimiento del tutor por versión y revocable, contenido exclusivo por edad validado por pediatría o medicina del deporte, sin dietas, conteo de calorías ni suplementos, y revisión legal previa. Actualiza BUSINESS_MODEL, DATABASE, PERMISSIONS, SECURITY, CHANGELOG y BACKLOG (fotos profesionales; validación profesional y revisión legal como posibles gastos que requieren aprobación del propietario).

## Entrega
`pnpm typecheck` y `pnpm test`. Actualiza `packages/types/src/database.ts`. **No hagas commit.** Resume archivos, decisiones y lo que no pudiste verificar.
