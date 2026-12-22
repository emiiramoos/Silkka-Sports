-- T-37 · Editor de reglas. Cada liga parte de las Reglas de Juego de IFAB (Fútbol 11) o de la sugerencia de
-- Silkka (Fútbol 7 y rápido) y cambia lo que no aplique. Un torneo puede tener sus propias excepciones.
--
-- * Solo se guarda lo que cambia: competitions.rules.rulebook → leagues.settings.rulebook → app.rulebook_defaults.
-- * El tiempo de juego y las tarjetas conservan sus claves de siempre: ya las usan el reloj y las sanciones.
-- * `matches.rulebook` guarda las reglas con las que empezó el partido: cambiarlas después no toca su acta.
-- * Los mismos valores están en packages/shared/src/rulebook.ts; `rulebook.test.ts` compara los dos.

create function app.rulebook_defaults(p_modality public.modality) returns jsonb
language sql immutable set search_path = ''
as $$
  select case p_modality::text
    when 'f11' then '{"players": 11, "min_players": 7, "substitutions": 5, "unlimited_substitutions": false, "return_substitutions": false,
      "half_time_minutes": 15, "offside": true, "goalkeeper_seconds": 8, "restart_seconds": 5, "sin_bin_minutes": 0, "wait_minutes": 15, "ball_size": 5, "notes": []}'::jsonb
    when 'f7' then '{"players": 7, "min_players": 5, "substitutions": 5, "unlimited_substitutions": true, "return_substitutions": true,
      "half_time_minutes": 10, "offside": false, "goalkeeper_seconds": 8, "restart_seconds": 5, "sin_bin_minutes": 0, "wait_minutes": 15, "ball_size": 5, "notes": []}'::jsonb
    else '{"players": 6, "min_players": 4, "substitutions": 5, "unlimited_substitutions": true, "return_substitutions": true,
      "half_time_minutes": 5, "offside": false, "goalkeeper_seconds": 5, "restart_seconds": 5, "sin_bin_minutes": 2, "wait_minutes": 10, "ball_size": 5, "notes": []}'::jsonb end
$$;
revoke all on function app.rulebook_defaults(public.modality) from public, anon, authenticated, service_role;

create function app.check_rulebook(p_rules jsonb) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  r record;
  c_limits constant jsonb := '{"players": [3, 11], "min_players": [2, 11], "substitutions": [0, 20], "half_time_minutes": [0, 30],
    "goalkeeper_seconds": [3, 30], "restart_seconds": [0, 30], "sin_bin_minutes": [0, 20], "wait_minutes": [0, 60], "ball_size": [3, 5]}';
