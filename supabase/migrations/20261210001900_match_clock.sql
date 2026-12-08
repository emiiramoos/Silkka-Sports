-- Reloj del partido, tiempo de juego por liga/torneo y anulación de eventos por el árbitro.
--
-- * matches.clock: estado del reloj que lleva el árbitro (funciona sin señal y se
--   sincroniza). Fases: first_half → halftime → second_half → finished.
-- * El árbitro solo registra eventos con el partido en juego (status in_progress),
--   y solo envía el acta cuando lo finalizó.
-- * Tiempo de juego: competitions.rules.play_minutes → leagues.settings.play_minutes → 60.
-- * void_match_events: quitar un gol o tarjeta (voided = true, conserva historial).

alter table public.matches add column clock jsonb;

comment on column public.matches.clock is
  'Reloj arbitral: {phase, half_minutes, first_start, first_added, first_end, second_start, second_added, second_end}.';

-- ---------------------------------------------------------------------------
-- Tiempo de juego (minutos totales, dos tiempos iguales).
-- ---------------------------------------------------------------------------
create or replace function app.match_play_minutes(p_match uuid) returns smallint
language sql stable security definer
set search_path = ''
as $$
  select least(120, greatest(20, coalesce(
    case when c.rules ->> 'play_minutes' ~ '^\d{1,3}$' then (c.rules ->> 'play_minutes')::integer end,
    case when l.settings ->> 'play_minutes' ~ '^\d{1,3}$' then (l.settings ->> 'play_minutes')::integer end,
    60)))::smallint
  from public.matches m
  join public.competitions c on c.id = m.competition_id
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  where m.id = p_match;
$$;

create or replace function public.match_play_minutes(p_match uuid) returns smallint
language plpgsql stable security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.matches where id = p_match;
  if v_org is null or not (app.is_org_member(v_org) or app.is_assigned_referee(p_match) or app.is_platform_admin()) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  return app.match_play_minutes(p_match);
end;
$$;

-- ---------------------------------------------------------------------------
-- Validación del reloj.
-- ---------------------------------------------------------------------------
create or replace function app.clock_phase_rank(p_phase text) returns integer
language sql immutable
set search_path = ''
as $$
  select case p_phase when 'first_half' then 1 when 'halftime' then 2 when 'second_half' then 3 when 'finished' then 4 else 0 end;
$$;

create or replace function app.check_clock(p_clock jsonb) returns void
language plpgsql stable
set search_path = ''
as $$
declare
  v_rank integer := app.clock_phase_rank(p_clock ->> 'phase');
  v_key text;
  v_stamp timestamptz;
  v_prev timestamptz;
begin
  if jsonb_typeof(p_clock) <> 'object' or v_rank = 0 then
    raise exception 'Fase del reloj inválida' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_clock -> 'half_minutes'), '') <> 'number'
     or (p_clock ->> 'half_minutes')::numeric not between 10 and 60 then
    raise exception 'Duración del tiempo inválida' using errcode = '22023';
  end if;
  foreach v_key in array array['first_added', 'second_added'] loop
    if p_clock ? v_key and jsonb_typeof(p_clock -> v_key) <> 'null'
       and (jsonb_typeof(p_clock -> v_key) <> 'number' or (p_clock ->> v_key)::numeric not between 0 and 15) then
      raise exception 'Tiempo agregado inválido' using errcode = '22023';
    end if;
  end loop;
  -- Cada fase exige sus marcas de tiempo, en orden y sin fechas absurdas.
  foreach v_key in array array['first_start', 'first_end', 'second_start', 'second_end'] loop
    if (v_key = 'first_start')
       or (v_key = 'first_end' and v_rank >= 2)
       or (v_key = 'second_start' and v_rank >= 3)
       or (v_key = 'second_end' and v_rank >= 4) then
      begin
        v_stamp := (p_clock ->> v_key)::timestamptz;
      exception when others then
        raise exception 'Hora del reloj inválida (%)', v_key using errcode = '22023';
      end;
      if v_stamp is null or v_stamp > now() + interval '10 minutes' or v_stamp < now() - interval '2 days'
         or (v_prev is not null and v_stamp < v_prev) then
        raise exception 'Hora del reloj inválida (%)', v_key using errcode = '22023';
      end if;
      v_prev := v_stamp;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- El árbitro (o quien gestiona resultados) guarda el reloj. Nunca retrocede de fase:
