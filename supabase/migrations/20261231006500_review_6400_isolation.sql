-- SEC-6400 · Arreglos de la revisión cruzada de GPT (docs/pedidos/REVISION-6400.md): aislamiento y partidos.
--
-- #10 #12 Quien no pertenece a una organización recibe siempre el rechazo de RLS al escribir en ella, antes
--         de que otro disparador consulte su suscripción, sus partidos o sus sedes.
-- #11 Un atleta de otra organización y uno que no existe dan la misma respuesta.
-- #13 Un comprador que ya no pertenece a la organización ve su pago, no el nombre actual de la organización.
-- #15 El árbitro no se cambia en un partido empezado, tampoco con una escritura directa.
-- #16 Un evento espera a que termine la aprobación del acta y vuelve a leer su estado.

-- ── #10 #12 ─────────────────────────────────────────────────────────────────────────────────
-- Los disparadores BEFORE corren antes que la política de inserción. Este va primero (por nombre) y
-- responde igual que RLS. No abre nada: la política sigue aplicándose a quien sí pertenece.
create function app.reject_outsider() returns trigger
language plpgsql stable security definer set search_path = ''
as $$
begin
  if app.is_app_user() and not app.is_platform_admin()
     and not exists (select from public.memberships m where m.organization_id = new.organization_id and m.user_id = auth.uid())
     and not exists (select from public.referees r where r.organization_id = new.organization_id and r.user_id = auth.uid()) then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.reject_outsider() from public, anon, authenticated, service_role;

do $$
declare v_table text;
begin
  foreach v_table in array array['announcements', 'competitions', 'finance_entries', 'match_checkins', 'match_events', 'matches',
    'referees', 'sanctions', 'seasons', 'sponsors', 'venue_availability', 'venues'] loop
    execute format('create trigger a_outsider before insert on public.%I for each row execute function app.reject_outsider()', v_table);
  end loop;
end;
$$;

-- ── #11 ─────────────────────────────────────────────────────────────────────────────────────
create or replace function app.guard_player_league() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_team text;
  v_league_name text;
begin
  -- Como en las políticas de 1200, solo el gestor deportivo puede consultar el destino.
  if app.is_app_user() then
    if tg_op = 'UPDATE' and new.organization_id is distinct from old.organization_id then
      return new;
    end if;
    if not app.can(new.organization_id, 'sports.manage') then
      return new;
    end if;
  end if;

  if (tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id)
     and current_setting('app.registration_athlete', true) is distinct from new.athlete_id::text
     and not exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id = new.organization_id)
     -- Ajeno o inexistente: la misma respuesta. Uno recién creado existe y todavía no tiene fichas.
     and (exists (select 1 from public.players p where p.athlete_id = new.athlete_id)
       or not exists (select 1 from public.athletes a where a.id = new.athlete_id)) then
    raise exception 'Ese perfil de jugador no está disponible en esta organización' using errcode = '42501';
  end if;
  if new.status <> 'active' or new.team_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = new.status and old.team_id is not distinct from new.team_id
     and old.athlete_id = new.athlete_id then
    return new;
  end if;
  -- Equipo de otra organización: lo rechaza la FK (organization_id, team_id) sin nombrar nada ajeno.
  select t.league_id into v_league from public.teams t
   where t.id = new.team_id and t.organization_id = new.organization_id;
  if not found then
    return new;
  end if;
  -- Serializa las altas simultáneas de la misma persona.
  perform pg_advisory_xact_lock(hashtextextended('athlete:' || new.athlete_id::text, 0));
  -- La liga es de esta organización, así que el conflicto (si hay) también.
  select t.name, l.name into v_team, v_league_name
    from public.players p
    join public.teams t on t.id = p.team_id
    join public.leagues l on l.id = t.league_id
   where p.athlete_id = new.athlete_id and p.id <> new.id and p.status = 'active'
     and p.organization_id = new.organization_id and t.league_id = v_league
   limit 1;
  if found then
    raise exception '% % ya juega en % (%). En una misma liga solo puede estar en un equipo a la vez: usa Transferir para cambiarlo de equipo',
      new.first_name, new.last_name, v_team, v_league_name using errcode = 'P0001', hint = 'player_same_league';
  end if;
  return new;
end;
$$;

-- ── #13 ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.my_paid_orders()
returns table (id uuid, kind text, amount_cents bigint, organization_id uuid, organization_name text, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.kind, o.amount_cents, o.organization_id, coalesce(org.name::text, o.params ->> 'p_organization'), o.paid_at
  from public.payment_orders o
  left join public.organizations org on org.id = o.organization_id
    and exists (select from public.memberships m where m.organization_id = org.id and m.user_id = auth.uid())
  where o.user_id = auth.uid() and o.status = 'paid'
  order by o.paid_at
$$;

-- ── #15 ─────────────────────────────────────────────────────────────────────────────────────
create function app.guard_match_referee() returns trigger
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and new.referee_id is distinct from old.referee_id
     and old.status not in ('scheduled', 'suspended')
     -- Al borrar un árbitro, la FK vacía la referencia de sus partidos jugados.
     and not (new.referee_id is null and not exists (select from public.referees r where r.id = old.referee_id)) then
    raise exception 'Solo se cambia el árbitro de un partido que no ha empezado' using errcode = 'P0001', hint = 'match_started';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_match_referee() from public, anon, authenticated, service_role;
create trigger matches_guard_referee before update of referee_id on public.matches
  for each row execute function app.guard_match_referee();

-- ── #16 ─────────────────────────────────────────────────────────────────────────────────────
create or replace function app.protect_official_events() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_status public.match_status;
begin
  if auth.uid() is null or current_setting('silkka.result_rpc', true) = 'on' then
    return coalesce(new, old);
  end if;
  -- `for share`: si se está aprobando el acta, espera y lee el estado definitivo.
  select status into v_status from public.matches where id = coalesce(new.match_id, old.match_id) for share;
  if v_status in ('approved', 'forfeit') then
    raise exception 'Los eventos de un partido con resultado oficial no se modifican directamente' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
