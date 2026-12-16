-- D-16a. La categoría pertenece al mismo torneo y a la misma organización.
alter table public.matches add column category_id uuid,
  add constraint matches_category_fk foreign key (organization_id,competition_id,category_id)
    references public.tournament_categories(organization_id,competition_id,id) on delete restrict;
create index matches_category_round_idx on public.matches(organization_id,competition_id,category_id,round);

create function app.shared_match_category(p_org uuid,p_competition uuid,p_home uuid,p_away uuid)
returns uuid language sql stable set search_path = '' as $$
  select (array_agg(h.category_id))[1]
  from public.tournament_category_teams h
  join public.tournament_category_teams a using(organization_id,competition_id,category_id)
  where h.organization_id=p_org and h.competition_id=p_competition and h.team_id=p_home and a.team_id=p_away
  having count(*)=1
$$;
revoke all on function app.shared_match_category(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- Bajo el bloqueo exclusivo del ALTER, clasificar también históricos vencidos
-- sin reabrirlos ni invalidar la versión del acta en dispositivos sin conexión.
alter table public.matches disable trigger match_access_term;
alter table public.matches disable trigger matches_version;
with inferred as materialized (
  select id, app.shared_match_category(organization_id,competition_id,home_team_id,away_team_id) as category_id
  from public.matches where category_id is null
)
update public.matches m set category_id=i.category_id from inferred i
where m.id=i.id and i.category_id is not null;
alter table public.matches enable trigger matches_version;
alter table public.matches enable trigger match_access_term;

-- Si ya conocemos la categoría, su carta manda aun si el equipo juega en otra.
-- Los históricos ambiguos conservan la protección conservadora de 3400.
create or replace function app.match_category_disabled(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when (m).category_id is not null then exists (
    select from public.tournament_letters l where l.organization_id=(m).organization_id
      and l.competition_id=(m).competition_id and l.category_id=(m).category_id
  ) else exists (
    select from public.tournament_category_teams t
    left join public.tournament_letters l using(organization_id,competition_id,category_id)
    where t.organization_id=(m).organization_id and t.competition_id=(m).competition_id
      and t.team_id in ((m).home_team_id,(m).away_team_id)
    group by t.team_id having bool_and(l.id is not null)
  ) end
$$;

create function app.check_match_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' and new.category_id is distinct from old.category_id and
    (old.status <> 'scheduled' or old.playoff_round is not null or
     not app.can(old.organization_id,'sports.manage') or
     exists(select from public.match_events where match_id=old.id)) then
    raise exception 'No puedes cambiar la categoría de este partido.' using errcode='42501';
  end if;
  if new.category_id is null then
    new.category_id := app.shared_match_category(new.organization_id,new.competition_id,new.home_team_id,new.away_team_id);
    -- La liguilla sigue siendo del torneo. Conservar también partidos históricos
    -- y contratos sin categorías. No admitir nuevos cruces entre grupos distintos.
    if new.category_id is null and new.playoff_round is null and
       (tg_op='INSERT' or (old.competition_id,old.home_team_id,old.away_team_id,old.category_id)
         is distinct from (new.competition_id,new.home_team_id,new.away_team_id,new.category_id)) and
       (select count(distinct t.team_id) from public.tournament_category_teams t
        where t.organization_id=new.organization_id and t.competition_id=new.competition_id
          and t.team_id in (new.home_team_id,new.away_team_id))=2 and not exists (
        select from public.tournament_category_teams h
        join public.tournament_category_teams a using(organization_id,competition_id,category_id)
        where h.organization_id=new.organization_id and h.competition_id=new.competition_id
          and h.team_id=new.home_team_id and a.team_id=new.away_team_id) then
      raise exception 'Indica una categoría común para los dos equipos.' using errcode='23514';
    end if;
  end if;
  if new.category_id is not null then
    if (select count(*) from public.tournament_category_teams t
        where t.organization_id=new.organization_id and t.competition_id=new.competition_id
          and t.category_id=new.category_id and t.team_id in (new.home_team_id,new.away_team_id))<>2 then
      raise exception 'Los dos equipos deben estar inscritos en la categoría de este torneo.' using errcode='23514';
    end if;
    if tg_op='UPDATE' and new.category_id is distinct from old.category_id then
      perform app.require_tournament_write(new.organization_id,new.competition_id,new.category_id);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.check_match_category() from public,anon,authenticated,service_role;
-- Antes de match_access_term para que la comprobación de vigencia use la categoría inferida.
create trigger category_match before insert or update on public.matches
  for each row execute function app.check_match_category();

-- Los tres parámetros nuevos son opcionales para publish_league y contratos
-- anteriores. Sin categoría explícita solo es seguro reemplazar si hay cero o una.
drop function public.regenerate_league_schedule(uuid,jsonb,jsonb);
drop function public.league_can_regenerate(uuid);
drop function public.save_schedule(uuid,jsonb,boolean);

create function public.league_can_regenerate(p_competition uuid,p_category uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.competitions c join public.organizations o on o.id=c.organization_id
    cross join lateral (
      select array_agg(t.id) ids from public.tournament_categories t
      where t.organization_id=c.organization_id and t.competition_id=c.id
    ) cats
    where c.id=p_competition and c.status='active' and c.finished_at is null and c.playoff_seeds is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and app.can_as_admin(c.organization_id,'sports.manage') and app.org_is_writable(c.organization_id)
      and (p_category is not null or coalesce(cardinality(cats.ids),0)<=1)
      and (p_category is null and cats.ids is null or exists (
        select from public.tournament_categories t where t.organization_id=c.organization_id
          and t.competition_id=c.id and t.id=coalesce(p_category,cats.ids[1]) and t.paid_at is not null))
      and not exists (select from public.tournament_letters l where l.organization_id=c.organization_id
        and l.competition_id=c.id and (l.category_id is null or l.category_id=coalesce(p_category,cats.ids[1])))
      and not exists (
        select from public.matches m where m.organization_id=c.organization_id and m.competition_id=c.id
          and m.category_id is not distinct from coalesce(p_category,cats.ids[1])
          and (m.status in ('in_progress','submitted','approved','forfeit')
            or exists (select from public.match_events e where e.match_id=m.id))
      )
  )
$$;

create function public.save_schedule(p_competition uuid, p_fixtures jsonb, p_replace boolean default false, p_category uuid default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_categories uuid[];
  v_league uuid;
  v_rules jsonb;
  v_modality public.modality;
  v_timezone text;
  v_first date;
  v_last date;
  v_duration integer;
  v_start timestamp;
  v_end timestamp;
  v_until timestamptz;
  v_field_conflict boolean;
  v_team_conflict boolean;
  v_fixture record;
  v_index integer := 0;
begin
  select organization_id into v_org from public.competitions where id = p_competition;
  perform app.require_league_builder(v_org);
  perform app.lock_schedule(v_org);
  select s.league_id, c.starts_on, c.ends_on, c.rules, l.modality, o.timezone
    into v_league, v_first, v_last, v_rules, v_modality, v_timezone
    from public.competitions c
    join public.seasons s on s.id = c.season_id
    join public.leagues l on l.id = s.league_id
    join public.organizations o on o.id = c.organization_id
    where c.id = p_competition and c.organization_id = v_org
    for update of c for share of s, l;
  if not found then
    raise exception 'No tienes permiso para gestionar esta liga.' using errcode = '42501';
  end if;
  perform app.require_league_builder(v_org);
  if exists(select from public.competitions c where c.id=p_competition
    and (c.status<>'active' or c.finished_at is not null or c.playoff_seeds is not null)) then
    raise exception 'El torneo está cerrado o ya tiene liguilla.' using errcode='23514';
  end if;
  if p_category is null then
    select array_agg(id) into v_categories from public.tournament_categories
      where organization_id=v_org and competition_id=p_competition;
    if cardinality(v_categories)>1 then
      raise exception 'Elige una categoría para generar el calendario.' using errcode='P0001',hint='category_required';
    end if;
    p_category := v_categories[1];
  end if;
  if p_category is not null and not exists (
    select from public.tournament_categories t where t.organization_id=v_org and t.competition_id=p_competition
      and t.id=p_category and t.paid_at is not null for share
  ) then
    raise exception 'Se requiere una categoría con licencia de este torneo.' using errcode='23514',hint='category_unpaid';
  end if;
  perform app.require_tournament_write(v_org,p_competition,p_category);
  if jsonb_typeof(p_fixtures) is distinct from 'array' or p_fixtures = '[]'::jsonb then
    raise exception 'El calendario debe contener al menos un partido.';
  end if;
  v_duration := coalesce((v_rules->>'match_duration_minutes')::integer, case when v_modality = 'f7' then 60 else 105 end);
  if v_duration not between 1 and 720 then
    raise exception 'La duración del partido debe ser de 1 a 720 minutos.';
  end if;

  -- El bloqueo de fila coordina con app.lock_match_for y con las referencias FK de eventos.
  perform 1 from public.matches where organization_id=v_org and competition_id=p_competition
    and category_id is not distinct from p_category order by id for update;
  if found then
    if p_replace is distinct from true then
      raise exception 'La competición ya tiene calendario.';
    end if;
    if exists (
      select 1 from public.matches m where m.organization_id=v_org and m.competition_id=p_competition
        and m.category_id is not distinct from p_category
        and (m.status in ('in_progress', 'submitted', 'approved', 'forfeit') or exists (select 1 from public.match_events e where e.match_id = m.id))
    ) then
      raise exception 'El calendario contiene partidos iniciados, con resultado o con eventos.';
    end if;
    delete from public.matches where organization_id=v_org and competition_id=p_competition
    and category_id is not distinct from p_category and status = 'scheduled';
  end if;

  for v_fixture in
    select * from jsonb_to_recordset(p_fixtures) as f(
      round integer, stage text, home_team_id uuid, away_team_id uuid,
      venue_id uuid, field_number smallint, scheduled_at timestamptz)
  loop
    v_index := v_index + 1;
    if v_fixture.round is null or v_fixture.round < 1 or v_fixture.scheduled_at is null
      or not isfinite(v_fixture.scheduled_at) then
      raise exception 'Partido %: indica una jornada y una fecha válidas.', v_index;
    end if;
    perform 1 from public.teams t
      where t.organization_id = v_org and t.league_id = v_league and t.status = 'active'
        and t.id in (v_fixture.home_team_id, v_fixture.away_team_id) order by t.id for share;
    if not exists (
      select 1 from public.teams t join public.teams a on a.league_id = t.league_id
      where t.id = v_fixture.home_team_id and a.id = v_fixture.away_team_id and t.id <> a.id
        and t.organization_id = v_org and t.league_id = v_league
        and t.status = 'active' and a.status = 'active'
    ) then
      raise exception 'Partido %: se requieren dos equipos activos de la liga.', v_index;
    end if;
    if not exists (select 1 from public.venues v where v.id = v_fixture.venue_id and v.organization_id = v_org) then
      raise exception 'Partido %: la sede no pertenece a la organización.', v_index;
    end if;
    if v_fixture.field_number is null or not exists (
      select 1 from public.venues v where v.id = v_fixture.venue_id and v_fixture.field_number between 1 and v.fields_count
    ) then
      raise exception 'Partido %: la cancha no existe en esa sede.', v_index;
    end if;

    v_until := v_fixture.scheduled_at + make_interval(mins => v_duration);
    v_start := v_fixture.scheduled_at at time zone v_timezone;
    v_end := (v_until - interval '1 microsecond') at time zone v_timezone;
    if v_start::date < v_first or v_start::date > v_last or (v_rules->'blackout_dates') ? v_start::date::text then
      raise exception 'Partido %: fecha bloqueada o fuera de la temporada.', v_index;
    end if;
    if jsonb_array_length(coalesce(v_rules->'kickoff_slots', '[]'::jsonb)) > 0
      and not ((v_rules->'kickoff_slots') ? to_char(v_start, 'HH24:MI')) then
      raise exception 'Partido %: la hora de inicio no está permitida.', v_index;
    end if;
    if v_end <> v_start + make_interval(mins => v_duration) - interval '1 microsecond'
      or v_end::date <> v_start::date or not exists (
        select 1 from public.venue_availability a
        where a.organization_id = v_org and a.venue_id = v_fixture.venue_id
          and a.weekday = extract(dow from v_start)
          and a.starts_at <= v_start::time and a.ends_at > v_end::time
      ) then
      raise exception 'Partido %: horario fuera de la disponibilidad de la sede.', v_index;
    end if;

    select bool_or(field_conflict), bool_or(team_conflict)
      into v_field_conflict, v_team_conflict
    from (
      select m.venue_id = v_fixture.venue_id and (m.field_number is null or m.field_number = v_fixture.field_number) as field_conflict,
        m.home_team_id in (v_fixture.home_team_id, v_fixture.away_team_id)
          or m.away_team_id in (v_fixture.home_team_id, v_fixture.away_team_id) as team_conflict
      from public.matches m
      join public.competitions c on c.id = m.competition_id
      join public.seasons s on s.id = c.season_id
      join public.leagues l on l.id = s.league_id
      where m.organization_id = v_org and m.status <> 'cancelled'
        and m.scheduled_at > v_fixture.scheduled_at - interval '12 hours'
        and m.scheduled_at < v_until
        and m.scheduled_at + make_interval(mins => coalesce(m.duration_minutes,
          case when l.modality = 'f7' then 60 else 105 end)) > v_fixture.scheduled_at
    ) as occupied;
    if v_field_conflict then
      raise exception 'Partido %: la cancha ya está ocupada en ese horario.', v_index;
    end if;
    if v_team_conflict then
      raise exception 'Partido %: un equipo ya juega en ese horario.', v_index;
    end if;
    insert into public.matches (organization_id, competition_id, category_id, round, stage, home_team_id, away_team_id,
      venue_id, field_number, scheduled_at, duration_minutes)
    values (v_org, p_competition, p_category, v_fixture.round, coalesce(v_fixture.stage, 'regular'),
      v_fixture.home_team_id, v_fixture.away_team_id, v_fixture.venue_id, v_fixture.field_number, v_fixture.scheduled_at, v_duration);
  end loop;
  -- El asistente anterior publica el primer cuadro en rules.bracket.
  if p_category is not null and not p_replace and jsonb_typeof(v_rules->'bracket')='array'
    and cardinality(v_categories)=1 then
    update public.competitions set rules=jsonb_set(rules,'{brackets}',
      jsonb_build_object(p_category::text,v_rules->'bracket'))
      where id=p_competition and format='knockout';
  end if;
  return v_index;
exception when data_exception then
  raise exception 'Revisa el formato de los datos del calendario (partido %).', v_index + 1;
end;
$$;

create function public.regenerate_league_schedule(p_competition uuid,p_fixtures jsonb,p_bracket jsonb,p_category uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_created integer;
begin
  v_created := public.save_schedule(p_competition,p_fixtures,true,p_category);
  -- save_schedule conserva el bloqueo del torneo hasta el final de la transacción.
  if p_category is null then
    select id into p_category from public.tournament_categories where competition_id=p_competition;
  end if;
  update public.competitions set rules = case when p_category is null
    then jsonb_set(rules,'{bracket}',p_bracket)
    else jsonb_set(rules,'{brackets}',coalesce(rules->'brackets','{}'::jsonb)
      || jsonb_build_object(p_category::text,p_bracket)) end
  where id=p_competition and format='knockout' and jsonb_typeof(p_bracket)='array';
  return v_created;
end;
$$;

-- Directorio deportivo sin importes, licencias ni datos personales. Resultados
-- solo necesita los nombres, Deporte también las inscripciones por equipo.
create function public.competition_directory(p_org uuid)
returns table(competition_id uuid,competition_name text,active boolean,category_id uuid,category_name text,team_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select c.id,c.name,c.status='active' and c.finished_at is null and c.champion_team_id is null
    and c.ends_on >= (now() at time zone o.timezone)::date and not exists (
      select from public.tournament_letters l where l.organization_id=c.organization_id and l.competition_id=c.id and l.category_id is null),
    t.id,t.name,case when app.can(p_org,'sports.manage') then array(
      select e.team_id from public.tournament_category_teams e where e.organization_id=c.organization_id
      and e.competition_id=c.id and e.category_id=t.id order by e.team_id) else '{}'::uuid[] end
  from public.competitions c join public.organizations o on o.id=c.organization_id
  left join public.tournament_categories t on t.organization_id=c.organization_id and t.competition_id=c.id
  where c.organization_id=p_org and (app.can(p_org,'sports.manage') or app.can(p_org,'results.manage'))
  order by c.created_at desc,c.id,t.created_at,t.id
$$;

create function public.referee_match_context(p_matches uuid[])
returns table(match_id uuid,competition_id uuid,competition_name text,category_id uuid,category_name text,
  venue_name text,timezone text,home_name text,away_name text)
language sql stable security definer set search_path = '' as $$
  select m.id,c.id,c.name,t.id,t.name,v.name,o.timezone,h.name,a.name
  from public.matches m
  join public.competitions c on c.organization_id=m.organization_id and c.id=m.competition_id
  join public.organizations o on o.id=m.organization_id
  join public.teams h on h.organization_id=m.organization_id and h.id=m.home_team_id
  join public.teams a on a.organization_id=m.organization_id and a.id=m.away_team_id
  left join public.tournament_categories t on t.organization_id=m.organization_id and t.competition_id=c.id and t.id=m.category_id
  left join public.venues v on v.organization_id=m.organization_id and v.id=m.venue_id
  where m.id=any(p_matches) and app.is_assigned_referee(m.id)
$$;

revoke all on function public.league_can_regenerate(uuid,uuid),public.save_schedule(uuid,jsonb,boolean,uuid),
  public.regenerate_league_schedule(uuid,jsonb,jsonb,uuid),public.referee_match_context(uuid[]),
  public.competition_directory(uuid) from public,anon,authenticated,service_role;
grant execute on function public.league_can_regenerate(uuid,uuid),public.save_schedule(uuid,jsonb,boolean,uuid),
  public.regenerate_league_schedule(uuid,jsonb,jsonb,uuid),public.referee_match_context(uuid[]),
  public.competition_directory(uuid) to authenticated;
