-- T-27 · Un jugador en varios torneos e historial del jugador.
--
-- Decisión del propietario (2026-12-08): una misma persona puede jugar en varios
-- torneos; lo que no puede es estar en dos equipos del mismo torneo a la vez.
--
-- Modelo: los equipos pertenecen a una liga (categoría) y todos los torneos de esa
-- liga se juegan con esos equipos. Por eso la regla se aplica por liga:
-- * Cada inscripción es una fila de public.players (equipo, número, credencial y
--   sanciones propias). Todas las inscripciones de una persona comparten su
--   identidad deportiva (public.athletes).
-- * Una persona puede tener una inscripción activa por liga: en otra liga o
--   categoría de la misma organización, sí puede estar en otro equipo.
-- * Para pasar a otro equipo de la misma liga se usa Transferir (update_player).
-- * Cada inscripción ocupa un lugar del límite de jugadores del plan.
--
-- Historial (goles por torneo):
-- * public_player_history: visible para todos (solo torneos públicos de la liga y
--   con el nombre deportivo público ya protegido para menores).
-- * player_history: personal de la organización, todos sus torneos.
-- * my_player_history: el propio jugador, en todas las organizaciones (goles).
-- * my_player_metrics: partidos, tarjetas y promedios, solo con Player Plus activo.

alter table public.players drop constraint players_organization_id_athlete_id_key;
create index players_athlete_idx on public.players (athlete_id);

-- ---------------------------------------------------------------------------
-- Una inscripción activa por liga. Tampoco se puede ligar una identidad deportiva
-- de otra organización (solo la propia persona la vincula al reclamar su perfil).
-- ---------------------------------------------------------------------------
create function app.guard_player_league() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_team text;
  v_league_name text;
begin
  if tg_op = 'INSERT'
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
  -- Serializa las altas simultáneas de la misma persona.
  perform pg_advisory_xact_lock(hashtextextended('athlete:' || new.athlete_id::text, 0));
  select t.league_id into v_league from public.teams t where t.id = new.team_id;
  select t.name, l.name into v_team, v_league_name
    from public.players p
    join public.teams t on t.id = p.team_id
    join public.leagues l on l.id = t.league_id
   where p.athlete_id = new.athlete_id and p.id <> new.id and p.status = 'active' and t.league_id = v_league
   limit 1;
  if found then
    raise exception '% % ya juega en % (%). En una misma liga solo puede estar en un equipo a la vez: usa Transferir para cambiarlo de equipo',
      new.first_name, new.last_name, v_team, v_league_name using errcode = 'P0001', hint = 'player_same_league';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_player_league() from public, anon, authenticated, service_role;

create trigger players_guard_league before insert or update of team_id, status, athlete_id on public.players
  for each row execute function app.guard_player_league();

