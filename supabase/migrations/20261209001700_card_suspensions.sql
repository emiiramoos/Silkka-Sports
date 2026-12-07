-- Suspensiones automáticas por tarjetas.
-- Al aprobarse un acta (o resolverse por mesa) se generan las sanciones:
--   * roja directa  -> red_card_matches partidos (por defecto 1)
--   * doble amarilla en el mismo partido -> double_yellow_matches (por defecto 1)
--   * cada yellow_cards_for_suspension amarillas en la competición -> yellow_suspension_matches
--     (por defecto 5 amarillas = 1 partido; 0 desactiva la acumulación)
-- Las reglas se leen de competitions.rules y, si faltan, de leagues.settings.
-- La generación es idempotente (auto_key única) y una sanción anulada no se
-- vuelve a crear.

alter table public.sanctions
  add column source text not null default 'manual'
    check (source in ('manual', 'red_card', 'double_yellow', 'yellow_accumulation')),
  add column competition_id uuid,
  add column auto_key text unique,
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references auth.users (id),
  add constraint sanctions_reason_length check (char_length(reason) between 1 and 300),
  add constraint sanctions_competition_fk foreign key (organization_id, competition_id)
    references public.competitions (organization_id, id) on delete set null (competition_id);
create index sanctions_player_idx on public.sanctions (player_id);

-- Partidos cumplidos: del equipo del jugador, con resultado oficial aprobado
-- después de crear la sanción y, si viene de un partido, jugados después de él.
create function app.sanction_served(p_sanction uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer
  from public.sanctions s
  join public.players p on p.id = s.player_id
  left join public.matches origin on origin.id = s.match_id
  join public.matches m on p.team_id in (m.home_team_id, m.away_team_id)
  where s.id = p_sanction
    and m.status in ('approved', 'forfeit')
    and m.approved_at is not null and m.approved_at > s.created_at and m.approved_at <= now()
    and (s.match_id is null or m.id <> s.match_id)
    and (origin.scheduled_at is null or m.scheduled_at is null or m.scheduled_at > origin.scheduled_at)
    and (m.scheduled_at is null or m.scheduled_at::date >= s.starts_on)
$$;

create or replace function app.player_is_suspended(p_player uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sanctions s
    where s.player_id = p_player and s.cancelled_at is null
      and s.matches_suspended > app.sanction_served(s.id)
  )
$$;

create function app.discipline_rule(p_competition uuid, p_key text, p_default integer) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    case when (c.rules ->> p_key) ~ '^\d{1,2}$' then (c.rules ->> p_key)::integer end,
    case when (l.settings ->> p_key) ~ '^\d{1,2}$' then (l.settings ->> p_key)::integer end,
    p_default)
  from public.competitions c
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  where c.id = p_competition
$$;

