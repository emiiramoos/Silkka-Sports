-- S-02 · Corrección de 5000 (revisión de Claude).
-- `app.throttle_public` toma un candado GLOBAL por bucket que dura toda la transacción. En el
-- contacto, el bucket `captcha` se registraba antes de llamar a Cloudflare, así que ese candado
-- seguía tomado durante la llamada HTTP (hasta 3 s): todos los envíos del sitio quedaban en fila y un
-- bot con tokens falsos podía frenar a los demás. Ahora el límite previo al captcha es solo por IP,
-- con un candado por (bucket, IP): cada conexión espera únicamente a sí misma.
-- Sin IP de Cloudflare (desarrollo local) no hay a quién limitar y no se registra nada.

create function app.throttle_ip(p_bucket text, p_per_ip integer, p_window interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_key bytea := app.client_ip_hash();
begin
  if v_key is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('silkka-throttle:' || p_bucket || ':' || encode(v_key, 'hex'), 0));
  if (select count(*) from app.public_attempts
      where bucket = p_bucket and key_hash = v_key and tried_at >= clock_timestamp() - p_window) >= p_per_ip then
    raise exception 'Recibimos demasiados mensajes desde tu conexión. Intenta más tarde.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into app.public_attempts (bucket, key_hash) values (p_bucket, v_key);
end;
$$;
revoke all on function app.throttle_ip(text, integer, interval) from public, anon, authenticated, service_role;

create or replace function public.submit_contact_message(
  p_name text, p_email text, p_kind text, p_message text,
  p_phone text default null, p_website text default null, p_captcha_token text default null
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if coalesce(p_website, '') <> '' then return 'ok'; end if;

  if coalesce(char_length(btrim(p_name)), 0) not between 1 and 100
    or coalesce(char_length(v_email), 0) not between 3 and 254
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$'
    or coalesce(char_length(btrim(p_phone)), 0) > 32
    or p_kind is null or p_kind not in ('organizer', 'player', 'partnership', 'other')
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 3000
  then
    raise exception 'Revisa los campos del formulario.' using errcode = '22023';
  end if;

  if app.captcha_configured() then
    perform app.throttle_ip('captcha', 10, interval '10 minutes');
    if not app.captcha_ok(p_captcha_token, 'contact') then return 'captcha'; end if;
  end if;

  -- Los candados globales se toman solo después de hablar con Cloudflare.
  perform app.throttle_public('contact', 5, 200, interval '1 hour');

  perform pg_advisory_xact_lock(hashtextextended('silkka-contact:' || v_email, 0));
  if (select count(*) from public.contact_messages
      where email = v_email and created_at >= statement_timestamp() - interval '1 hour') >= 3 then
    raise exception 'Alcanzaste el límite de mensajes. Intenta más tarde.' using errcode = 'P0001';
  end if;

  insert into public.contact_messages (name, email, phone, kind, message)
  values (btrim(p_name), v_email, nullif(btrim(p_phone), ''), p_kind, btrim(p_message));
  return 'ok';
end;
$$;
