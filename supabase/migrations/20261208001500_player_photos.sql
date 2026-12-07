-- T-09 · Fotos de jugadores para verificar identidad al registrar con QR.
-- Bucket privado. Ruta obligatoria: {organization_id}/{player_id}/{archivo}.webp|jpg
-- Lectura: staff de la organización, entrenador del equipo, el propio jugador y el árbitro
-- asignado a un partido próximo o en curso del equipo del jugador.
-- Escritura: solo staff de la organización con suscripción activa.
-- Menores: solo con consentimiento del tutor registrado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', false, 204800, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Devuelve el jugador al que pertenece una ruta válida del bucket (o null).
create or replace function app.player_photo_owner(p_name text)
returns table (organization_id uuid, player_id uuid, team_id uuid, birthdate date, guardian_consent_at timestamptz, athlete_id uuid)
language sql stable security definer set search_path = ''
as $$
  select p.organization_id, p.id, p.team_id, p.birthdate, p.guardian_consent_at, p.athlete_id
  from public.players p
  where p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
    and p.organization_id = split_part(p_name, '/', 1)::uuid
    and p.id = split_part(p_name, '/', 2)::uuid
$$;
revoke all on function app.player_photo_owner(text) from public, anon, authenticated;

create or replace function app.can_view_player_photo(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.player_photo_owner(p_name) o
    where app.is_org_staff(o.organization_id)
       or app.is_platform_admin()
       or (o.team_id is not null and app.is_team_coach(o.organization_id, o.team_id))
       or app.is_own_athlete(o.athlete_id)
       or (o.team_id is not null and exists (
            select 1 from public.matches m
            where m.organization_id = o.organization_id
              and o.team_id in (m.home_team_id, m.away_team_id)
              and m.status in ('scheduled', 'in_progress')
              and m.scheduled_at between now() - interval '1 day' and now() + interval '7 days'
              and app.is_assigned_referee(m.id)))
  )
$$;
revoke all on function app.can_view_player_photo(text) from public, anon;
grant execute on function app.can_view_player_photo(text) to authenticated;

create or replace function app.can_write_player_photo(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.player_photo_owner(p_name) o
    where app.is_org_staff(o.organization_id)
      and app.org_is_writable(o.organization_id)
      and (not app.is_minor(o.birthdate) or o.guardian_consent_at is not null)
  )
$$;
revoke all on function app.can_write_player_photo(text) from public, anon;
grant execute on function app.can_write_player_photo(text) to authenticated;

create policy player_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and app.can_view_player_photo(name));
create policy player_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and app.can_write_player_photo(name));
create policy player_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and app.can_write_player_photo(name))
  with check (bucket_id = 'player-photos' and app.can_write_player_photo(name));
create policy player_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and app.can_write_player_photo(name));

-- players.photo_path solo acepta rutas propias del bucket (o rutas locales "/…" heredadas del seed).
create or replace function app.validate_player_photo_path() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.photo_path is null or new.photo_path is not distinct from old.photo_path then
    return new;
  end if;
  if auth.uid() is null then
    return new; -- seed o procesos internos
  end if;
  if new.photo_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
     or split_part(new.photo_path, '/', 1)::uuid <> new.organization_id
     or split_part(new.photo_path, '/', 2)::uuid <> new.id then
    raise exception 'La foto no pertenece a este jugador.' using errcode = '22023', hint = 'photo_path_invalid';
  end if;
  if app.is_minor(new.birthdate) and new.guardian_consent_at is null then
    raise exception 'Para guardar la foto de un menor se necesita el consentimiento del tutor.'
      using errcode = '42501', hint = 'guardian_consent_required';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'player-photos' and o.name = new.photo_path) then
    raise exception 'La foto aún no se ha subido.' using errcode = '22023', hint = 'photo_missing';
  end if;
  return new;
end;
$$;

create trigger players_photo_path before update of photo_path on public.players
  for each row execute function app.validate_player_photo_path();