begin
  if jsonb_typeof(p_rules) is distinct from 'object' then
    raise exception 'Reglas no válidas.' using errcode = '22023';
  end if;
  for r in select key, value from jsonb_each(p_rules) loop
    if c_limits ? r.key then
      if jsonb_typeof(r.value) <> 'number' or r.value::text !~ '^[0-9]{1,2}$'
         or r.value::text::integer not between (c_limits -> r.key ->> 0)::integer and (c_limits -> r.key ->> 1)::integer then
        raise exception 'Revisa los valores de las reglas.' using errcode = '22023';
      end if;
    elsif r.key in ('unlimited_substitutions', 'return_substitutions', 'offside') then
      if jsonb_typeof(r.value) <> 'boolean' then
        raise exception 'Revisa los valores de las reglas.' using errcode = '22023';
      end if;
    elsif r.key = 'notes' then
      if jsonb_typeof(r.value) <> 'array' or jsonb_array_length(r.value) > 12 or exists (
          select from jsonb_array_elements(r.value) n where jsonb_typeof(n) <> 'string'
            or char_length(btrim(n #>> '{}')) not between 3 and 200 or (n #>> '{}') ~ '[[:cntrl:]]') then
        raise exception 'Escribe hasta 12 reglas propias, de 3 a 200 caracteres cada una.' using errcode = '22023';
      end if;
    else
      raise exception 'Regla desconocida.' using errcode = '22023';
    end if;
  end loop;
end;
$$;
revoke all on function app.check_rulebook(jsonb) from public, anon, authenticated, service_role;

-- El reglamento solo cambia con `save_rulebook`: guardar otra pantalla abierta desde antes no lo pisa.
create function app.guard_rulebook() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_col text := case when tg_table_name = 'leagues' then 'settings' else 'rules' end;
  v_new jsonb := coalesce(to_jsonb(new) -> v_col, '{}'::jsonb);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) -> v_col -> 'rulebook' end;
begin
  if app.is_app_user() and coalesce(current_setting('silkka.rulebook', true), '') = '' then
    v_new := v_new - 'rulebook' || case when v_old is null then '{}'::jsonb else jsonb_build_object('rulebook', v_old) end;
  elsif v_new ? 'rulebook' then
    perform app.check_rulebook(v_new -> 'rulebook');
  end if;
  -- Una liga nueva de Fútbol 11 empieza con los 90 minutos de las Reglas de Juego.
  if tg_table_name = 'leagues' and tg_op = 'INSERT' and to_jsonb(new) ->> 'modality' = 'f11' and not v_new ? 'play_minutes' then
    v_new := v_new || '{"play_minutes": 90}';
  end if;
  if v_new is distinct from to_jsonb(new) -> v_col then
    new := jsonb_populate_record(new, jsonb_build_object(v_col, v_new));
  end if;
  return new;
end;
$$;
revoke all on function app.guard_rulebook() from public, anon, authenticated, service_role;
create trigger leagues_guard_rulebook before insert or update of settings on public.leagues
  for each row execute function app.guard_rulebook();
create trigger competitions_guard_rulebook before insert or update of rules on public.competitions
  for each row execute function app.guard_rulebook();

-- Reglas completas de un torneo, ya resueltas.
create function app.competition_rulebook(p_competition uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select app.rulebook_defaults(l.modality) || coalesce(l.settings -> 'rulebook', '{}'::jsonb) || coalesce(c.rules -> 'rulebook', '{}'::jsonb)
    || jsonb_build_object('modality', l.modality,
      'play_minutes', least(120, greatest(20, coalesce(
        case when c.rules ->> 'play_minutes' ~ '^\d{1,3}$' then (c.rules ->> 'play_minutes')::integer end,
        case when l.settings ->> 'play_minutes' ~ '^\d{1,3}$' then (l.settings ->> 'play_minutes')::integer end, 60))),
      'red_card_matches', app.discipline_rule(c.id, 'red_card_matches', 1),
      'double_yellow_matches', app.discipline_rule(c.id, 'double_yellow_matches', 1),
      'yellow_cards_for_suspension', app.discipline_rule(c.id, 'yellow_cards_for_suspension', 5),
      'yellow_suspension_matches', app.discipline_rule(c.id, 'yellow_suspension_matches', 1))
  from public.competitions c
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  where c.id = p_competition
$$;
revoke all on function app.competition_rulebook(uuid) from public, anon, authenticated, service_role;

-- ── Reglas con las que se jugó cada partido ─────────────────────────────────────────────────
alter table public.matches add column rulebook jsonb;
comment on column public.matches.rulebook is 'Reglas del torneo cuando empezó el partido. Las pone la base; nadie las escribe.';

create function app.keep_match_rulebook() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.rulebook := case when tg_op = 'UPDATE' then old.rulebook end;
  if new.status in ('scheduled', 'cancelled') then
    new.rulebook := null;
  elsif new.rulebook is null and new.status in ('in_progress', 'submitted', 'approved')
    and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    new.rulebook := app.competition_rulebook(new.competition_id);
  end if;
  return new;
end;
$$;
revoke all on function app.keep_match_rulebook() from public, anon, authenticated, service_role;
create trigger matches_keep_rulebook before insert or update of status, rulebook on public.matches
  for each row execute function app.keep_match_rulebook();

create function public.match_rulebook(p_match uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v public.matches;
begin
  select * into v from public.matches where id = p_match;
  if v.id is null or not (app.is_org_member(v.organization_id) or app.is_assigned_referee(p_match) or app.is_platform_admin()) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  -- Un partido jugado antes de existir el reglamento no lo tiene: no se le atribuyen las reglas de hoy.
  if v.status in ('in_progress', 'submitted', 'approved', 'forfeit', 'suspended') then return v.rulebook; end if;
  return app.competition_rulebook(v.competition_id);
end;
$$;
revoke all on function public.match_rulebook(uuid) from public, anon, service_role;
grant execute on function public.match_rulebook(uuid) to authenticated;

-- ── Guardar ─────────────────────────────────────────────────────────────────────────────────
-- `p_rules` trae solo lo que cambia. En una liga, el tiempo de juego y las tarjetas van siempre; en un torneo,
-- lo que falte vuelve a heredarse de su liga.
create function public.save_rulebook(p_league uuid, p_competition uuid, p_rules jsonb) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_modality public.modality;
  v_settings jsonb;
  v_base jsonb;
  v_rulebook jsonb;
  v_full jsonb;
  v_shared jsonb := '{}';
  v_key text;
  v_min integer;
  v_max integer;
  c_shared constant text[] := array['play_minutes', 'red_card_matches', 'double_yellow_matches', 'yellow_cards_for_suspension', 'yellow_suspension_matches'];
begin
  select l.organization_id, l.modality, l.settings into v_org, v_modality, v_settings from public.leagues l where l.id = p_league;
  if v_org is null or not app.can(v_org, 'sports.manage') or (p_competition is not null and not exists (
      select from public.competitions c join public.seasons s on s.id = c.season_id where c.id = p_competition and s.league_id = p_league)) then
    raise exception 'Sin autorización para cambiar las reglas' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object' or length(p_rules::text) > 6000 then
    raise exception 'Reglas no válidas.' using errcode = '22023';
  end if;
  foreach v_key in array c_shared loop
    v_min := case v_key when 'play_minutes' then 20 else 0 end;
    v_max := case v_key when 'play_minutes' then 120 else 20 end;
    if p_rules ? v_key then
      if jsonb_typeof(p_rules -> v_key) <> 'number' or (p_rules ->> v_key) !~ '^[0-9]{1,3}$'
         or (p_rules ->> v_key)::integer not between v_min and v_max then
        raise exception 'Revisa los valores de las reglas.' using errcode = '22023';
      end if;
      v_shared := v_shared || jsonb_build_object(v_key, p_rules -> v_key);
    elsif p_competition is null then
      raise exception 'Faltan el tiempo de juego o las tarjetas.' using errcode = '22023';
    end if;
  end loop;
  v_rulebook := p_rules - c_shared;
  perform app.check_rulebook(v_rulebook);
  v_base := app.rulebook_defaults(v_modality) || case when p_competition is null then '{}'::jsonb else coalesce(v_settings -> 'rulebook', '{}'::jsonb) end;
  v_full := v_base || v_rulebook;
  if (v_full ->> 'min_players')::integer > (v_full ->> 'players')::integer then
    raise exception 'El mínimo para jugar no puede pasar de los jugadores en cancha.' using errcode = '22023';
  end if;
  -- Lo que es igual a la base no se guarda: si la base cambia, lo hereda.
  select coalesce(jsonb_object_agg(key, value), '{}') into v_rulebook from jsonb_each(v_rulebook) where value is distinct from v_base -> key;

  perform set_config('silkka.rulebook', 'on', true);
  if p_competition is null then
    update public.leagues set settings = settings || v_shared || jsonb_build_object('rulebook', v_rulebook) where id = p_league;
  else
    update public.competitions set rules = (rules - c_shared) || v_shared || jsonb_build_object('rulebook', v_rulebook)
      -- La cancha se reserva para el partido y su descanso, como en el armador.
      || case when v_shared ? 'play_minutes' and coalesce(rules ->> 'match_duration_minutes', '') ~ '^[0-9]{1,3}$'
           then jsonb_build_object('match_duration_minutes', greatest((rules ->> 'match_duration_minutes')::integer, (v_shared ->> 'play_minutes')::integer + 10))
           else '{}'::jsonb end
    where id = p_competition;
  end if;
  perform set_config('silkka.rulebook', '', true);
end;
$$;
revoke all on function public.save_rulebook(uuid, uuid, jsonb) from public, anon, service_role;
grant execute on function public.save_rulebook(uuid, uuid, jsonb) to authenticated;