-- Crea las sanciones que corresponden a un partido aprobado.
create function app.apply_card_sanctions(p_match uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_red integer;
  v_double integer;
  v_every integer;
  v_yellow_matches integer;
  v_row record;
  v_total integer;
  v_k integer;
  v_created integer := 0;
  v_count integer;
  v_day date;
begin
  select * into v_match from public.matches where id = p_match;
  if not found then return 0; end if;
  v_red := app.discipline_rule(v_match.competition_id, 'red_card_matches', 1);
  v_double := app.discipline_rule(v_match.competition_id, 'double_yellow_matches', 1);
  v_every := app.discipline_rule(v_match.competition_id, 'yellow_cards_for_suspension', 5);
  v_yellow_matches := app.discipline_rule(v_match.competition_id, 'yellow_suspension_matches', 1);
  v_day := coalesce(v_match.scheduled_at::date, current_date);

  -- Expulsiones del partido.
  for v_row in
    select e.player_id,
           count(*) filter (where e.type = 'red_card') as reds,
           count(*) filter (where e.type = 'yellow_card') as yellows
    from public.match_events e
    where e.match_id = p_match and not e.voided and e.player_id is not null
      and e.type in ('red_card', 'yellow_card')
    group by e.player_id
  loop
    if v_row.reds > 0 and v_red > 0 then
      insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
      values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_red,
              'Tarjeta roja', v_day, 'red_card', 'red:' || p_match || ':' || v_row.player_id)
      on conflict (auto_key) do nothing;
      get diagnostics v_count = row_count;
      v_created := v_created + v_count;
    elsif v_row.reds = 0 and v_row.yellows >= 2 and v_double > 0 then
      insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
      values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_double,
              'Doble amarilla (expulsión)', v_day, 'double_yellow', 'double:' || p_match || ':' || v_row.player_id)
      on conflict (auto_key) do nothing;
      get diagnostics v_count = row_count;
      v_created := v_created + v_count;
    end if;
  end loop;

  -- Acumulación: amarillas de la competición que no terminaron en expulsión.
  if v_every > 0 and v_yellow_matches > 0 then
    for v_row in
      select e.player_id, count(*) as yellows
      from public.match_events e
      join public.matches m on m.id = e.match_id
      where m.competition_id = v_match.competition_id and m.status in ('approved', 'forfeit')
        and e.type = 'yellow_card' and not e.voided and e.player_id is not null
        and e.player_id in (select player_id from public.match_events where match_id = p_match and type = 'yellow_card' and not voided)
        and not exists (
          select 1 from public.match_events x where x.match_id = e.match_id and x.player_id = e.player_id and not x.voided
            and (x.type = 'red_card' or (x.type = 'yellow_card' and x.id <> e.id)))
      group by e.player_id
    loop
      v_total := v_row.yellows / v_every;
      for v_k in 1 .. v_total loop
        insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
        values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_yellow_matches,
                'Acumulación de ' || (v_k * v_every) || ' amarillas', v_day, 'yellow_accumulation',
                'yellow:' || v_match.competition_id || ':' || v_row.player_id || ':' || v_k)
        on conflict (auto_key) do nothing;
        get diagnostics v_count = row_count;
        v_created := v_created + v_count;
      end loop;
    end loop;
  end if;
  return v_created;
end;
$$;
revoke all on function app.apply_card_sanctions(uuid), app.discipline_rule(uuid, text, integer), app.sanction_served(uuid)
  from public, anon, authenticated, service_role;

create function app.matches_card_sanctions() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('approved', 'forfeit') and old.status is distinct from new.status then
    perform app.apply_card_sanctions(new.id);
  elsif old.status in ('approved', 'forfeit') and new.status not in ('approved', 'forfeit') then
    -- Resultado anulado: se retiran las sanciones automáticas que generó (si
    -- el partido se vuelve a aprobar, se recalculan).
    delete from public.sanctions where match_id = new.id and source <> 'manual';
  end if;
  return new;
end;
$$;
revoke all on function app.matches_card_sanctions() from public, anon, authenticated, service_role;
create trigger matches_card_sanctions after update of status on public.matches
  for each row execute function app.matches_card_sanctions();

-- Lista de sanciones de la organización con partidos cumplidos y pendientes.
create function public.org_sanctions(p_org uuid, p_include_finished boolean default false)
returns table (id uuid, player_id uuid, player_name text, sport_name text, jersey_number smallint, team_name text,
               reason text, source text, matches_suspended smallint, served integer, remaining integer,
               match_label text, created_at timestamptz, cancelled_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.can(p_org, 'results.manage') or app.can(p_org, 'sports.manage')) then
    raise exception 'Sin autorización para consultar sanciones' using errcode = '42501';
  end if;
  return query
  select * from (
    select s.id, s.player_id, p.first_name || ' ' || p.last_name, p.sport_name, p.jersey_number, t.name,
           s.reason, s.source, s.matches_suspended, app.sanction_served(s.id) as served,
           greatest(s.matches_suspended - app.sanction_served(s.id), 0) as remaining,
           case when m.id is null then null else ht.name || ' vs ' || at.name end,
           s.created_at, s.cancelled_at
    from public.sanctions s
    join public.players p on p.id = s.player_id
    left join public.teams t on t.id = p.team_id
    left join public.matches m on m.id = s.match_id
    left join public.teams ht on ht.id = m.home_team_id
    left join public.teams at on at.id = m.away_team_id
    where s.organization_id = p_org
  ) x
  where p_include_finished or (x.cancelled_at is null and x.remaining > 0)
  order by x.created_at desc
  limit 1000;
