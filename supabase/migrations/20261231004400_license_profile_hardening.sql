-- Revisión de seguridad de GPT (docs/pedidos/REVISION-GPT-D16.md): hallazgos 3 (equipos), 4, 6 y 12.
-- Los hallazgos de partidos (5, 7, 8 y 10) van en 20261231004300_match_hardening.sql.

-- ---------------------------------------------------------------------------------------------
-- Hallazgo 4 · La licencia cuenta por liga.
-- Una categoría pagada en la liga L1 ya no habilita equipos ni jugadores de la liga L2.
-- ---------------------------------------------------------------------------------------------

-- Categorías vigentes (pagadas, torneo activo y no vencido, sin carta) de una liga.
create or replace function app.league_has_valid_category(p_org uuid, p_league uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tournament_categories k
    join public.competitions c on c.organization_id = k.organization_id and c.id = k.competition_id
    join public.seasons s on s.organization_id = c.organization_id and s.id = c.season_id
    join public.organizations o on o.id = c.organization_id
    where k.organization_id = p_org and s.league_id = p_league and k.paid_at is not null
      and c.status = 'active' and c.finished_at is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and not exists (select 1 from public.tournament_letters l where l.organization_id = k.organization_id
        and l.competition_id = k.competition_id and (l.category_id is null or l.category_id = k.id))
  )
$$;
revoke all on function app.league_has_valid_category(uuid, uuid) from public, anon, authenticated;

-- Con equipo: además debe estar inscrito en esa categoría, y la categoría debe ser de la liga
-- del equipo (una inscripción de otra liga no cuenta).
create or replace function app.has_valid_category(p_org uuid, p_team uuid default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tournament_categories k
    join public.competitions c on c.organization_id = k.organization_id and c.id = k.competition_id
    join public.seasons s on s.organization_id = c.organization_id and s.id = c.season_id
    join public.organizations o on o.id = c.organization_id
    where k.organization_id = p_org and k.paid_at is not null
      and c.status = 'active' and c.finished_at is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and not exists (select 1 from public.tournament_letters l where l.organization_id = k.organization_id
        and l.competition_id = k.competition_id and (l.category_id is null or l.category_id = k.id))
      and (p_team is null or exists (
        select 1 from public.tournament_category_teams x
        join public.teams t on t.organization_id = x.organization_id and t.id = x.team_id
        where x.organization_id = k.organization_id and x.category_id = k.id and x.team_id = p_team
          and t.league_id = s.league_id))
  )
$$;
revoke all on function app.has_valid_category(uuid, uuid) from public, anon, authenticated;

-- Alta de equipo: su liga debe tener una categoría vigente al cerrar la transacción.
create or replace function app.require_team_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.license_required(new.organization_id)
     and not app.league_has_valid_category(new.organization_id, new.league_id) then
    raise exception 'Primero paga la licencia de una categoría de esta liga; después podrás crear equipos.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return null;
end;
$$;
revoke all on function app.require_team_license() from public, anon, authenticated;

-- Hallazgo 3 (equipos) y 4 (cambio de liga):
-- - Un equipo dado de baja no vuelve a activo si su liga no tiene licencia vigente.
-- - Un equipo inscrito en algún torneo no cambia de liga (conservaría la inscripción de la otra).
-- Sin permiso deportivo, que responda RLS sin pistas (como en jugadores).
create or replace function app.guard_team_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_app_user() or not app.can(old.organization_id, 'sports.manage') then return new; end if;
  if new.league_id is distinct from old.league_id and exists (
       select 1 from public.tournament_category_teams x
       where x.organization_id = old.organization_id and x.team_id = old.id) then
    raise exception 'Este equipo ya está inscrito en un torneo; no se puede mover a otra liga.'
      using errcode = 'P0001', hint = 'team_enrolled';
  end if;
  if new.status = 'active' and old.status is distinct from 'active'
     and app.license_required(new.organization_id)
     and not app.league_has_valid_category(new.organization_id, new.league_id) then
    raise exception 'Primero paga la licencia de una categoría de esta liga; después podrás reactivar equipos.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_team_update() from public, anon, authenticated;

create trigger teams_guard_update before update of league_id, status on public.teams
  for each row execute function app.guard_team_update();

