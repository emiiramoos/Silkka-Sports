-- D-16 · 5. En altas, RLS y las FK deben preceder a los demás controles
-- de inscripción. Los tres siguen siendo obligatorios en la misma transacción.
create or replace trigger match_access_term before update or delete on public.matches
  for each row execute function app.guard_match_term();
create trigger match_access_term_insert after insert on public.matches
  for each row execute function app.guard_match_term();
create or replace trigger match_license before update of competition_id,home_team_id,away_team_id on public.matches
  for each row execute function app.require_licensed_teams();
create trigger match_license_insert after insert on public.matches
  for each row execute function app.require_licensed_teams();
create or replace trigger matches_validate_teams before update of competition_id,home_team_id,away_team_id on public.matches
  for each row execute function app.validate_match_teams();
create trigger matches_validate_teams_insert after insert on public.matches
  for each row execute function app.validate_match_teams();

do $$
begin
  if to_regprocedure('app.team_has_paid_category(uuid)') is not null then
    revoke all on function app.team_has_paid_category(uuid) from public,anon,authenticated,service_role;
  end if;
end;
$$;

-- 7 y 8. Una edición de jornada o de resultado conserva el histórico sin categoría.
create or replace function app.check_match_category() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_pair boolean;
begin
  if app.is_app_user() and not app.can(new.organization_id,'sports.manage')
     and not (tg_op='UPDATE' and app.can(new.organization_id,'results.manage'))
     and current_setting('silkka.playoff_rpc',true) is distinct from 'on' then
    return new;
  end if;
  if (select count(*) from public.teams t where t.organization_id=new.organization_id
      and t.id in (new.home_team_id,new.away_team_id))<>2 then
    return new;
  end if;

  new_pair := tg_op='INSERT' or (old.competition_id,old.home_team_id,old.away_team_id)
    is distinct from (new.competition_id,new.home_team_id,new.away_team_id);
  if new_pair and new.category_id is null then
    new.category_id := app.shared_match_category(new.organization_id,new.competition_id,new.home_team_id,new.away_team_id);
  end if;
  if tg_op='UPDATE' and new.category_id is distinct from old.category_id and
    (old.status<>'scheduled' or old.playoff_round is not null or not app.can(old.organization_id,'sports.manage')
     or exists (select from public.match_events where match_id=old.id)) then
    raise exception 'No puedes cambiar la categoría de este partido.' using errcode='42501';
  end if;

  if new.category_id is null then
    if new.playoff_round is null and (new_pair or old.category_id is not null) and exists (
      select from public.tournament_categories c
      where c.organization_id=new.organization_id and c.competition_id=new.competition_id
    ) then
      if not exists (
        select from public.tournament_category_teams h
        join public.tournament_category_teams a using(organization_id,competition_id,category_id)
        where h.organization_id=new.organization_id and h.competition_id=new.competition_id
          and h.team_id=new.home_team_id and a.team_id=new.away_team_id
      ) then
        raise exception 'Inscribe ambos equipos en una categoría común con licencia de este torneo.'
          using errcode='23514',hint='category_unpaid';
      end if;
      raise exception 'Elige una categoría común para los dos equipos.' using errcode='P0001',hint='category_required';
    end if;
  else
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

-- Para históricos regulares no basta con dos licencias distintas. Conservar
-- el criterio anterior para cuadros de liguilla globales.
create or replace function app.match_category_disabled(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when (m).category_id is not null then exists (
    select from public.tournament_letters l where l.organization_id=(m).organization_id
      and l.competition_id=(m).competition_id and l.category_id=(m).category_id
  ) when (m).playoff_round is null then exists (
    select from public.tournament_categories c where c.organization_id=(m).organization_id
      and c.competition_id=(m).competition_id
  ) and not exists (
    select from public.tournament_category_teams h
    join public.tournament_category_teams a using(organization_id,competition_id,category_id)
    join public.tournament_categories c on (c.organization_id,c.competition_id,c.id)=(h.organization_id,h.competition_id,h.category_id)
    where h.organization_id=(m).organization_id and h.competition_id=(m).competition_id
      and h.team_id=(m).home_team_id and a.team_id=(m).away_team_id and c.paid_at is not null
      and not exists (select from public.tournament_letters l where l.organization_id=h.organization_id
        and l.competition_id=h.competition_id and l.category_id=h.category_id)
  ) else exists (
    select from public.tournament_category_teams t
    left join public.tournament_letters l using(organization_id,competition_id,category_id)
    where t.organization_id=(m).organization_id and t.competition_id=(m).competition_id
      and t.team_id in ((m).home_team_id,(m).away_team_id)
    group by t.team_id having bool_and(l.id is not null)
  ) end
$$;
revoke all on function app.check_match_category(),app.match_category_disabled(public.matches)
  from public,anon,authenticated,service_role;

-- 10. La eliminación directa también borraría las asistencias en cascada.
create function app.guard_match_checkins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_app_user() and current_setting('silkka.playoff_rpc',true) is distinct from 'on'
     and exists (select from public.match_checkins k where k.match_id=old.id) then
    raise exception 'No puedes borrar un partido con asistencias.' using errcode='23514';
  end if;
  return old;
end;
$$;
revoke all on function app.guard_match_checkins() from public,anon,authenticated,service_role;
create trigger matches_guard_checkins before delete on public.matches
  for each row execute function app.guard_match_checkins();

create or replace function public.league_can_regenerate(p_competition uuid,p_category uuid default null)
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
          and t.competition_id=c.id and t.id=coalesce(p_category,cats.ids[1]) and t.paid_at is not null and t.playoff_seeds is null))
      and not exists (select from public.tournament_letters l where l.organization_id=c.organization_id
        and l.competition_id=c.id and (l.category_id is null or l.category_id=coalesce(p_category,cats.ids[1])))
      and not exists (
        select from public.matches m where m.organization_id=c.organization_id and m.competition_id=c.id
          and m.category_id is not distinct from coalesce(p_category,cats.ids[1])
          and (m.status in ('in_progress','submitted','approved','forfeit')
            or exists (select from public.match_events e where e.match_id=m.id)
            or exists (select from public.match_checkins k where k.match_id=m.id)
            or exists (select from public.match_schedule_changes r where r.match_id=m.id))
      )
  )
$$;

-- regenerate_league_schedule delega aquí el reemplazo bajo bloqueo.
create or replace function public.save_schedule(p_competition uuid, p_fixtures jsonb, p_replace boolean default false, p_category uuid default null)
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
        and (m.status in ('in_progress', 'submitted', 'approved', 'forfeit')
          or exists (select 1 from public.match_events e where e.match_id = m.id)
          or exists (select from public.match_checkins k where k.match_id=m.id)
          or exists (select from public.match_schedule_changes r where r.match_id=m.id))
    ) then
      raise exception 'El calendario contiene partidos iniciados, con resultado o con eventos, asistencias o reprogramaciones.';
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
