-- =============================================================================
-- Silkka Sports — 2400 Torneos por plan, torneo extra y credenciales por torneo
-- (decisiones del propietario, 2026-12-08; T-28 y T-29).
--
-- * Ligas ilimitadas en todos los planes (max_active_leagues nulo = sin límite).
-- * Lo que limita el plan son los torneos (competiciones) EN CURSO al mismo
--   tiempo: Starter 1, Pro 3, Elite 10. Un torneo terminado (con campeón o
--   cerrado con "Terminar torneo") o archivado libera su lugar y queda como
--   registro en el panel.
-- * Un torneo por encima del límite se paga aparte: $300 MXN con IVA incluido,
--   pago único (simulado hasta Stripe). El torneo extra queda ligado al torneo
--   que lo usa y no se reutiliza aunque ese torneo se borre.
-- * Credenciales: cada torneo (también el extra) trae las credenciales incluidas
--   del plan. El cupo incluido de los últimos 12 meses es
--   included_credentials × torneos que cuentan (en curso, o jugados: con al menos
--   un partido oficial). Un torneo creado y archivado sin jugar no suma.
-- * Un partido de un torneo terminado o archivado ya no se puede iniciar.
-- Precios y límites viven en `plans`.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Planes
-- ---------------------------------------------------------------------------
alter table public.plans alter column max_active_leagues drop not null;
alter table public.plans
  add column max_active_competitions integer check (max_active_competitions is null or max_active_competitions > 0),
  add column extra_competition_price_cents integer not null default 30000 check (extra_competition_price_cents > 0);
comment on column public.plans.max_active_leagues is 'Ligas activas permitidas. Nulo = ilimitadas (decisión del propietario, 2026-12-08).';
comment on column public.plans.max_active_competitions is 'Torneos en curso al mismo tiempo. Nulo = sin límite.';
comment on column public.plans.extra_competition_price_cents is 'Precio del torneo adicional, pago único, IVA incluido (centavos MXN).';
comment on column public.plans.included_credentials is 'Credenciales incluidas por cada torneo que cuenta en los últimos 12 meses.';

update public.plans set max_active_leagues = null;
update public.plans set max_active_competitions = case id
  when 'organizador' then 1 when 'profesional' then 3 when 'empresarial' then 10 else 1 end;
update public.plans set description = case id
  when 'organizador' then 'Para una liga con un torneo a la vez.'
  when 'profesional' then 'Para organizadores con varios torneos al mismo tiempo.'
  when 'empresarial' then 'Para empresas deportivas con muchos torneos y sedes.'
  else description end;

-- ---------------------------------------------------------------------------
-- 2. Torneos extra (compras)
-- ---------------------------------------------------------------------------
create table public.competition_extras (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  price_cents     integer not null check (price_cents > 0),
  currency        char(3) not null default 'MXN',
  provider        text not null default 'simulated' check (provider in ('simulated', 'stripe')),
  status          text not null default 'paid' check (status in ('pending', 'paid', 'cancelled')),
  purchased_by    uuid references auth.users (id) on delete set null,
  competition_id  uuid,          -- informativo: sin FK para que borrar el torneo no libere la compra
  used_at         timestamptz,
  created_at      timestamptz not null default now(),
  check ((competition_id is null) = (used_at is null)),
  unique (organization_id, id)
);
create index competition_extras_free_idx on public.competition_extras (organization_id, created_at)
  where status = 'paid' and used_at is null;

alter table public.competition_extras enable row level security;
alter table public.competition_extras force row level security;
create trigger competition_extras_immutable_tenant before update of organization_id on public.competition_extras
  for each row execute function app.immutable_tenant();
create trigger competition_extras_audit after insert or update or delete on public.competition_extras
  for each row execute function app.audit_trigger();
revoke all on public.competition_extras from anon;
revoke insert, update, delete, truncate on public.competition_extras from authenticated;
grant select on public.competition_extras to authenticated;
create policy competition_extras_select on public.competition_extras for select to authenticated
  using (app.can(organization_id, 'finance.view') or app.can(organization_id, 'sports.manage')
         or app.is_platform_admin());

alter table public.competitions
  add column extra_id uuid unique references public.competition_extras (id) on delete set null;
comment on column public.competitions.extra_id is 'Torneo extra pagado que ocupa este torneo (no cuenta para el límite del plan).';

-- ---------------------------------------------------------------------------
-- 3. Límite de torneos en curso
-- ---------------------------------------------------------------------------
-- Un torneo está en curso si está activo y no ha terminado.
create function app.competition_slot_usage(p_org uuid, p_exclude uuid default null)
returns table (regular_active integer, extra_active integer, extras_available integer)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*)::integer from public.competitions c
      where c.organization_id = p_org and c.status = 'active' and c.finished_at is null
        and c.extra_id is null and c.id is distinct from p_exclude),
    (select count(*)::integer from public.competitions c
      where c.organization_id = p_org and c.status = 'active' and c.finished_at is null
        and c.extra_id is not null and c.id is distinct from p_exclude),
    (select count(*)::integer from public.competition_extras e
      where e.organization_id = p_org and e.status = 'paid' and e.used_at is null)
