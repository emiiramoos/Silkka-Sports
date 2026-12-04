-- =============================================================================
-- Silkka Sports — 0400 Endurecimiento tras la revisión independiente 001
-- (ChatGPT/Codex, docs/reviews/RESPONSE-001.md). Cada bloque cita su hallazgo.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- [M9] Auditoría sin secretos ni datos de contacto
-- ---------------------------------------------------------------------------
create or replace function app.redact(p jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select p - array['credential_token','email','phone','birthdate','guardian_name',
                   'contact_email','contact_phone','provider_customer_id']
$$;

create or replace function app.audit_trigger() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_row jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org := nullif(v_row ->> 'organization_id', '')::uuid;
  if v_org is null and tg_table_name = 'organizations' then
    v_org := (v_row ->> 'id')::uuid;
  end if;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (
    v_org, auth.uid(), app.is_platform_admin(), lower(tg_op), tg_table_name, v_row ->> 'id',
    case when tg_op = 'UPDATE'
         then jsonb_build_object('old', app.redact(to_jsonb(old)), 'new', app.redact(to_jsonb(new)))
         else app.redact(v_row) end
  );
  return null;
end;
$$;

-- Redacta el historial ya existente (solo datos ficticios de desarrollo).
update public.audit_log
   set data = case when data ? 'old'
                   then jsonb_build_object('old', app.redact(data -> 'old'), 'new', app.redact(data -> 'new'))
                   else app.redact(data) end
 where data is not null;

-- ---------------------------------------------------------------------------
-- [H2] Roles con alcance: las membresías acotadas a liga/equipo NO otorgan
-- poderes a nivel organización (falla cerrado). El propietario nunca se acota.
-- ---------------------------------------------------------------------------
create or replace function app.has_org_role(p_org uuid, p_roles public.org_role[]) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org
      and m.user_id = auth.uid()
      and m.role = any (p_roles)
      and m.league_id is null
      and m.team_id is null
  );
$$;

alter table public.memberships
  add constraint memberships_scope_valid check (
    (role = 'owner' and league_id is null and team_id is null)
    or (role in ('coach', 'player') and league_id is null)
    or (role in ('league_admin', 'coordinator', 'referee') and team_id is null)
  );

-- [H2] Integridad de partido: equipos de la liga de la competición.
create or replace function app.validate_match_teams() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_league uuid;
begin
  select s.league_id into v_league
  from public.competitions c join public.seasons s on s.id = c.season_id
  where c.id = new.competition_id;
  if (select count(*) from public.teams t where t.id in (new.home_team_id, new.away_team_id) and t.league_id = v_league) <> 2 then
    raise exception 'Los equipos no pertenecen a la liga de la competición' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger matches_validate_teams before insert or update of competition_id, home_team_id, away_team_id
  on public.matches for each row execute function app.validate_match_teams();

-- [H2] Integridad de evento: equipo del partido y jugador de ese equipo.
create or replace function app.validate_match_event() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_home uuid; v_away uuid;
begin
  select home_team_id, away_team_id into v_home, v_away from public.matches where id = new.match_id;
  if new.team_id not in (v_home, v_away) then
    raise exception 'El equipo no participa en el partido' using errcode = '23514';
  end if;
  if new.player_id is not null and not exists (
    select 1 from public.players p where p.id = new.player_id and p.team_id = new.team_id) then
    raise exception 'El jugador no pertenece al equipo indicado' using errcode = '23514';
  end if;
  if new.related_player_id is not null and not exists (
    select 1 from public.players p where p.id = new.related_player_id and p.team_id = new.team_id) then
    raise exception 'El jugador relacionado no pertenece al equipo indicado' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger match_events_validate before insert or update of match_id, team_id, player_id, related_player_id
  on public.match_events for each row execute function app.validate_match_event();

