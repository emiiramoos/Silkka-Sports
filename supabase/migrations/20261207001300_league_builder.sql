-- REQUEST-005: disponibilidad y publicación atómica del armador.
create function app.valid_timezone(p_name text) returns boolean
language sql stable set search_path = ''
as $$ select exists (select 1 from pg_catalog.pg_timezone_names where name = p_name) $$;

alter table public.organizations
  add column timezone text not null default 'America/Mexico_City'
  check (app.valid_timezone(timezone));

create table public.venue_availability (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  venue_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null check (ends_at > starts_at),
  foreign key (organization_id, venue_id) references public.venues(organization_id, id) on delete cascade,
  unique (venue_id, weekday, starts_at, ends_at)
);
alter table public.venue_availability enable row level security;
alter table public.venue_availability force row level security;
revoke all on public.venue_availability from public, anon, authenticated;
grant select, insert, update, delete on public.venue_availability to authenticated;
create policy venue_availability_select on public.venue_availability for select to authenticated
  using (app.can(organization_id, 'sports.manage'));
create policy venue_availability_write on public.venue_availability for all to authenticated
  using (app.can(organization_id, 'sports.manage')) with check (app.can(organization_id, 'sports.manage'));
create trigger venue_availability_writable before insert or update or delete on public.venue_availability
  for each row execute function app.enforce_writable();
create trigger venue_availability_immutable_org before update on public.venue_availability
  for each row execute function app.immutable_tenant();
create trigger venue_availability_audit after insert or update or delete on public.venue_availability
  for each row execute function app.audit_trigger();

alter table public.matches
  add column field_number smallint check (field_number > 0),
  add column duration_minutes smallint check (duration_minutes between 1 and 720),
  add constraint matches_numbered_field_duration check (field_number is null or duration_minutes is not null);

create index matches_org_schedule_idx on public.matches (organization_id, scheduled_at) where scheduled_at is not null;

create function app.lock_schedule(p_org uuid) returns void
language sql set search_path = ''
as $$ select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('schedule:' || p_org::text, 0)) $$;
revoke all on function app.lock_schedule(uuid) from public, anon, authenticated;

create function app.lock_availability() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform app.lock_schedule(old.organization_id);
    return old;
  end if;
  perform app.lock_schedule(new.organization_id);
  return new;
end;
$$;
create trigger venue_availability_schedule_lock before insert or update or delete on public.venue_availability
  for each row execute function app.lock_availability();

create function app.validate_venue_fields() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.lock_schedule(old.organization_id);
  if new.fields_count < old.fields_count and exists (
    select 1 from public.matches m where m.venue_id = old.id and m.field_number > new.fields_count
  ) then
    raise exception 'Hay partidos registrados en las canchas que quieres quitar.';
  end if;
  return new;
end;
$$;
create trigger venues_validate_fields before update of fields_count on public.venues
  for each row execute function app.validate_venue_fields();

create function app.validate_match_field() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.lock_schedule(new.organization_id);
  if new.venue_id is null then
    if tg_op = 'UPDATE' and old.venue_id is not null and new.field_number is not distinct from old.field_number then
      new.field_number := null;
    end if;
  end if;
  if new.field_number is not null and not exists (
    select 1 from public.venues v where v.id = new.venue_id and v.organization_id = new.organization_id
      and new.field_number between 1 and v.fields_count
  ) then
    raise exception 'La cancha no existe en la sede indicada.';
  end if;
  return new;
end;
$$;
create trigger matches_validate_field before insert or update of venue_id, field_number, scheduled_at, home_team_id, away_team_id
  on public.matches for each row execute function app.validate_match_field();

