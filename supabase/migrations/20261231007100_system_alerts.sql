-- L5 · Avisos de fallas. Cada 10 minutos la base revisa pagos, tareas automáticas, correos, espacio y fallas de
-- pantalla. Si un problema dura 10 minutos, escribe a los superadmins (una vez al día por problema) y lo muestra en
-- Superadmin → Negocio. Las fallas de pantalla llegan sin datos personales: ni quién, ni direcciones completas.

create table app.client_errors (
  signature bytea not null,
  day date not null default current_date,
  message text not null check (char_length(message) between 1 and 200),
  page text not null check (char_length(page) <= 60),
  hits integer not null default 1,
  last_seen timestamptz not null default now(),
  primary key (day, signature)
);
create table app.system_alerts (
  code text primary key check (code in ('payments', 'jobs', 'emails', 'space', 'screens')),
  detail text not null,
  since timestamptz not null default now(),
  notified_at timestamptz,
  resolved_at timestamptz
);
create table app.system_state (id boolean primary key default true check (id), checked_at timestamptz);
insert into app.system_state default values;
alter table app.client_errors enable row level security;
alter table app.client_errors force row level security;
alter table app.system_alerts enable row level security;
alter table app.system_alerts force row level security;
alter table app.system_state enable row level security;
alter table app.system_state force row level security;
revoke all on app.client_errors, app.system_alerts, app.system_state from public, anon, authenticated, service_role;

-- Límite de espacio del proyecto (500 MB en el plan gratuito de Supabase, 8,192 en Pro).
insert into public.platform_settings (key, value) values ('database.limit_mb', '500');
alter table public.platform_settings add constraint database_limit_mb_valid check (key <> 'database.limit_mb'
  or (jsonb_typeof(value) = 'number' and value::text ~ '^[1-9][0-9]{1,6}$'));
alter table app.email_log drop constraint email_log_kind_check,
  add constraint email_log_kind_check check (kind in ('step_up', 'contact_reply', 'notice', 'alert'));

create function app.clean_error(p text) returns text
language sql immutable set search_path = ''
as $$
  -- Fuera enlaces, correos, identificadores, números largos y lo que venga entre comillas; se conserva solo
  -- 'nombreDeVariable', que es lo que sirve para encontrar la falla.
  select left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    left(coalesce(p, ''), 1000), 'https?://\S+', '[enlace]', 'gi'),
    '\S+@\S+', '[correo]', 'g'),
    '''([A-Za-z_$][\w$]{0,40})''', '<\1>', 'g'),
    '"[^"]*("|$)|“[^”]*(”|$)|`[^`]*(`|$)|''[^'']*(''|$)', '[texto]', 'g'),
    '[\w-]*\d[\w-]{7,}', '[id]', 'g'),
    '[[:cntrl:][:space:]]+', ' ', 'g')), 200)
$$;

