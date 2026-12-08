-- =============================================================================
-- Silkka Sports — 2000 Cierre de temporada: árbitros, liguilla y campeón
--
-- 1) Asignación de árbitro por partido (antes solo existía en el seed).
-- 2) Liguilla: el organizador la arma con los clasificados en el orden de la
--    tabla (siembra 1 vs N). Los cruces de la siguiente ronda se crean solos
--    cuando se conocen los dos equipos, y el campeón se registra al aprobarse
--    la final.
-- 3) Empate en liguilla: se define por penales (shootout_home/away). Un empate
--    sin penales no puede quedar como resultado oficial.
-- Las columnas de la liguilla solo se escriben desde estas funciones.
-- =============================================================================

alter table public.matches
  add column playoff_round smallint check (playoff_round between 1 and 6),
  add column playoff_slot smallint check (playoff_slot between 1 and 32),
  add column shootout_home smallint check (shootout_home between 0 and 99),
  add column shootout_away smallint check (shootout_away between 0 and 99),
  add constraint matches_playoff_position check ((playoff_round is null) = (playoff_slot is null)),
  add constraint matches_shootout_pair check ((shootout_home is null) = (shootout_away is null)),
  add constraint matches_shootout_winner check (shootout_home is null or shootout_home <> shootout_away);
create unique index matches_playoff_slot_uq on public.matches (competition_id, playoff_round, playoff_slot)
  where playoff_round is not null;
comment on column public.matches.playoff_round is 'Ronda de liguilla (1 = primera). Nulo en fase regular.';
comment on column public.matches.shootout_home is 'Penales del local cuando un partido de liguilla termina empatado.';

alter table public.competitions
  add column playoff_seeds uuid[] check (playoff_seeds is null or cardinality(playoff_seeds) between 2 and 32),
  add column playoff_started_at timestamptz,
  add column champion_team_id uuid,
  add column finished_at timestamptz,
  add constraint competitions_champion_fk foreign key (organization_id, champion_team_id)
    references public.teams (organization_id, id);
comment on column public.competitions.playoff_seeds is 'Clasificados a la liguilla en orden de siembra (1 = mejor de la tabla).';
comment on column public.competitions.champion_team_id is 'Campeón: ganador de la final de la liguilla.';

-- ---------------------------------------------------------------------------
-- Protección: nadie escribe la liguilla ni el campeón por fuera de las funciones.
-- ---------------------------------------------------------------------------
create function app.protect_playoff_columns() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null or current_setting('silkka.playoff_rpc', true) = 'on' then
    return new;
  end if;
  if tg_table_name = 'matches' then
    if (tg_op = 'INSERT' and (new.playoff_round is not null or new.shootout_home is not null))
       or (tg_op = 'UPDATE' and (new.playoff_round, new.playoff_slot, new.shootout_home, new.shootout_away)
           is distinct from (old.playoff_round, old.playoff_slot, old.shootout_home, old.shootout_away)) then
      raise exception 'La liguilla solo se modifica desde sus funciones' using errcode = '42501';
    end if;
  elsif (tg_op = 'INSERT' and (new.playoff_seeds is not null or new.champion_team_id is not null or new.finished_at is not null))
     or (tg_op = 'UPDATE' and (new.playoff_seeds, new.playoff_started_at, new.champion_team_id, new.finished_at)
         is distinct from (old.playoff_seeds, old.playoff_started_at, old.champion_team_id, old.finished_at)) then
    raise exception 'La liguilla y el campeón solo se modifican desde sus funciones' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger matches_protect_playoff before insert or update on public.matches
  for each row execute function app.protect_playoff_columns();
create trigger competitions_protect_playoff before insert or update on public.competitions
  for each row execute function app.protect_playoff_columns();

