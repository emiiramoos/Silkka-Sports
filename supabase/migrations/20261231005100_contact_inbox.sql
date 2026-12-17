-- D-17a · Bandeja de mensajes de contacto ordenada por tipo, con respuesta por correo.
--
-- * Tipos de consulta nuevos para que cada mensaje caiga en su apartado: soporte, pagos y
--   facturación, privacidad, queja, además de organizador, jugador, alianzas y otro.
-- * Estados: new (abierto), answered (atendido, palomita verde), archived. «read» se retira:
--   los mensajes que estaban leídos vuelven a abiertos porque nadie los contestó.
-- * Respuestas: `reply_contact_message` guarda la respuesta y la envía con Resend desde la
--   dirección del área (privacidad@, soporte@, …) para que la conversación siga en el buzón del
--   propietario. Si Resend aún no está configurado devuelve 'manual' y la web abre Gmail.
-- * Envío de correo: `app.send_email` usa la extensión http y la llave de Vault
--   `resend_api_key` (la pega el propietario en el panel de Supabase; nunca pasa por el repo).
--   `resend_api_url` en Vault solo sirve para pruebas con un servidor simulado.

-- 1. Tipos y estados ----------------------------------------------------------------------
update public.contact_messages set status = 'new' where status = 'read';
alter table public.contact_messages drop constraint contact_messages_status_check;
alter table public.contact_messages add constraint contact_messages_status_check
  check (status in ('new', 'answered', 'archived'));
alter table public.contact_messages drop constraint contact_messages_kind_check;
alter table public.contact_messages add constraint contact_messages_kind_check
  check (kind in ('organizer', 'player', 'support', 'billing', 'privacy', 'complaint', 'partnership', 'other'));

-- 2. Envío de correo (Resend) ------------------------------------------------------------
create function app.email_configured() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> '')
$$;
revoke all on function app.email_configured() from public, anon, authenticated, service_role;

-- Devuelve null si no hay llave; si no, {ok, id | error}. Nunca expone la llave.
create function app.send_email(p_from text, p_to text, p_subject text, p_text text, p_reply_to text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text;
  v_url text;
  v_status integer;
  v_content text;
  v_body jsonb;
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
        'text', p_text, 'reply_to', p_reply_to))::text
    )::extensions.http_request) r;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'sin conexión con el servicio de correo');
  end;
  begin v_body := v_content::jsonb; exception when others then v_body := null; end;
  if v_status between 200 and 299 and v_body ? 'id' then
    return jsonb_build_object('ok', true, 'id', v_body ->> 'id');
  end if;
  return jsonb_build_object('ok', false, 'error', left(coalesce(v_body ->> 'message', 'HTTP ' || v_status), 200));
end;
$$;
revoke all on function app.send_email(text, text, text, text, text) from public, anon, authenticated, service_role;

-- Dirección del área que responde según el tipo de consulta.
create function app.contact_mailbox(p_kind text) returns text
language sql immutable set search_path = ''
as $$
  select case p_kind
    when 'privacy' then 'privacidad'
    when 'billing' then 'facturacion'
    when 'support' then 'soporte'
    when 'organizer' then 'ventas'
    when 'partnership' then 'ventas'
    else 'contacto' end || '@silkkasports.com.mx'
$$;
revoke all on function app.contact_mailbox(text) from public, anon, authenticated, service_role;

-- 3. Respuestas ----------------------------------------------------------------------------
create table public.contact_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.contact_messages(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  from_address text not null,
  delivery text not null check (delivery in ('sent', 'manual', 'failed')),
  provider_id text,
  error text,
  sent_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index contact_replies_message on public.contact_replies (message_id, created_at);
alter table public.contact_replies enable row level security;
alter table public.contact_replies force row level security;
revoke all on public.contact_replies from public, anon, authenticated, service_role;
grant select on public.contact_replies to authenticated;
create policy contact_replies_read on public.contact_replies for select to authenticated using (app.is_platform_admin());

create function public.reply_contact_message(p_message uuid, p_body text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_msg public.contact_messages;
  v_from text;
  v_text text;
  v_result jsonb;
  v_delivery text;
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
  v_text := 'Hola ' || v_msg.name || ':' || E'\n\n' || btrim(p_body) || E'\n\n' || 'Equipo de Silkka Sports'
    || E'\n\n' || '---' || E'\n' || 'Tu mensaje del '
    || to_char(v_msg.created_at at time zone 'America/Cancun', 'DD/MM/YYYY HH24:MI') || ':' || E'\n'
    || regexp_replace(v_msg.message, '(^|\n)', '\1> ', 'g');
  v_result := app.send_email('Silkka Sports <' || v_from || '>', v_msg.email,
    'Respuesta a tu mensaje · Silkka Sports', v_text, v_from);
  v_delivery := case when v_result is null then 'manual' when (v_result ->> 'ok')::boolean then 'sent' else 'failed' end;

  insert into public.contact_replies (message_id, body, from_address, delivery, provider_id, error, sent_by)
  values (v_msg.id, btrim(p_body), v_from, v_delivery, v_result ->> 'id', v_result ->> 'error', auth.uid());
  if v_delivery <> 'failed' then
    update public.contact_messages set status = 'answered' where id = v_msg.id;
  end if;
  return v_delivery;
end;
$$;
revoke all on function public.reply_contact_message(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.reply_contact_message(uuid, text) to authenticated;

-- 4. Formulario público con los tipos nuevos (mismo cuerpo que 5010) -----------------------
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
    or p_kind is null
    or p_kind not in ('organizer', 'player', 'support', 'billing', 'privacy', 'complaint', 'partnership', 'other')
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 3000
  then
    raise exception 'Revisa los campos del formulario.' using errcode = '22023';
  end if;

  if app.captcha_configured() then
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

-- 5. «Tickets abiertos» incluye los mensajes sin atender -----------------------------------
create or replace function public.platform_metrics()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'organizations_total',     (select count(*) from public.organizations),
    'organizations_active',    (select count(*) from public.organizations where status = 'active'),
    'organizations_suspended', (select count(*) from public.organizations o join public.subscriptions s on s.organization_id = o.id
                                 where o.status = 'suspended' or s.status = 'suspended'),
    'leagues_total',  (select count(*) from public.leagues),
    'teams_total',    (select count(*) from public.teams),
    'players_total',  (select count(*) from public.players),
    'subscriptions_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                                from (select status, count(*) n from public.subscriptions group by status) x),
    'mrr_cents', (select coalesce(sum(p.price_cents), 0) from public.subscriptions s join public.plans p on p.id = s.plan_id
                  where s.status in ('active', 'past_due', 'grace')),
    'mrr_by_plan', (select coalesce(jsonb_object_agg(plan_id, cents), '{}'::jsonb) from (
                    select s.plan_id, sum(p.price_cents) cents from public.subscriptions s join public.plans p on p.id = s.plan_id
                    where s.status in ('active', 'past_due', 'grace') group by s.plan_id) x),
    'canceled_total', (select count(*) from public.subscriptions where status = 'canceled'),
    'open_tickets',   (select count(*) from public.support_tickets where status in ('open', 'in_progress'))
                    + (select count(*) from public.contact_messages where status = 'new'),
    'open_by_kind',   (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
                       from (select kind, count(*) n from public.contact_messages where status = 'new' group by kind) x),
    'email_configured', app.email_configured()
  ) into v;
  return v || jsonb_build_object('arr_cents', (v ->> 'mrr_cents')::bigint * 12);
end;
$$;
