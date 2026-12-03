-- =============================================================================
-- Silkka Sports — 0200 Dominio deportivo
-- Ligas, temporadas, competiciones, sedes, equipos, identidad deportiva,
-- jugadores, árbitros, partidos, eventos, sanciones, comunicados, patrocinadores
-- y finanzas del organizador.
-- =============================================================================

create type public.modality      as enum ('f7', 'f11');
create type public.gender_branch as enum ('varonil', 'femenil', 'mixto');
create type public.record_status as enum ('active', 'archived');
create type public.competition_format as enum ('round_robin', 'double_round_robin', 'groups', 'knockout');
create type public.team_status   as enum ('active', 'withdrawn');
create type public.match_status  as enum (
  'scheduled', 'in_progress', 'submitted', 'approved', 'suspended', 'cancelled', 'forfeit'
);
create type public.match_event_type as enum (
  'goal', 'own_goal', 'penalty_goal', 'assist', 'yellow_card', 'red_card', 'substitution', 'incident'
);
create type public.finance_kind   as enum ('income', 'expense');
create type public.finance_status as enum ('pending', 'paid', 'void');

-- ---------------------------------------------------------------------------
-- Ligas
-- settings: reglas configurables sin cambiar código, p. ej.
--   {"points":{"win":3,"draw":1,"loss":0},
--    "tiebreakers":["points","goal_difference","goals_for","head_to_head"],
--    "result_approval":"required" | "auto",
--    "yellow_cards_for_suspension":5}
-- ---------------------------------------------------------------------------
create table public.leagues (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  slug            extensions.citext not null check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  name            text not null check (char_length(name) between 2 and 120),
  modality        public.modality not null default 'f7',
  gender          public.gender_branch not null default 'varonil',
  description     text,
  is_public       boolean not null default true,
  status          public.record_status not null default 'active',
  settings        jsonb not null default '{"points":{"win":3,"draw":1,"loss":0},"tiebreakers":["points","goal_difference","goals_for","head_to_head"],"result_approval":"required","yellow_cards_for_suspension":5}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, slug),
  unique (organization_id, id)
);

