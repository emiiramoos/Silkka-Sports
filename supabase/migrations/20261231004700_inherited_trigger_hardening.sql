-- REVISION-4400 #4 · Disparadores BEFORE heredados que respondían antes que RLS.
-- Quien escribe en una organización ajena debe recibir el rechazo de RLS (42501) o de la FK,
-- nunca un mensaje que revele el cupo, el estado de la suscripción o equipos y ligas de otra.
--
-- 1. Límites del plan (ligas, equipos y jugadores): pasan a AFTER. RLS (WITH CHECK) y las FK
--    responden primero; las RPC SECURITY DEFINER los siguen cumpliendo igual que antes.
--    En AFTER el conteo ve todas las filas del mismo enunciado: un alta masiva que exceda el
--    cupo se rechaza completa.
-- 2. Torneos (competitions_plan_slots): debe seguir en BEFORE porque asigna extra_id.
--    Sin permiso deportivo en esa organización devuelve la fila sin consultar nada y RLS la
--    rechaza. Todas las RPC que crean o reactivan torneos exigen antes sports.manage
--    (app.require_league_builder), así que no se abre un camino sin límite.
-- 3. Un jugador no puede quedar en una liga dos veces: si el equipo es de otra organización
--    la FK compuesta lo rechaza; el disparador ya no busca conflictos en ella ni la nombra.

drop trigger leagues_plan_limits on public.leagues;
drop trigger teams_plan_limits on public.teams;
drop trigger players_plan_limits on public.players;
create trigger leagues_plan_limits after insert or update of status on public.leagues
  for each row execute function app.enforce_plan_limits();
create trigger teams_plan_limits after insert or update of status on public.teams
  for each row execute function app.enforce_plan_limits();
create trigger players_plan_limits after insert or update of status on public.players
  for each row execute function app.enforce_plan_limits();

create or replace function app.enforce_competition_slots() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer;
  v_usage record;
  v_extra uuid;
begin
  -- Solo este trigger asigna el torneo extra.
  if tg_op = 'INSERT' then
    new.extra_id := null;
  else
    new.extra_id := old.extra_id;
  end if;

  -- Sin permiso deportivo, que responda RLS (42501) sin pistas del cupo ni de torneos extra.
  if app.is_app_user() and not app.can(new.organization_id, 'sports.manage') then
    return new;
  end if;

  -- Solo cuentan altas activas y reactivaciones de torneos sin terminar.
  if new.status <> 'active' or new.finished_at is not null or new.extra_id is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('plan:' || new.organization_id::text, 0));
  select p.max_active_competitions into v_max
    from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.organization_id = new.organization_id;
  if v_max is null then
    return new;
  end if;

  select * into v_usage from app.competition_slot_usage(new.organization_id, new.id);
  if v_usage.regular_active < v_max then
    return new;
  end if;

  -- Sin lugar en el plan: usa un torneo extra pagado, si hay.
  select e.id into v_extra from public.competition_extras e
   where e.organization_id = new.organization_id and e.status = 'paid' and e.used_at is null
   order by e.created_at, e.id
   limit 1
   for update;
  if v_extra is null then
    raise exception 'Tu plan permite % % en curso al mismo tiempo. Termina uno o compra un torneo extra',
      v_max, case when v_max = 1 then 'torneo' else 'torneos' end
      using errcode = 'P0001', hint = 'plan_limit_competitions';
  end if;
  update public.competition_extras set competition_id = new.id, used_at = now() where id = v_extra;
  new.extra_id := v_extra;
  return new;
end;
$$;
revoke all on function app.enforce_competition_slots() from public, anon, authenticated, service_role;

create or replace function app.guard_player_league() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_team text;
  v_league_name text;
begin
  if (tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id)
     and current_setting('app.registration_athlete', true) is distinct from new.athlete_id::text
     and exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id <> new.organization_id)
     and not exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id = new.organization_id) then
    raise exception 'Ese perfil de jugador pertenece a otra organización' using errcode = '42501';
  end if;
  if new.status <> 'active' or new.team_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = new.status and old.team_id is not distinct from new.team_id
     and old.athlete_id = new.athlete_id then
    return new;
  end if;
  -- Equipo de otra organización: lo rechaza la FK (organization_id, team_id) sin nombrar nada ajeno.
  select t.league_id into v_league from public.teams t
   where t.id = new.team_id and t.organization_id = new.organization_id;
  if not found then
    return new;
  end if;
  -- Serializa las altas simultáneas de la misma persona.
  perform pg_advisory_xact_lock(hashtextextended('athlete:' || new.athlete_id::text, 0));
  -- La liga es de esta organización, así que el conflicto (si hay) también.
  select t.name, l.name into v_team, v_league_name
    from public.players p
    join public.teams t on t.id = p.team_id
    join public.leagues l on l.id = t.league_id
   where p.athlete_id = new.athlete_id and p.id <> new.id and p.status = 'active'
     and p.organization_id = new.organization_id and t.league_id = v_league
   limit 1;
  if found then
    raise exception '% % ya juega en % (%). En una misma liga solo puede estar en un equipo a la vez: usa Transferir para cambiarlo de equipo',
      new.first_name, new.last_name, v_team, v_league_name using errcode = 'P0001', hint = 'player_same_league';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_player_league() from public, anon, authenticated, service_role;