-- ---------------------------------------------------------------------------
-- [H3] organization_id inmutable en todas las tablas de cliente
-- ---------------------------------------------------------------------------
create or replace function app.immutable_tenant() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'No se puede cambiar la organización de un registro' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['subscriptions','memberships','leagues','seasons','competitions','venues','teams',
                           'players','player_team_history','referees','matches','match_events','sanctions',
                           'announcements','sponsors','finance_entries']
  loop
    execute format('create trigger %I before update of organization_id on public.%I for each row execute function app.immutable_tenant()', t || '_immutable_tenant', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- [M8] Escritura según fechas reales de prueba/gracia (no solo el estado guardado)
-- ---------------------------------------------------------------------------
create or replace function app.org_is_writable(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    join public.subscriptions s on s.organization_id = o.id
    join public.plans p on p.id = s.plan_id
    where o.id = p_org
      and o.status = 'active'
      and (
        s.status in ('active', 'past_due')
        or (s.status = 'trialing' and coalesce(s.trial_ends_at, now()) + make_interval(days => p.grace_days) >= now())
        or (s.status = 'grace' and coalesce(s.grace_ends_at, now()) >= now())
      )
  );
$$;

-- [H3] Bloqueo por suscripción también en ligas, equipos, jugadores y membresías.
-- Sin usuario (auth.uid() nulo) = backend privilegiado / seed / cascadas administrativas.
create or replace function app.enforce_writable() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if not app.org_is_writable(coalesce(new.organization_id, old.organization_id)) then
    raise exception 'La suscripción de la organización no permite cambios (suspendida o cancelada)'
      using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger leagues_writable before update or delete on public.leagues for each row execute function app.enforce_writable();
create trigger teams_writable before update or delete on public.teams for each row execute function app.enforce_writable();
create trigger players_writable before update or delete on public.players for each row execute function app.enforce_writable();
create trigger memberships_writable before insert or delete on public.memberships for each row execute function app.enforce_writable();

-- ---------------------------------------------------------------------------
-- [H4] Cupos: transiciones que aumentan el uso + serialización por organización
-- ---------------------------------------------------------------------------
create or replace function app.enforce_plan_limits() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_plan public.plans%rowtype;
  v_count integer;
begin
  if auth.uid() is not null and not app.org_is_writable(new.organization_id) then
    raise exception 'La suscripción de la organización no permite cambios (suspendida o cancelada)'
      using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  -- Solo cuentan altas o reactivaciones (el uso no aumenta en otros cambios).
  if tg_op = 'UPDATE' and not (old.status is distinct from new.status and new.status::text = 'active') then
    return new;
  end if;
  if new.status::text <> 'active' then
    return new;
  end if;
  -- Serializa la asignación de cupos de la organización (evita carreras).
  perform pg_advisory_xact_lock(hashtextextended('plan:' || new.organization_id::text, 0));

  select p.* into v_plan
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = new.organization_id;

  if tg_table_name = 'leagues' then
    select count(*) into v_count from public.leagues
      where organization_id = new.organization_id and status = 'active' and id <> new.id;
    if v_count >= v_plan.max_active_leagues then
      raise exception 'Límite de ligas activas del plan alcanzado (%)', v_plan.max_active_leagues
        using errcode = 'P0001', hint = 'plan_limit_leagues';
    end if;
  elsif tg_table_name = 'teams' then
    select count(*) into v_count from public.teams
      where organization_id = new.organization_id and status = 'active' and id <> new.id;
    if v_count >= v_plan.max_teams then
      raise exception 'Límite de equipos del plan alcanzado (%)', v_plan.max_teams
        using errcode = 'P0001', hint = 'plan_limit_teams';
    end if;
  elsif tg_table_name = 'players' then
    select count(*) into v_count from public.players
      where organization_id = new.organization_id and status = 'active' and id <> new.id;
    if v_count >= v_plan.max_players then
      raise exception 'Límite de jugadores del plan alcanzado (%)', v_plan.max_players
        using errcode = 'P0001', hint = 'plan_limit_players';
    end if;
  end if;
  return new;
end;
$$;

drop trigger teams_plan_limits on public.teams;
drop trigger players_plan_limits on public.players;
create trigger teams_plan_limits before insert or update of status on public.teams
  for each row execute function app.enforce_plan_limits();
create trigger players_plan_limits before insert or update of status on public.players
  for each row execute function app.enforce_plan_limits();

-- create_organization: la suscripción debe existir antes de la membresía
-- (la membresía ahora valida que la organización sea escribible).
create or replace function public.create_organization(p_name text, p_slug text, p_plan_id text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid;
  v_plan public.plans%rowtype;
begin
  if v_user is null then
    raise exception 'Autenticación requerida' using errcode = '42501';
  end if;
  select * into v_plan from public.plans where id = p_plan_id and is_active and is_public;
  if not found then
    raise exception 'Plan no disponible' using errcode = 'P0002';
  end if;
  if (select count(*) from public.organizations where created_by = v_user) >= 5 then
    raise exception 'Límite de organizaciones por usuario alcanzado' using errcode = 'P0001';
  end if;

  insert into public.organizations (name, slug, created_by)
  values (trim(p_name), lower(trim(p_slug)), v_user)
  returning id into v_org;

  insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end)
  values (v_org, v_plan.id,
          case when v_plan.trial_days > 0 then 'trialing'::public.subscription_status else 'past_due'::public.subscription_status end,
          now() + make_interval(days => v_plan.trial_days),
          now(), now() + make_interval(days => greatest(v_plan.trial_days, 1)));

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- [M7] Grants por columna: identidad editable por el propietario; la autoría
-- (created_by), el estado y la suscripción solo por backend/RPC auditada.
-- ---------------------------------------------------------------------------
revoke update on public.organizations from authenticated;
grant update (name, logo_path, primary_color, secondary_color, contact_email, contact_phone, city)
  on public.organizations to authenticated;

drop policy subscriptions_admin_update on public.subscriptions;
revoke update on public.subscriptions from authenticated;

create or replace function public.admin_set_subscription_status(p_org uuid, p_status public.subscription_status, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_grace integer;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  select p.grace_days into v_grace
  from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  if not found then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;
  update public.subscriptions set status = p_status,
         grace_ends_at = case when p_status = 'grace' then now() + make_interval(days => v_grace) else grace_ends_at end
   where organization_id = p_org;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), true, 'admin_set_subscription_status', 'subscriptions', p_org::text,
          jsonb_build_object('status', p_status, 'reason', p_reason));
