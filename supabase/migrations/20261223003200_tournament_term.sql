-- D-14c. La temporada puede agrupar torneos con vigencias distintas.
insert into public.platform_settings(key,value) values ('tournaments.max_months','8');
alter table public.platform_settings add constraint valid_tournament_months check (
  key <> 'tournaments.max_months' or (jsonb_typeof(value)='number' and value::text ~ '^[1-9][0-9]{0,2}$')
);
create function public.tournament_months() returns integer
language sql stable security definer set search_path = '' as $$
  select value::integer from public.platform_settings where key='tournaments.max_months'
$$;
revoke all on function public.tournament_months() from public, anon;
grant execute on function public.tournament_months() to authenticated;

alter table public.competitions add column starts_on date, add column ends_on date;
-- Históricos incompletos: conservar el extremo conocido y los 120 días del armador anterior.
update public.competitions c set
  starts_on=coalesce(s.starts_on,s.ends_on-120,(c.created_at at time zone o.timezone)::date),
  ends_on=coalesce(s.ends_on,s.starts_on+120,(c.created_at at time zone o.timezone)::date+120)
from public.seasons s join public.organizations o on o.id=s.organization_id
where s.organization_id=c.organization_id and s.id=c.season_id;
alter table public.competitions alter column starts_on set not null, alter column ends_on set not null,
  add constraint valid_tournament_dates check (isfinite(starts_on) and isfinite(ends_on) and starts_on<=ends_on);

-- Evita prorrogar la licencia por edición directa o al mover las fechas de temporada.
create function app.fixed_tournament_dates() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.starts_on,new.ends_on) is distinct from (old.starts_on,old.ends_on) then
    raise exception 'Las fechas de la licencia ya están registradas.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger fixed_tournament_dates before update of starts_on,ends_on on public.competitions
  for each row execute function app.fixed_tournament_dates();

drop function public.create_tournament(uuid,text,uuid,uuid,text,public.modality);
create function public.create_tournament(p_org uuid, p_name text, p_starts_on date, p_ends_on date, p_league uuid default null,
  p_season uuid default null, p_league_name text default null, p_modality public.modality default 'f7')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid := p_league;
  v_season uuid := p_season;
  v_id uuid;
begin
  perform app.require_league_builder(p_org);
  if p_starts_on is null or p_ends_on is null or not isfinite(p_starts_on) or not isfinite(p_ends_on)
    or p_ends_on < p_starts_on then
    raise exception 'Revisa las fechas de inicio y fin del torneo.' using errcode='22023';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then
    raise exception 'El nombre debe tener entre 2 y 120 caracteres.' using errcode = '22023';
  end if;
  if v_league is null then
    if p_season is not null or p_league_name is null or char_length(btrim(p_league_name)) not between 2 and 120 then
      raise exception 'Escribe el nombre de la liga.' using errcode = '22023';
    end if;
    insert into public.leagues (organization_id, slug, name, is_public, modality, gender)
      values (p_org, 'liga-' || gen_random_uuid()::text, btrim(p_league_name), false, p_modality, 'mixto')
      returning id into v_league;
  else
    perform 1 from public.leagues where organization_id = p_org and id = v_league and status = 'active' for share;
    if not found then raise exception 'Liga no disponible.' using errcode = '42501'; end if;
  end if;
  if v_season is null then
    insert into public.seasons (organization_id, league_id, name, starts_on, ends_on)
      values (p_org, v_league, 'Temporada ' || to_char(p_starts_on, 'YYYY-MM-DD'), p_starts_on, p_ends_on)
      returning id into v_season;
  else
    perform 1 from public.seasons where organization_id = p_org and id = v_season
      and league_id = v_league and status = 'active' for share;
    if not found then raise exception 'Temporada no disponible.' using errcode = '42501'; end if;
  end if;
  insert into public.competitions (organization_id, season_id, name, starts_on, ends_on)
    values (p_org, v_season, btrim(p_name), p_starts_on, p_ends_on) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_tournament(uuid,text,date,date,uuid,uuid,text,public.modality) from public, anon;
grant execute on function public.create_tournament(uuid,text,date,date,uuid,uuid,text,public.modality) to authenticated;

-- Al publicar la primera liga se usan las mismas fechas para su primer torneo.
create or replace function public.publish_league(p_org uuid, p_draft jsonb, p_fixtures jsonb)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid := (p_draft->>'id')::uuid;
  v_season uuid := gen_random_uuid();
  v_competition uuid := gen_random_uuid();
  v_slug text;
  v_venue jsonb;
  v_team_count integer;
  v_category uuid;
