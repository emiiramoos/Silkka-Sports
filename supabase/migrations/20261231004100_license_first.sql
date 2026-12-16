-- D-16b · Primero se paga la licencia y después se agregan equipos y jugadores.
-- Pedido del propietario: una liga sin licencia pagada podía crear equipos (Editar liga → Equipos)
-- y agregarles jugadores. La regla vive aquí; el frontend solo esconde los botones.
-- Revisión de GPT (docs/pedidos/REVISION-GPT-D16.md, hallazgos 1, 2, 3, 5, 11 y 13) incorporada.
--
-- Solo aplica a contratos Silkka Pro (como app.require_licensed_teams) y a usuarios de la app.
-- Una licencia cuenta si está pagada Y vigente: torneo activo, sin cierre, con fecha final
-- no vencida en la zona de la organización y sin carta que deshabilite el torneo o la categoría.
-- - Equipos: al cerrar la transacción, la organización debe tener una categoría vigente
--   (publish_league paga y crea equipos en la misma transacción, por eso es diferida).
-- - Jugadores: al crearlos, cambiarlos de equipo o reactivarlos, su equipo debe estar inscrito en
--   una categoría vigente de la misma organización. No se crean jugadores sin equipo.
-- - Links de inscripción en línea: lo mismo al emitirlos.

-- Usuario de la app: la sesión de PostgREST corre con el rol authenticated (SET LOCAL ROLE), que se
-- conserva dentro de las funciones SECURITY DEFINER. No depende del contenido del JWT (hallazgo 13).
-- El seed (postgres) y service_role no cuentan.
create or replace function app.is_app_user() returns boolean
language sql stable set search_path = ''
as $$ select coalesce(current_setting('role', true), '') = 'authenticated' $$;

create or replace function app.license_required(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_app_user()
    and exists (select 1 from public.subscriptions s where s.organization_id = p_org and s.plan_id = 'silkka_pro')
$$;
revoke all on function app.license_required(uuid) from public, anon, authenticated;

-- Categorías vigentes de la organización; con p_team, solo las que tienen inscrito ese equipo.
create or replace function app.has_valid_category(p_org uuid, p_team uuid default null) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tournament_categories k
    join public.competitions c on c.organization_id = k.organization_id and c.id = k.competition_id
    join public.organizations o on o.id = c.organization_id
    where k.organization_id = p_org and k.paid_at is not null
      and c.status = 'active' and c.finished_at is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and not exists (select 1 from public.tournament_letters l where l.organization_id = k.organization_id
        and l.competition_id = k.competition_id and (l.category_id is null or l.category_id = k.id))
      and (p_team is null or exists (select 1 from public.tournament_category_teams x
        where x.organization_id = k.organization_id and x.category_id = k.id and x.team_id = p_team))
  )
$$;
revoke all on function app.has_valid_category(uuid, uuid) from public, anon, authenticated;

create or replace function app.require_team_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.license_required(new.organization_id) and not app.has_valid_category(new.organization_id) then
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
  -- Sin permiso deportivo en esa organización, que responda RLS (42501) sin pistas de licencia.
  if new.status <> 'active' or not app.license_required(new.organization_id)
     or not app.can(new.organization_id, 'sports.manage') then return new; end if;
  if tg_op = 'UPDATE' and new.team_id is not distinct from old.team_id and old.status = 'active' then return new; end if;
  if new.team_id is null then
    raise exception 'Elige un equipo inscrito en una categoría con licencia pagada.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  -- Se filtra por la organización de la fila: un equipo ajeno no da pistas (hallazgo 5).
  if not app.has_valid_category(new.organization_id, new.team_id) then
    raise exception 'Inscribe el equipo en una categoría con licencia pagada antes de agregarle jugadores.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return new;
end;
$$;
revoke all on function app.require_player_license() from public, anon, authenticated;

create trigger players_require_license before insert or update of team_id, status on public.players
  for each row execute function app.require_player_license();

-- Si no, el jugador llenaría su registro y la aprobación fallaría después.
create or replace function app.require_link_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.license_required(new.organization_id) and not app.has_valid_category(new.organization_id, new.team_id) then
    raise exception 'Inscribe el equipo en una categoría con licencia pagada antes de crear su link de inscripción.'
      using errcode = 'P0001', hint = 'license_required';
  end if;
  return new;
end;
$$;
revoke all on function app.require_link_license() from public, anon, authenticated;

create trigger team_registration_links_require_license before insert on public.team_registration_links
  for each row execute function app.require_link_license();
