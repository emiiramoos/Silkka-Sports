-- D-17d · Doble verificación del superadmin antes de cambiar lo que se ve en la página pública.
--
-- Paso 1 (web): «¿Estás seguro?». Paso 2 (aquí): un código de 6 dígitos que llega al correo
-- del superadmin. La BD es la barrera: sin una verificación vigente rechaza las escrituras de
-- planes, programas, categorías de la tienda, productos, costos, convenios y ajustes (margen).
--
-- * Del código solo se guarda el hash (bcrypt). Vence en 10 minutos y admite 5 intentos.
-- * Un código correcto abre una ventana de 15 minutos para guardar varios cambios seguidos.
-- * Máximo un código cada 30 segundos y 5 por hora por persona.
-- * Se activa solo cuando Resend está configurado (`app.email_configured()`), igual que el
--   captcha: sin llave no habría cómo entregar el código. Mientras tanto queda el «¿Estás seguro?».
-- * Las escrituras sin usuario (migraciones, seed, tareas del servidor) no se ven afectadas.

create table app.admin_step_up (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text,
  code_expires_at timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 5),
  last_sent_at timestamptz,
  sends_window_start timestamptz,
  sends_in_window integer not null default 0,
  verified_until timestamptz
);
alter table app.admin_step_up enable row level security;
alter table app.admin_step_up force row level security;
revoke all on app.admin_step_up from public, anon, authenticated, service_role;

-- ¿La sesión actual tiene que verificarse? Solo superadmins y solo con correo configurado.
create function app.step_up_required() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and app.is_platform_admin() and app.email_configured()
$$;
revoke all on function app.step_up_required() from public, anon, authenticated, service_role;

create function app.step_up_verified_until() returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select s.verified_until from app.admin_step_up s
  where s.user_id = auth.uid() and s.verified_until > now()
$$;
revoke all on function app.step_up_verified_until() from public, anon, authenticated, service_role;

-- Correo enmascarado para mostrar a dónde se mandó el código: em•••@gmail.com
create function app.mask_email(p_email text) returns text
language sql immutable set search_path = ''
as $$
  select left(split_part(p_email, '@', 1), 2) || '•••@' || split_part(p_email, '@', 2)
$$;
revoke all on function app.mask_email(text) from public, anon, authenticated, service_role;

-- Disparador por sentencia: corta la escritura si falta la verificación.
create function app.require_step_up() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.step_up_required() and app.step_up_verified_until() is null then
    raise exception 'Confirma el cambio con el código que te enviamos por correo.'
      using errcode = '42501', hint = 'verificacion_requerida';
  end if;
  return null;
end;
$$;
revoke all on function app.require_step_up() from public, anon, authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['plans', 'benefit_programs', 'benefit_categories', 'benefit_program_categories',
                           'store_products', 'store_product_costs', 'partner_agreements', 'platform_settings'] loop
    execute format('create trigger step_up_guard before insert or update or delete on public.%I '
                   'for each statement execute function app.require_step_up()', t);
  end loop;
end $$;

-- Estado para la web: si hace falta el código y hasta cuándo vale la verificación actual.
create function public.admin_step_up_status() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  return jsonb_build_object('required', app.step_up_required(), 'verified_until', app.step_up_verified_until());
end;
$$;
revoke all on function public.admin_step_up_status() from public, anon, authenticated, service_role;
grant execute on function public.admin_step_up_status() to authenticated;

-- Genera un código nuevo y lo manda al correo de la cuenta. Nunca devuelve el código.
-- status: 'sent' | 'not_required' | 'failed'
create function public.admin_request_step_up() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_row app.admin_step_up;
  v_code text;
  v_result jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if not app.step_up_required() then
    return jsonb_build_object('status', 'not_required');
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  if coalesce(v_email, '') = '' then
    raise exception 'Tu cuenta no tiene correo para recibir el código.' using errcode = '22023';
  end if;

  insert into app.admin_step_up (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_row from app.admin_step_up where user_id = v_uid for update;
  if v_row.last_sent_at > now() - interval '30 seconds' then
    raise exception 'Espera unos segundos antes de pedir otro código.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if v_row.sends_window_start > now() - interval '1 hour' and v_row.sends_in_window >= 5 then
    raise exception 'Pediste demasiados códigos. Intenta en una hora.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  v_result := app.send_email(
    'Silkka Sports <seguridad@silkkasports.com.mx>', v_email,
    'Tu código de verificación de Silkka Sports',
    'Tu código para confirmar cambios en el panel de Silkka Sports es:' || E'\n\n' || v_code || E'\n\n'
      || 'Vence en 10 minutos. Si no fuiste tú, no lo compartas con nadie, cambia tu contraseña y avisa al equipo de Silkka.');

  update app.admin_step_up set
    code_hash = case when (v_result ->> 'ok')::boolean then extensions.crypt(v_code, extensions.gen_salt('bf', 8)) end,
    code_expires_at = case when (v_result ->> 'ok')::boolean then now() + interval '10 minutes' end,
    attempts = 0,
    last_sent_at = now(),
    sends_window_start = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_window_start else now() end,
    sends_in_window = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_in_window + 1 else 1 end
  where user_id = v_uid;

  if v_result is null or not (v_result ->> 'ok')::boolean then
    return jsonb_build_object('status', 'failed', 'error', coalesce(v_result ->> 'error', 'sin servicio de correo'));
  end if;
  return jsonb_build_object('status', 'sent', 'email', app.mask_email(v_email), 'expires_at', now() + interval '10 minutes');
end;
$$;
revoke all on function public.admin_request_step_up() from public, anon, authenticated, service_role;
grant execute on function public.admin_request_step_up() to authenticated;

-- Revisa el código. No lanza error al fallar (el intento se perdería con el rollback):
-- devuelve {ok:false, reason, remaining}. Con el código correcto abre 15 minutos.
create function public.admin_verify_step_up(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row app.admin_step_up;
  v_until timestamptz;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select * into v_row from app.admin_step_up where user_id = v_uid for update;
  if not found or v_row.code_hash is null or v_row.code_expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired', 'remaining', 0);
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'remaining', 0);
  end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or extensions.crypt(p_code, v_row.code_hash) <> v_row.code_hash then
    update app.admin_step_up set attempts = attempts + 1,
      code_hash = case when attempts + 1 >= 5 then null else code_hash end
    where user_id = v_uid;
    return jsonb_build_object('ok', false, 'reason', case when v_row.attempts + 1 >= 5 then 'locked' else 'wrong' end,
                              'remaining', greatest(0, 4 - v_row.attempts));
  end if;

  v_until := now() + interval '15 minutes';
  update app.admin_step_up set code_hash = null, code_expires_at = null, attempts = 0, verified_until = v_until
  where user_id = v_uid;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (null, v_uid, true, 'admin_step_up_verified', 'admin_step_up', v_uid::text, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'verified_until', v_until);
end;
$$;
revoke all on function public.admin_verify_step_up(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_verify_step_up(text) to authenticated;
