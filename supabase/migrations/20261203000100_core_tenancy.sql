-- =============================================================================
-- Silkka Sports — 0100 Núcleo multi-tenant
-- Organizaciones, planes, suscripciones, membresías, roles y auditoría.
-- Principio: TODA tabla con datos de un cliente lleva organization_id y RLS.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- Esquema privado para helpers de seguridad (NO expuesto por la API REST).
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.org_role as enum (
  'owner',          -- Propietario de la organización
  'league_admin',   -- Administrador de liga
  'coordinator',    -- Coordinador
  'referee',        -- Árbitro
  'coach',          -- Entrenador o delegado
  'player'          -- Jugador
);

create type public.org_status as enum ('active', 'suspended', 'archived');

create type public.subscription_status as enum (
  'trialing',   -- periodo de prueba
  'active',     -- al corriente
  'past_due',   -- pago pendiente, opera normal
  'grace',      -- periodo de gracia: opera normal, avisos
  'suspended',  -- solo lectura (NUNCA se borran datos)
  'canceled'    -- cancelada: solo lectura + exportación
);

-- ---------------------------------------------------------------------------
-- Perfiles de usuario (1:1 con auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  avatar_path  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Superadministradores de la plataforma (Silkka Sports).
create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id)
);

-- ---------------------------------------------------------------------------
-- Planes (configurables sin tocar código)
-- ---------------------------------------------------------------------------
create table public.plans (
  id                 text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  name               text not null,
  description        text,
  price_cents        integer not null check (price_cents >= 0), -- centavos MXN
  currency           char(3) not null default 'MXN',
  billing_interval   text not null default 'month' check (billing_interval in ('month', 'year')),
  trial_days         integer not null default 14 check (trial_days between 0 and 90),
  grace_days         integer not null default 7 check (grace_days between 0 and 60),
  max_active_leagues integer not null check (max_active_leagues > 0),
  max_teams          integer not null check (max_teams > 0),
  max_players        integer not null check (max_players > 0),
  features           jsonb not null default '{}'::jsonb,
  is_public          boolean not null default true,
  is_active          boolean not null default true,
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Organizaciones (tenant). Una organización puede tener varias ligas.
-- ---------------------------------------------------------------------------
create table public.organizations (
  id              uuid primary key default gen_random_uuid(),
  slug            extensions.citext not null unique
                  check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  name            text not null check (char_length(name) between 2 and 120),
  logo_path       text,
  primary_color   text not null default '#0B3D2E' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null default '#C8F31D' check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  contact_email   text,
  contact_phone   text,
  city            text,
  status          public.org_status not null default 'active',
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null unique references public.organizations (id) on delete cascade,
  plan_id              text not null references public.plans (id),
  status               public.subscription_status not null default 'trialing',
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  grace_ends_at        timestamptz,
  cancel_at_period_end boolean not null default false,
  provider             text not null default 'simulated' check (provider in ('simulated', 'stripe')),
  provider_customer_id text,
  provider_subscription_id text unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Membresías: una persona puede tener varios roles en varias organizaciones.
-- league_id / team_id acotan el alcance del rol cuando aplica (FK en 0200).
create table public.memberships (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.org_role not null,
  league_id       uuid,
  team_id         uuid,
  created_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id)
);
create unique index memberships_unique_scope on public.memberships
  (organization_id, user_id, role, coalesce(league_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index memberships_user_idx on public.memberships (user_id);

-- ---------------------------------------------------------------------------
-- Auditoría (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id              bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete set null,
  actor_id        uuid,
  actor_is_platform_admin boolean not null default false,
  action          text not null,
  entity          text not null,
  entity_id       text,
  data            jsonb,
  created_at      timestamptz not null default now()
);
create index audit_log_org_idx on public.audit_log (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers de seguridad (SECURITY DEFINER, search_path fijo)
-- ---------------------------------------------------------------------------
create or replace function app.current_user_id() returns uuid
language sql stable
set search_path = ''
as $$ select auth.uid() $$;

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid());
$$;

create or replace function app.has_org_role(p_org uuid, p_roles public.org_role[]) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org
      and m.user_id = auth.uid()
      and m.role = any (p_roles)
  );
$$;

create or replace function app.is_org_member(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = auth.uid()
  );
$$;

create or replace function app.shares_org_with(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m1
    join public.memberships m2 on m2.organization_id = m1.organization_id
    where m1.user_id = auth.uid() and m2.user_id = p_user
  );
$$;

-- Personal administrativo: puede gestionar datos deportivos.
create or replace function app.is_org_staff(p_org uuid) returns boolean
language sql stable
set search_path = ''
as $$
  select app.has_org_role(p_org, array['owner','league_admin','coordinator']::public.org_role[]);
$$;

-- Personal con acceso financiero.
create or replace function app.is_org_finance(p_org uuid) returns boolean
language sql stable
set search_path = ''
as $$
  select app.has_org_role(p_org, array['owner','league_admin']::public.org_role[]);
$$;

-- ¿La suscripción permite escribir? (suspended / canceled => solo lectura)
create or replace function app.org_is_writable(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    join public.subscriptions s on s.organization_id = o.id
    where o.id = p_org
      and o.status = 'active'
      and s.status in ('trialing','active','past_due','grace')
  );
$$;

grant execute on all functions in schema app to anon, authenticated, service_role;

-- Auditoría genérica por trigger.
create or replace function app.audit_trigger() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_id  text;
  v_row jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org := nullif(v_row ->> 'organization_id', '')::uuid;
  if v_org is null and tg_table_name = 'organizations' then
    v_org := (v_row ->> 'id')::uuid;
  end if;
  v_id := v_row ->> 'id';
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (
    v_org, auth.uid(), app.is_platform_admin(), lower(tg_op), tg_table_name, v_id,
    case when tg_op = 'UPDATE'
         then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
         else v_row end
  );
  return null;
end;
$$;

create or replace function app.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles for each row execute function app.touch_updated_at();
create trigger plans_touch before update on public.plans for each row execute function app.touch_updated_at();
create trigger organizations_touch before update on public.organizations for each row execute function app.touch_updated_at();
create trigger subscriptions_touch before update on public.subscriptions for each row execute function app.touch_updated_at();

create trigger organizations_audit after insert or update or delete on public.organizations for each row execute function app.audit_trigger();
create trigger subscriptions_audit after insert or update or delete on public.subscriptions for each row execute function app.audit_trigger();
create trigger memberships_audit after insert or update or delete on public.memberships for each row execute function app.audit_trigger();
create trigger plans_audit after insert or update or delete on public.plans for each row execute function app.audit_trigger();
create trigger platform_admins_audit after insert or update or delete on public.platform_admins for each row execute function app.audit_trigger();

-- Perfil automático al registrarse.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1), 'Usuario'))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.platform_admins enable row level security;
alter table public.plans           enable row level security;
alter table public.organizations   enable row level security;
alter table public.subscriptions   enable row level security;
alter table public.memberships     enable row level security;
alter table public.audit_log       enable row level security;