create table public.seasons (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id       uuid not null,
  name            text not null,
  starts_on       date,
  ends_on         date,
  status          public.record_status not null default 'active',
  created_at      timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues (organization_id, id) on delete cascade,
  unique (organization_id, id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- Competición = torneo/categoría/división dentro de una temporada.
create table public.competitions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  season_id       uuid not null,
  name            text not null,
  category        text,               -- p. ej. "Libre", "Sub-17", "Veteranos"
  format          public.competition_format not null default 'round_robin',
  rules           jsonb not null default '{}'::jsonb, -- sobrescribe settings de la liga
  status          public.record_status not null default 'active',
  created_at      timestamptz not null default now(),
  foreign key (organization_id, season_id) references public.seasons (organization_id, id) on delete cascade,
  unique (organization_id, id)
);

create table public.venues (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  address         text,
  fields_count    integer not null default 1 check (fields_count between 1 and 50),
  created_at      timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.teams (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id       uuid not null,
  name            text not null check (char_length(name) between 2 and 80),
  short_name      text check (char_length(short_name) <= 5),
  primary_color   text check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path       text,
  status          public.team_status not null default 'active',
  withdrawn_at    timestamptz,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues (organization_id, id) on delete cascade,
  unique (organization_id, id),
  unique (league_id, name)
);

-- ---------------------------------------------------------------------------
-- Identidad deportiva global (SIN datos personales).
-- Permite conservar el historial entre equipos/ligas. Los datos privados
-- viven en public.players (por organización) y no se comparten.
-- ---------------------------------------------------------------------------
create table public.athletes (
  id            uuid primary key default gen_random_uuid(),
  sport_code    text not null unique default ('SLK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id       uuid unique references auth.users (id) on delete set null, -- cuando el jugador reclama su perfil
  public_profile boolean not null default false,  -- consentimiento del jugador (o tutor)
  created_at    timestamptz not null default now()
);

create table public.players (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  athlete_id       uuid not null references public.athletes (id),
  team_id          uuid,
  -- Datos privados (solo staff de la organización)
  first_name       text not null check (char_length(first_name) between 1 and 80),
  last_name        text not null check (char_length(last_name) between 1 and 80),
  birthdate        date,
  email            text,
  phone            text,
  guardian_name    text,
  guardian_consent_at timestamptz,  -- consentimiento del tutor para menores
  -- Datos deportivos
  sport_name       text check (char_length(sport_name) <= 40), -- nombre deportivo
  jersey_number    smallint check (jersey_number between 0 and 99),
  position         text check (position in ('POR', 'DEF', 'MED', 'DEL')),
  photo_path       text,
  -- Credencial: token opaco y rotable. El QR solo contiene este token.
  credential_token text not null unique default encode(extensions.gen_random_bytes(18), 'base64'),
  status           public.record_status not null default 'active',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (organization_id, team_id) references public.teams (organization_id, id) on delete set null (team_id),
  unique (organization_id, id),
  unique (organization_id, athlete_id)
);
create index players_team_idx on public.players (team_id);

-- Historial de equipos (se conserva al cambiar de equipo).
create table public.player_team_history (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  player_id       uuid not null,
  team_id         uuid not null,
  joined_at       timestamptz not null default now(),
  left_at         timestamptz,
  foreign key (organization_id, player_id) references public.players (organization_id, id) on delete cascade,
  foreign key (organization_id, team_id) references public.teams (organization_id, id) on delete cascade
);

create table public.referees (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  display_name    text not null,
  phone           text,
  status          public.record_status not null default 'active',
  created_at      timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.matches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  competition_id  uuid not null,
  round           integer not null check (round > 0),
  stage           text not null default 'regular', -- regular | group_A | quarterfinal | ...
  home_team_id    uuid not null,
  away_team_id    uuid not null,
  venue_id        uuid,
  referee_id      uuid,
  scheduled_at    timestamptz,
  status          public.match_status not null default 'scheduled',
  home_score      smallint check (home_score >= 0),
  away_score      smallint check (away_score >= 0),
  is_administrative_result boolean not null default false, -- resultado por mesa/default
  result_note     text,
  submitted_at    timestamptz,
  approved_at     timestamptz,
  approved_by     uuid references auth.users (id),
  version         integer not null default 1, -- control de concurrencia optimista
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (home_team_id <> away_team_id),
  foreign key (organization_id, competition_id) references public.competitions (organization_id, id) on delete cascade,
  foreign key (organization_id, home_team_id) references public.teams (organization_id, id),
  foreign key (organization_id, away_team_id) references public.teams (organization_id, id),
  foreign key (organization_id, venue_id) references public.venues (organization_id, id) on delete set null (venue_id),
  foreign key (organization_id, referee_id) references public.referees (organization_id, id) on delete set null (referee_id),
  unique (organization_id, id)
);
create index matches_competition_idx on public.matches (competition_id, round);
create index matches_referee_idx on public.matches (referee_id, scheduled_at);

-- Eventos del partido. client_event_id hace idempotente la sincronización
-- offline: reenviar el mismo evento nunca crea un segundo gol/tarjeta.
create table public.match_events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_id        uuid not null,
  client_event_id uuid not null,
  type            public.match_event_type not null,
  team_id         uuid not null,
  player_id       uuid,
  related_player_id uuid, -- asistencia / jugador que entra en una sustitución
  minute          smallint check (minute between 0 and 150),
  note            text check (char_length(note) <= 500),
  voided          boolean not null default false, -- corrección sin borrar historial
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, match_id) references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, team_id) references public.teams (organization_id, id),
  foreign key (organization_id, player_id) references public.players (organization_id, id),
  foreign key (organization_id, related_player_id) references public.players (organization_id, id),
  unique (match_id, client_event_id)
);
create index match_events_match_idx on public.match_events (match_id);
create index match_events_player_idx on public.match_events (player_id) where not voided;