-- ---------------------------------------------------------------------------------------------
-- Hallazgo 6 · Los links ya emitidos revalidan la licencia al abrirse y al enviarse.
-- No depende de quién llama (el formulario lo abre anon): solo del contrato y la licencia.
-- ---------------------------------------------------------------------------------------------
create or replace function app.link_is_licensed(p_org uuid, p_team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.subscriptions s where s.organization_id = p_org and s.plan_id = 'silkka_pro')
    or app.has_valid_category(p_org, p_team)
$$;
revoke all on function app.link_is_licensed(uuid, uuid) from public, anon, authenticated;

-- Sin licencia el link se ve igual que uno vencido: sin formulario y sin pedir datos.
create or replace function public.preview_team_registration(p_token text)
returns table(organization_id uuid, organization_name text, league_name text, team_name text, logo_path text,
              expires_at timestamptz, remaining int, registration_status text)
language sql stable security definer set search_path = '' as $$
  select o.id,o.name,g.name,t.name,t.logo_path,l.expires_at,l.max_uses-app.registration_uses(l.id),
    (select r.status from public.player_registrations r where r.link_id=l.id and r.user_id=auth.uid() order by r.created_at desc limit 1)
  from public.team_registration_links l join public.teams t on t.id=l.team_id
  join public.leagues g on g.id=t.league_id join public.organizations o on o.id=l.organization_id
  where l.token_hash=extensions.digest(p_token,'sha256') and l.revoked_at is null and l.expires_at>now()
    and t.status='active' and app.org_is_writable(o.id) and l.max_uses>app.registration_uses(l.id)
    and app.link_is_licensed(o.id, t.id);
$$;

-- Envío: mismo mensaje genérico que un link vencido; no queda solicitud pendiente.
create or replace function app.require_registration_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.link_is_licensed(new.organization_id, new.team_id) then
    raise exception 'El link de inscripción no está disponible.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function app.require_registration_license() from public, anon, authenticated;

create trigger player_registrations_require_license before insert on public.player_registrations
  for each row execute function app.require_registration_license();
-- La aprobación inserta el jugador y ahí ya aplica players_require_license (4100).

-- ---------------------------------------------------------------------------------------------
-- Hallazgo 12 · La ruta de la foto vive en la tabla privada del dueño.
-- profiles la leen los colegas de organización; profile_contacts solo su dueño.
-- ---------------------------------------------------------------------------------------------
alter table public.profile_contacts add column avatar_path text;

create or replace function app.validate_contact_avatar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.avatar_path is null or (tg_op = 'UPDATE' and new.avatar_path is not distinct from old.avatar_path) then
    return new;
  end if;
  -- Fila de otro usuario o cambio de titular: que RLS lo rechace sin consultar Storage.
  if new.user_id is distinct from (select auth.uid())
     or (tg_op = 'UPDATE' and new.user_id is distinct from old.user_id) then
    return new;
  end if;
  if new.avatar_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
     or split_part(new.avatar_path, '/', 1) <> new.user_id::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = new.avatar_path) then
    raise exception 'Esa foto no es válida.' using errcode = 'P0001', hint = 'avatar_invalid';
  end if;
  return new;
end;
$$;
revoke all on function app.validate_contact_avatar() from public, anon, authenticated;

create trigger profile_contacts_avatar before insert or update of avatar_path, user_id on public.profile_contacts
  for each row execute function app.validate_contact_avatar();

-- Mover las rutas que ya existían (bajo auth.uid() nulo el disparador no revalida).
insert into public.profile_contacts (user_id, avatar_path)
select p.id, p.avatar_path from public.profiles p
where p.avatar_path is not null and exists (select 1 from auth.users u where u.id = p.id)
on conflict (user_id) do update set avatar_path = excluded.avatar_path;

drop trigger profiles_avatar_path on public.profiles;
drop function app.validate_profile_avatar();
update public.profiles set avatar_path = null where avatar_path is not null;

-- profiles: el id no cambia y la app ya no guarda ahí la foto. El error es el mismo para
-- cualquier id, propio o ajeno, existente o no.
create or replace function app.guard_profile_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'No se puede cambiar el identificador del perfil.' using errcode = 'P0001', hint = 'profile_id';
  end if;
  if app.is_app_user() and new.avatar_path is not null then
    raise exception 'Guarda la foto en tu perfil privado.' using errcode = 'P0001', hint = 'avatar_invalid';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_profile_update() from public, anon, authenticated;

create trigger profiles_guard_update before update of id, avatar_path on public.profiles
  for each row execute function app.guard_profile_update();