-- si llega un reloj más viejo (otro teléfono, reenvío) se conserva el guardado.
-- Devuelve el reloj vigente.
-- ---------------------------------------------------------------------------
create or replace function public.referee_set_clock(p_match uuid, p_clock jsonb) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype;
begin
  v_match := app.lock_match_for(p_match, true);
  if v_match.status not in ('scheduled', 'in_progress') then
    raise exception 'El partido ya no admite captura (estado %)', v_match.status using errcode = 'P0001', hint = 'match_closed';
  end if;
  perform app.check_clock(p_clock);
  if v_match.clock is not null
     and app.clock_phase_rank(v_match.clock ->> 'phase') > app.clock_phase_rank(p_clock ->> 'phase') then
    return v_match.clock;
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set clock = p_clock,
         status = case when status = 'scheduled' then 'in_progress'::public.match_status else status end
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
  return p_clock;
end;
$$;

-- Un partido que vuelve a programado, se suspende o se cancela pierde su reloj.
create or replace function app.reset_match_clock() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('scheduled', 'suspended', 'cancelled') and new.status is distinct from old.status then
    new.clock := null;
  end if;
  return new;
end;
$$;
create trigger matches_reset_clock before update of status on public.matches
  for each row execute function app.reset_match_clock();

-- ---------------------------------------------------------------------------
-- Quitar goles o tarjetas: se marcan como anulados (no se borran).
-- ---------------------------------------------------------------------------
create or replace function public.void_match_events(p_match uuid, p_events uuid[]) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_count integer;
begin
  if p_events is null or cardinality(p_events) = 0 or cardinality(p_events) > 200 then
    raise exception 'Lista de eventos inválida' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, true);
  if not (v_match.status in ('scheduled', 'in_progress')
          or (v_match.status = 'submitted' and app.can(v_match.organization_id, 'results.manage'))) then
    raise exception 'El partido ya no admite cambios (estado %)', v_match.status using errcode = 'P0001', hint = 'match_closed';
  end if;
  update public.match_events
     set voided = true
   where match_id = p_match and client_event_id = any (p_events) and not voided;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- El árbitro solo registra eventos con el partido en juego.
-- ---------------------------------------------------------------------------
drop policy match_events_referee_insert on public.match_events;
create policy match_events_referee_insert on public.match_events for insert to authenticated
  with check (app.is_assigned_referee(match_id) and exists (
    select 1 from public.matches m where m.id = match_events.match_id
      and m.organization_id = match_events.organization_id
      and m.status = 'in_progress'));

-- El árbitro envía el acta solo con el partido finalizado; el staff conserva su captura directa.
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
  v_staff := app.can(v_match.organization_id, 'results.manage');
  if not (v_match.status in ('scheduled', 'in_progress') or (v_staff and v_match.status = 'submitted')) then
    raise exception 'El partido ya no admite captura (estado %)', v_match.status using errcode = 'P0001';
  end if;
  if not v_staff and (v_match.status <> 'in_progress' or coalesce(v_match.clock ->> 'phase', '') <> 'finished') then
    raise exception 'Finaliza el partido antes de enviar el acta' using errcode = 'P0001', hint = 'match_not_finished';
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

revoke all on function app.match_play_minutes(uuid), app.clock_phase_rank(text), app.check_clock(jsonb),
  app.reset_match_clock() from public, anon, authenticated;
revoke all on function public.match_play_minutes(uuid), public.referee_set_clock(uuid, jsonb),
  public.void_match_events(uuid, uuid[]) from public, anon;
grant execute on function public.match_play_minutes(uuid), public.referee_set_clock(uuid, jsonb),
  public.void_match_events(uuid, uuid[]) to authenticated;
