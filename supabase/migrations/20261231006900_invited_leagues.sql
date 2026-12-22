-- L1 · Ligas invitadas (primera etapa del lanzamiento, sin cobro en línea).
-- Modo de cobro nuevo «invite»: nadie compra ni se activa solo. El superadmin invita un correo con
-- las categorías y credenciales que incluye, o agrega cortesías a una organización que ya existe.
-- Los modos «simulated» y «stripe_test» no cambian. El modo se fija al instalar cada sitio.

alter table public.platform_settings drop constraint platform_settings_billing_mode;
alter table public.platform_settings add constraint platform_settings_billing_mode
  check (key <> 'billing.mode' or value in ('"simulated"'::jsonb, '"stripe_test"'::jsonb, '"invite"'::jsonb));

-- Una cortesía queda registrada en $0: no infla ventas ni aparece como pagada.
alter table public.category_licenses drop constraint category_licenses_price_cents_check;
alter table public.category_licenses add constraint category_licenses_price_cents_check check (price_cents >= 0);
alter table public.credential_purchases drop constraint credential_purchases_unit_price_cents_check;
alter table public.credential_purchases drop constraint credential_purchases_provider_check;
alter table public.credential_purchases add constraint credential_purchases_provider_check
  check (provider in ('simulated', 'stripe', 'courtesy'));
alter table public.credential_purchases add constraint credential_purchases_unit_price_cents_check
  check (case when provider = 'courtesy' then unit_price_cents = 0 else unit_price_cents > 0 end);

