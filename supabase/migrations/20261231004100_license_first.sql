-- D-16b · Primero se paga la licencia y después se agregan equipos y jugadores.
-- Pedido del propietario: una liga sin licencia pagada podía crear equipos (Editar liga → Equipos)
-- y agregarles jugadores. La regla vive aquí; el frontend solo esconde los botones.
-- - Equipos: al cerrar la transacción, la organización debe tener al menos una categoría con
--   licencia pagada (publish_league paga y crea equipos en la misma transacción, por eso es diferida).
-- - Jugadores: su equipo debe estar inscrito en una categoría con licencia pagada.
-- Solo aplica a usuarios de la app (rol authenticated); el seed y las tareas internas no pasan por aquí.

create or replace function app.is_app_user() returns boolean
language sql stable set search_path = ''
as $$ select coalesce((select auth.jwt()) ->> 'role', '') = 'authenticated' $$;

create or replace function app.team_has_paid_category(p_team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tournament_category_teams x
    join public.tournament_categories c on c.organization_id = x.organization_id and c.id = x.category_id
    where x.team_id = p_team and c.paid_at is not null
  )
$$;
revoke all on function app.team_has_paid_category(uuid) from public, anon;
grant execute on function app.team_has_paid_category(uuid) to authenticated;

create or replace function app.require_team_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_app_user() then return null; end if;
  if not exists (select 1 from public.tournament_categories c
                 where c.organization_id = new.organization_id and c.paid_at is not null) then
    raise exception 'Primero paga la licencia de una categoría; después podrás crear equipos.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return null;
end;
$$;
revoke all on function app.require_team_license() from public, anon, authenticated;

create constraint trigger teams_require_license after insert on public.teams
  deferrable initially deferred for each row execute function app.require_team_license();

create or replace function app.require_player_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_app_user() or new.team_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.team_id is not distinct from old.team_id then return new; end if;
  if not app.team_has_paid_category(new.team_id) then
    raise exception 'Inscribe el equipo en una categoría con licencia pagada antes de agregarle jugadores.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return new;
end;
$$;
revoke all on function app.require_player_license() from public, anon, authenticated;

create trigger players_require_license before insert or update of team_id on public.players
  for each row execute function app.require_player_license();

-- Los links de inscripción en línea también exigen que el equipo esté en una categoría pagada
-- (si no, el jugador llenaría su registro y la aprobación fallaría).
create or replace function app.require_link_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_app_user() and not app.team_has_paid_category(new.team_id) then
    raise exception 'Inscribe el equipo en una categoría con licencia pagada antes de crear su link de inscripción.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return new;
end;
$$;
revoke all on function app.require_link_license() from public, anon, authenticated;

create trigger team_registration_links_require_license before insert on public.team_registration_links
  for each row execute function app.require_link_license();