-- ---------------------------------------------------------------------------
-- Inscribir a la misma persona en un equipo de otra liga.
-- Copia sus datos personales; número, credencial, foto y sanciones son por inscripción.
-- ---------------------------------------------------------------------------
create function public.register_player_in_team(p_player uuid, p_team uuid, p_jersey smallint default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_team public.teams%rowtype;
  v_user uuid;
  v_new uuid;
begin
  v_player := app.player_for_management(p_player);
  if v_player.status <> 'active' then
    raise exception 'Reactiva al jugador antes de inscribirlo en otra liga' using errcode = 'P0001', hint = 'player_archived';
  end if;
  select * into v_team from public.teams t where t.id = p_team and t.organization_id = v_player.organization_id;
  if not found or v_team.status <> 'active' then
    raise exception 'Elige un equipo activo de tu organización' using errcode = '22023', hint = 'player_invalid';
  end if;
  if p_jersey is not null and (p_jersey < 0 or p_jersey > 99) then
    raise exception 'El número debe estar entre 0 y 99' using errcode = '22023', hint = 'player_invalid';
  end if;
  if app.player_jersey_taken(v_player.organization_id, p_team, p_jersey, v_player.id) then
    raise exception 'El número % ya lo usa otro jugador del equipo', p_jersey using errcode = '22023', hint = 'player_jersey';
  end if;
  if exists (select 1 from public.players p
       where p.organization_id = v_player.organization_id and p.team_id = p_team and p.status = 'active'
         and p.athlete_id <> v_player.athlete_id
         and lower(p.first_name) = lower(v_player.first_name) and lower(p.last_name) = lower(v_player.last_name)) then
    raise exception 'Ya hay un jugador con ese nombre en el equipo' using errcode = '22023', hint = 'player_duplicate';
  end if;

  -- Serializa con el disparador de límites del plan (cada inscripción ocupa un lugar).
  perform pg_advisory_xact_lock(hashtextextended('plan:' || v_player.organization_id::text, 0));
  insert into public.players (organization_id, athlete_id, team_id, first_name, last_name, birthdate, email, phone,
                              guardian_name, guardian_consent_at, sport_name, jersey_number, position)
  values (v_player.organization_id, v_player.athlete_id, p_team, v_player.first_name, v_player.last_name, v_player.birthdate,
          v_player.email, v_player.phone, v_player.guardian_name, v_player.guardian_consent_at, v_player.sport_name,
          p_jersey, v_player.position)
  returning id into v_new;

  -- Si la persona ya vinculó su cuenta, también ve su nuevo equipo.
  select a.user_id into v_user from public.athletes a where a.id = v_player.athlete_id;
  if v_user is not null then
    insert into public.memberships (organization_id, user_id, role, team_id, created_by)
    values (v_player.organization_id, v_user, 'player', p_team, auth.uid())
    on conflict do nothing;
  end if;

  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v_player.organization_id, auth.uid(), 'player.register', 'players', v_new::text,
          jsonb_build_object('from_player', v_player.id, 'team', p_team));
  return v_new;
end;
$$;
revoke all on function public.register_player_in_team(uuid, uuid, smallint) from public, anon, authenticated, service_role;
grant execute on function public.register_player_in_team(uuid, uuid, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Historial por torneo de una identidad deportiva.
-- Cuenta solo partidos con resultado oficial (aprobado o por default) y eventos no anulados.
-- p_org = null: todas las organizaciones. p_public: solo torneos de ligas públicas.
-- ---------------------------------------------------------------------------
create function app.athlete_history(p_athlete uuid, p_org uuid, p_public boolean)
returns table (
  organization_id uuid, organization_name text, league_name text, competition_id uuid, competition_name text,
  season_name text, team_id uuid, team_name text, is_current boolean,
  played integer, goals integer, yellow_cards integer, red_cards integer)
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select p.id, p.team_id, p.status from public.players p
    where p.athlete_id = p_athlete and (p_org is null or p.organization_id = p_org)
  ),
  ev as (
    select m.competition_id, e.team_id, e.match_id, e.type
    from public.match_events e join public.matches m on m.id = e.match_id
    where e.player_id in (select id from mine) and not e.voided and m.status in ('approved', 'forfeit')
  ),
  ck as (
    select m.competition_id, c.team_id, c.match_id
    from public.match_checkins c join public.matches m on m.id = c.match_id
    where c.player_id in (select id from mine) and c.review_status <> 'rejected' and m.status in ('approved', 'forfeit')
  ),
  cur as (
    select distinct m.competition_id, mi.team_id
    from mine mi join public.matches m on mi.team_id in (m.home_team_id, m.away_team_id)
    where mi.status = 'active' and mi.team_id is not null
  ),
  pairs as (
    select ev.competition_id, ev.team_id from ev
    union select ck.competition_id, ck.team_id from ck
    union select cur.competition_id, cur.team_id from cur
  )
  select c.organization_id, o.name, l.name, c.id, c.name, s.name, t.id, t.name,
         exists (select 1 from cur where cur.competition_id = pr.competition_id and cur.team_id = pr.team_id),
         (select count(*) from (
            select ev.match_id from ev where ev.competition_id = pr.competition_id and ev.team_id = pr.team_id and ev.type <> 'incident'
            union select ck.match_id from ck where ck.competition_id = pr.competition_id and ck.team_id = pr.team_id) x)::integer,
         (select count(*) from ev where ev.competition_id = pr.competition_id and ev.team_id = pr.team_id
            and ev.type in ('goal', 'penalty_goal'))::integer,
         (select count(*) from ev where ev.competition_id = pr.competition_id and ev.team_id = pr.team_id
            and ev.type = 'yellow_card')::integer,
         (select count(*) from ev where ev.competition_id = pr.competition_id and ev.team_id = pr.team_id
            and ev.type = 'red_card')::integer
  from pairs pr
  join public.competitions c on c.id = pr.competition_id
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  join public.teams t on t.id = pr.team_id
  join public.organizations o on o.id = c.organization_id
  where not p_public or app.competition_is_public(c.id)
  order by 9 desc, s.starts_on desc nulls last, c.created_at desc, t.name;