-- Un partido de liguilla no queda oficial empatado sin penales; si el marcador
-- deja de estar empatado, los penales capturados ya no aplican.
create function app.check_playoff_result() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.playoff_round is null then return new; end if;
  if new.home_score is not null and new.away_score is not null and new.home_score <> new.away_score then
    new.shootout_home := null;
    new.shootout_away := null;
  end if;
  if new.status in ('approved', 'forfeit') and new.home_score = new.away_score and new.shootout_home is null then
    raise exception 'Empate en liguilla: registra quién ganó en penales antes de cerrar el partido'
      using errcode = 'P0001', hint = 'shootout_required';
  end if;
  return new;
end;
$$;
create trigger matches_check_playoff_result before insert or update on public.matches
  for each row execute function app.check_playoff_result();

-- ---------------------------------------------------------------------------
-- Motor del cuadro
-- ---------------------------------------------------------------------------
-- Orden de siembra estándar (igual que buildBracket en @silkka/shared):
-- tamaño 8 → 1,8,4,5,2,7,3,6.
create function app.seed_order(p_size integer) returns integer[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_order integer[] := array[1];
  v_next integer[];
  v_len integer;
  v_seed integer;
begin
  while cardinality(v_order) < p_size loop
    v_len := cardinality(v_order) * 2;
    v_next := '{}';
    foreach v_seed in array v_order loop
      v_next := v_next || v_seed || (v_len + 1 - v_seed);
    end loop;
    v_order := v_next;
  end loop;
  return v_order;
end;
$$;

create function app.playoff_size(p_teams integer) returns integer
language sql immutable set search_path = ''
as $$ select (2 ^ ceil(log(2, greatest(p_teams, 2)::numeric)))::integer $$;

create function app.match_winner(p public.matches) returns uuid
language sql immutable set search_path = ''
as $$
  select case
    when p.status not in ('approved', 'forfeit') or p.home_score is null or p.away_score is null then null
    when p.home_score > p.away_score then p.home_team_id
    when p.home_score < p.away_score then p.away_team_id
    when p.shootout_home > p.shootout_away then p.home_team_id
    when p.shootout_home < p.shootout_away then p.away_team_id
  end
$$;

-- Ganador de la posición (ronda, cruce). En primera ronda, un cruce sin rival
-- es un pase directo (descanso) del mejor sembrado.
create function app.playoff_slot_winner(p_competition uuid, p_round integer, p_slot integer) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_seeds uuid[];
  v_order integer[];
  v_home uuid;
  v_away uuid;
  v_match public.matches%rowtype;
begin
  select playoff_seeds into v_seeds from public.competitions where id = p_competition;
  if v_seeds is null then return null; end if;
  if p_round = 1 then
    v_order := app.seed_order(app.playoff_size(cardinality(v_seeds)));
    v_home := v_seeds[v_order[2 * p_slot - 1]];
    v_away := v_seeds[v_order[2 * p_slot]];
    if v_home is null or v_away is null then return coalesce(v_home, v_away); end if;
  end if;
  select * into v_match from public.matches
   where competition_id = p_competition and playoff_round = p_round and playoff_slot = p_slot;
  if not found then return null; end if;
  return app.match_winner(v_match);
end;
$$;

-- Crea los cruces que ya tienen a sus dos equipos y actualiza el campeón.
-- Idempotente: se llama al armar la liguilla y cada vez que cambia un resultado.
create function app.playoff_advance(p_competition uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_comp public.competitions%rowtype;
  v_size integer;
  v_rounds integer;
  v_order integer[];
  v_home uuid;
  v_away uuid;
  v_created integer := 0;
  v_champion uuid;
  v_duration integer;
begin
  select * into v_comp from public.competitions where id = p_competition;
  if v_comp.playoff_seeds is null then return 0; end if;
  v_size := app.playoff_size(cardinality(v_comp.playoff_seeds));
  v_rounds := round(log(2, v_size::numeric))::integer;
  v_order := app.seed_order(v_size);
  v_duration := nullif(v_comp.rules ->> 'match_duration_minutes', '')::integer;

  perform set_config('silkka.playoff_rpc', 'on', true);
  for r in 1 .. v_rounds loop
    for s in 1 .. (v_size / (2 ^ r)::integer) loop
      continue when exists (select 1 from public.matches
        where competition_id = p_competition and playoff_round = r and playoff_slot = s);
      if r = 1 then
        v_home := v_comp.playoff_seeds[v_order[2 * s - 1]];
        v_away := v_comp.playoff_seeds[v_order[2 * s]];
      else
        v_home := app.playoff_slot_winner(p_competition, r - 1, 2 * s - 1);
        v_away := app.playoff_slot_winner(p_competition, r - 1, 2 * s);
      end if;
      continue when v_home is null or v_away is null;
      insert into public.matches (organization_id, competition_id, round, stage, home_team_id, away_team_id,
                                  status, playoff_round, playoff_slot, duration_minutes)
      values (v_comp.organization_id, p_competition, r, 'playoff', v_home, v_away,
              'scheduled', r, s, v_duration);
      v_created := v_created + 1;
    end loop;
  end loop;

  v_champion := app.playoff_slot_winner(p_competition, v_rounds, 1);
  update public.competitions
     set champion_team_id = v_champion,
         finished_at = case when v_champion is null then null else coalesce(finished_at, now()) end
   where id = p_competition and champion_team_id is distinct from v_champion;
  perform set_config('silkka.playoff_rpc', 'off', true);
  return v_created;
end;
$$;

-- Al cambiar el ganador de un cruce, la siguiente ronda se rehace si aún no se
-- juega; si ya se jugó, se exige corregir primero ese partido.
create function app.matches_playoff_progress() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_next public.matches%rowtype;
begin
  if new.playoff_round is null or app.match_winner(new) is not distinct from app.match_winner(old) then
    return new;
  end if;
  select * into v_next from public.matches
   where competition_id = new.competition_id and playoff_round = new.playoff_round + 1
     and playoff_slot = (new.playoff_slot + 1) / 2;
  if found then
    if v_next.status <> 'scheduled' or exists (select 1 from public.match_events e where e.match_id = v_next.id) then
      raise exception 'La siguiente ronda de la liguilla ya se jugó: corrige primero ese partido'
        using errcode = 'P0001', hint = 'playoff_next_played';
    end if;
    perform set_config('silkka.result_rpc', 'on', true);
    delete from public.matches where id = v_next.id;
    perform set_config('silkka.result_rpc', 'off', true);
  end if;
  perform app.playoff_advance(new.competition_id);
  return new;
end;
$$;
create trigger matches_playoff_progress
  after update of status, home_score, away_score, shootout_home, shootout_away on public.matches
  for each row execute function app.matches_playoff_progress();

revoke all on function app.protect_playoff_columns(), app.check_playoff_result(), app.seed_order(integer),
  app.playoff_size(integer), app.match_winner(public.matches), app.playoff_slot_winner(uuid, integer, integer),
  app.playoff_advance(uuid), app.matches_playoff_progress() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Funciones para el organizador y el árbitro
-- ---------------------------------------------------------------------------
create function app.lock_competition_for_playoff(p_competition uuid) returns public.competitions
language plpgsql security definer set search_path = ''
as $$
declare v public.competitions%rowtype;
begin
  select * into v from public.competitions where id = p_competition;
  if not found or not app.can(v.organization_id, 'sports.manage') then
    raise exception 'Torneo no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  select * into v from public.competitions where id = p_competition for update;
  return v;
end;
$$;
revoke all on function app.lock_competition_for_playoff(uuid) from public, anon, authenticated, service_role;

create function public.start_playoffs(p_competition uuid, p_seeds uuid[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_comp public.competitions%rowtype;
  v_league uuid;
  v_pending integer;
  v_valid integer;
begin
  v_comp := app.lock_competition_for_playoff(p_competition);
  if v_comp.format = 'knockout' then
    raise exception 'Este torneo ya es de eliminación directa' using errcode = 'P0001', hint = 'already_knockout';
  end if;
  if v_comp.playoff_seeds is not null then
    raise exception 'La liguilla de este torneo ya está armada' using errcode = 'P0001', hint = 'playoff_started';
  end if;
  if p_seeds is null or cardinality(p_seeds) not between 2 and 32
     or cardinality(p_seeds) <> (select count(distinct s) from unnest(p_seeds) s where s is not null) then
    raise exception 'Elige de 2 a 32 equipos distintos para la liguilla' using errcode = '22023';
  end if;
  select count(*) into v_pending from public.matches
   where competition_id = p_competition and playoff_round is null
     and status in ('scheduled', 'in_progress', 'submitted', 'suspended');
  if v_pending > 0 then
    raise exception 'Faltan % partido(s) de la fase regular por jugar, aprobar o cancelar', v_pending
      using errcode = 'P0001', hint = 'regular_pending';
  end if;
  select s.league_id into v_league from public.seasons s where s.id = v_comp.season_id;
  select count(*) into v_valid from public.teams t
   where t.id = any(p_seeds) and t.organization_id = v_comp.organization_id and t.league_id = v_league
     and t.status = 'active'
     and exists (select 1 from public.matches m where m.competition_id = p_competition
                   and t.id in (m.home_team_id, m.away_team_id));
  if v_valid <> cardinality(p_seeds) then
    raise exception 'Todos los clasificados deben ser equipos activos que jugaron este torneo' using errcode = '22023';
  end if;

  perform set_config('silkka.playoff_rpc', 'on', true);
  update public.competitions set playoff_seeds = p_seeds, playoff_started_at = now() where id = p_competition;
  perform set_config('silkka.playoff_rpc', 'off', true);
  return app.playoff_advance(p_competition);
end;
$$;

-- Deshace la liguilla mientras ningún cruce se haya empezado a jugar.
create function public.cancel_playoffs(p_competition uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_comp public.competitions%rowtype;
begin
  v_comp := app.lock_competition_for_playoff(p_competition);
  if v_comp.playoff_seeds is null then
    raise exception 'Este torneo no tiene liguilla armada' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.matches m where m.competition_id = p_competition and m.playoff_round is not null
               and (m.status <> 'scheduled' or exists (select 1 from public.match_events e where e.match_id = m.id))) then
    raise exception 'La liguilla ya empezó: ya no se puede deshacer' using errcode = 'P0001', hint = 'playoff_in_play';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  perform set_config('silkka.playoff_rpc', 'on', true);
  delete from public.matches where competition_id = p_competition and playoff_round is not null;
  update public.competitions set playoff_seeds = null, playoff_started_at = null, champion_team_id = null, finished_at = null
   where id = p_competition;
  perform set_config('silkka.playoff_rpc', 'off', true);
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;

-- Penales de un cruce empatado. El árbitro asignado los captura antes de enviar
-- el acta; el organizador, también después (con acta enviada o aprobada).
create function public.set_match_shootout(p_match uuid, p_home smallint, p_away smallint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_staff boolean;
begin
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 or p_home > 99 or p_away > 99 then
    raise exception 'Indica los penales anotados por cada equipo' using errcode = '22023';
  end if;
  if p_home = p_away then
    raise exception 'Los penales no pueden terminar empatados' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, true);
  v_staff := app.can(v_match.organization_id, 'results.manage');
  if v_match.playoff_round is null then
    raise exception 'Solo los partidos de liguilla se definen por penales' using errcode = 'P0001';
  end if;
  if not (v_match.status = 'in_progress' or (v_staff and v_match.status in ('submitted', 'approved', 'forfeit'))) then
    raise exception 'El partido no admite penales en su estado actual' using errcode = 'P0001';
  end if;
  if v_match.home_score is not null and v_match.home_score <> v_match.away_score then
    raise exception 'El partido no terminó empatado' using errcode = 'P0001';
  end if;
  perform set_config('silkka.playoff_rpc', 'on', true);
  update public.matches set shootout_home = p_home, shootout_away = p_away where id = p_match;
  perform set_config('silkka.playoff_rpc', 'off', true);
end;
$$;

-- Árbitros de la organización para el selector del organizador.
create function public.org_referees(p_org uuid)
returns table (id uuid, display_name text, has_account boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.can(p_org, 'sports.manage') or app.can(p_org, 'results.manage')) then
    raise exception 'Sin autorización' using errcode = '42501';
  end if;
  return query select r.id, r.display_name, r.user_id is not null
    from public.referees r where r.organization_id = p_org and r.status = 'active'
    order by r.display_name;
end;
$$;

create function public.assign_match_referee(p_match uuid, p_referee uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_league uuid;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not app.can(v_match.organization_id, 'sports.manage') then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_match.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  select * into v_match from public.matches where id = p_match for update;
  if v_match.status not in ('scheduled', 'suspended') then
    raise exception 'Solo se cambia el árbitro de un partido que no ha empezado' using errcode = 'P0001', hint = 'match_started';
  end if;
  if p_referee is not null then
    select s.league_id into v_league from public.competitions c join public.seasons s on s.id = c.season_id
     where c.id = v_match.competition_id;
    if not exists (
      select 1 from public.referees r
       where r.id = p_referee and r.organization_id = v_match.organization_id and r.status = 'active'
         and (not exists (select 1 from public.memberships m
                where m.organization_id = r.organization_id and m.user_id = r.user_id and m.role = 'referee')
              or exists (select 1 from public.memberships m
                where m.organization_id = r.organization_id and m.user_id = r.user_id and m.role = 'referee'
                  and (m.league_id is null or m.league_id = v_league)))
    ) then
      raise exception 'Ese árbitro no está activo o no puede pitar en esta liga' using errcode = '22023';
    end if;
  end if;
  update public.matches set referee_id = p_referee where id = p_match;
end;
$$;

revoke all on function public.start_playoffs(uuid, uuid[]), public.cancel_playoffs(uuid),
  public.set_match_shootout(uuid, smallint, smallint), public.org_referees(uuid),
  public.assign_match_referee(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.start_playoffs(uuid, uuid[]), public.cancel_playoffs(uuid),
  public.set_match_shootout(uuid, smallint, smallint), public.org_referees(uuid),
  public.assign_match_referee(uuid, uuid) to authenticated;

-- La vista pública expone la posición en la liguilla y los penales oficiales.
create or replace view public.public_matches with (security_barrier = true) as
select m.id, m.organization_id, m.competition_id, m.round, m.stage,
       m.home_team_id, m.away_team_id, m.venue_id, m.scheduled_at,
       case when m.status in ('in_progress', 'submitted') then 'scheduled'::public.match_status else m.status end as status,
       case when m.status in ('approved', 'forfeit') then m.home_score end as home_score,
       case when m.status in ('approved', 'forfeit') then m.away_score end as away_score,
       case when m.status in ('approved', 'forfeit') then m.is_administrative_result else false end as is_administrative_result,
       m.field_number,
       m.playoff_round, m.playoff_slot,
       case when m.status in ('approved', 'forfeit') then m.shootout_home end as shootout_home,
       case when m.status in ('approved', 'forfeit') then m.shootout_away end as shootout_away
from public.matches m
where app.competition_is_public(m.competition_id);


-- ---------------------------------------------------------------------------
-- Dirección del portal legible: "liga-dominical" en vez de "liga-dominical-4565a843".
-- Se quitan acentos y solo se agrega un número si la organización ya tiene
-- una liga con ese nombre. Las ligas existentes conservan su dirección.
-- ---------------------------------------------------------------------------
create function app.league_slug(p_org uuid, p_name text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_base text := coalesce(nullif(trim(both '-' from left(regexp_replace(
    translate(lower(coalesce(p_name, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', '-', 'g'), 40)), ''), 'liga');
  v_slug text := v_base;
  v_n integer := 1;
begin
  while exists (select 1 from public.leagues l where l.organization_id = p_org and l.slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  return v_slug;
end;
$$;
revoke all on function app.league_slug(uuid, text) from public, anon, authenticated, service_role;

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