-- Las nuevas columnas de sede y duración son parte de la reprogramación.
create or replace function app.protect_match_schedule_permissions() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.scheduled_at, new.venue_id, new.field_number, new.duration_minutes)
     is distinct from (old.scheduled_at, old.venue_id, old.field_number, old.duration_minutes)
    and not app.can(old.organization_id, 'results.manage') then
    raise exception 'No puedes reprogramar este partido' using errcode = '42501';
  end if;
  if (new.id, new.competition_id, new.round, new.stage, new.home_team_id, new.away_team_id, new.referee_id, new.created_at)
      is distinct from
     (old.id, old.competition_id, old.round, old.stage, old.home_team_id, old.away_team_id, old.referee_id, old.created_at)
    and not app.can(old.organization_id, 'sports.manage') then
    raise exception 'No puedes editar el calendario base' using errcode = '42501';
  end if;
  return new;
end;
$$;

create function app.require_league_builder(p_org uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.can_as_admin(p_org, 'sports.manage') then
    raise exception 'No tienes permiso para gestionar esta liga.' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Tu suscripción no permite cambios.' using hint = 'subscription_not_writable';
  end if;
end;
$$;
revoke all on function app.require_league_builder(uuid) from public, anon, authenticated;

comment on column public.competitions.rules is
  'Armador: match_duration_minutes (60 F7, 105 F11), days_between_rounds, blackout_dates (ISO), kickoff_slots (HH:MM), qualifiers, group_count y bracket (cuadro con plazas pendientes).';

create function public.save_schedule(p_competition uuid, p_fixtures jsonb, p_replace boolean default false)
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
  select s.league_id, s.starts_on, s.ends_on, c.rules, l.modality, o.timezone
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

create function public.save_league_venue(p_org uuid, p_venue jsonb, p_availability jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := coalesce((p_venue->>'id')::uuid, gen_random_uuid());
begin
  perform app.require_league_builder(p_org);
  if nullif(btrim(p_venue->>'name'), '') is null or jsonb_typeof(p_availability) is distinct from 'array' then
    raise exception 'Indica el nombre y la disponibilidad de la sede.';
  end if;
  perform app.lock_schedule(p_org);
  insert into public.venues (id, organization_id, name, address, fields_count)
    values (v_id, p_org, btrim(p_venue->>'name'), nullif(btrim(p_venue->>'address'), ''), (p_venue->>'fields_count')::integer)
    on conflict (id) do update set name = excluded.name, address = excluded.address, fields_count = excluded.fields_count
    where venues.organization_id = p_org;
  if not found then
    raise exception 'La sede no pertenece a la organización.' using errcode = '42501';
  end if;
  delete from public.venue_availability where organization_id = p_org and venue_id = v_id;
  insert into public.venue_availability (organization_id, venue_id, weekday, starts_at, ends_at)
    select p_org, v_id, a.weekday, a.starts_at, a.ends_at
    from jsonb_to_recordset(p_availability) as a(weekday smallint, starts_at time, ends_at time);
  return v_id;
exception when data_exception or check_violation or unique_violation or not_null_violation then
  raise exception 'Revisa el número de canchas y los horarios de disponibilidad de la sede.';
end;
$$;

create function public.set_league_timezone(p_org uuid, p_timezone text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_league_builder(p_org);
  if not app.valid_timezone(p_timezone) then
    raise exception 'Escribe una zona horaria IANA válida.';
  end if;
  perform app.lock_schedule(p_org);
  update public.organizations set timezone = p_timezone where id = p_org;
end;
$$;

create function public.publish_league(p_org uuid, p_draft jsonb, p_fixtures jsonb)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid := (p_draft->>'id')::uuid;
  v_season uuid := gen_random_uuid();
  v_competition uuid := gen_random_uuid();
  v_slug text;
  v_venue jsonb;
  v_team_count integer;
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
  v_slug := coalesce(nullif(trim(both '-' from left(regexp_replace(lower(p_draft->>'name'), '[^a-z0-9]+', '-', 'g'), 36)), ''), 'liga')
    || '-' || left(v_league::text, 8);
  insert into public.leagues (id, organization_id, name, slug, modality, gender, settings, is_public)
    values (v_league, p_org, btrim(p_draft->>'name'), v_slug, (p_draft->>'modality')::public.modality,
      (p_draft->>'gender')::public.gender_branch, p_draft->'settings', (p_draft->>'is_public')::boolean);
  insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on)
    values (v_season, p_org, v_league, btrim(p_draft#>>'{season,name}'),
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);
  insert into public.competitions (id, organization_id, season_id, name, category, format, rules)
    values (v_competition, p_org, v_season, btrim(p_draft#>>'{competition,name}'), nullif(btrim(p_draft#>>'{competition,category}'), ''),
      (p_draft#>>'{competition,format}')::public.competition_format, p_draft#>'{competition,rules}');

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

  perform public.save_schedule(v_competition, p_fixtures);
  return v_slug;
exception when data_exception or check_violation or not_null_violation then
  raise exception 'Revisa los nombres, fechas y reglas de la liga.';
end;
$$;

create function public.league_can_regenerate(p_competition uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c where c.id = p_competition
      and app.can_as_admin(c.organization_id, 'sports.manage') and app.org_is_writable(c.organization_id)
      and not exists (
        select 1 from public.matches m where m.competition_id = c.id and
          (m.status in ('in_progress', 'submitted', 'approved', 'forfeit') or exists (select 1 from public.match_events e where e.match_id = m.id))
      )
  )
$$;

revoke all on function public.save_schedule(uuid, jsonb, boolean), public.save_league_venue(uuid, jsonb, jsonb),
  public.set_league_timezone(uuid, text), public.publish_league(uuid, jsonb, jsonb), public.league_can_regenerate(uuid)
  from public, anon, authenticated;
grant execute on function public.save_schedule(uuid, jsonb, boolean), public.save_league_venue(uuid, jsonb, jsonb),
  public.set_league_timezone(uuid, text), public.publish_league(uuid, jsonb, jsonb), public.league_can_regenerate(uuid)
  to authenticated;

revoke all on function app.lock_availability(), app.validate_venue_fields(), app.validate_match_field() from public, anon, authenticated;

create or replace view public.public_matches with (security_barrier = true) as
select m.id, m.organization_id, m.competition_id, m.round, m.stage,
       m.home_team_id, m.away_team_id, m.venue_id, m.scheduled_at,
       case when m.status in ('in_progress', 'submitted') then 'scheduled'::public.match_status else m.status end as status,
       case when m.status in ('approved', 'forfeit') then m.home_score end as home_score,
       case when m.status in ('approved', 'forfeit') then m.away_score end as away_score,
       case when m.status in ('approved', 'forfeit') then m.is_administrative_result else false end as is_administrative_result,
       m.field_number
from public.matches m
where app.competition_is_public(m.competition_id);

create function public.regenerate_league_schedule(p_competition uuid, p_fixtures jsonb, p_bracket jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_created integer;
begin
  v_created := public.save_schedule(p_competition, p_fixtures, true);
  update public.competitions
    set rules = case when format = 'knockout' and jsonb_typeof(p_bracket) = 'array'
      then jsonb_set(rules, '{bracket}', p_bracket) else rules - 'bracket' end
    where id = p_competition;
  return v_created;
end;
$$;
revoke all on function public.regenerate_league_schedule(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.regenerate_league_schedule(uuid, jsonb, jsonb) to authenticated;


create or replace view public.public_organizations with (security_barrier = true) as
select o.id, o.slug, o.name, o.logo_path, o.primary_color, o.secondary_color, o.city, o.timezone
from public.organizations o
where o.status = 'active'
  and exists (select 1 from public.leagues l where l.organization_id = o.id and app.league_is_public(l.id));

-- El permiso deportivo puede consultar el cupo sin recibir datos de facturación.
create function public.league_builder_team_limit(p_org uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer;
begin
  perform app.require_league_builder(p_org);
  select p.max_teams into v_max
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org;
  return v_max;
end;
$$;
revoke all on function public.league_builder_team_limit(uuid) from public, anon, authenticated;
grant execute on function public.league_builder_team_limit(uuid) to authenticated;
