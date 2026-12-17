-- S-02 (parte BD) · Límite de intentos del formulario público de contacto.
-- Antes solo había un límite por correo (3 por hora); cambiando el correo se podía llenar la tabla.
-- Ahora además:
--   * por dirección IP: 5 mensajes por hora. La IP real solo se confía cuando la entrega
--     Cloudflare (`cf-connecting-ip`, que Cloudflare sobrescribe). `x-forwarded-for` se ignora
--     porque el cliente puede inventar su primer valor. Se guarda solo un hash, nunca la IP.
--   * global: 200 mensajes por hora entre todos, como freno ante un ataque distribuido.
-- Los registros se borran solos después de 24 horas.

create table app.public_attempts (
  id bigint generated always as identity primary key,
  bucket text not null,
  key_hash bytea,
  tried_at timestamptz not null default clock_timestamp()
);
create index public_attempts_bucket on app.public_attempts (bucket, tried_at);
create index public_attempts_key on app.public_attempts (bucket, key_hash, tried_at);
alter table app.public_attempts enable row level security;
alter table app.public_attempts force row level security;
revoke all on app.public_attempts from public, anon, authenticated, service_role;

-- IP del cliente según Cloudflare, en hash. Null si la petición no pasó por Cloudflare.
create function app.client_ip_hash() returns bytea
language sql stable security definer set search_path = ''
as $$
  select extensions.digest('silkka-ip:' || ip, 'sha256')
  from (select nullif(btrim(coalesce(current_setting('request.headers', true), '{}')::json ->> 'cf-connecting-ip'), '') as ip) h
  where ip is not null
$$;
revoke all on function app.client_ip_hash() from public, anon, authenticated, service_role;

-- Registra un intento y rechaza si se rebasa el límite por IP o el global.
create function app.throttle_public(p_bucket text, p_per_ip integer, p_global integer, p_window interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_key bytea := app.client_ip_hash();
begin
  perform pg_advisory_xact_lock(hashtextextended('silkka-throttle:' || p_bucket, 0));
  delete from app.public_attempts where tried_at < clock_timestamp() - interval '24 hours';
  if (select count(*) from app.public_attempts
      where bucket = p_bucket and tried_at >= clock_timestamp() - p_window) >= p_global
     or (v_key is not null and (select count(*) from app.public_attempts
      where bucket = p_bucket and key_hash = v_key and tried_at >= clock_timestamp() - p_window) >= p_per_ip) then
    raise exception 'Recibimos demasiados mensajes desde tu conexión. Intenta más tarde.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into app.public_attempts (bucket, key_hash) values (p_bucket, v_key);
end;
$$;
revoke all on function app.throttle_public(text, integer, integer, interval) from public, anon, authenticated, service_role;

create or replace function public.submit_contact_message(
  p_name text, p_email text, p_kind text, p_message text,
  p_phone text default null, p_website text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if coalesce(p_website, '') <> '' then return; end if;

  if coalesce(char_length(btrim(p_name)), 0) not between 1 and 100
    or coalesce(char_length(v_email), 0) not between 3 and 254
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$'
    or coalesce(char_length(btrim(p_phone)), 0) > 32
    or p_kind is null or p_kind not in ('organizer', 'player', 'partnership', 'other')
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 3000
  then
    raise exception 'Revisa los campos del formulario.' using errcode = '22023';
  end if;

  perform app.throttle_public('contact', 5, 200, interval '1 hour');

  perform pg_advisory_xact_lock(hashtextextended('silkka-contact:' || v_email, 0));
  if (select count(*) from public.contact_messages
      where email = v_email and created_at >= statement_timestamp() - interval '1 hour') >= 3 then
    raise exception 'Alcanzaste el límite de mensajes. Intenta más tarde.' using errcode = 'P0001';
  end if;

  insert into public.contact_messages (name, email, phone, kind, message)
  values (btrim(p_name), v_email, nullif(btrim(p_phone), ''), p_kind, btrim(p_message));
end;
$$;
