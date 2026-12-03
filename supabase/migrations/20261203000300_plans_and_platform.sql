-- =============================================================================
-- Silkka Sports — 0300 Planes iniciales y métricas de plataforma
-- Los precios son PROVISIONALES y se editan desde el panel de superadmin
-- (tabla public.plans); no requieren cambios de código.
-- =============================================================================

insert into public.plans (id, name, description, price_cents, max_active_leagues, max_teams, max_players, features, sort_order)
values
  ('organizador', 'Organizador', 'Para una liga que quiere profesionalizarse.', 249900, 1, 20, 400,
   '{"public_portal":true,"digital_credentials":true,"finance_basic":true,"advanced_referee_tools":false,"custom_branding":false,"finance_reports":false,"sponsors":false,"multi_venue":false,"advanced_stats":false,"ad_slots":false,"priority_support":false}'::jsonb, 1),
  ('profesional', 'Profesional', 'Para organizadores con varias ligas.', 449900, 3, 60, 1200,
   '{"public_portal":true,"digital_credentials":true,"finance_basic":true,"advanced_referee_tools":true,"custom_branding":true,"finance_reports":true,"sponsors":true,"multi_venue":false,"advanced_stats":false,"ad_slots":false,"priority_support":false}'::jsonb, 2),
  ('empresarial', 'Empresarial', 'Para empresas deportivas multisede.', 699900, 10, 200, 4000,
   '{"public_portal":true,"digital_credentials":true,"finance_basic":true,"advanced_referee_tools":true,"custom_branding":true,"finance_reports":true,"sponsors":true,"multi_venue":true,"advanced_stats":true,"ad_slots":true,"priority_support":true}'::jsonb, 3)
on conflict (id) do nothing;

-- Configuración global de la plataforma (clave/valor), solo superadmin.
create table public.platform_settings (
  key        text primary key check (key ~ '^[a-z0-9_.]{2,64}$'),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
alter table public.platform_settings enable row level security;
create policy platform_settings_admin on public.platform_settings for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());
grant select, insert, update, delete on public.platform_settings to authenticated;
create trigger platform_settings_audit after insert or update or delete on public.platform_settings
  for each row execute function app.audit_trigger();

insert into public.platform_settings (key, value) values
  ('billing.payment_fee_reserve_pct', '5'::jsonb),
  ('billing.connect_commission_pct', '2'::jsonb),
  ('billing.mode', '"simulated"'::jsonb)
on conflict do nothing;

-- Gastos operativos de la plataforma (para indicadores de rentabilidad).
create table public.platform_expenses (
  id           uuid primary key default gen_random_uuid(),
  month        date not null check (extract(day from month) = 1),
  category     text not null,
  description  text,
  amount_cents bigint not null check (amount_cents >= 0),
  is_cash_out  boolean not null default true, -- false = trabajo propio / reserva
  created_at   timestamptz not null default now()
);
alter table public.platform_expenses enable row level security;
create policy platform_expenses_admin on public.platform_expenses for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());
grant select, insert, update, delete on public.platform_expenses to authenticated;

-- Incidencias / soporte.
create type public.ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');
create table public.support_tickets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete set null,
  opened_by       uuid not null references auth.users (id) default auth.uid(),
  subject         text not null check (char_length(subject) between 3 and 200),
  body            text not null check (char_length(body) <= 10000),
  status          public.ticket_status not null default 'open',
  priority        text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.support_tickets enable row level security;
create policy tickets_own_select on public.support_tickets for select to authenticated
  using (opened_by = auth.uid() or app.is_platform_admin()
         or (organization_id is not null and app.has_org_role(organization_id, array['owner']::public.org_role[])));
create policy tickets_own_insert on public.support_tickets for insert to authenticated
  with check (opened_by = auth.uid() and (organization_id is null or app.is_org_member(organization_id)));
create policy tickets_admin_update on public.support_tickets for update to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());
grant select, insert, update on public.support_tickets to authenticated;
create trigger support_tickets_touch before update on public.support_tickets for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Métricas de negocio para el superadmin (RPC; falla si no es superadmin).
-- MRR se calcula con el precio vigente del plan (precio de lista).
-- ---------------------------------------------------------------------------
create or replace function public.platform_metrics()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'organizations_total',     (select count(*) from public.organizations),
    'organizations_active',    (select count(*) from public.organizations where status = 'active'),
    'organizations_suspended', (select count(*) from public.organizations o join public.subscriptions s on s.organization_id = o.id
                                 where o.status = 'suspended' or s.status = 'suspended'),
    'leagues_total',  (select count(*) from public.leagues),
    'teams_total',    (select count(*) from public.teams),
    'players_total',  (select count(*) from public.players),
    'subscriptions_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                                from (select status, count(*) n from public.subscriptions group by status) x),
    'mrr_cents', (select coalesce(sum(p.price_cents), 0) from public.subscriptions s join public.plans p on p.id = s.plan_id
                  where s.status in ('active', 'past_due', 'grace')),
    'mrr_by_plan', (select coalesce(jsonb_object_agg(plan_id, cents), '{}'::jsonb) from (
                    select s.plan_id, sum(p.price_cents) cents from public.subscriptions s join public.plans p on p.id = s.plan_id
                    where s.status in ('active', 'past_due', 'grace') group by s.plan_id) x),
    'canceled_total', (select count(*) from public.subscriptions where status = 'canceled'),
    'open_tickets',   (select count(*) from public.support_tickets where status in ('open', 'in_progress'))
  ) into v;
  return v || jsonb_build_object('arr_cents', (v ->> 'mrr_cents')::bigint * 12);
end;
$$;
revoke all on function public.platform_metrics() from public, anon;
grant execute on function public.platform_metrics() to authenticated;

-- Cambio de estado de suscripción por superadmin (auditado por trigger).
create or replace function public.admin_set_subscription_status(p_org uuid, p_status public.subscription_status, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  update public.subscriptions set status = p_status,
         grace_ends_at = case when p_status = 'grace' then now() + interval '7 days' else grace_ends_at end
   where organization_id = p_org;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), true, 'admin_set_subscription_status', 'subscriptions', p_org::text,
          jsonb_build_object('status', p_status, 'reason', p_reason));
end;
$$;
revoke all on function public.admin_set_subscription_status(uuid, public.subscription_status, text) from public, anon;
grant execute on function public.admin_set_subscription_status(uuid, public.subscription_status, text) to authenticated;
