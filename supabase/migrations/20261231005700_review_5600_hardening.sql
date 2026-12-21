-- SEC-5600 · Arreglos de Claude a la revisión independiente de GPT (docs/pedidos/REVISION-5600.md).
-- Hallazgos 1, 2, 5, 6, 7, 8, 10, 11, 12 y 13. Los 3, 4 y 9 van en 5800 (GPT).
--
--  #1  La doble verificación queda atada a la sesión que pidió y confirmó el código
--      (`session_id` del JWT firmado). Otra sesión de la misma cuenta no hereda la ventana.
--  #2  Los avisos por correo llegan solo a quien los puede leer en el panel: propietario y
--      administrador general (sin liga ni equipo), igual que `app.has_org_role`.
--  #5  Vault `security_enforced` = 'true' (solo en el sitio publicado) hace que falte la llave
--      de Resend o de Turnstile cierre el paso en vez de abrirlo: sin Resend nadie cambia
--      precios; sin Turnstile el contacto se rechaza. En local sigue el comportamiento anterior.
--  #6  Cupo de correos: 50 al día para respuestas y avisos (Resend gratis da 100; quedan para
--      Auth y códigos) y máximo 5 al día por destinatario. Los códigos tienen su propio límite
--      por persona (5 por hora) y no gastan el cupo de los demás.
--  #7  Sin IP de Cloudflare el límite previo al captcha usa una cubeta compartida en vez de no
--      limitar. Se limpian los intentos viejos de esa cubeta.
--  #8  Correos de contacto solo con caracteres seguros (sin `?`, `&`, `%`…); títulos de aviso
--      sin caracteres de control (no llegan saltos de línea al asunto). La web solo enlaza
--      `mailto:` a direcciones seguras.
--  #10 El captcha exige `success` booleano verdadero; cualquier otra respuesta es rechazo.
--  #11 Los errores del proveedor se traducen a mensajes propios; nunca se copia su texto.
--  #12 Bitácora: respuesta del buzón (con resultado) y bloqueo del código por intentos.
--  #13 El validador de descuentos rechaza escalones con claves faltantes.
--  Extra: `app.site_url()` solo acepta https (o http local) sin ruta; si no, el dominio final.

-- ── Configuración estricta (#5) ─────────────────────────────────────────────────────────
create function app.security_enforced() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets
                 where name = 'security_enforced' and btrim(coalesce(decrypted_secret, '')) = 'true')
$$;
revoke all on function app.security_enforced() from public, anon, authenticated, service_role;

-- ── Liga del sitio validada ─────────────────────────────────────────────────────────────
create or replace function app.site_url() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when v ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?$' then v
    when v ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?$' then v
    else 'https://silkkasports.com' end
  from (select rtrim(lower(btrim(coalesce(
    (select decrypted_secret from vault.decrypted_secrets where name = 'site_url'), ''))), '/') as v) s
$$;
revoke all on function app.site_url() from public, anon, authenticated, service_role;