end;
$$;

-- [M9] Importes de patrocinio solo para finanzas.
revoke select on public.sponsors from authenticated;
grant select (id, organization_id, league_id, name, website_url, logo_path, tier, starts_on, ends_on, created_at)
  on public.sponsors to authenticated;

create view public.sponsor_contracts
with (security_barrier = true) as
select s.id, s.organization_id, s.league_id, s.name, s.tier, s.amount_cents, s.starts_on, s.ends_on
from public.sponsors s
where app.is_org_finance(s.organization_id) or app.is_platform_admin();
revoke all on public.sponsor_contracts from anon;
grant select on public.sponsor_contracts to authenticated;

-- ---------------------------------------------------------------------------
-- [H6] Flujo de resultados: las columnas oficiales solo cambian por RPC.
-- ---------------------------------------------------------------------------
alter table public.matches
  add constraint matches_official_scores check (
    status not in ('submitted', 'approved', 'forfeit') or (home_score is not null and away_score is not null)
  );

create or replace function app.protect_match_result() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or current_setting('silkka.result_rpc', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'scheduled' or new.home_score is not null or new.away_score is not null
       or new.approved_by is not null or new.approved_at is not null or new.submitted_at is not null
       or new.is_administrative_result then
      raise exception 'Un partido nuevo debe crearse como programado y sin resultado' using errcode = '42501';
    end if;
  elsif (new.status, new.home_score, new.away_score, new.approved_by, new.approved_at, new.submitted_at, new.is_administrative_result)
        is distinct from
        (old.status, old.home_score, old.away_score, old.approved_by, old.approved_at, old.submitted_at, old.is_administrative_result) then
    raise exception 'El resultado y el estado del partido solo se modifican mediante las funciones de captura, aprobación o corrección'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger matches_protect_result before insert or update on public.matches
  for each row execute function app.protect_match_result();

-- Captura (árbitro: solo programado/en juego; staff: también recaptura 'submitted').
create or replace function public.submit_match_result(p_match uuid, p_home smallint, p_away smallint, p_note text default null)
returns public.match_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_staff boolean;
  v_approval text;
  v_status public.match_status;
begin
  select * into v_match from public.matches where id = p_match;
  v_staff := found and app.is_org_staff(v_match.organization_id);
  -- [M10] Misma respuesta para inexistente y no autorizado.
  if not found or not (v_staff or app.is_assigned_referee(p_match)) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match for update;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if not (v_match.status in ('scheduled', 'in_progress') or (v_staff and v_match.status = 'submitted')) then
    raise exception 'El partido ya no admite captura (estado %)', v_match.status using errcode = 'P0001';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 then
    raise exception 'Marcador inválido: ambos valores son obligatorios y no negativos' using errcode = '22023';
  end if;

  select coalesce(c.rules ->> 'result_approval', l.settings ->> 'result_approval', 'required') into v_approval
  from public.competitions c join public.seasons s on s.id = c.season_id join public.leagues l on l.id = s.league_id
  where c.id = v_match.competition_id;
  v_status := case when v_approval = 'auto' then 'approved'::public.match_status else 'submitted'::public.match_status end;

  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set home_score = p_home, away_score = p_away, status = v_status,
         result_note = coalesce(p_note, result_note), submitted_at = now(),
         approved_at = case when v_status = 'approved' then now() end,
         approved_by = null
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
  return v_status;
end;
$$;

create or replace function public.approve_match_result(p_match uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not app.is_org_staff(v_match.organization_id) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  select * into v_match from public.matches where id = p_match for update;
  if v_match.status <> 'submitted' or v_match.home_score is null or v_match.away_score is null then
    raise exception 'El partido no está pendiente de aprobación' using errcode = 'P0001';
  end if;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Corrección o resultado administrativo por staff, con motivo (auditado).
create or replace function public.correct_match_result(
  p_match uuid, p_home smallint, p_away smallint, p_administrative boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not app.is_org_staff(v_match.organization_id) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 then
    raise exception 'Marcador inválido' using errcode = '22023';
  end if;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set home_score = p_home, away_score = p_away,
         status = case when p_administrative then 'forfeit'::public.match_status else 'approved'::public.match_status end,
         is_administrative_result = p_administrative, result_note = p_reason,
         approved_at = now(), approved_by = auth.uid(), submitted_at = coalesce(submitted_at, now())
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Cambios de estado operativos (suspender, cancelar, reanudar) por staff.
create or replace function public.set_match_status(p_match uuid, p_status public.match_status, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not app.is_org_staff(v_match.organization_id) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  if p_status not in ('scheduled', 'in_progress', 'suspended', 'cancelled') then
    raise exception 'Use la captura o la corrección para estados con resultado' using errcode = '22023';
  end if;
  if v_match.status in ('approved', 'forfeit') then
    raise exception 'Un partido con resultado oficial solo se modifica por corrección' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_reason), '') = '' and p_status in ('suspended', 'cancelled') then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches set status = p_status, result_note = coalesce(nullif(trim(p_reason), ''), result_note),
         home_score = null, away_score = null, submitted_at = null
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- [M10] Credencial: inexistente y ajena devuelven lo mismo (sin filas).
create or replace function public.verify_credential(p_token text)
returns table (player_id uuid, display_name text, team_name text, jersey_number smallint, photo_path text, is_suspended boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_player public.players%rowtype;
begin
  select * into v_player from public.players where credential_token = p_token and status = 'active';
  if not found or not (app.is_org_staff(v_player.organization_id) or app.is_referee_of_org(v_player.organization_id)) then
    return;
  end if;
  return query
    select v_player.id, v_player.first_name || ' ' || v_player.last_name,
           t.name, v_player.jersey_number, v_player.photo_path, app.player_is_suspended(v_player.id)
    from public.teams t where t.id = v_player.team_id;
end;
$$;

revoke all on function public.correct_match_result(uuid, smallint, smallint, boolean, text) from public, anon;
revoke all on function public.set_match_status(uuid, public.match_status, text) from public, anon;
grant execute on function public.correct_match_result(uuid, smallint, smallint, boolean, text) to authenticated;
grant execute on function public.set_match_status(uuid, public.match_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- [H1] Lectura pública solo por proyecciones con columnas explícitas
-- ---------------------------------------------------------------------------
drop policy matches_public_select on public.matches;
drop policy match_events_public_select on public.match_events;
drop policy venues_public_select on public.venues;
revoke select on public.matches, public.match_events, public.venues from anon;

create or replace function app.venue_is_public(p_venue uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.matches m where m.venue_id = p_venue and app.competition_is_public(m.competition_id));
$$;

create view public.public_matches
with (security_barrier = true) as
select m.id, m.organization_id, m.competition_id, m.round, m.stage,
       m.home_team_id, m.away_team_id, m.venue_id, m.scheduled_at,
       -- Estados internos (en juego / capturado) se publican como "programado".
       case when m.status in ('in_progress', 'submitted') then 'scheduled'::public.match_status else m.status end as status,
       case when m.status in ('approved', 'forfeit') then m.home_score end as home_score,
       case when m.status in ('approved', 'forfeit') then m.away_score end as away_score,
       case when m.status in ('approved', 'forfeit') then m.is_administrative_result else false end as is_administrative_result
from public.matches m
where app.competition_is_public(m.competition_id);

create view public.public_match_events
with (security_barrier = true) as
select e.id, e.match_id, e.type, e.team_id, e.player_id, e.related_player_id, e.minute
from public.match_events e
join public.matches m on m.id = e.match_id
where not e.voided
  and e.type in ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card')
  and m.status in ('approved', 'forfeit')
  and app.competition_is_public(m.competition_id);

create view public.public_venues
with (security_barrier = true) as
select v.id, v.organization_id, v.name, v.address
from public.venues v
where app.venue_is_public(v.id);

grant select on public.public_matches, public.public_match_events, public.public_venues to anon, authenticated;

-- ---------------------------------------------------------------------------
-- [H5] Menores y edad desconocida: protección por defecto; sin identificador global
-- ---------------------------------------------------------------------------
create or replace function app.is_minor(p_birthdate date) returns boolean
language sql stable
set search_path = ''
as $$ select p_birthdate is null or p_birthdate > (current_date - interval '18 years')::date $$;

drop view public.public_players;
create view public.public_players
with (security_barrier = true) as
select
  p.id,
  p.organization_id,
  p.team_id,
  case
    -- Menor o edad desconocida: identidad solo con consentimiento del tutor Y perfil público.
    when app.is_minor(p.birthdate) and not (p.guardian_consent_at is not null and a.public_profile)
      then left(p.first_name, 1) || '. ' || left(p.last_name, 1) || '.'
    else coalesce(p.sport_name, p.first_name || ' ' || left(p.last_name, 1) || '.')
  end as display_name,
  p.jersey_number,
  p.position,
  case when a.public_profile and (not app.is_minor(p.birthdate) or p.guardian_consent_at is not null)
       then p.photo_path end as photo_path
from public.players p
join public.athletes a on a.id = p.athlete_id
join public.teams t on t.id = p.team_id
where p.status = 'active' and app.league_is_public(t.league_id);
grant select on public.public_players to anon, authenticated;

-- ---------------------------------------------------------------------------
-- [L15] FORCE RLS también en tablas de tenancy y plataforma
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','platform_admins','plans','organizations','subscriptions','memberships',
                           'audit_log','platform_settings','platform_expenses','support_tickets']
  loop
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

grant execute on all functions in schema app to anon, authenticated, service_role;