end;
$$;
revoke all on function public.org_sanctions(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.org_sanctions(uuid, boolean) to authenticated;

create function public.add_sanction(p_org uuid, p_player uuid, p_matches integer, p_reason text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not app.can(p_org, 'results.manage') then
    raise exception 'Sin autorización para sancionar' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if p_matches is null or p_matches < 1 or p_matches > 50 then
    raise exception 'La suspensión debe ser de 1 a 50 partidos' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo (3 a 300 caracteres)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.players where id = p_player and organization_id = p_org and status = 'active') then
    raise exception 'El jugador no pertenece a la organización' using errcode = '22023';
  end if;
  insert into public.sanctions (organization_id, player_id, matches_suspended, reason, source, created_by)
  values (p_org, p_player, p_matches, btrim(p_reason), 'manual', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.add_sanction(uuid, uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.add_sanction(uuid, uuid, integer, text) to authenticated;

-- Anular deja el registro (y evita que la generación automática la recree).
create function public.cancel_sanction(p_sanction uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.sanctions where id = p_sanction;
  if v_org is null or not app.can(v_org, 'results.manage') then
    raise exception 'Sin autorización para anular la sanción' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  update public.sanctions set cancelled_at = now(), cancelled_by = auth.uid()
   where id = p_sanction and cancelled_at is null;
end;
$$;
revoke all on function public.cancel_sanction(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cancel_sanction(uuid) to authenticated;

-- Reglas de tarjetas de una competición (mezcla con las demás reglas existentes).
create function public.set_discipline_rules(p_competition uuid, p_red integer, p_double integer, p_every integer, p_yellow integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.competitions where id = p_competition;
  if v_org is null or not app.can(v_org, 'results.manage') then
    raise exception 'Sin autorización para cambiar las reglas' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if p_red not between 0 and 20 or p_double not between 0 and 20 or p_every not between 0 and 20 or p_yellow not between 0 and 20 then
    raise exception 'Usa valores de 0 a 20' using errcode = '22023';
  end if;
  update public.competitions
     set rules = rules || jsonb_build_object('red_card_matches', p_red, 'double_yellow_matches', p_double,
                                             'yellow_cards_for_suspension', p_every, 'yellow_suspension_matches', p_yellow)
   where id = p_competition;
end;
$$;
revoke all on function public.set_discipline_rules(uuid, integer, integer, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.set_discipline_rules(uuid, integer, integer, integer, integer) to authenticated;

create function public.discipline_rules(p_org uuid)
returns table (competition_id uuid, competition_name text, league_name text, red_card_matches integer,
               double_yellow_matches integer, yellow_cards_for_suspension integer, yellow_suspension_matches integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.can(p_org, 'results.manage') or app.can(p_org, 'sports.manage')) then
    raise exception 'Sin autorización' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, l.name,
         app.discipline_rule(c.id, 'red_card_matches', 1), app.discipline_rule(c.id, 'double_yellow_matches', 1),
         app.discipline_rule(c.id, 'yellow_cards_for_suspension', 5), app.discipline_rule(c.id, 'yellow_suspension_matches', 1)
  from public.competitions c
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  where c.organization_id = p_org and c.status = 'active'
  order by l.name, c.name;
end;
$$;
revoke all on function public.discipline_rules(uuid) from public, anon, authenticated, service_role;
grant execute on function public.discipline_rules(uuid) to authenticated;