create function public.report_client_error(p_message text, p_page text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_message text := app.clean_error(p_message);
  -- Solo la sección (/panel, /l…): el resto puede llevar nombres, enlaces privados o códigos.
  v_page text := coalesce(substring(p_page from '^/[a-z-]{0,24}(?=/|$)'), '/');
begin
  if v_message = '' then return; end if;
  begin
    perform app.throttle_public('client_error', 5, 200, interval '1 hour');
  exception when raise_exception then return;
  end;
  insert into app.client_errors as e (signature, message, page)
  values (extensions.digest(v_page || ' ' || v_message, 'sha256'), v_message, v_page)
  on conflict (day, signature) do update set hits = e.hits + 1, last_seen = now();
end;
$$;
revoke all on function app.clean_error(text), public.report_client_error(text, text) from public, anon, authenticated, service_role;
grant execute on function public.report_client_error(text, text) to anon, authenticated;

-- La misma revisión de pagos que ya usaba el panel, ahora compartida.
create function app.payment_problem() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when app.billing_mode() = 'stripe_test' and app.stripe_key() is null then 'key'
    when not coalesce((select bool_or(active) from cron.job where jobname = 'silkka-pagos'), false)
      or coalesce((select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
           where j.jobname = 'silkka-pagos' and d.status = 'succeeded'), '-infinity') < now() - interval '15 minutes' then 'stopped'
    when (select failing_since from app.payment_runs) < now() - interval '15 minutes' then 'stripe'
    when exists (select from public.payment_orders where next_check_at < now() - interval '1 hour') then 'late' end
$$;
create or replace function public.admin_payment_monitor() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_problem text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  v_problem := app.payment_problem();
  return jsonb_build_object(
    'last_run', (select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
      where j.jobname = 'silkka-pagos' and d.status = 'succeeded'),
    'last_stripe', (select last_ok from app.payment_runs), 'ok', v_problem is null, 'problem', v_problem);
end;
$$;

create function app.database_mb() returns integer
language sql stable security definer set search_path = ''
as $$ select (pg_catalog.pg_database_size(current_database()) / 1048576)::integer $$;

create function app.system_problems() returns table (code text, detail text)
language sql stable security definer set search_path = ''
as $$
  select 'payments', case app.payment_problem()
    when 'key' then 'Falta la llave de Stripe: nadie puede pagar.'
    when 'stopped' then 'La revisión automática de pagos está detenida.'
    when 'stripe' then 'Stripe no responde a las revisiones de pagos.'
    else 'Hay pagos sin revisar desde hace más de una hora.' end
  where app.payment_problem() is not null
  union all
  select 'jobs', 'Una tarea automática está apagada o falló: ' || string_agg(replace(j.jobname, 'silkka-', ''), ', ' order by j.jobname) || '.'
  from cron.job j
  left join lateral (select d.status from cron.job_run_details d where d.jobid = j.jobid and d.status in ('succeeded', 'failed')
    order by d.start_time desc limit 1) r on true
  where j.jobname like 'silkka-%' and j.jobname <> 'silkka-pagos' and (not j.active or r.status = 'failed')
  having count(*) > 0
  union all
  select 'emails', 'En las últimas 24 horas no salieron ' || n || ' correos de Silkka.'
  from (select (select count(*) from public.contact_replies where delivery = 'failed' and created_at > now() - interval '1 day')
             + (select count(*) from public.org_notices where email_status in ('failed', 'partial') and created_at > now() - interval '1 day') as n) f
  where n >= 2
  union all
  select 'space', 'La base de datos usa ' || app.database_mb() || ' de ' || s.mb || ' MB.'
  from (select (value #>> '{}')::integer as mb from public.platform_settings where key = 'database.limit_mb') s
  where app.database_mb() >= s.mb * 0.8
  union all
  select 'screens', 'Una pantalla falló ' || sum(hits) || ' veces hoy.'
  from app.client_errors
  where day >= current_date - 1 and last_seen > now() - interval '1 hour'
  having sum(hits) >= 10
$$;

create procedure app.check_system()
language plpgsql security definer set search_path = ''
as $$
declare
  v_due text[];
  v_text text;
  v_to text;
  v_result jsonb;
  v_sent boolean := false;
begin
  insert into app.system_alerts as a (code, detail) select p.code, p.detail from app.system_problems() p
  on conflict (code) do update set detail = excluded.detail, resolved_at = null,
    since = case when a.resolved_at is null then a.since else now() end;
  update app.system_alerts set resolved_at = now()
  where resolved_at is null and code not in (select p.code from app.system_problems() p);
  delete from app.client_errors where day < current_date - 30;
  update app.system_state set checked_at = now();

  select array_agg(code), string_agg('- ' || detail, E'\n' order by code) into v_due, v_text from app.system_alerts
  where resolved_at is null and since <= now() - interval '10 minutes'
    and (notified_at is null or notified_at < now() - interval '24 hours');
  if v_due is null or not app.email_configured() then return; end if;
  for v_to in
    select lower(u.email) from public.platform_admins p join auth.users u on u.id = p.user_id
    where u.email_confirmed_at is not null and u.email not like '%.test' order by 1 limit 5
  loop
    continue when not app.email_reserve('alert', v_to);
    v_result := app.send_email('Silkka Sports <avisos@silkkasports.com.mx>', v_to, 'Silkka necesita atención',
      'Hola:' || E'\n\n' || 'La revisión automática encontró esto:' || E'\n\n' || v_text || E'\n\n'
        || 'Míralo en ' || app.site_url() || '/admin' || E'\n\n' || 'Si sigue igual, te avisamos otra vez mañana.' || E'\n\n' || 'Silkka Sports');
    v_sent := v_sent or coalesce((v_result ->> 'ok')::boolean, false);
  end loop;
  if v_sent then update app.system_alerts set notified_at = now() where code = any (v_due); end if;
end;
$$;

create function public.admin_system_status() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'checked_at', (select checked_at from app.system_state),
    'running', coalesce((select checked_at > now() - interval '30 minutes' from app.system_state), false),
    'problems', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'detail', detail, 'since', since) order by since)
      from app.system_alerts where resolved_at is null), '[]'),
    'errors', coalesce((select jsonb_agg(to_jsonb(e)) from (
      select page, message, sum(hits)::integer as hits, max(last_seen) as last_seen from app.client_errors
      where day > current_date - 7 group by page, message order by max(last_seen) desc limit 20) e), '[]'),
    'database_mb', app.database_mb(),
    'limit_mb', (select (value #>> '{}')::integer from public.platform_settings where key = 'database.limit_mb'));
end;
$$;

-- Para un vigilante externo: dice solo si la base responde y la revisión sigue corriendo.
create function public.health() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('ok', coalesce((select checked_at > now() - interval '30 minutes' from app.system_state), false))
$$;

revoke all on function app.payment_problem(), app.database_mb(), app.system_problems(), public.admin_system_status(), public.health()
  from public, anon, authenticated, service_role;
revoke all on procedure app.check_system() from public, anon, authenticated, service_role;
grant execute on function public.admin_system_status() to authenticated;
grant execute on function public.health() to anon, authenticated;

select cron.schedule('silkka-vigilancia', '*/10 * * * *', 'call app.check_system()');
