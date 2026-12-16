-- D-15b · Perfil de la cuenta: foto y teléfono.
-- - El teléfono vive en una tabla aparte (profile_contacts) que SOLO lee su dueño:
--   profiles la pueden leer los miembros de las organizaciones que comparte el usuario,
--   y el teléfono no debe quedar expuesto a ellos. Es un dato del usuario, no de una
--   organización, por eso no lleva organization_id (igual que profiles).
-- - La foto va en un bucket PRIVADO (avatars) con ruta {user_id}/{archivo}.webp|jpg.
--   Solo su dueño la sube, la lee o la borra. profiles.avatar_path solo acepta una ruta
--   propia que ya exista en el bucket.

create table public.profile_contacts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  phone      text check (phone is null or phone ~ '^\+?[0-9]{10,15}$'),
  updated_at timestamptz not null default now()
);
alter table public.profile_contacts enable row level security;
alter table public.profile_contacts force row level security;

create policy profile_contacts_self_select on public.profile_contacts for select to authenticated
  using (user_id = (select auth.uid()));
create policy profile_contacts_self_insert on public.profile_contacts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profile_contacts_self_update on public.profile_contacts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy profile_contacts_self_delete on public.profile_contacts for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.profile_contacts to authenticated;

create trigger profile_contacts_touch before update on public.profile_contacts
  for each row execute function app.touch_updated_at();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function app.is_own_avatar(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
    and split_part(p_name, '/', 1) = (select auth.uid())::text
$$;
revoke all on function app.is_own_avatar(text) from public, anon;
grant execute on function app.is_own_avatar(text) to authenticated;

create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and app.is_own_avatar(name));
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and app.is_own_avatar(name));
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and app.is_own_avatar(name))
  with check (bucket_id = 'avatars' and app.is_own_avatar(name));
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and app.is_own_avatar(name));

-- profiles.avatar_path: nula o una ruta del propio usuario ya subida al bucket.
create or replace function app.validate_profile_avatar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.avatar_path is null or new.avatar_path is not distinct from old.avatar_path then
    return new;
  end if;
  if new.avatar_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
     or split_part(new.avatar_path, '/', 1) <> new.id::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = new.avatar_path) then
    raise exception 'La foto de perfil no es válida.' using errcode = 'P0001', hint = 'avatar_invalid';
  end if;
  return new;
end;
$$;
revoke all on function app.validate_profile_avatar() from public, anon, authenticated;

create trigger profiles_avatar_path before update of avatar_path on public.profiles
  for each row execute function app.validate_profile_avatar();
