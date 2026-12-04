create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$'),
  phone text check (char_length(phone) <= 32),
  kind text not null check (kind in ('organizer', 'player', 'partnership', 'other')),
  message text not null check (char_length(message) between 1 and 3000),
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);

create index contact_messages_email_created_idx on public.contact_messages (email, created_at desc);
alter table public.contact_messages enable row level security;
alter table public.contact_messages force row level security;

revoke all on public.contact_messages from public, anon, authenticated, service_role;
grant select, update (status) on public.contact_messages to authenticated;
create policy contact_read on public.contact_messages for select to authenticated using (app.is_platform_admin());
create policy contact_update on public.contact_messages for update to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());

create function public.submit_contact_message(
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

  perform pg_advisory_xact_lock(hashtextextended('silkka-contact:' || v_email, 0));
  if (select count(*) from public.contact_messages
      where email = v_email and created_at >= statement_timestamp() - interval '1 hour') >= 3 then
    raise exception 'Alcanzaste el límite de mensajes. Intenta más tarde.' using errcode = 'P0001';
  end if;

  insert into public.contact_messages (name, email, phone, kind, message)
  values (btrim(p_name), v_email, nullif(btrim(p_phone), ''), p_kind, btrim(p_message));
end;
$$;

revoke all on function public.submit_contact_message(text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_contact_message(text, text, text, text, text, text) to anon, authenticated;

-- Los datos del formulario nunca pasan por el serializador general de auditoría.
create function app.audit_contact_message() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (case when tg_op = 'UPDATE' then auth.uid() end,
    tg_op = 'UPDATE' and app.is_platform_admin(), lower(tg_op), 'contact_messages', new.id::text,
    case when tg_op = 'UPDATE' then jsonb_build_object('status', new.status) else null end);
  return null;
end;
$$;

revoke all on function app.audit_contact_message() from public, anon, authenticated, service_role;
create trigger contact_messages_audit after insert or update on public.contact_messages
  for each row execute function app.audit_contact_message();
