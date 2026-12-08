-- T-26 · Gestión de jugadores: editar, transferir, dar de baja/reactivar y borrar.
--
-- Reglas:
-- * Editar valida lo mismo que la importación (nombre, apodo, número único en el equipo).
-- * Transferir = cambiar de equipo. El historial lo guarda el disparador
--   players_team_history; goles y tarjetas ya registrados se quedan con el equipo
--   anterior y las suspensiones siguen al jugador. La membresía de la cuenta del
--   jugador se mueve al equipo nuevo y las invitaciones pendientes se revocan.
-- * Dar de baja (status = archived) conserva todo el historial y libera el cupo
--   del plan. Reactivar vuelve a comprobar el cupo y el número.
-- * La foto vive en Storage: si el jugador tiene foto, delete_player responde
--   player_has_photo y el cliente la quita (removePlayerPhoto) antes de reintentar.
-- * Borrar solo se permite si el jugador no tiene historial (eventos, registros
--   en partido, sanciones, credenciales o movimientos de dinero). Si lo tiene,
--   se pide darlo de baja.

create function app.player_jersey_taken(p_org uuid, p_team uuid, p_number smallint, p_player uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_number is not null and p_team is not null and exists (
    select 1 from public.players p
    where p.organization_id = p_org and p.team_id = p_team and p.status = 'active'
      and p.jersey_number = p_number and p.id <> p_player);
$$;
revoke all on function app.player_jersey_taken(uuid, uuid, smallint, uuid) from public, anon, authenticated, service_role;

-- Carga el jugador y comprueba permiso y suscripción. Bloquea la fila.
create function app.player_for_management(p_player uuid) returns public.players
language plpgsql security definer set search_path = ''
as $$
declare
  v_player public.players%rowtype;
begin
  select * into v_player from public.players where id = p_player for update;
  if not found or not app.can(v_player.organization_id, 'sports.manage') then
    raise exception 'Jugador no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_player.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return v_player;
end;
$$;
revoke all on function app.player_for_management(uuid) from public, anon, authenticated, service_role;

-- Mueve la cuenta vinculada del jugador al equipo nuevo (o la quita si p_team es null)
-- y revoca invitaciones de jugador pendientes para este perfil.
create function app.player_move_access(p_player public.players, p_team uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.invitations set revoked_at = now()
   where organization_id = p_player.organization_id and player_id = p_player.id
     and accepted_at is null and revoked_at is null;

  select a.user_id into v_user from public.athletes a where a.id = p_player.athlete_id;
  if v_user is null or p_player.team_id is null then
    return;
  end if;
  if p_team is null then
    delete from public.memberships
     where organization_id = p_player.organization_id and user_id = v_user and role = 'player' and team_id = p_player.team_id;
  elsif exists (select 1 from public.memberships
                 where organization_id = p_player.organization_id and user_id = v_user and role = 'player' and team_id = p_team) then
    delete from public.memberships
     where organization_id = p_player.organization_id and user_id = v_user and role = 'player' and team_id = p_player.team_id;
  else
    update public.memberships set team_id = p_team
     where organization_id = p_player.organization_id and user_id = v_user and role = 'player' and team_id = p_player.team_id;
  end if;
end;
$$;
revoke all on function app.player_move_access(public.players, uuid) from public, anon, authenticated, service_role;

create function public.update_player(p_player uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_first text;
  v_last text;
  v_sport text;
  v_number smallint;
  v_position text;
  v_birth date;
  v_team uuid;
  v_transferred boolean;
begin
  v_player := app.player_for_management(p_player);
  if v_player.status <> 'active' then
    raise exception 'Reactiva al jugador antes de editarlo' using errcode = 'P0001', hint = 'player_archived';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;

  v_first := case when p_data ? 'first_name'
    then nullif(btrim(regexp_replace(coalesce(p_data->>'first_name', ''), '\s+', ' ', 'g')), '') else v_player.first_name end;
  v_last := case when p_data ? 'last_name'
    then nullif(btrim(regexp_replace(coalesce(p_data->>'last_name', ''), '\s+', ' ', 'g')), '') else v_player.last_name end;
  v_sport := case when p_data ? 'sport_name' then nullif(btrim(coalesce(p_data->>'sport_name', '')), '') else v_player.sport_name end;
  v_position := case when p_data ? 'position' then nullif(btrim(coalesce(p_data->>'position', '')), '') else v_player.position end;
  begin
    v_number := case when p_data ? 'jersey_number' then nullif(p_data->>'jersey_number', '')::smallint else v_player.jersey_number end;
    v_birth := case when p_data ? 'birthdate' then nullif(p_data->>'birthdate', '')::date else v_player.birthdate end;
    v_team := case when p_data ? 'team_id' then nullif(p_data->>'team_id', '')::uuid else v_player.team_id end;
  exception when others then
    raise exception 'Equipo, número o fecha con formato inválido' using errcode = '22023', hint = 'player_invalid';
  end;

  if v_first is null or char_length(v_first) > 80 then
    raise exception 'Falta el nombre o es demasiado largo' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_last is null or char_length(v_last) > 80 then
    raise exception 'Falta el apellido o es demasiado largo' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_sport is not null and char_length(v_sport) > 40 then
    raise exception 'El apodo es demasiado largo (máximo 40)' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_position is not null and v_position not in ('POR', 'DEF', 'MED', 'DEL') then
    raise exception 'Posición inválida' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_number is not null and (v_number < 0 or v_number > 99) then
    raise exception 'El número debe estar entre 0 y 99' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_birth is not null and (v_birth > current_date or v_birth < date '1900-01-01') then
    raise exception 'Fecha de nacimiento inválida' using errcode = '22023', hint = 'player_invalid';
  end if;
  if v_team is null then
    raise exception 'Elige el equipo' using errcode = '22023', hint = 'player_invalid';
  end if;
  v_transferred := v_team is distinct from v_player.team_id;
  if v_transferred and not exists (select 1 from public.teams t
       where t.id = v_team and t.organization_id = v_player.organization_id and t.status = 'active') then
    raise exception 'El equipo no pertenece a la organización o está dado de baja' using errcode = '22023', hint = 'player_invalid';
  end if;
  if app.player_jersey_taken(v_player.organization_id, v_team, v_number, v_player.id) then
    raise exception 'El número % ya lo usa otro jugador del equipo', v_number using errcode = '22023', hint = 'player_jersey';
  end if;
  if v_transferred and exists (select 1 from public.players p
       where p.organization_id = v_player.organization_id and p.team_id = v_team and p.status = 'active' and p.id <> v_player.id
         and lower(p.first_name) = lower(v_first) and lower(p.last_name) = lower(v_last)) then
    raise exception 'Ya hay un jugador con ese nombre en el equipo' using errcode = '22023', hint = 'player_duplicate';
  end if;

  if v_transferred then
    perform app.player_move_access(v_player, v_team);
  end if;

  update public.players set first_name = v_first, last_name = v_last, sport_name = v_sport,
         jersey_number = v_number, position = v_position, birthdate = v_birth, team_id = v_team
   where id = v_player.id;

  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v_player.organization_id, auth.uid(), case when v_transferred then 'player.transfer' else 'player.update' end,
          'players', v_player.id::text,
          case when v_transferred then jsonb_build_object('from_team', v_player.team_id, 'to_team', v_team) else null end);

  return jsonb_build_object('transferred', v_transferred);
end;
$$;
revoke all on function public.update_player(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.update_player(uuid, jsonb) to authenticated;

create function public.set_player_active(p_player uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_player public.players%rowtype;
begin
  if p_active is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  v_player := app.player_for_management(p_player);
  if (v_player.status = 'active') = p_active then
    return;
  end if;
  if p_active then
    -- Serializa con el disparador de límites del plan (lo vuelve a comprobar).
    perform pg_advisory_xact_lock(hashtextextended('plan:' || v_player.organization_id::text, 0));
    if v_player.team_id is null or not exists (select 1 from public.teams t
         where t.id = v_player.team_id and t.organization_id = v_player.organization_id and t.status = 'active') then
      raise exception 'Su equipo ya no está activo: transfiérelo a otro equipo después de reactivarlo' using errcode = 'P0001', hint = 'player_team_inactive';
    end if;
    if app.player_jersey_taken(v_player.organization_id, v_player.team_id, v_player.jersey_number, v_player.id) then
      raise exception 'El número % ya lo usa otro jugador del equipo; cámbialo antes de reactivarlo', v_player.jersey_number
        using errcode = '22023', hint = 'player_jersey';
    end if;
    update public.players set status = 'active' where id = v_player.id;
  else
    perform app.player_move_access(v_player, null);
    update public.players set status = 'archived' where id = v_player.id;
  end if;
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id)
  values (v_player.organization_id, auth.uid(), case when p_active then 'player.reactivate' else 'player.archive' end,
          'players', v_player.id::text);
end;
$$;
revoke all on function public.set_player_active(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_player_active(uuid, boolean) to authenticated;

create function public.delete_player(p_player uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_user uuid;
begin
  v_player := app.player_for_management(p_player);
  if exists (select 1 from public.match_events e where e.organization_id = v_player.organization_id
               and (e.player_id = v_player.id or e.related_player_id = v_player.id))
     or exists (select 1 from public.match_checkins c where c.organization_id = v_player.organization_id and c.player_id = v_player.id)
     or exists (select 1 from public.sanctions s where s.organization_id = v_player.organization_id and s.player_id = v_player.id)
     or exists (select 1 from public.player_credentials c where c.organization_id = v_player.organization_id and c.player_id = v_player.id)
     or exists (select 1 from public.finance_entries f where f.organization_id = v_player.organization_id and f.player_id = v_player.id) then
    raise exception 'Este jugador ya tiene historial (partidos, tarjetas, credencial o pagos). Dalo de baja para conservarlo.'
      using errcode = 'P0001', hint = 'player_has_history';
  end if;
  if v_player.photo_path is not null then
    raise exception 'Quita primero la foto del jugador' using errcode = 'P0001', hint = 'player_has_photo';
  end if;

  perform app.player_move_access(v_player, null);
  delete from public.players where id = v_player.id;

  -- La identidad deportiva global solo se borra si quedó huérfana y nadie la reclamó.
  select a.user_id into v_user from public.athletes a where a.id = v_player.athlete_id;
  if v_user is null and not exists (select 1 from public.players p where p.athlete_id = v_player.athlete_id)
     and not exists (select 1 from public.player_plus_memberships m where m.athlete_id = v_player.athlete_id) then
    delete from public.athletes where id = v_player.athlete_id;
  end if;

  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id)
  values (v_player.organization_id, auth.uid(), 'player.delete', 'players', v_player.id::text);
end;
$$;
revoke all on function public.delete_player(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_player(uuid) to authenticated;
