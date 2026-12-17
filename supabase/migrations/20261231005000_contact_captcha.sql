-- S-02 · Anti-bots (Cloudflare Turnstile, gratuito) en el formulario público de contacto.
--
-- El registro, el inicio de sesión, la recuperación y el reenvío de correo los protege el captcha
-- nativo de Supabase Auth (se activa en el proyecto con scripts/hosted/setup-turnstile.mjs).
-- El contacto no pasa por Auth: aquí la propia BD valida el token con Cloudflare.
--
-- Configuración (solo en el servidor, nunca en el repo ni en el frontend):
--   * Vault `turnstile_secret`: llave secreta del widget. Sin ella la verificación se omite, que es
--     lo que pasa en desarrollo local y en las pruebas E2E (no hay widget sin VITE_TURNSTILE_SITE_KEY).
--   * Vault `turnstile_verify_url` (opcional): solo para pruebas con un verificador simulado.
--
-- Decisiones:
--   * Falla cerrado: si Cloudflare no responde en 3 s o responde mal, el mensaje no entra.
--   * Un token vacío se rechaza sin llamar a Cloudflare.
--   * Cada intento con captcha cuenta en el límite por IP `captcha` (10 cada 10 minutos). Para que
--     los intentos fallidos también cuenten, el rechazo por captcha no lanza error (eso desharía el
--     registro del intento): la función devuelve 'captcha'. Si todo sale bien devuelve 'ok'.
--   * La acción del widget debe ser 'contact', para que no sirva un token de otra pantalla.

create extension if not exists http with schema extensions;

create function app.captcha_configured() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'turnstile_secret' and coalesce(decrypted_secret, '') <> '')
$$;
revoke all on function app.captcha_configured() from public, anon, authenticated, service_role;

create function app.captcha_ok(p_token text, p_action text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_secret text;
  v_url text;
  v_ip text;
  v_status integer;
  v_content text;
  v_body jsonb;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'turnstile_secret';
  if coalesce(v_secret, '') = '' then return true; end if;
  if coalesce(char_length(p_token), 0) not between 1 and 2048 then return false; end if;

  select coalesce(
    (select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'turnstile_verify_url'),
    'https://challenges.cloudflare.com/turnstile/v0/siteverify') into v_url;
  v_ip := nullif(btrim(coalesce(current_setting('request.headers', true), '{}')::json ->> 'cf-connecting-ip'), '');

  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '3000');
    select r.status, r.content into v_status, v_content
    from extensions.http_post(
      v_url,
      jsonb_strip_nulls(jsonb_build_object('secret', v_secret, 'response', p_token, 'remoteip', v_ip))::text,
      'application/json') r;
    v_body := v_content::jsonb;
  exception when others then
    return false;
  end;

  return v_status = 200
    and jsonb_typeof(v_body) = 'object'
    and (v_body ->> 'success') = 'true'
    and coalesce(v_body ->> 'action', '') = p_action;
end;
$$;
revoke all on function app.captcha_ok(text, text) from public, anon, authenticated, service_role;

drop function public.submit_contact_message(text, text, text, text, text, text);

create function public.submit_contact_message(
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
    perform app.throttle_public('captcha', 10, 1000000, interval '10 minutes');
    if not app.captcha_ok(p_captcha_token, 'contact') then return 'captcha'; end if;
  end if;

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
revoke all on function public.submit_contact_message(text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_contact_message(text, text, text, text, text, text, text) to anon, authenticated;