-- profiles: cada quien ve/edita el suyo; compañeros de organización ven el nombre.
create policy profiles_self_select on public.profiles for select to authenticated
  using (id = auth.uid() or app.is_platform_admin() or app.shares_org_with(id));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- platform_admins: solo superadmins.
create policy platform_admins_select on public.platform_admins for select to authenticated
  using (app.is_platform_admin());

-- plans: catálogo público (activos y públicos); superadmin gestiona.
create policy plans_public_select on public.plans for select to anon, authenticated
  using ((is_active and is_public) or app.is_platform_admin());
create policy plans_admin_all on public.plans for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());

-- organizations: miembros leen; owner edita identidad; superadmin todo.
-- La creación se hace exclusivamente vía public.create_organization().
create policy organizations_member_select on public.organizations for select to authenticated
  using (app.is_org_member(id) or app.is_platform_admin());
create policy organizations_owner_update on public.organizations for update to authenticated
  using (app.has_org_role(id, array['owner']::public.org_role[]) or app.is_platform_admin())
  with check (app.has_org_role(id, array['owner']::public.org_role[]) or app.is_platform_admin());

-- subscriptions: owner/finanzas leen; solo superadmin (o backend con service_role) modifica.
create policy subscriptions_finance_select on public.subscriptions for select to authenticated
  using (app.is_org_finance(organization_id) or app.is_platform_admin());