$$;
revoke all on function app.athlete_history(uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- Personal de la organización: todos los torneos de la persona en esta organización.
create function public.player_history(p_player uuid)
returns table (
  league_name text, competition_id uuid, competition_name text, season_name text, team_id uuid, team_name text,
  is_current boolean, played integer, goals integer, yellow_cards integer, red_cards integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_athlete uuid;
begin
  select p.organization_id, p.athlete_id into v_org, v_athlete from public.players p where p.id = p_player;
  if v_org is null or not (app.is_org_staff(v_org) or app.is_platform_admin()) then
    raise exception 'Jugador no encontrado o sin autorización' using errcode = '42501';
  end if;
  return query
    select h.league_name, h.competition_id, h.competition_name, h.season_name, h.team_id, h.team_name,
           h.is_current, h.played, h.goals, h.yellow_cards, h.red_cards
    from app.athlete_history(v_athlete, v_org, false) h;
end;
$$;

-- Público: goles por torneo, solo de torneos públicos de la misma organización.
create function public.public_player_history(p_player uuid)
returns table (league_name text, competition_id uuid, competition_name text, season_name text, team_name text,
               is_current boolean, played integer, goals integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_athlete uuid;
begin
  select p.organization_id, p.athlete_id into v_org, v_athlete
    from public.players p
   where p.id = p_player and exists (select 1 from public.public_players pp where pp.id = p.id);
  if v_org is null then
    raise exception 'Jugador no encontrado' using errcode = 'P0002';
  end if;
  return query
    select h.league_name, h.competition_id, h.competition_name, h.season_name, h.team_name, h.is_current, h.played, h.goals
    from app.athlete_history(v_athlete, v_org, true) h;
end;
$$;

-- El propio jugador (cuenta vinculada): goles por torneo en todas sus ligas.
create function public.my_player_history()
returns table (organization_name text, league_name text, competition_id uuid, competition_name text, season_name text,
               team_name text, is_current boolean, goals integer)
language sql stable security definer set search_path = ''
as $$
  select h.organization_name, h.league_name, h.competition_id, h.competition_name, h.season_name, h.team_name, h.is_current, h.goals
  from public.athletes a
  cross join lateral app.athlete_history(a.id, null, false) h
  where a.user_id = auth.uid();
$$;

-- Métricas completas (partidos y tarjetas por torneo): solo con Player Plus activo.
create function public.my_player_metrics()
returns table (organization_name text, league_name text, competition_id uuid, competition_name text, season_name text,
               team_name text, is_current boolean, played integer, goals integer, yellow_cards integer, red_cards integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not app.has_player_plus() then
    raise exception 'Las estadísticas completas son parte de Player Plus' using errcode = 'P0001', hint = 'player_plus_required';
  end if;
  return query
    select h.organization_name, h.league_name, h.competition_id, h.competition_name, h.season_name, h.team_name,
           h.is_current, h.played, h.goals, h.yellow_cards, h.red_cards
    from public.athletes a
    cross join lateral app.athlete_history(a.id, null, false) h
    where a.user_id = auth.uid();
end;
$$;

revoke all on function public.player_history(uuid), public.public_player_history(uuid), public.my_player_history(),
  public.my_player_metrics() from public, anon, authenticated, service_role;
grant execute on function public.player_history(uuid), public.my_player_history(), public.my_player_metrics() to authenticated;
grant execute on function public.public_player_history(uuid) to anon, authenticated;