-- ── Doble verificación por sesión (#1, #5, #12) ─────────────────────────────────────────
alter table app.admin_step_up
  add column code_session uuid,
  add column verified_session uuid;
-- Las verificaciones vigentes no tenían sesión: se cierran.
update app.admin_step_up set verified_until = null, code_hash = null, code_expires_at = null;

create function app.current_session_id() returns uuid
language sql stable set search_path = ''
as $$
  select case when s ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then s::uuid end
  from (select lower(coalesce(auth.jwt() ->> 'session_id', '')) as s) x
$$;
revoke all on function app.current_session_id() from public, anon, authenticated, service_role;

create or replace function app.step_up_required() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and app.is_platform_admin()
    and (app.email_configured() or app.security_enforced())
$$;

create or replace function app.step_up_verified_until() returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select s.verified_until from app.admin_step_up s
  where s.user_id = auth.uid() and s.verified_until > now()
    and s.verified_session is not null and s.verified_session = app.current_session_id()
$$;

-- ── Correo: errores propios (#11) y cupo diario (#6) ────────────────────────────────────
create or replace function app.send_email(p_from text, p_to text, p_subject text, p_text text,
                                          p_reply_to text default null, p_html text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text;
  v_url text;
  v_status integer;
  v_content text;
  v_body jsonb;
  v_id text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if coalesce(v_key, '') = '' then return null; end if;
  select coalesce((select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'resend_api_url'),
    'https://api.resend.com/emails') into v_url;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
    select r.status, r.content into v_status, v_content
    from extensions.http((
      'POST', v_url,
      array[extensions.http_header('Authorization', 'Bearer ' || v_key)],
      'application/json',
      jsonb_strip_nulls(jsonb_build_object(
        'from', p_from, 'to', jsonb_build_array(p_to), 'subject', p_subject,
        'text', p_text, 'html', p_html, 'reply_to', p_reply_to))::text
    )::extensions.http_request) r;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'sin conexión con el servicio de correo');
  end;
  begin v_body := v_content::jsonb; exception when others then v_body := null; end;
  v_id := case when jsonb_typeof(v_body) = 'object' then v_body ->> 'id' end;
  if v_status between 200 and 299 and v_id ~ '^[A-Za-z0-9_-]{1,100}$' then
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;
  return jsonb_build_object('ok', false, 'error', case
    when v_status between 200 and 299 then 'respuesta no válida del servicio de correo'
    when v_status in (401, 403) then 'el servicio de correo rechazó la llave o el remitente'
    when v_status = 422 then 'el servicio de correo rechazó los datos del mensaje'
    when v_status = 429 then 'el servicio de correo alcanzó su límite; intenta más tarde'
    else 'el servicio de correo no respondió bien (HTTP ' || coalesce(v_status::text, '?') || ')' end);
end;
$$;

create table app.email_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('step_up', 'contact_reply', 'notice')),
  to_hash bytea not null,
  sent_at timestamptz not null default clock_timestamp()
);
create index email_log_sent on app.email_log (sent_at);
create index email_log_to on app.email_log (to_hash, sent_at);
alter table app.email_log enable row level security;
alter table app.email_log force row level security;
revoke all on app.email_log from public, anon, authenticated, service_role;