$$;
revoke all on function app.competition_slot_usage(uuid, uuid) from public, anon, authenticated, service_role;

create function app.enforce_competition_slots() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer;
  v_usage record;
  v_extra uuid;
begin
  -- Solo este trigger asigna el torneo extra.
  if tg_op = 'INSERT' then
    new.extra_id := null;
  else
    new.extra_id := old.extra_id;
  end if;

  -- Solo cuentan altas activas y reactivaciones de torneos sin terminar.
  if new.status <> 'active' or new.finished_at is not null or new.extra_id is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('plan:' || new.organization_id::text, 0));
  select p.max_active_competitions into v_max
    from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.organization_id = new.organization_id;
  if v_max is null then
    return new;
  end if;

  select * into v_usage from app.competition_slot_usage(new.organization_id, new.id);
  if v_usage.regular_active < v_max then
    return new;
  end if;

  -- Sin lugar en el plan: usa un torneo extra pagado, si hay.
  select e.id into v_extra from public.competition_extras e
   where e.organization_id = new.organization_id and e.status = 'paid' and e.used_at is null
   order by e.created_at, e.id
   limit 1
   for update;
  if v_extra is null then
    raise exception 'Tu plan permite % % en curso al mismo tiempo. Termina uno o compra un torneo extra',
      v_max, case when v_max = 1 then 'torneo' else 'torneos' end
      using errcode = 'P0001', hint = 'plan_limit_competitions';
  end if;
  update public.competition_extras set competition_id = new.id, used_at = now() where id = v_extra;
  new.extra_id := v_extra;
  return new;
end;
$$;
revoke all on function app.enforce_competition_slots() from public, anon, authenticated, service_role;

create trigger competitions_plan_slots before insert or update of status, extra_id on public.competitions
  for each row execute function app.enforce_competition_slots();

-- Ligas ilimitadas: el límite de ligas solo aplica si el plan lo define.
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
    if v_plan.max_active_leagues is not null then
      select count(*) into v_count from public.leagues
        where organization_id = new.organization_id and status = 'active' and id <> new.id;
      if v_count >= v_plan.max_active_leagues then
        raise exception 'Límite de ligas activas del plan alcanzado (%)', v_plan.max_active_leagues
          using errcode = 'P0001', hint = 'plan_limit_leagues';
      end if;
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

-- ---------------------------------------------------------------------------
-- 4. Un partido de un torneo terminado o archivado no se inicia
-- ---------------------------------------------------------------------------
create function app.guard_match_competition_open() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if not (old.status = 'scheduled' and new.status = 'in_progress') then
    return new;
  end if;
  if exists (select 1 from public.competitions c where c.id = new.competition_id
             and (c.status <> 'active' or c.finished_at is not null)) then
    raise exception 'Este torneo ya terminó o está archivado: sus partidos ya no se pueden iniciar'
      using errcode = 'P0001', hint = 'competition_closed';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_match_competition_open() from public, anon, authenticated;
create trigger matches_guard_competition_open before update of status on public.matches
  for each row execute function app.guard_match_competition_open();

-- ---------------------------------------------------------------------------
-- 5. Funciones para el organizador
-- ---------------------------------------------------------------------------
create function public.competition_slots(p_org uuid)
returns table (max_active integer, regular_active integer, extra_active integer, extras_available integer,
               extra_price_cents integer, credentials_per_competition integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.is_org_staff(p_org) or app.can(p_org, 'sports.manage') or app.can(p_org, 'finance.view')
          or app.is_platform_admin()) then
    raise exception 'Sin autorización' using errcode = '42501';
  end if;
  return query
  select p.max_active_competitions, u.regular_active, u.extra_active, u.extras_available,
         p.extra_competition_price_cents, p.included_credentials
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  cross join app.competition_slot_usage(p_org) u
  where s.organization_id = p_org;
end;
$$;