create table public.sanctions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  player_id       uuid not null,
  match_id        uuid,
  matches_suspended smallint not null default 1 check (matches_suspended >= 0),
  reason          text not null,
  starts_on       date not null default current_date,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, player_id) references public.players (organization_id, id) on delete cascade,
  foreign key (organization_id, match_id) references public.matches (organization_id, id) on delete set null (match_id)
);

create table public.announcements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id       uuid,
  title           text not null check (char_length(title) between 3 and 160),
  body            text not null check (char_length(body) <= 20000), -- texto plano/markdown; el frontend NUNCA lo inyecta como HTML
  published_at    timestamptz,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues (organization_id, id) on delete cascade
);

create table public.sponsors (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id       uuid,
  name            text not null,
  website_url     text check (website_url is null or website_url ~ '^https://'),
  logo_path       text,
  tier            text not null default 'standard',
  amount_cents    bigint check (amount_cents >= 0), -- privado (finanzas)
  starts_on       date,
  ends_on         date,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues (organization_id, id) on delete cascade
);

-- Finanzas del organizador: registro de pagos externos (no se custodian fondos).
create table public.finance_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id       uuid,
  kind            public.finance_kind not null,
  category        text not null check (category in (
                    'team_registration', 'player_registration', 'match_fee', 'referee_fee',
                    'sponsorship', 'prize', 'venue_rental', 'equipment', 'other')),
  description     text,
  amount_cents    bigint not null check (amount_cents > 0),
  currency        char(3) not null default 'MXN',
  team_id         uuid,
  player_id       uuid,
  match_id        uuid,
  due_on          date,
  paid_at         timestamptz,
  status          public.finance_status not null default 'pending',
  payment_method  text check (payment_method in ('cash', 'transfer', 'card_external', 'other')),
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues (organization_id, id) on delete set null (league_id),
  foreign key (organization_id, team_id) references public.teams (organization_id, id) on delete set null (team_id),
  foreign key (organization_id, player_id) references public.players (organization_id, id) on delete set null (player_id),
  foreign key (organization_id, match_id) references public.matches (organization_id, id) on delete set null (match_id),
  check ((status = 'paid') = (paid_at is not null) or status = 'void')
);
create index finance_entries_org_idx on public.finance_entries (organization_id, status, due_on);

