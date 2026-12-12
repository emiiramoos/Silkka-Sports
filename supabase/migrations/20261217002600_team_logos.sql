-- D-08 · Escudos de equipo. Cada liga sube el escudo de sus equipos para mostrarlo en
-- partidos, tablas y el portal público.
-- Bucket PÚBLICO (los escudos se ven en el portal sin iniciar sesión), sin SVG (evita scripts).
-- Ruta obligatoria: {organization_id}/{team_id}/{archivo}.webp|png|jpg
-- Escritura: quien tenga sports.manage en la organización y la suscripción activa.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 307200, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Devuelve el equipo al que pertenece una ruta válida del bucket (o nada).
create or replace function app.team_logo_owner(p_name text)
returns table (organization_id uuid, team_id uuid)
language sql stable security definer set search_path = ''
as $$
  select t.organization_id, t.id
  from public.teams t
  where p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|png|jpg)$'
    and t.organization_id = split_part(p_name, '/', 1)::uuid
    and t.id = split_part(p_name, '/', 2)::uuid
$$;
revoke all on function app.team_logo_owner(text) from public, anon, authenticated;

create or replace function app.can_write_team_logo(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.team_logo_owner(p_name) o
    where app.can(o.organization_id, 'sports.manage')
      and app.org_is_writable(o.organization_id)
  )
$$;
revoke all on function app.can_write_team_logo(text) from public, anon;
grant execute on function app.can_write_team_logo(text) to authenticated;

-- La lectura pública es por URL pública del bucket; listar y borrar por la API es solo de quien edita.
create policy team_logos_select on storage.objects for select to authenticated
  using (bucket_id = 'team-logos' and app.can_write_team_logo(name));
create policy team_logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'team-logos' and app.can_write_team_logo(name));
create policy team_logos_update on storage.objects for update to authenticated
  using (bucket_id = 'team-logos' and app.can_write_team_logo(name))
  with check (bucket_id = 'team-logos' and app.can_write_team_logo(name));
create policy team_logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'team-logos' and app.can_write_team_logo(name));

-- teams.logo_path solo acepta rutas propias del bucket ya subidas (o rutas locales "/…" del seed).
create or replace function app.validate_team_logo_path() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.logo_path is null or new.logo_path is not distinct from old.logo_path then
    return new;
  end if;
  if auth.uid() is null then
    return new; -- seed o procesos internos
  end if;
  if new.logo_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|png|jpg)$'
     or split_part(new.logo_path, '/', 1)::uuid <> new.organization_id
     or split_part(new.logo_path, '/', 2)::uuid <> new.id then
    raise exception 'El escudo no pertenece a este equipo.' using errcode = '22023', hint = 'logo_path_invalid';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'team-logos' and o.name = new.logo_path) then
    raise exception 'El escudo aún no se ha subido.' using errcode = '22023', hint = 'logo_missing';
  end if;
  return new;
end;
$$;
revoke all on function app.validate_team_logo_path() from public, anon, authenticated;

create trigger teams_logo_path before update of logo_path on public.teams
  for each row execute function app.validate_team_logo_path();