create function public.purchase_extra_competition(p_org uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_price integer;
  v_provider text;
  v_id uuid;
begin
  if not app.can(p_org, 'finance.manage') then
    raise exception 'Solo el propietario o quien registra finanzas puede comprar un torneo extra' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_org::text, 0));
  select p.extra_competition_price_cents, s.provider into v_price, v_provider
    from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  if v_provider is distinct from 'simulated' then
    raise exception 'El cobro con tarjeta aún no está disponible' using errcode = 'P0001';
  end if;
  -- Un torneo extra sin usar a la vez: evita compras duplicadas por doble clic.
  if exists (select 1 from public.competition_extras e
             where e.organization_id = p_org and e.status = 'paid' and e.used_at is null) then
    raise exception 'Ya tienes un torneo extra disponible: crea tu torneo para usarlo'
      using errcode = 'P0001', hint = 'extra_competition_available';
  end if;
  insert into public.competition_extras (organization_id, price_cents, provider, status, purchased_by)
  values (p_org, v_price, 'simulated', 'paid', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Cierra un torneo sin liguilla (o antes de terminarla): libera su lugar en el
-- plan y queda como registro. Los partidos sin jugar se cancelan. No procede si
-- hay un partido en juego o un acta por revisar.
create function public.finish_competition(p_competition uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_comp public.competitions%rowtype;
  v_cancelled integer;
begin
  select * into v_comp from public.competitions where id = p_competition;
  if not found or not app.can(v_comp.organization_id, 'sports.manage') then
    raise exception 'Torneo no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_comp.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  select * into v_comp from public.competitions where id = p_competition for update;
  if v_comp.finished_at is not null then
    return 0;
  end if;
  if exists (select 1 from public.matches m where m.competition_id = p_competition
             and m.status in ('in_progress', 'submitted')) then
    raise exception 'Hay partidos en juego o actas por revisar en este torneo. Termínalos antes de cerrarlo'
      using errcode = 'P0001', hint = 'competition_pending_matches';
  end if;
  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches set status = 'cancelled'
   where competition_id = p_competition and status in ('scheduled', 'suspended');
  get diagnostics v_cancelled = row_count;
  perform set_config('silkka.result_rpc', 'off', true);
  perform set_config('silkka.playoff_rpc', 'on', true);
  update public.competitions set finished_at = now() where id = p_competition;
  perform set_config('silkka.playoff_rpc', 'off', true);
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v_comp.organization_id, auth.uid(), 'competition.finish', 'competitions', p_competition,
          jsonb_build_object('cancelled_matches', v_cancelled));
  return v_cancelled;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Credenciales incluidas por torneo
-- ---------------------------------------------------------------------------
create function app.credential_competitions(p_org uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.competitions c
  where c.organization_id = p_org
    and ((c.status = 'active' and c.finished_at is null)
         or (c.created_at > now() - interval '12 months'
             and exists (select 1 from public.matches m where m.competition_id = c.id
                         and m.status in ('approved', 'forfeit'))))
$$;
revoke all on function app.credential_competitions(uuid) from public, anon, authenticated, service_role;

create or replace function app.credential_counts(p_org uuid)
returns table (included_total integer, included_used integer, purchased_total integer, purchased_used integer,
               purchased_last_year integer)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce((select p.included_credentials from public.subscriptions s join public.plans p on p.id = s.plan_id
              where s.organization_id = p_org), 0) * app.credential_competitions(p_org),
    (select count(*)::integer from public.player_credentials pc where pc.organization_id = p_org
       and pc.source = 'included' and pc.activated_at > now() - interval '12 months'),
    (select coalesce(sum(cp.quantity), 0)::integer from public.credential_purchases cp
       where cp.organization_id = p_org and cp.status = 'paid'),
    (select count(*)::integer from public.player_credentials pc where pc.organization_id = p_org and pc.source = 'purchased'),
    (select coalesce(sum(cp.quantity), 0)::integer from public.credential_purchases cp
       where cp.organization_id = p_org and cp.status = 'paid' and cp.created_at > now() - interval '12 months')
$$;

-- credential_balance informa también cuántas trae cada torneo y cuántos cuentan.
drop function public.credential_balance(uuid);
create function public.credential_balance(p_org uuid)
returns table (included_total integer, included_used integer, purchased_total integer, purchased_used integer,
               available integer, unit_price_cents integer, bulk_price_cents integer, bulk_threshold integer,
               purchased_last_year integer, pack_sizes integer[], included_per_competition integer,
               competitions_counted integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.can(p_org, 'sports.manage') or app.can(p_org, 'finance.view')) then
    raise exception 'Sin autorización' using errcode = '42501';
  end if;
  return query
  select c.included_total, c.included_used, c.purchased_total, c.purchased_used,
         greatest(c.included_total - c.included_used, 0) + greatest(c.purchased_total - c.purchased_used, 0),
         p.credential_price_cents, p.credential_bulk_price_cents, p.credential_bulk_threshold,
         c.purchased_last_year, p.credential_pack_sizes, p.included_credentials,
         app.credential_competitions(p_org)
  from app.credential_counts(p_org) c
  cross join public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org;
end;
$$;

revoke all on function public.credential_balance(uuid) from public, anon;
revoke all on function public.competition_slots(uuid) from public, anon;
revoke all on function public.purchase_extra_competition(uuid) from public, anon;
revoke all on function public.finish_competition(uuid) from public, anon;
grant execute on function public.credential_balance(uuid) to authenticated;
grant execute on function public.competition_slots(uuid) to authenticated;
grant execute on function public.purchase_extra_competition(uuid) to authenticated;
grant execute on function public.finish_competition(uuid) to authenticated;
