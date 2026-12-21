-- SEC-5800 · REVISION-5600 #3. Conservar las reglas de 4700 tras comprobar el permiso.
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
     and exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id <> new.organization_id)
     and not exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id = new.organization_id) then
    raise exception 'Ese perfil de jugador pertenece a otra organización' using errcode = '42501';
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
revoke all on function app.guard_player_league() from public, anon, authenticated, service_role;

-- #4. competitions_writable comparte la función de 0900 con otras tablas.
create or replace function app.enforce_writable() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  -- En UPDATE y DELETE ya se aplicó USING y el tenant es inmutable (0400).
  -- En INSERT, WITH CHECK se ejecuta después de los disparadores BEFORE.
  if tg_table_name = 'competitions' and tg_op = 'INSERT' and app.is_app_user() then
    if not app.can(new.organization_id, 'sports.manage') then
      return new;
    end if;
  end if;
  -- IF anidado: PL/pgSQL no corta la evaluación y otras tablas no tienen "role".
  if tg_table_name = 'memberships' and tg_op = 'INSERT' then
    if new.role = 'owner' and new.user_id = auth.uid()
       and exists (select 1 from public.organizations o where o.id = new.organization_id and o.created_by = auth.uid())
       and not exists (select 1 from public.memberships m where m.organization_id = new.organization_id) then
      return new;
    end if;
  end if;
  if not app.org_is_writable(coalesce(new.organization_id, old.organization_id)) then
    raise exception 'La suscripción de la organización no permite cambios (suspendida, cancelada o pendiente de pago)'
      using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function app.enforce_writable() from public, anon, authenticated, service_role;

-- #9. Una transacción por formulario. RLS y step_up_guard se aplican a cada escritura.
-- El formulario envía todos los campos editables. El id solo lo determina p_id o la BD.
create function public.admin_save_store_product(p_id uuid, p_product jsonb, p_direct_cost_cents bigint)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.store_products%rowtype;
  v_id uuid;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores.' using errcode = '42501';
  end if;
  v := jsonb_populate_record(null::public.store_products, p_product);
  if p_id is null then
    insert into public.store_products (name, sku, description, category_id, unit, public_price_cents,
      min_quantity, benefit_eligible, requires_quote, is_active, sort_order)
    values (v.name, v.sku, v.description, v.category_id, v.unit, v.public_price_cents,
      v.min_quantity, v.benefit_eligible, v.requires_quote, v.is_active, v.sort_order)
    returning id into v_id;
  else
    update public.store_products
       set name = v.name, sku = v.sku, description = v.description, category_id = v.category_id,
           unit = v.unit, public_price_cents = v.public_price_cents, min_quantity = v.min_quantity,
           benefit_eligible = v.benefit_eligible, requires_quote = v.requires_quote,
           is_active = v.is_active, sort_order = v.sort_order
     where id = p_id returning id into v_id;
    if not found then
      raise exception 'Producto inexistente.' using errcode = 'P0002';
    end if;
  end if;

  if p_direct_cost_cents is null then
    delete from public.store_product_costs where product_id = v_id;
  else
    insert into public.store_product_costs (product_id, direct_cost_cents)
    values (v_id, p_direct_cost_cents)
    on conflict (product_id) do update set direct_cost_cents = excluded.direct_cost_cents;
  end if;
  return v_id;
end;
$$;
revoke all on function public.admin_save_store_product(uuid, jsonb, bigint) from public, anon, service_role;
grant execute on function public.admin_save_store_product(uuid, jsonb, bigint) to authenticated;

create function public.admin_save_benefit_program(p_id text, p_program jsonb, p_categories uuid[])
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  v public.benefit_programs%rowtype;
  v_audience text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores.' using errcode = '42501';
  end if;
  v := jsonb_populate_record(null::public.benefit_programs, p_program);
  update public.benefit_programs
     set name = v.name, summary = v.summary, highlights = v.highlights,
         discount_pct = v.discount_pct, membership_price_cents = v.membership_price_cents,
         coming_soon = v.coming_soon, is_active = v.is_active,
         valid_from = v.valid_from, valid_until = v.valid_until
   where id = p_id returning audience into v_audience;
  if not found then
    raise exception 'Programa inexistente.' using errcode = 'P0002';
  end if;

  -- Entrenadores no tiene selector de categorías. Se conserva cualquier asignación previa.
  if v_audience <> 'coach' then
    perform public.admin_set_program_categories(p_id, p_categories);
  end if;
  return p_id;
end;
$$;
revoke all on function public.admin_save_benefit_program(text, jsonb, uuid[]) from public, anon, service_role;
grant execute on function public.admin_save_benefit_program(text, jsonb, uuid[]) to authenticated;
