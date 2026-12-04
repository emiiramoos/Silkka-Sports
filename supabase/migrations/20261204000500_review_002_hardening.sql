-- =============================================================================
-- Silkka Sports — 0500 Endurecimiento tras la re-revisión 002
-- (ChatGPT/Codex, docs/reviews/RESPONSE-002.md). Cada bloque cita su hallazgo.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- [A1] Las membresías acotadas a una liga tampoco dan lectura de toda la
-- organización (fallan cerrado hasta T-16). Entrenadores y jugadores se acotan
-- por equipo (league_id nulo) y conservan su lectura actual.
-- ---------------------------------------------------------------------------
create or replace function app.is_org_member(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = auth.uid() and m.league_id is null
  );
$$;

-- ---------------------------------------------------------------------------
-- [A2] Un resultado oficial no se altera por escritura directa: ni su nota,
-- ni sus equipos, ni su competición, ni sus eventos, ni borrándolo (también
-- en cascada desde la competición, temporada, liga o equipo).
-- ---------------------------------------------------------------------------
create or replace function app.protect_match_result() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or current_setting('silkka.result_rpc', true) = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.status in ('submitted', 'approved', 'forfeit') then
      raise exception 'Un partido con resultado no se borra; use la anulación con motivo' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'scheduled' or new.home_score is not null or new.away_score is not null
       or new.approved_by is not null or new.approved_at is not null or new.submitted_at is not null
       or new.is_administrative_result then
      raise exception 'Un partido nuevo debe crearse como programado y sin resultado' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.status, new.home_score, new.away_score, new.approved_by, new.approved_at, new.submitted_at, new.is_administrative_result)
     is distinct from
     (old.status, old.home_score, old.away_score, old.approved_by, old.approved_at, old.submitted_at, old.is_administrative_result) then
    raise exception 'El resultado y el estado del partido solo se modifican mediante las funciones de captura, aprobación o corrección'
      using errcode = '42501';
  end if;
  if old.status in ('submitted', 'approved', 'forfeit')
     and (new.home_team_id, new.away_team_id, new.competition_id, new.result_note)
         is distinct from (old.home_team_id, old.away_team_id, old.competition_id, old.result_note) then
    raise exception 'Los equipos, la competición y la nota de un partido con resultado no se modifican directamente'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger matches_protect_result on public.matches;
create trigger matches_protect_result before insert or update or delete on public.matches
  for each row execute function app.protect_match_result();

create or replace function app.protect_official_events() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_status public.match_status;
begin
  if auth.uid() is null or current_setting('silkka.result_rpc', true) = 'on' then
    return coalesce(new, old);
  end if;
  select status into v_status from public.matches where id = coalesce(new.match_id, old.match_id);
  if v_status in ('approved', 'forfeit') then
    raise exception 'Los eventos de un partido con resultado oficial no se modifican directamente' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger match_events_protect_official before insert or update or delete on public.match_events
  for each row execute function app.protect_official_events();

-- [M8] Los registros padre no invalidan partidos ni eventos existentes.
create or replace function app.block_reparent() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- PL/pgSQL no hace corto circuito al resolver campos de NEW/OLD: una rama por tabla.
  case tg_table_name
    when 'teams' then
      if new.league_id is distinct from old.league_id
         and exists (select 1 from public.matches m where old.id in (m.home_team_id, m.away_team_id)) then
        raise exception 'El equipo ya tiene partidos: no puede cambiar de liga' using errcode = '23514';
      end if;
    when 'seasons' then
      if new.league_id is distinct from old.league_id
         and exists (select 1 from public.competitions c where c.season_id = old.id) then
        raise exception 'La temporada ya tiene competiciones: no puede cambiar de liga' using errcode = '23514';
      end if;
    when 'competitions' then
      if new.season_id is distinct from old.season_id
         and exists (select 1 from public.matches m where m.competition_id = old.id) then
        raise exception 'La competición ya tiene partidos: no puede cambiar de temporada' using errcode = '23514';
      end if;
    when 'matches' then
      if (new.home_team_id, new.away_team_id) is distinct from (old.home_team_id, old.away_team_id)
         and exists (select 1 from public.match_events e where e.match_id = old.id) then
        raise exception 'El partido ya tiene eventos: no se pueden cambiar sus equipos' using errcode = '23514';
      end if;
    else null;
  end case;
  return new;
end;
$$;
create trigger teams_block_reparent before update of league_id on public.teams for each row execute function app.block_reparent();
create trigger seasons_block_reparent before update of league_id on public.seasons for each row execute function app.block_reparent();
create trigger competitions_block_reparent before update of season_id on public.competitions for each row execute function app.block_reparent();
create trigger matches_block_reparent before update of home_team_id, away_team_id on public.matches for each row execute function app.block_reparent();

-- ---------------------------------------------------------------------------
-- [A3] RPC de resultados: filtro de autorización, bloqueo y nueva comprobación
-- de existencia, autorización y estado sobre la fila bloqueada. Matriz de
-- transiciones explícita.
-- ---------------------------------------------------------------------------
create or replace function app.lock_match_for(p_match uuid, p_allow_referee boolean)
returns public.matches
language plpgsql security definer
set search_path = ''
as $$
declare v public.matches%rowtype;
begin
  -- 1) Filtro previo: no bloquear filas ajenas.
  perform 1 from public.matches m
   where m.id = p_match
     and (app.is_org_staff(m.organization_id) or (p_allow_referee and app.is_assigned_referee(m.id)));
  if not found then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  -- 2) Bloqueo y 3) nueva comprobación con la versión vigente de la fila.
  select * into v from public.matches where id = p_match for update;
  if not found or not (app.is_org_staff(v.organization_id) or (p_allow_referee and app.is_assigned_referee(v.id))) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return v;