create table app.courtesy_grants (
  id uuid primary key default gen_random_uuid(),
  -- Invitación por correo mientras no se usa; al usarse, cancelarse o vencer se borra el correo.
  email text check (email = lower(btrim(email)) and char_length(email) <= 254),
  organization_id uuid references public.organizations(id) on delete set null,
  categories integer not null check (categories between 0 and 100),
  credentials integer not null check (credentials between 0 and 5000),
  note text not null check (char_length(note) between 3 and 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  used_at timestamptz,
  cancelled_at timestamptz,
  check (categories + credentials > 0),
  check (email is null or (used_at is null and cancelled_at is null and organization_id is null and expires_at is not null))
);
create unique index courtesy_open_invite on app.courtesy_grants (email) where email is not null;
create index courtesy_org on app.courtesy_grants (organization_id, created_at);
alter table app.courtesy_grants enable row level security;
alter table app.courtesy_grants force row level security;
revoke all on app.courtesy_grants from public, anon, authenticated;
-- Regalar licencias exige el código por correo del superadmin, igual que cambiar un precio.
create trigger step_up_guard before insert on app.courtesy_grants for each statement execute function app.require_step_up();

-- La invitación vigente de quien está en la sesión: solo cuenta un correo ya confirmado.
create function app.my_invite() returns uuid
language sql stable security definer set search_path = '' as $$
  select g.id from app.courtesy_grants g
  join auth.users u on lower(u.email) = g.email
  where u.id = auth.uid() and u.email_confirmed_at is not null and g.expires_at > now()
$$;
revoke all on function app.my_invite() from public, anon, authenticated;

create function app.give_courtesy(p_org uuid, p_owner uuid, p_categories integer, p_credentials integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  for i in 1..p_categories loop
    perform app.issue_license(p_org, p_owner, 0);
  end loop;
  if p_credentials > 0 then
    insert into public.credential_purchases (organization_id, quantity, unit_price_cents, total_cents, provider, status, purchased_by)
    values (p_org, p_credentials, 0, 0, 'courtesy', 'paid', p_owner);
  end if;
end;
$$;
revoke all on function app.give_courtesy(uuid, uuid, integer, integer) from public, anon, authenticated;

create function app.use_invite(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v app.courtesy_grants;
begin
  select * into v from app.courtesy_grants where id = app.my_invite() for update;
  -- Tras esperar el candado se vuelve a mirar: pudo cancelarse o usarse mientras tanto.
  if not found or v.email is null or p_user is distinct from auth.uid() then
    raise exception 'La invitación ya no está disponible. Escríbenos.' using errcode = '42501', hint = 'invite_required';
  end if;
  update app.courtesy_grants set used_at = now(), organization_id = p_org, email = null where id = v.id;
  perform app.give_courtesy(p_org, p_user, v.categories, v.credentials);
end;
$$;
revoke all on function app.use_invite(uuid, uuid) from public, anon, authenticated;

create or replace function app.billing_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select case app.billing_mode()
    when 'simulated' then true
    when 'invite' then true
    when 'stripe_test' then app.stripe_key() is not null
    else false end
$$;

-- «invite»: además del modo, qué incluye la invitación de esta persona (o null si no tiene).
create or replace function public.billing_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', app.billing_mode(), 'ready', app.billing_open())
    || case when app.billing_mode() = 'invite' then jsonb_build_object('invite',
         (select jsonb_build_object('categories', g.categories, 'credentials', g.credentials)
          from app.courtesy_grants g where g.id = app.my_invite())) else '{}'::jsonb end
$$;

CREATE OR REPLACE FUNCTION app.charge(p_kind text, p_org uuid, p_amount bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_flag text := coalesce(current_setting('silkka.checkout', true), '');
  v_order public.payment_orders;
begin
  if v_flag = 'dry' then
    raise exception '%', p_amount using errcode = 'SKDRY';
  end if;
  if v_flag like 'order:%' then
    select * into v_order from public.payment_orders where id = substr(v_flag, 7)::uuid;
    if not found or v_order.status <> 'paid' or v_order.user_id is distinct from auth.uid()
       or v_order.kind <> p_kind or v_order.amount_cents <> p_amount
       or (v_order.organization_id is null and v_order.kind <> 'start_license')
       or (v_order.organization_id is not null and v_order.organization_id is distinct from p_org) then
      raise exception 'El pago no corresponde a esta compra.' using errcode = '22023', hint = 'order_mismatch';
    end if;
    perform set_config('silkka.checkout', 'used:' || v_order.id, true);
    return 'stripe';
  end if;
  if v_flag like 'used:%' then
    raise exception 'El pago ya se usó.' using errcode = '22023', hint = 'order_mismatch';
  end if;
  if app.billing_mode() = 'simulated' then
    return 'simulated';
  end if;
  if app.billing_mode() = 'invite' then
    if p_kind = 'start_license' then
      if app.my_invite() is null then
        raise exception 'Silkka abre por invitación. Escríbenos y activamos tu liga.' using errcode = '42501', hint = 'invite_required';
      end if;
      return 'courtesy';
    end if;
    raise exception 'Las compras en línea todavía no están abiertas. Escríbenos y lo agregamos a tu liga.'
      using errcode = '42501', hint = 'purchases_closed';
  end if;
  raise exception 'Paga con tarjeta para completar esta compra.' using errcode = '42501', hint = 'checkout_required';
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_license(p_organization text, p_total_cents bigint, p_org uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := auth.uid(); org uuid := p_org; plan public.plans%rowtype; league uuid; v_paid_with text;
begin
  if u is null or exists(select from app.pending_legal(true)) or not app.billing_open() then
    raise exception 'Compra no disponible por ahora.' using errcode='42501';
  end if;
  if not app.email_confirmed() then
    raise exception 'Confirma tu correo antes de comprar.' using errcode='42501', hint='email_not_confirmed';
  end if;
  select * into plan from public.plans where id='silkka_pro' and is_active;
  if not found or plan.category_price_cents<=0 or p_total_cents is distinct from plan.category_price_cents::bigint then
    raise exception 'El precio cambió. Recarga la página.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('orgs:'||u::text,0));
  if org is null then
    if public.signup_progress() <> '{}'::jsonb then raise exception 'Ya tienes un alta en curso. Recarga la página.'; end if;
    org := public.create_organization(p_organization,'org-'||gen_random_uuid()::text,'silkka_pro');
  elsif not app.has_org_role(org,array['owner']::public.org_role[])
    or exists(select from app.organizer_signup where organization_id=org)
    or exists(select from public.category_licenses where organization_id=org and voided_at is null) then
    raise exception 'Alta no disponible.' using errcode='42501';
  end if;
  perform 1 from public.subscriptions s join public.organizations o on o.id=s.organization_id
    where s.organization_id=org and o.status='active' and s.provider='simulated' and s.status='incomplete'
      and s.plan_id='silkka_pro' for update of s;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  v_paid_with := app.charge('start_license', org, plan.category_price_cents);
  if v_paid_with = 'courtesy' then
    perform app.use_invite(org, u);
  else
    perform app.issue_license(org,u,plan.category_price_cents);
  end if;
  update public.subscriptions set status='active' where organization_id=org;
  select id into league from public.leagues where organization_id=org and status='active' order by created_at limit 1;
  insert into app.organizer_signup(organization_id,creator,league_id,step)
    values(org,u,coalesce(league,gen_random_uuid()),1);
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(org,u,'license.'||v_paid_with,'organizations',org::text,jsonb_build_object('total_cents',case when v_paid_with='courtesy' then 0 else p_total_cents end));
  return org;
end;
$function$;

create function public.admin_courtesies(p_org uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(row order by row ->> 'created_at' desc) from (
    select jsonb_build_object('id', g.id, 'email', g.email, 'organization_id', g.organization_id, 'organization', o.name,
      'categories', g.categories, 'credentials', g.credentials, 'note', g.note, 'created_at', g.created_at, 'expires_at', g.expires_at,
      'status', case when g.cancelled_at is not null then 'cancelled' when g.used_at is not null then 'used'
                     when g.expires_at <= now() then 'expired' else 'open' end) as row
    from app.courtesy_grants g left join public.organizations o on o.id = g.organization_id
    where p_org is null or g.organization_id = p_org
    order by g.created_at desc limit 200) t), '[]'::jsonb);
end;
$$;

create function public.admin_invite_league(p_email text, p_categories integer, p_credentials integer, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(btrim(p_email)); v_id uuid;
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  if app.billing_mode() <> 'invite' then
    raise exception 'Las invitaciones solo se usan mientras las compras en línea están cerradas.' using errcode = 'P0001';
  end if;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Revisa el correo.' using errcode = '22023';
  end if;
  if p_categories is null or p_categories not between 1 and 100 or p_credentials is null or p_credentials not between 0 and 5000 then
    raise exception 'Elige de 1 a 100 categorías y hasta 5,000 credenciales.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo (3 a 300 letras).' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invite:' || v_email, 0));
  -- Las vencidas dejan de guardar el correo; una nueva sustituye a la que siga abierta.
  update app.courtesy_grants set email = null, cancelled_at = now()
    where email is not null and (expires_at <= now() or email = v_email);
  insert into app.courtesy_grants (email, categories, credentials, note, created_by, expires_at)
    values (v_email, p_categories, p_credentials, btrim(p_note), auth.uid(), now() + interval '60 days') returning id into v_id;
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (auth.uid(), true, 'courtesy.invite', 'courtesy_grants', v_id::text,
      jsonb_build_object('categories', p_categories, 'credentials', p_credentials));
  return v_id;
end;
$$;

create function public.admin_cancel_invite(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  update app.courtesy_grants set cancelled_at = now(), email = null
    where id = p_id and email is not null;
  if not found then raise exception 'La invitación ya se usó o se canceló.' using errcode = 'P0002'; end if;
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (auth.uid(), true, 'courtesy.cancel', 'courtesy_grants', p_id::text, '{}'::jsonb);
end;
$$;

create function public.admin_grant_courtesy(p_org uuid, p_categories integer, p_credentials integer, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_id uuid;
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  if p_categories is null or p_categories not between 0 and 100 or p_credentials is null or p_credentials not between 0 and 5000
     or p_categories + p_credentials = 0 then
    raise exception 'Elige hasta 100 categorías y hasta 5,000 credenciales.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo (3 a 300 letras).' using errcode = '22023';
  end if;
  perform 1 from public.subscriptions s join public.organizations o on o.id = s.organization_id
    where s.organization_id = p_org and s.plan_id = 'silkka_pro' and s.status = 'active' and o.status = 'active' for update of s;
  if not found then
    raise exception 'La organización necesita Silkka Pro activo.' using errcode = '22023';
  end if;
  select user_id into v_owner from public.memberships where organization_id = p_org and role = 'owner' order by created_at limit 1;
  if v_owner is null then raise exception 'La organización no tiene dueño.' using errcode = '22023'; end if;
  insert into app.courtesy_grants (organization_id, categories, credentials, note, created_by, used_at)
    values (p_org, p_categories, p_credentials, btrim(p_note), auth.uid(), now()) returning id into v_id;
  perform app.give_courtesy(p_org, v_owner, p_categories, p_credentials);
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (p_org, auth.uid(), true, 'courtesy.grant', 'courtesy_grants', v_id::text,
      jsonb_build_object('categories', p_categories, 'credentials', p_credentials));
  return v_id;
end;
$$;

revoke all on function public.admin_courtesies(uuid), public.admin_invite_league(text, integer, integer, text),
  public.admin_cancel_invite(uuid), public.admin_grant_courtesy(uuid, integer, integer, text) from public, anon;
grant execute on function public.admin_courtesies(uuid), public.admin_invite_league(text, integer, integer, text),
  public.admin_cancel_invite(uuid), public.admin_grant_courtesy(uuid, integer, integer, text) to authenticated;