-- Aparta un lugar en el cupo antes de mandar. false = se alcanzó el límite (no se manda).
-- Si la transacción se deshace, el lugar se libera con ella.
create function app.email_reserve(p_kind text, p_to text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hash bytea := extensions.digest('silkka-mail:' || lower(btrim(coalesce(p_to, ''))), 'sha256');
begin
  perform pg_advisory_xact_lock(hashtextextended('silkka-email-quota', 0));
  delete from app.email_log where sent_at < clock_timestamp() - interval '2 days';
  if p_kind <> 'step_up' then
    if (select count(*) from app.email_log
        where kind <> 'step_up' and sent_at >= clock_timestamp() - interval '24 hours') >= 50 then
      return false;
    end if;
    if (select count(*) from app.email_log
        where to_hash = v_hash and kind <> 'step_up' and sent_at >= clock_timestamp() - interval '24 hours') >= 5 then
      return false;
    end if;
  end if;
  insert into app.email_log (kind, to_hash) values (p_kind, v_hash);
  return true;
end;
$$;
revoke all on function app.email_reserve(text, text) from public, anon, authenticated, service_role;

create or replace function public.admin_request_step_up()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session uuid := app.current_session_id();
  v_email text;
  v_row app.admin_step_up;
  v_code text;
  v_result jsonb;
  v_ok boolean;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if not app.step_up_required() then
    return jsonb_build_object('status', 'not_required');
  end if;
  if v_session is null then
    raise exception 'Vuelve a iniciar sesión para recibir el código.' using errcode = '42501';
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
  perform app.email_reserve('step_up', v_email);
  v_result := app.send_email(
    'Silkka Sports <seguridad@silkkasports.com.mx>', v_email,
    'Tu código de verificación de Silkka Sports',
    'Tu código para confirmar cambios en el panel de Silkka Sports es:' || E'\n\n' || v_code || E'\n\n'
      || 'Vence en 10 minutos. Si no fuiste tú, no lo compartas con nadie, cambia tu contraseña y avisa al equipo de Silkka.',
    null, app.email_template('step_up_code', jsonb_build_object('code', v_code)));
  v_ok := coalesce((v_result ->> 'ok')::boolean, false);

  update app.admin_step_up set
    code_hash = case when v_ok then extensions.crypt(v_code, extensions.gen_salt('bf', 8)) end,
    code_expires_at = case when v_ok then now() + interval '10 minutes' end,
    code_session = case when v_ok then v_session end,
    attempts = 0,
    last_sent_at = now(),
    sends_window_start = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_window_start else now() end,
    sends_in_window = case when v_row.sends_window_start > now() - interval '1 hour' then v_row.sends_in_window + 1 else 1 end
  where user_id = v_uid;

  if not v_ok then
    return jsonb_build_object('status', 'failed', 'error', coalesce(v_result ->> 'error', 'sin servicio de correo'));
  end if;
  return jsonb_build_object('status', 'sent', 'email', app.mask_email(v_email), 'expires_at', now() + interval '10 minutes');
end;
$$;

create or replace function public.admin_verify_step_up(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session uuid := app.current_session_id();
  v_row app.admin_step_up;
  v_until timestamptz;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select * into v_row from app.admin_step_up where user_id = v_uid for update;
  -- Un código pedido desde otra sesión no sirve aquí (cuenta como vencido, sin gastar intentos).
  if not found or v_row.code_hash is null or v_row.code_expires_at <= now()
     or v_session is null or v_row.code_session is distinct from v_session then
    return jsonb_build_object('ok', false, 'reason', 'expired', 'remaining', 0);
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'remaining', 0);
  end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or extensions.crypt(p_code, v_row.code_hash) <> v_row.code_hash then
    update app.admin_step_up set attempts = attempts + 1,
      code_hash = case when attempts + 1 >= 5 then null else code_hash end
    where user_id = v_uid;
    if v_row.attempts + 1 >= 5 then
      insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
      values (null, v_uid, true, 'admin_step_up_locked', 'admin_step_up', v_uid::text, '{}'::jsonb);
    end if;
    return jsonb_build_object('ok', false, 'reason', case when v_row.attempts + 1 >= 5 then 'locked' else 'wrong' end,
                              'remaining', greatest(0, 4 - v_row.attempts));
  end if;

  v_until := now() + interval '15 minutes';
  update app.admin_step_up set code_hash = null, code_expires_at = null, code_session = null, attempts = 0,
    verified_until = v_until, verified_session = v_session
  where user_id = v_uid;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (null, v_uid, true, 'admin_step_up_verified', 'admin_step_up', v_uid::text, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'verified_until', v_until);
end;
$$;

-- ── Respuestas del buzón (#6, #11, #12) ─────────────────────────────────────────────────
create or replace function public.reply_contact_message(p_message uuid, p_body text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_msg public.contact_messages;
  v_from text;
  v_text text;
  v_result jsonb;
  v_delivery text;
  v_reply uuid;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 5000 then
    raise exception 'Escribe una respuesta de hasta 5,000 caracteres.' using errcode = '22023';
  end if;
  select * into v_msg from public.contact_messages where id = p_message for update;
  if not found then raise exception 'Mensaje no encontrado' using errcode = 'P0002'; end if;

  v_from := app.contact_mailbox(v_msg.kind);
  if not app.email_configured() then
    v_result := null;
  elsif not app.email_reserve('contact_reply', v_msg.email) then
    v_result := jsonb_build_object('ok', false,
      'error', 'se alcanzó el límite diario de correos; contesta desde Gmail o intenta mañana');
  else
    v_text := 'Hola ' || v_msg.name || ':' || E'\n\n' || btrim(p_body) || E'\n\n' || 'Equipo de Silkka Sports'
      || E'\n\n' || '---' || E'\n' || 'Tu mensaje del '
      || to_char(v_msg.created_at at time zone 'America/Cancun', 'DD/MM/YYYY HH24:MI') || ':' || E'\n'
      || regexp_replace(v_msg.message, '(^|\n)', '\1> ', 'g');
    v_result := app.send_email('Silkka Sports <' || v_from || '>', v_msg.email,
      'Respuesta a tu mensaje · Silkka Sports', v_text, v_from,
      app.email_template('contact_reply', jsonb_build_object(
        'body', 'Hola ' || v_msg.name || ':' || E'\n\n' || btrim(p_body) || E'\n\n' || 'Equipo de Silkka Sports',
        'original', v_msg.message)));
  end if;
  v_delivery := case when v_result is null then 'manual' when coalesce((v_result ->> 'ok')::boolean, false) then 'sent' else 'failed' end;

  insert into public.contact_replies (message_id, body, from_address, delivery, provider_id, error, sent_by)
  values (v_msg.id, btrim(p_body), v_from, v_delivery, v_result ->> 'id', v_result ->> 'error', auth.uid())
  returning id into v_reply;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (null, auth.uid(), true, 'contact_reply', 'contact_replies', v_reply::text,
          jsonb_build_object('message_id', v_msg.id, 'delivery', v_delivery));
  if v_delivery <> 'failed' then
    update public.contact_messages set status = 'answered' where id = v_msg.id;
  end if;
  return v_delivery;
end;
$$;

-- ── Avisos: mismos destinatarios que lectores (#2), asunto limpio (#8), cupo (#6) ───────
create or replace function public.admin_send_org_notice(p_org uuid, p_kind text, p_title text, p_body text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_org_name text;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_email text;
  v_result jsonb;
  v_sent integer := 0;
  v_failed integer := 0;
  v_status text;
  v_label text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select o.name into v_org_name from public.organizations o where o.id = p_org;
  if v_org_name is null then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;
  if p_kind is null or p_kind not in ('reminder', 'billing', 'plan_ending', 'conduct', 'general') then
    raise exception 'Tipo de aviso no válido' using errcode = '22023';
  end if;
  if char_length(v_title) not between 3 and 120 or v_title ~ '[[:cntrl:]]' then
    raise exception 'El título debe tener entre 3 y 120 caracteres, en una sola línea' using errcode = '22023';
  end if;
  if char_length(v_body) not between 1 and 4000 then
    raise exception 'El mensaje debe tener entre 1 y 4,000 caracteres' using errcode = '22023';
  end if;

  insert into public.org_notices (organization_id, kind, title, body, created_by)
  values (p_org, p_kind, v_title, v_body, v_uid)
  returning id into v_id;

  v_label := case p_kind
    when 'reminder' then 'Recordatorio' when 'billing' then 'Cobro'
    when 'plan_ending' then 'Fin de plan' when 'conduct' then 'Malas prácticas'
    else 'Aviso' end;

  if not app.email_configured() then
    v_status := 'not_configured';
  else
    for v_email in
      select distinct lower(u.email)
      from public.memberships m
      join auth.users u on u.id = m.user_id
      where m.organization_id = p_org
        and m.role in ('owner', 'league_admin')
        and m.league_id is null
        and m.team_id is null
        and u.email is not null
      order by 1
      limit 10
    loop
      if not app.email_reserve('notice', v_email) then
        v_failed := v_failed + 1;
        continue;
      end if;
      v_result := app.send_email(
        'Silkka Sports <avisos@silkkasports.com.mx>', v_email,
        v_label || ': ' || v_title,
        'Hola:' || E'\n\n' || 'Silkka Sports te envió un aviso para ' || v_org_name || '.' || E'\n\n'
          || v_title || E'\n\n' || v_body || E'\n\n'
          || 'Míralo en tu panel: ' || app.site_url() || '/panel/' || p_org || '/avisos' || E'\n\n'
          || 'Si tienes dudas, responde a este correo.' || E'\n\n' || 'Silkka Sports',
        'soporte@silkkasports.com.mx',
        app.email_template('notice', jsonb_build_object(
          'title', v_title, 'body', v_body,
          'url', app.site_url() || '/panel/' || p_org || '/avisos')));
      if coalesce((v_result ->> 'ok')::boolean, false) then v_sent := v_sent + 1; else v_failed := v_failed + 1; end if;
    end loop;
    v_status := case
      when v_sent = 0 and v_failed = 0 then 'no_recipients'
      when v_failed = 0 then 'sent'
      when v_sent = 0 then 'failed'
      else 'partial' end;
  end if;

  update public.org_notices set emailed_count = v_sent, email_status = v_status where id = v_id;

  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, v_uid, true, 'org_notice_sent', 'org_notices', v_id::text,
          jsonb_build_object('kind', p_kind, 'emailed', v_sent, 'email_status', v_status));

  return jsonb_build_object('id', v_id, 'emailed', v_sent, 'email_status', v_status);
end;
$$;

-- ── Captcha estricto (#10) y sin IP (#7) ────────────────────────────────────────────────
create or replace function app.captcha_ok(p_token text, p_action text) returns boolean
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
  if coalesce(v_secret, '') = '' then return not app.security_enforced(); end if;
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

  return coalesce(
    v_status = 200
    and jsonb_typeof(v_body) = 'object'
    and (v_body -> 'success') = 'true'::jsonb
    and (v_body -> 'action') = to_jsonb(p_action),
    false);
end;
$$;

create or replace function app.throttle_ip(p_bucket text, p_per_ip integer, p_window interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  -- Sin IP de Cloudflare todas las peticiones comparten una sola cubeta.
  v_key bytea := coalesce(app.client_ip_hash(), extensions.digest('silkka-ip:sin-ip', 'sha256'));
begin
  perform pg_advisory_xact_lock(hashtextextended('silkka-throttle:' || p_bucket || ':' || encode(v_key, 'hex'), 0));
  delete from app.public_attempts
  where bucket = p_bucket and key_hash = v_key and tried_at < clock_timestamp() - interval '24 hours';
  if (select count(*) from app.public_attempts
      where bucket = p_bucket and key_hash = v_key and tried_at >= clock_timestamp() - p_window) >= p_per_ip then
    raise exception 'Recibimos demasiados mensajes desde tu conexión. Intenta más tarde.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into app.public_attempts (bucket, key_hash) values (p_bucket, v_key);
end;
$$;

-- ── Contacto: llave obligatoria en el sitio publicado (#5) y correo seguro (#8) ─────────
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
    or v_email !~ '^[a-z0-9._+-]+@[a-z0-9-]+([.][a-z0-9-]+)+$'
    or coalesce(char_length(btrim(p_phone)), 0) > 32
    or p_kind is null
    or p_kind not in ('organizer', 'player', 'support', 'billing', 'privacy', 'complaint', 'partnership', 'other')
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 3000
  then
    raise exception 'Revisa los campos del formulario.' using errcode = '22023';
  end if;

  if app.captcha_configured() or app.security_enforced() then
    perform app.throttle_ip('captcha', 10, interval '10 minutes');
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

-- ── Descuentos por volumen (#13) ────────────────────────────────────────────────────────
create or replace function app.valid_volume_discounts(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  t jsonb;
  prev integer := 1;
begin
  if p is null then return true; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 6 then return false; end if;
  for t in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(t) is distinct from 'object'
      or jsonb_typeof(t -> 'min_categories') is distinct from 'number'
      or jsonb_typeof(t -> 'percent') is distinct from 'number' then return false; end if;
    if (t ->> 'min_categories') !~ '^\d+$' or (t ->> 'percent') !~ '^\d+$' then return false; end if;
    if (t ->> 'min_categories')::numeric > 1000 or (t ->> 'percent')::numeric > 90 then return false; end if;
    if (t ->> 'min_categories')::integer <= prev then return false; end if;
    prev := (t ->> 'min_categories')::integer;
  end loop;
  return true;
end;
$$;