end;
$$;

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
  v_match := app.lock_match_for(p_match, true);
  v_staff := app.is_org_staff(v_match.organization_id);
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
  v_match := app.lock_match_for(p_match, false);
  if v_match.status <> 'submitted' or v_match.home_score is null or v_match.away_score is null then
    raise exception 'El partido no está pendiente de aprobación' using errcode = 'P0001';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Corrección: resultado administrativo (forfeit) desde cualquier estado salvo
-- cancelado; resultado deportivo solo sobre un marcador ya capturado u oficial.
create or replace function public.correct_match_result(
  p_match uuid, p_home smallint, p_away smallint, p_administrative boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 then
    raise exception 'Marcador inválido' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, false);
  if v_match.status = 'cancelled'
     or (not coalesce(p_administrative, false) and v_match.status not in ('submitted', 'approved', 'forfeit')) then
    raise exception 'Transición no permitida desde el estado %', v_match.status using errcode = 'P0001';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set home_score = p_home, away_score = p_away,
         status = case when p_administrative then 'forfeit'::public.match_status else 'approved'::public.match_status end,
         is_administrative_result = coalesce(p_administrative, false), result_note = p_reason,
         approved_at = now(), approved_by = auth.uid(), submitted_at = coalesce(submitted_at, now())
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Cambios operativos: scheduled/in_progress/suspended/cancelled entre sí, y
-- reabrir un 'submitted' (descarta la captura). Nunca sobre un resultado oficial.
create or replace function public.set_match_status(p_match uuid, p_status public.match_status, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  if p_status not in ('scheduled', 'in_progress', 'suspended', 'cancelled') then
    raise exception 'Use la captura o la corrección para estados con resultado' using errcode = '22023';
  end if;
  if coalesce(trim(p_reason), '') = '' and p_status in ('suspended', 'cancelled') then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, false);
  if v_match.status in ('approved', 'forfeit') then
    raise exception 'Un partido con resultado oficial solo se modifica por corrección o anulación' using errcode = 'P0001';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches set status = p_status, result_note = coalesce(nullif(trim(p_reason), ''), result_note),
         home_score = null, away_score = null, submitted_at = null, approved_at = null, approved_by = null,
         is_administrative_result = false
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Anulación explícita de un resultado (sustituye al borrado directo).
create or replace function public.void_match_result(p_match uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, false);
  if v_match.status not in ('submitted', 'approved', 'forfeit') then
    raise exception 'El partido no tiene resultado que anular' using errcode = 'P0001';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set status = 'cancelled', home_score = null, away_score = null, approved_at = null, approved_by = null,
         submitted_at = null, is_administrative_result = false, result_note = p_reason
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

revoke all on function public.void_match_result(uuid, text) from public, anon;
grant execute on function public.void_match_result(uuid, text) to authenticated;
revoke all on function app.lock_match_for(uuid, boolean) from public, anon;

-- ---------------------------------------------------------------------------
-- [M4] El propietario de una organización en solo lectura no edita su identidad.
-- La intervención del superadmin sigue permitida y se audita.
-- ---------------------------------------------------------------------------
drop policy organizations_owner_update on public.organizations;
create policy organizations_owner_update on public.organizations for update to authenticated
  using ((app.has_org_role(id, array['owner']::public.org_role[]) and app.org_is_writable(id)) or app.is_platform_admin())
  with check ((app.has_org_role(id, array['owner']::public.org_role[]) and app.org_is_writable(id)) or app.is_platform_admin());

-- ---------------------------------------------------------------------------
-- [M9] Sin escritura con fechas ausentes; past_due limitado por la gracia del
-- plan tras el fin del periodo. ('active' depende del job T-13.)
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
        s.status = 'active'
        or (s.status = 'past_due' and s.current_period_end is not null
            and s.current_period_end + make_interval(days => p.grace_days) >= now())
        or (s.status = 'trialing' and s.trial_ends_at is not null
            and s.trial_ends_at + make_interval(days => p.grace_days) >= now())
        or (s.status = 'grace' and s.grace_ends_at is not null and s.grace_ends_at >= now())
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- [M7] Límite de organizaciones por usuario serializado.
-- ---------------------------------------------------------------------------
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
  perform pg_advisory_xact_lock(hashtextextended('orgs:' || v_user::text, 0));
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
-- [M10] Auditoría de jugadores con campos permitidos y lista de cambios
-- (sin nombres, foto, atleta ni datos de contacto).
-- ---------------------------------------------------------------------------
create or replace function app.audit_payload(p_table text, p jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select case
    when p is null then null
    when p_table = 'players' then (
      select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      from jsonb_each(p) e
      where e.key in ('id', 'organization_id', 'team_id', 'jersey_number', 'position', 'status', 'created_at', 'updated_at'))
    else app.redact(p)
  end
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
         then jsonb_build_object(
                'old', app.audit_payload(tg_table_name, to_jsonb(old)),
                'new', app.audit_payload(tg_table_name, to_jsonb(new)),
                'changed', (select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb)
                            from jsonb_each(to_jsonb(new)) n
                            where n.value is distinct from to_jsonb(old) -> n.key))
         else app.audit_payload(tg_table_name, v_row) end
  );
  return null;
end;
$$;

update public.audit_log
   set data = case when data ? 'old'
                   then data || jsonb_build_object('old', app.audit_payload(entity, data -> 'old'), 'new', app.audit_payload(entity, data -> 'new'))
                   else app.audit_payload(entity, data) end
 where entity = 'players' and data is not null;

-- ---------------------------------------------------------------------------
-- [M6] Vistas: solo lectura explícita para los roles de API.
-- ---------------------------------------------------------------------------
do $$
declare v text;
begin
  for v in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
  loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated', v);
  end loop;
end $$;