create policy subscriptions_admin_update on public.subscriptions for update to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());

-- memberships: miembros ven las de su organización; owner/league_admin gestionan
-- (un league_admin no puede crear owners).
create policy memberships_member_select on public.memberships for select to authenticated
  using (user_id = auth.uid() or app.is_org_staff(organization_id) or app.is_platform_admin());
create policy memberships_admin_insert on public.memberships for insert to authenticated
  with check (
    app.org_is_writable(organization_id) and (
      app.has_org_role(organization_id, array['owner']::public.org_role[])
      or (app.has_org_role(organization_id, array['league_admin']::public.org_role[]) and role <> 'owner')
    )
  );
create policy memberships_admin_delete on public.memberships for delete to authenticated
  using (
    app.has_org_role(organization_id, array['owner']::public.org_role[])
    or (app.has_org_role(organization_id, array['league_admin']::public.org_role[]) and role <> 'owner')
  );

-- audit_log: lectura para owner de su organización y superadmin. Nadie escribe directo.
create policy audit_owner_select on public.audit_log for select to authenticated
  using ((organization_id is not null and app.has_org_role(organization_id, array['owner']::public.org_role[]))
         or app.is_platform_admin());

-- Evitar que un owner se quite a sí mismo y deje la organización huérfana.
create or replace function app.protect_last_owner() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and not exists (
    select 1 from public.memberships m
    where m.organization_id = old.organization_id and m.role = 'owner' and m.id <> old.id
  ) and exists (select 1 from public.organizations o where o.id = old.organization_id) then
    raise exception 'No se puede eliminar al último propietario de la organización'
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger memberships_protect_last_owner before delete on public.memberships
  for each row execute function app.protect_last_owner();

-- ---------------------------------------------------------------------------
-- RPC: crear organización (autoservicio). Crea org + owner + suscripción en prueba.
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_slug text, p_plan_id text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid;
  v_plan public.plans%rowtype;
begin
  if v_user is null then
    raise exception 'Autenticación requerida' using errcode = '42501';
  end if;
  select * into v_plan from public.plans where id = p_plan_id and is_active and is_public;
  if not found then
    raise exception 'Plan no disponible' using errcode = 'P0002';
  end if;
  -- Límite anti-abuso: máximo 5 organizaciones creadas por usuario.
  if (select count(*) from public.organizations where created_by = v_user) >= 5 then
    raise exception 'Límite de organizaciones por usuario alcanzado' using errcode = 'P0001';
  end if;

  insert into public.organizations (name, slug, created_by)
  values (trim(p_name), lower(trim(p_slug)), v_user)
  returning id into v_org;

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);

  insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end)
  values (v_org, v_plan.id,
          case when v_plan.trial_days > 0 then 'trialing'::public.subscription_status else 'past_due'::public.subscription_status end,
          now() + make_interval(days => v_plan.trial_days),
          now(), now() + make_interval(days => greatest(v_plan.trial_days, 1)));
  return v_org;
end;
$$;

revoke all on function public.create_organization(text, text, text) from public, anon;
grant execute on function public.create_organization(text, text, text) to authenticated;

-- Privilegios base (RLS restringe filas). Mínimo privilegio: se revoca el
-- ALL que Supabase concede por defecto y se otorga solo lo necesario.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;
grant select on public.plans to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.platform_admins to authenticated;
grant insert, update, delete on public.plans to authenticated;
grant select, update on public.organizations to authenticated;
grant select, update on public.subscriptions to authenticated;
grant select, insert, delete on public.memberships to authenticated;
grant select on public.audit_log to authenticated;
