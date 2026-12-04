-- =============================================================================
-- Silkka Sports — 0900 Prueba gratis solo en Starter (propietario, 2026-12-04)
-- Starter: 30 días de prueba. Pro y Elite: sin prueba; la organización nace en
-- 'incomplete' (pendiente del primer pago) y no permite escrituras hasta pagar.
-- Mientras billing.mode = "simulated", el propietario de la organización puede
-- registrar un primer pago simulado. Con cobro real, lo hará el webhook del
-- proveedor de pagos (no implementado).
-- =============================================================================

alter type public.subscription_status add value if not exists 'incomplete';

update public.plans set trial_days = 30 where id = 'organizador';
update public.plans set trial_days = 0 where id in ('profesional', 'empresarial');

create or replace function public.create_organization(p_name text, p_slug text, p_plan_id text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid;
  v_plan public.plans%rowtype;
  v_trial boolean;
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

  v_trial := v_plan.trial_days > 0;
  insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end)
  values (v_org, v_plan.id,
          case when v_trial then 'trialing' else 'incomplete' end::public.subscription_status,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end,
          case when v_trial then now() end,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end);

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);
  return v_org;
end;
$$;

-- Primer pago simulado (solo con billing.mode = "simulated"). No mueve dinero.
create or replace function public.simulate_first_payment(p_org uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_mode jsonb;
begin
  if not app.has_org_role(p_org, array['owner']::public.org_role[]) then
    raise exception 'Solo el propietario puede activar la suscripción' using errcode = '42501';
  end if;
  select value into v_mode from public.platform_settings where key = 'billing.mode';
  if v_mode is distinct from '"simulated"'::jsonb then
    raise exception 'El pago simulado no está disponible' using errcode = '42501';
  end if;
  update public.subscriptions
     set status = 'active', current_period_start = now(), current_period_end = now() + interval '30 days'
   where organization_id = p_org and status = 'incomplete';
  if not found then
    raise exception 'La suscripción no está pendiente de pago' using errcode = 'P0001';
  end if;
  -- El cambio de estado queda en la auditoría por subscriptions_audit; se deja
  -- además la acción explícita para distinguir un pago simulado de uno real.
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), false, 'simulate_first_payment', 'subscriptions', p_org::text,
          jsonb_build_object('status', 'active', 'billing_mode', 'simulated'));
end;
$$;
revoke execute on function public.simulate_first_payment(uuid) from public, anon;
grant execute on function public.simulate_first_payment(uuid) to authenticated;

-- Una organización sin prueba nace sin permiso de escritura ('incomplete'). La
-- única excepción es la membresía inicial: el primer propietario, insertado por
-- quien creó la organización y cuando aún no tiene ningún miembro.
create or replace function app.enforce_writable() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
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