begin
  perform app.require_league_builder(p_org);
  perform app.lock_schedule(p_org);
  -- Reintento tras una respuesta perdida: el identificador persistido se reutiliza.
  select slug into v_slug from public.leagues where id = v_league and organization_id = p_org;
  if found then return v_slug; end if;
  if p_draft->>'timezone' is not null then
    perform public.set_league_timezone(p_org, p_draft->>'timezone');
  end if;
  if v_league is null or nullif(btrim(p_draft#>>'{season,name}'), '') is null
    or nullif(btrim(p_draft#>>'{competition,name}'), '') is null
    or p_draft#>>'{season,starts_on}' is null or p_draft#>>'{season,ends_on}' is null then
    raise exception 'Completa los datos de la liga, temporada y competición.';
  end if;
  v_slug := app.league_slug(p_org, p_draft->>'name');
  insert into public.leagues (id, organization_id, name, slug, modality, gender, settings, is_public)
    values (v_league, p_org, btrim(p_draft->>'name'), v_slug, (p_draft->>'modality')::public.modality,
      (p_draft->>'gender')::public.gender_branch, p_draft->'settings', (p_draft->>'is_public')::boolean);
  insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on)
    values (v_season, p_org, v_league, btrim(p_draft#>>'{season,name}'),
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);
  insert into public.competitions (id, organization_id, season_id, name, category, format, rules, starts_on, ends_on)
    values (v_competition, p_org, v_season, btrim(p_draft#>>'{competition,name}'), nullif(btrim(p_draft#>>'{competition,category}'), ''),
      (p_draft#>>'{competition,format}')::public.competition_format, p_draft#>'{competition,rules}',
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);

  for v_venue in select value from jsonb_array_elements(coalesce(p_draft->'venues', '[]'::jsonb))
  loop
    -- Las sedes elegidas se referencian en los partidos. Solo se crean aquí las nuevas.
    perform public.save_league_venue(p_org, v_venue, v_venue->'availability');
  end loop;
  insert into public.teams (id, organization_id, league_id, name, short_name, primary_color)
    select t.id, p_org, v_league, btrim(t.name), nullif(btrim(t.short_name), ''), t.primary_color
    from jsonb_to_recordset(p_draft->'teams') as t(id uuid, name text, short_name text, primary_color text);
  get diagnostics v_team_count = row_count;
  if v_team_count < 2 then
    raise exception 'Agrega al menos dos equipos.';
  end if;

  -- El asistente inicial publica el calendario y confirma su primera categoría juntos.
  if exists (select 1 from public.subscriptions where organization_id=p_org and plan_id='silkka_pro') then
    v_category := public.draft_category(p_org,v_competition,
      coalesce(nullif(btrim(p_draft#>>'{competition,category}'),''),'Libre'));
    perform public.license_category(p_org,v_competition,v_category,(p_draft->>'license_cents')::integer);
    perform public.enroll_category_teams(p_org,v_competition,v_category,
      array(select id from public.teams where organization_id=p_org and league_id=v_league));
  end if;
  perform public.save_schedule(v_competition, p_fixtures);
  return v_slug;
exception when data_exception or check_violation or not_null_violation then
  raise exception 'Revisa los nombres, fechas y reglas de la liga.';
end;
$$;

-- El calendario también usa la vigencia propia al compartir temporada.
create or replace function public.save_schedule(p_competition uuid, p_fixtures jsonb, p_replace boolean default false)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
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
  if jsonb_typeof(p_fixtures) is distinct from 'array' or p_fixtures = '[]'::jsonb then
    raise exception 'El calendario debe contener al menos un partido.';
  end if;
  v_duration := coalesce((v_rules->>'match_duration_minutes')::integer, case when v_modality = 'f7' then 60 else 105 end);
  if v_duration not between 1 and 720 then
    raise exception 'La duración del partido debe ser de 1 a 720 minutos.';
  end if;

  -- El bloqueo de fila coordina con app.lock_match_for y con las referencias FK de eventos.
  perform 1 from public.matches where competition_id = p_competition order by id for update;
  if found then
    if p_replace is distinct from true then
      raise exception 'La competición ya tiene calendario.';
    end if;
    if exists (
      select 1 from public.matches m where m.competition_id = p_competition
        and (m.status in ('in_progress', 'submitted', 'approved', 'forfeit') or exists (select 1 from public.match_events e where e.match_id = m.id))
    ) then
      raise exception 'El calendario contiene partidos iniciados, con resultado o con eventos.';
    end if;
    delete from public.matches where competition_id = p_competition and status = 'scheduled';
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
    insert into public.matches (organization_id, competition_id, round, stage, home_team_id, away_team_id,
      venue_id, field_number, scheduled_at, duration_minutes)
    values (v_org, p_competition, v_fixture.round, coalesce(v_fixture.stage, 'regular'),
      v_fixture.home_team_id, v_fixture.away_team_id, v_fixture.venue_id, v_fixture.field_number, v_fixture.scheduled_at, v_duration);
  end loop;
  return v_index;
exception when data_exception then
  raise exception 'Revisa el formato de los datos del calendario (partido %).', v_index + 1;
end;
$$;