-- FKs de alcance en memberships (definidas aquí porque dependen de leagues/teams).
alter table public.memberships
  add constraint memberships_league_fk foreign key (organization_id, league_id)
    references public.leagues (organization_id, id) on delete cascade,
  add constraint memberships_team_fk foreign key (organization_id, team_id)
    references public.teams (organization_id, id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function app.league_is_public(p_league uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.leagues l
    join public.organizations o on o.id = l.organization_id
    where l.id = p_league and l.is_public and l.status = 'active' and o.status = 'active'
  );
$$;

create or replace function app.competition_is_public(p_competition uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
    join public.seasons s on s.id = c.season_id
    where c.id = p_competition and app.league_is_public(s.league_id)
  );
$$;

create or replace function app.is_assigned_referee(p_match uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.matches m
    join public.referees r on r.id = m.referee_id
    where m.id = p_match and r.user_id = auth.uid() and r.status = 'active'
  );
$$;

create or replace function app.is_referee_of_org(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.referees r where r.organization_id = p_org and r.user_id = auth.uid() and r.status = 'active');
$$;

create or replace function app.is_minor(p_birthdate date) returns boolean
language sql immutable
set search_path = ''
as $$ select p_birthdate is not null and p_birthdate > (current_date - interval '18 years')::date $$;

-- Sanción vigente: partidos de suspensión pendientes > partidos aprobados del
-- equipo del jugador posteriores al inicio de la sanción.
create or replace function app.player_is_suspended(p_player uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sanctions s
    join public.players p on p.id = s.player_id
    where s.player_id = p_player
      and s.matches_suspended > (
        select count(*) from public.matches m
        where p.team_id in (m.home_team_id, m.away_team_id)
          and m.status in ('approved', 'forfeit')
          and m.scheduled_at::date >= s.starts_on
          and (s.match_id is null or m.id <> s.match_id)
      )
  );
$$;

-- Helpers SECURITY DEFINER para evitar recursión entre políticas players <-> athletes.
create or replace function app.is_own_athlete(p_athlete uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.athletes a where a.id = p_athlete and a.user_id = auth.uid()) $$;

create or replace function app.athlete_in_staff_org(p_athlete uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.players p where p.athlete_id = p_athlete and app.is_org_staff(p.organization_id)) $$;

create or replace function app.is_team_coach(p_org uuid, p_team uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.memberships m
                 where m.organization_id = p_org and m.user_id = auth.uid()
                   and m.role = 'coach' and m.team_id = p_team);
$$;

grant execute on all functions in schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Límites del plan (validados en la base de datos, no solo en el frontend)
-- ---------------------------------------------------------------------------
create or replace function app.enforce_plan_limits() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_plan public.plans%rowtype;
  v_count integer;
begin
  if not app.org_is_writable(new.organization_id) then
    raise exception 'La suscripción de la organización no permite cambios (suspendida o cancelada)'
      using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;

  select p.* into v_plan
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = new.organization_id;

  if tg_table_name = 'leagues' and new.status = 'active' then
    select count(*) into v_count from public.leagues
      where organization_id = new.organization_id and status = 'active' and id <> new.id;
    if v_count >= v_plan.max_active_leagues then
      raise exception 'Límite de ligas activas del plan alcanzado (%)', v_plan.max_active_leagues
        using errcode = 'P0001', hint = 'plan_limit_leagues';
    end if;
  elsif tg_table_name = 'teams' and tg_op = 'INSERT' then
    select count(*) into v_count from public.teams where organization_id = new.organization_id;
    if v_count >= v_plan.max_teams then
      raise exception 'Límite de equipos del plan alcanzado (%)', v_plan.max_teams
        using errcode = 'P0001', hint = 'plan_limit_teams';
    end if;
  elsif tg_table_name = 'players' and tg_op = 'INSERT' then
    select count(*) into v_count from public.players where organization_id = new.organization_id and status = 'active';
    if v_count >= v_plan.max_players then
      raise exception 'Límite de jugadores del plan alcanzado (%)', v_plan.max_players
        using errcode = 'P0001', hint = 'plan_limit_players';
    end if;
  end if;
  return new;
end;
$$;

create trigger leagues_plan_limits before insert or update of status on public.leagues
  for each row execute function app.enforce_plan_limits();
create trigger teams_plan_limits before insert on public.teams
  for each row execute function app.enforce_plan_limits();
create trigger players_plan_limits before insert on public.players
  for each row execute function app.enforce_plan_limits();

-- Bloqueo de escritura genérico por suscripción (resto de tablas deportivas).
create or replace function app.enforce_writable() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.org_is_writable(coalesce(new.organization_id, old.organization_id)) then
    raise exception 'La suscripción de la organización no permite cambios (suspendida o cancelada)'
      using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['seasons','competitions','venues','referees','matches','match_events',
                           'sanctions','announcements','sponsors','finance_entries','player_team_history']
  loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function app.enforce_writable()', t || '_writable', t);
  end loop;
end $$;

-- Identidad deportiva automática + historial de equipos.
create or replace function app.players_before_insert() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.athlete_id is null then
    insert into public.athletes default values returning id into new.athlete_id;
  end if;
  return new;
end;
$$;
create trigger players_athlete before insert on public.players
  for each row execute function app.players_before_insert();

create or replace function app.players_track_team() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.team_id is not distinct from new.team_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.team_id is not null then
    update public.player_team_history set left_at = now()
      where player_id = new.id and team_id = old.team_id and left_at is null;
  end if;
  if new.team_id is not null then
    insert into public.player_team_history (organization_id, player_id, team_id)
    values (new.organization_id, new.id, new.team_id);
  end if;
  return new;
end;
$$;
create trigger players_team_history after insert or update of team_id on public.players
  for each row execute function app.players_track_team();

-- Concurrencia optimista en partidos.
create or replace function app.matches_bump_version() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
create trigger matches_version before update on public.matches
  for each row execute function app.matches_bump_version();

create trigger leagues_touch before update on public.leagues for each row execute function app.touch_updated_at();
create trigger players_touch before update on public.players for each row execute function app.touch_updated_at();
create trigger finance_touch before update on public.finance_entries for each row execute function app.touch_updated_at();

-- Auditoría de tablas críticas.
do $$
declare t text;
begin
  foreach t in array array['leagues','teams','players','referees','matches','match_events','sanctions','finance_entries']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['leagues','seasons','competitions','venues','teams','athletes','players',
                           'player_team_history','referees','matches','match_events','sanctions',
                           'announcements','sponsors','finance_entries']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Patrón estándar: staff gestiona; miembros leen; superadmin lee (intervenciones
-- de escritura del superadmin van por RPC auditadas, no por acceso directo).
do $$
declare t text;
begin
  foreach t in array array['seasons','competitions','venues','teams','referees','sanctions','announcements','player_team_history']
  loop
    execute format($f$create policy %I on public.%I for select to authenticated
      using (app.is_org_member(organization_id) or app.is_platform_admin())$f$, t || '_member_select', t);
    execute format($f$create policy %I on public.%I for insert to authenticated
      with check (app.is_org_staff(organization_id))$f$, t || '_staff_insert', t);
    execute format($f$create policy %I on public.%I for update to authenticated
      using (app.is_org_staff(organization_id)) with check (app.is_org_staff(organization_id))$f$, t || '_staff_update', t);
    execute format($f$create policy %I on public.%I for delete to authenticated
      using (app.is_org_staff(organization_id))$f$, t || '_staff_delete', t);
  end loop;
end $$;

-- leagues: staff gestiona (owner/league_admin crean; coordinator solo edita).
create policy leagues_member_select on public.leagues for select to authenticated
  using (app.is_org_member(organization_id) or app.is_platform_admin());
create policy leagues_admin_insert on public.leagues for insert to authenticated
  with check (app.is_org_finance(organization_id));
create policy leagues_staff_update on public.leagues for update to authenticated
  using (app.is_org_staff(organization_id)) with check (app.is_org_staff(organization_id));
create policy leagues_owner_delete on public.leagues for delete to authenticated
  using (app.has_org_role(organization_id, array['owner']::public.org_role[]));

-- Lectura pública (anon y autenticados) de portales públicos.
create policy leagues_public_select on public.leagues for select to anon, authenticated
  using (app.league_is_public(id));
create policy seasons_public_select on public.seasons for select to anon, authenticated
  using (app.league_is_public(league_id));
create policy competitions_public_select on public.competitions for select to anon, authenticated
  using (app.competition_is_public(id));
create policy teams_public_select on public.teams for select to anon, authenticated
  using (app.league_is_public(league_id));
create policy announcements_public_select on public.announcements for select to anon, authenticated
  using (published_at is not null and published_at <= now() and league_id is not null and app.league_is_public(league_id));
create policy matches_public_select on public.matches for select to anon, authenticated
  using (app.competition_is_public(competition_id));
create policy venues_public_select on public.venues for select to anon, authenticated
  using (exists (select 1 from public.matches m where m.venue_id = venues.id and app.competition_is_public(m.competition_id)));

-- players: datos privados → solo staff de SU organización (+ superadmin).
-- Entrenadores ven su propio equipo; el jugador ve su propio registro.
create policy players_staff_select on public.players for select to authenticated
  using (app.is_org_staff(organization_id) or app.is_platform_admin());
create policy players_coach_select on public.players for select to authenticated
  using (team_id is not null and app.is_team_coach(organization_id, team_id));
create policy players_self_select on public.players for select to authenticated
  using (app.is_own_athlete(athlete_id));
create policy players_staff_insert on public.players for insert to authenticated
  with check (app.is_org_staff(organization_id));
create policy players_staff_update on public.players for update to authenticated
  using (app.is_org_staff(organization_id)) with check (app.is_org_staff(organization_id));
create policy players_staff_delete on public.players for delete to authenticated
  using (app.is_org_staff(organization_id));

-- athletes: visibles para staff de organizaciones donde están registrados o el propio atleta.
create policy athletes_scoped_select on public.athletes for select to authenticated
  using (user_id = auth.uid() or app.is_platform_admin() or app.athlete_in_staff_org(id));
create policy athletes_self_update on public.athletes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- matches: miembros leen; staff gestiona; el árbitro asignado lee los suyos.
create policy matches_member_select on public.matches for select to authenticated
  using (app.is_org_member(organization_id) or app.is_platform_admin() or app.is_assigned_referee(id));
create policy matches_staff_insert on public.matches for insert to authenticated
  with check (app.is_org_staff(organization_id));
create policy matches_staff_update on public.matches for update to authenticated
  using (app.is_org_staff(organization_id)) with check (app.is_org_staff(organization_id));
create policy matches_staff_delete on public.matches for delete to authenticated
  using (app.is_org_staff(organization_id));

-- match_events: lectura pública de partidos públicos (goles/tarjetas sin datos privados),
-- staff gestiona; árbitro asignado inserta mientras el partido no esté aprobado.
create policy match_events_public_select on public.match_events for select to anon, authenticated
  using (not voided and exists (select 1 from public.matches m where m.id = match_events.match_id and app.competition_is_public(m.competition_id)));
create policy match_events_member_select on public.match_events for select to authenticated
  using (app.is_org_member(organization_id) or app.is_platform_admin() or app.is_assigned_referee(match_id));
create policy match_events_staff_all on public.match_events for all to authenticated
  using (app.is_org_staff(organization_id)) with check (app.is_org_staff(organization_id));
create policy match_events_referee_insert on public.match_events for insert to authenticated
  with check (app.is_assigned_referee(match_id) and exists (
    select 1 from public.matches m where m.id = match_events.match_id
      and m.organization_id = match_events.organization_id
      and m.status in ('scheduled', 'in_progress')));

-- referees: el propio árbitro ve su ficha.
create policy referees_self_select on public.referees for select to authenticated
  using (user_id = auth.uid());

-- sponsors: públicos (sin importe) vía vista; tabla solo para miembros/finanzas.
create policy sponsors_member_select on public.sponsors for select to authenticated
  using (app.is_org_member(organization_id) or app.is_platform_admin());
create policy sponsors_finance_write on public.sponsors for all to authenticated
  using (app.is_org_finance(organization_id)) with check (app.is_org_finance(organization_id));

-- finance_entries: solo owner/league_admin.
create policy finance_select on public.finance_entries for select to authenticated
  using (app.is_org_finance(organization_id) or app.is_platform_admin());
create policy finance_write on public.finance_entries for all to authenticated
  using (app.is_org_finance(organization_id)) with check (app.is_org_finance(organization_id));

-- ---------------------------------------------------------------------------
-- Vistas públicas (columnas seguras). security_invoker=false a propósito:
-- exponen SOLO columnas no sensibles y filtran por consentimiento/edad.
-- ---------------------------------------------------------------------------
create view public.public_players
with (security_barrier = true) as
select
  p.id,
  p.organization_id,
  p.team_id,
  a.sport_code,
  -- Menores: solo iniciales, salvo consentimiento del tutor y perfil público.
  case
    when app.is_minor(p.birthdate) and p.guardian_consent_at is null
      then left(p.first_name, 1) || '. ' || left(p.last_name, 1) || '.'
    else coalesce(p.sport_name, p.first_name || ' ' || left(p.last_name, 1) || '.')
  end as display_name,
  p.jersey_number,
  p.position,
  case when a.public_profile and not (app.is_minor(p.birthdate) and p.guardian_consent_at is null)
       then p.photo_path end as photo_path
from public.players p
join public.athletes a on a.id = p.athlete_id
join public.teams t on t.id = p.team_id
where p.status = 'active' and app.league_is_public(t.league_id);

create view public.public_sponsors
with (security_barrier = true) as
select s.id, s.organization_id, s.league_id, s.name, s.website_url, s.logo_path, s.tier
from public.sponsors s
where s.league_id is not null and app.league_is_public(s.league_id)
  and (s.ends_on is null or s.ends_on >= current_date);

-- Directorio público de organizaciones con ligas públicas (portal de aficionados).
create view public.public_organizations
with (security_barrier = true) as
select o.id, o.slug, o.name, o.logo_path, o.primary_color, o.secondary_color, o.city
from public.organizations o
where o.status = 'active'
  and exists (select 1 from public.leagues l where l.organization_id = o.id and app.league_is_public(l.id));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Árbitro: captura resultado del partido asignado.
create or replace function public.submit_match_result(p_match uuid, p_home smallint, p_away smallint, p_note text default null)
returns public.match_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_approval text;
  v_status public.match_status;
begin
  select * into v_match from public.matches where id = p_match for update;
  if not found then raise exception 'Partido no encontrado' using errcode = 'P0002'; end if;
  if not (app.is_assigned_referee(p_match) or app.is_org_staff(v_match.organization_id)) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001';
  end if;
  if v_match.status not in ('scheduled', 'in_progress', 'submitted') then
    raise exception 'El partido ya no admite captura (estado %)', v_match.status using errcode = 'P0001';
  end if;
  if p_home < 0 or p_away < 0 then raise exception 'Marcador inválido' using errcode = '22023'; end if;

  select coalesce(c.rules ->> 'result_approval', l.settings ->> 'result_approval', 'required') into v_approval
  from public.competitions c join public.seasons s on s.id = c.season_id join public.leagues l on l.id = s.league_id
  where c.id = v_match.competition_id;

  v_status := case when v_approval = 'auto' then 'approved'::public.match_status else 'submitted'::public.match_status end;

  update public.matches
     set home_score = p_home, away_score = p_away, status = v_status,
         result_note = coalesce(p_note, result_note), submitted_at = now(),
         approved_at = case when v_status = 'approved' then now() end
   where id = p_match;
  return v_status;
end;
$$;

-- Staff: aprueba un resultado capturado.
create or replace function public.approve_match_result(p_match uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.matches where id = p_match and status = 'submitted' for update;
  if not found then raise exception 'Partido no está pendiente de aprobación' using errcode = 'P0001'; end if;
  if not app.is_org_staff(v_org) then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.matches set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = p_match;
end;
$$;

-- Validación de credencial QR: solo staff o árbitros de la misma organización.
-- Devuelve lo mínimo para validar identidad y elegibilidad.
create or replace function public.verify_credential(p_token text)
returns table (player_id uuid, display_name text, team_name text, jersey_number smallint, photo_path text, is_suspended boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_player public.players%rowtype;
begin
  select * into v_player from public.players where credential_token = p_token and status = 'active';
  if not found then return; end if;
  if not (app.is_org_staff(v_player.organization_id) or app.is_referee_of_org(v_player.organization_id)) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
    select v_player.id,
           v_player.first_name || ' ' || v_player.last_name,
           t.name, v_player.jersey_number, v_player.photo_path,
           app.player_is_suspended(v_player.id)
    from public.teams t where t.id = v_player.team_id;
end;
$$;

revoke all on function public.submit_match_result(uuid, smallint, smallint, text) from public, anon;
revoke all on function public.approve_match_result(uuid) from public, anon;
revoke all on function public.verify_credential(text) from public, anon;
grant execute on function public.submit_match_result(uuid, smallint, smallint, text) to authenticated;
grant execute on function public.approve_match_result(uuid) to authenticated;
grant execute on function public.verify_credential(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Privilegios de tabla (RLS restringe filas)
-- ---------------------------------------------------------------------------
grant select on public.leagues, public.seasons, public.competitions, public.teams,
                public.matches, public.match_events, public.announcements, public.venues
  to anon;
grant select on public.public_players, public.public_sponsors, public.public_organizations to anon, authenticated;
grant select, insert, update, delete on
  public.leagues, public.seasons, public.competitions, public.venues, public.teams,
  public.players, public.player_team_history, public.referees, public.matches,
  public.match_events, public.sanctions, public.announcements, public.sponsors,
  public.finance_entries
  to authenticated;
grant select, update (public_profile) on public.athletes to authenticated;
