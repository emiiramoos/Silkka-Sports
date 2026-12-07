-- Importación masiva de jugadores (Excel/CSV ya interpretado en el cliente).
-- Todo o nada: si una fila es inválida no se guarda ninguna. Las filas que ya
-- existen (mismo nombre y apellido en el mismo equipo) se omiten, así que volver
-- a subir el mismo archivo no duplica jugadores.

create function public.import_players(p_org uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb;
  v_index integer := 0;
  v_first text;
  v_last text;
  v_sport text;
  v_team uuid;
  v_number smallint;
  v_birth date;
  v_position text;
  v_email text;
  v_phone text;
  v_new integer;
  v_active integer;
  v_max integer;
  v_inserted integer := 0;
  v_skipped integer := 0;
  v_skipped_rows jsonb := '[]'::jsonb;
begin
  if not app.can(p_org, 'sports.manage') then
    raise exception 'Sin autorización para importar jugadores' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then
    raise exception 'El archivo debe tener entre 1 y 500 jugadores' using errcode = '22023', hint = 'import_size';
  end if;

  -- Serializa con el disparador de límites del plan.
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_org::text, 0));

  create temporary table if not exists pg_temp.import_rows (
    idx integer, first_name text, last_name text, sport_name text, team_id uuid, jersey_number smallint,
    birthdate date, position text, email text, phone text
  ) on commit drop;
  truncate pg_temp.import_rows;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Fila %: formato inválido', v_index using errcode = '22023', hint = 'import_row';
    end if;
    v_first := nullif(btrim(regexp_replace(coalesce(v_row->>'first_name', ''), '\s+', ' ', 'g')), '');
    v_last := nullif(btrim(regexp_replace(coalesce(v_row->>'last_name', ''), '\s+', ' ', 'g')), '');
    v_sport := nullif(btrim(coalesce(v_row->>'sport_name', '')), '');
    v_email := nullif(lower(btrim(coalesce(v_row->>'email', ''))), '');
    v_phone := nullif(btrim(coalesce(v_row->>'phone', '')), '');
    v_position := nullif(btrim(coalesce(v_row->>'position', '')), '');
    if v_first is null or char_length(v_first) > 80 then
      raise exception 'Fila %: falta el nombre o es demasiado largo', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_last is null or char_length(v_last) > 80 then
      raise exception 'Fila %: falta el apellido o es demasiado largo', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_sport is not null and char_length(v_sport) > 40 then
      raise exception 'Fila %: el apodo es demasiado largo (máximo 40)', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_position is not null and v_position not in ('POR', 'DEF', 'MED', 'DEL') then
      raise exception 'Fila %: posición inválida', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
      raise exception 'Fila %: correo inválido', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_phone is not null and char_length(v_phone) > 30 then
      raise exception 'Fila %: teléfono inválido', v_index using errcode = '22023', hint = 'import_row';
    end if;
    begin
      v_team := (v_row->>'team_id')::uuid;
      v_number := nullif(v_row->>'jersey_number', '')::smallint;
      v_birth := nullif(v_row->>'birthdate', '')::date;
    exception when others then
      raise exception 'Fila %: equipo, número o fecha con formato inválido', v_index using errcode = '22023', hint = 'import_row';
    end;
    if v_number is not null and (v_number < 0 or v_number > 99) then
      raise exception 'Fila %: el número debe estar entre 0 y 99', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_birth is not null and (v_birth > current_date or v_birth < date '1900-01-01') then
      raise exception 'Fila %: fecha de nacimiento inválida', v_index using errcode = '22023', hint = 'import_row';
    end if;
    if v_team is null or not exists (select 1 from public.teams t where t.id = v_team and t.organization_id = p_org and t.status = 'active') then
      raise exception 'Fila %: el equipo no pertenece a la organización', v_index using errcode = '22023', hint = 'import_row';
    end if;
    insert into pg_temp.import_rows values (v_index, v_first, v_last, v_sport, v_team, v_number, v_birth, v_position, v_email, v_phone);
  end loop;

  -- Duplicados dentro del mismo archivo.
  select a.idx into v_index from pg_temp.import_rows a join pg_temp.import_rows b
    on a.team_id = b.team_id and a.idx > b.idx
   and lower(a.first_name) = lower(b.first_name) and lower(a.last_name) = lower(b.last_name)
   order by a.idx limit 1;
  if found then
    raise exception 'Fila %: el jugador está repetido en el archivo', v_index using errcode = '22023', hint = 'import_duplicate';
  end if;

  -- Omitir jugadores que ya existen en ese equipo.
  with existing as (
    select r.idx from pg_temp.import_rows r
    where exists (select 1 from public.players p where p.organization_id = p_org and p.team_id = r.team_id
                    and p.status = 'active'
                    and lower(p.first_name) = lower(r.first_name) and lower(p.last_name) = lower(r.last_name))
  ), removed as (
    delete from pg_temp.import_rows r using existing e where r.idx = e.idx returning r.idx
  )
  select count(*), coalesce(jsonb_agg(idx order by idx), '[]'::jsonb) into v_skipped, v_skipped_rows from removed;

  -- Número repetido dentro del mismo equipo (en el archivo o con la plantilla actual).
  select a.idx into v_index from pg_temp.import_rows a
   where a.jersey_number is not null and (
     exists (select 1 from pg_temp.import_rows b where b.team_id = a.team_id and b.jersey_number = a.jersey_number and b.idx < a.idx)
     or exists (select 1 from public.players p where p.organization_id = p_org and p.team_id = a.team_id
                  and p.status = 'active' and p.jersey_number = a.jersey_number))
   order by a.idx limit 1;
  if found then
    raise exception 'Fila %: ese número ya lo usa otro jugador del equipo', v_index using errcode = '22023', hint = 'import_jersey';
  end if;

  -- Cupo del plan antes de insertar (el disparador lo vuelve a comprobar por fila).
  select count(*) into v_new from pg_temp.import_rows;
  select p.max_players into v_max from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.organization_id = p_org;
  select count(*) into v_active from public.players where organization_id = p_org and status = 'active';
  if v_max is not null and v_active + v_new > v_max then
    raise exception 'Tu plan permite % jugadores: tienes % y el archivo agrega %', v_max, v_active, v_new
      using errcode = 'P0001', hint = 'plan_limit_players';
  end if;

  insert into public.players (organization_id, team_id, first_name, last_name, sport_name, jersey_number,
                              birthdate, position, email, phone)
  select p_org, team_id, first_name, last_name, sport_name, jersey_number, birthdate, position, email, phone
    from pg_temp.import_rows order by idx;
  get diagnostics v_inserted = row_count;

  return jsonb_build_object('inserted', v_inserted, 'skipped', v_skipped, 'skipped_rows', v_skipped_rows);
end;
$$;
revoke all on function public.import_players(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.import_players(uuid, jsonb) to authenticated;
