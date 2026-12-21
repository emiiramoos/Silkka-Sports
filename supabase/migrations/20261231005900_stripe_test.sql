-- T-11 · Stripe Checkout en MODO DE PRUEBA para las 5 compras (docs/pedidos/T-11-STRIPE.md).
--
-- * `billing.mode`: "simulated" (como antes) o "stripe_test". No existe modo real: activarlo exige
--   otra migración y la aprobación explícita del propietario.
-- * La llave vive en Vault `stripe_secret_key` y solo se acepta si es de prueba (sk_test_/rk_test_).
--   Además cada sesión de Stripe debe empezar con cs_test_. Nunca sale de la BD.
-- * Flujo: `create_checkout(kind, params)` ensaya la compra real (misma validación, todo se deshace),
--   toma el importe que la compra iba a cobrar, guarda una orden y crea la sesión en Stripe. Al volver,
--   `apply_paid_order(order)` le pregunta a Stripe (servidor a servidor) si se pagó y entonces ejecuta
--   la compra de siempre, que consume la orden en lugar de cobrar en simulado.
-- * Sin webhook en esta etapa: si la persona no regresa, la orden queda pagada sin aplicar y el
--   superadmin la ve. Siguiente etapa: webhook en el Worker.

-- ── Configuración ───────────────────────────────────────────────────────────────────────
alter table public.platform_settings add constraint platform_settings_billing_mode
  check (key <> 'billing.mode' or value in ('"simulated"'::jsonb, '"stripe_test"'::jsonb));

create function app.billing_mode() returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select value #>> '{}' from public.platform_settings where key = 'billing.mode'), 'simulated')
$$;
revoke all on function app.billing_mode() from public, anon, authenticated, service_role;

create function app.stripe_key() returns text
language sql stable security definer set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'stripe_secret_key' and decrypted_secret ~ '^(sk|rk)_test_[A-Za-z0-9]{10,}$'
$$;
revoke all on function app.stripe_key() from public, anon, authenticated, service_role;

-- ¿Se pueden hacer compras ahora? Simulado siempre; Stripe solo con llave de prueba válida.
create function app.billing_open() returns boolean
language sql stable security definer set search_path = ''
as $$
  select case app.billing_mode()
    when 'simulated' then true
    when 'stripe_test' then app.stripe_key() is not null
    else false end
$$;
revoke all on function app.billing_open() from public, anon, authenticated, service_role;

create function public.billing_info() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('mode', app.billing_mode(), 'ready', app.billing_open())
$$;
revoke all on function public.billing_info() from public, anon, service_role;
grant execute on function public.billing_info() to authenticated;

-- ── Órdenes ─────────────────────────────────────────────────────────────────────────────
create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('start_license', 'finish_signup', 'license_category', 'credentials', 'extra_competition')),
  params jsonb not null check (jsonb_typeof(params) = 'object'),
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null default 'mxn' check (currency = 'mxn'),
  provider text not null default 'stripe_test' check (provider = 'stripe_test'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'applied', 'expired')),
  stripe_session_id text check (stripe_session_id ~ '^cs_test_[A-Za-z0-9]+$'),
  stripe_payment_intent text,
  result_id uuid,
  last_error text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  applied_at timestamptz
);
create index payment_orders_user on public.payment_orders (user_id, created_at desc);
create index payment_orders_org on public.payment_orders (organization_id, created_at desc);
alter table public.payment_orders enable row level security;
alter table public.payment_orders force row level security;
revoke all on public.payment_orders from public, anon, authenticated, service_role;
grant select on public.payment_orders to authenticated;
create policy payment_orders_read on public.payment_orders for select to authenticated
  using (user_id = auth.uid() or app.is_platform_admin());

-- ── Stripe (servidor a servidor) ───────────────────────────────────────────────────────
create function app.stripe_request(p_method text, p_path text, p_form text default null, p_idempotency text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text := app.stripe_key();
  v_base text;
  v_status integer;
  v_content text;
  v_body jsonb;
  v_headers extensions.http_header[];
begin
  if v_key is null then
    raise exception 'Los pagos con tarjeta no están disponibles por ahora.' using errcode = 'P0001', hint = 'stripe_not_ready';
  end if;
  select coalesce((select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'stripe_api_url'),
    'https://api.stripe.com') into v_base;
  v_headers := array[extensions.http_header('Authorization', 'Bearer ' || v_key)];
  if p_idempotency is not null then
    v_headers := v_headers || extensions.http_header('Idempotency-Key', p_idempotency);
  end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
    select r.status, r.content into v_status, v_content
    from extensions.http((p_method, v_base || p_path, v_headers,
      'application/x-www-form-urlencoded', p_form)::extensions.http_request) r;
  exception when others then
    raise exception 'No hubo conexión con Stripe. Intenta de nuevo.' using errcode = 'P0001', hint = 'stripe_unavailable';
  end;
  begin v_body := v_content::jsonb; exception when others then v_body := null; end;
  if v_status between 200 and 299 and jsonb_typeof(v_body) = 'object' then
    return v_body;
  end if;
  -- Nunca se copia el texto de Stripe: puede traer datos de la petición.
  raise exception '%', case
    when v_status in (401, 403) then 'Stripe rechazó la llave. Avisa a Silkka.'
    when v_status = 429 then 'Stripe está ocupado. Intenta en un momento.'
    else 'Stripe no pudo procesar el pago (HTTP ' || coalesce(v_status::text, '?') || ').' end
    using errcode = 'P0001', hint = 'stripe_error';
end;
$$;
revoke all on function app.stripe_request(text, text, text, text) from public, anon, authenticated, service_role;

-- ── Punto único de cobro ────────────────────────────────────────────────────────────────
-- Lo llaman las compras justo antes de dar lo comprado. Devuelve el proveedor con que se pagó.
--   * Ensayo (`create_checkout`): corta la compra con SKDRY y el importe; todo se deshace.
--   * Aplicando una orden pagada: verifica que sea de esta persona, del mismo tipo e importe.
--   * Simulado: 'simulated'. Con Stripe sin orden: hay que pagar con tarjeta.
create function app.charge(p_kind text, p_org uuid, p_amount bigint) returns text
language plpgsql volatile security definer set search_path = ''
as $$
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
  raise exception 'Paga con tarjeta para completar esta compra.' using errcode = '42501', hint = 'checkout_required';
end;
$$;
revoke all on function app.charge(text, uuid, bigint) from public, anon, authenticated, service_role;

-- ── Las 5 compras: mismo código, con el cobro en un solo punto ───────────────────────────
create or replace function public.start_license(p_organization text, p_total_cents bigint, p_org uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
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
    or exists(select from public.category_licenses where organization_id=org) then
    raise exception 'Alta no disponible.' using errcode='42501';
  end if;
  perform 1 from public.subscriptions s join public.organizations o on o.id=s.organization_id
    where s.organization_id=org and o.status='active' and s.provider='simulated' and s.status='incomplete'
      and s.plan_id='silkka_pro' for update of s;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  v_paid_with := app.charge('start_license', org, plan.category_price_cents);
  perform app.issue_license(org,u,plan.category_price_cents);
  update public.subscriptions set status='active' where organization_id=org;
  select id into league from public.leagues where organization_id=org and status='active' order by created_at limit 1;
  insert into app.organizer_signup(organization_id,creator,league_id,step)
    values(org,u,coalesce(league,gen_random_uuid()),1);
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(org,u,'license.'||v_paid_with,'organizations',org::text,jsonb_build_object('total_cents',p_total_cents));
  return org;
end;
$$;

create or replace function public.finish_signup(p_org uuid, p_quantity integer, p_total_cents bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d app.organizer_signup%rowtype; plan public.plans%rowtype; extra integer; unit bigint; pct integer;
  v_paid_with text := 'simulated';
begin
  if not app.has_org_role(p_org,array['owner']::public.org_role[]) or exists(select from app.pending_legal(true))
    or not app.email_confirmed() or not app.billing_open() then
    raise exception 'Compra no disponible por ahora.' using errcode='42501';
  end if;
  select p.* into plan from public.subscriptions s join public.plans p on p.id=s.plan_id
    join public.organizations o on o.id=s.organization_id where s.organization_id=p_org and o.status='active'
    and s.provider='simulated' and s.status='active' and p.id='silkka_pro' and p.is_active for update of s for share of p,o;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  select * into d from app.organizer_signup where organization_id=p_org and creator=auth.uid() and step=5 for update;
  extra:=p_quantity-1;
  pct:=app.volume_discount(plan.id,p_quantity);
  unit:=plan.category_price_cents::bigint*(100-pct)/100;
  if d.organization_id is null or d.quantity is distinct from p_quantity or p_quantity not between 1 and plan.max_categories_per_order
    or p_total_cents is distinct from unit*extra then
    raise exception 'Revisa el cuestionario, la cantidad y el precio vigente.' using errcode='22023';
  end if;
  if unit*extra > 0 then
    v_paid_with := app.charge('finish_signup', p_org, unit*extra);
  end if;
  for i in 1..extra loop perform app.issue_license(p_org,auth.uid(),unit::integer); end loop;
  if exists(select from public.leagues where organization_id=p_org and id=d.league_id) then
    update public.leagues set name=d.league_name,modality=d.modality,gender=d.gender,city=d.city,country=d.country,
      play_days=d.play_days,grounds=d.grounds,social_links=d.social_links where organization_id=p_org and id=d.league_id;
  else
    insert into public.leagues(id,organization_id,name,slug,is_public,modality,gender,city,country,play_days,grounds,social_links)
      values(d.league_id,p_org,d.league_name,app.league_slug(p_org,d.league_name),false,d.modality,d.gender,
        d.city,d.country,d.play_days,d.grounds,d.social_links);
  end if;
  update app.organizer_signup set step=6,updated_at=now() where organization_id=p_org;
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(p_org,auth.uid(),'categories.'||v_paid_with,'organizations',p_org::text,
      jsonb_build_object('quantity',p_quantity,'extra',extra,'discount_pct',pct,'total_cents',p_total_cents));
  return d.league_id;
end;
$$;

create or replace function public.license_category(p_org uuid, p_competition uuid, p_category uuid, p_expected_cents integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_price integer; v_provider text; v_paid timestamptz; credit public.category_licenses%rowtype;
begin
  perform app.lock_open_tournament(p_org,p_competition);
  select paid_at into v_paid from public.tournament_categories
    where organization_id=p_org and competition_id=p_competition and id=p_category for update;
  if not found then raise exception 'Categoría no disponible.' using errcode='42501'; end if;
  if v_paid is not null then raise exception 'La categoría ya tiene licencia.' using errcode='22023'; end if;
  select case when (select count(*) from public.tournament_categories tc
      where tc.organization_id=p_org and tc.competition_id=p_competition and tc.paid_at is not null)
      < p.included_categories then 0 else p.category_price_cents end, s.provider
    into v_price,v_provider from public.subscriptions s join public.plans p on p.id=s.plan_id
    where s.organization_id=p_org for share of s,p;
  perform app.require_league_builder(p_org);
  if v_provider is distinct from 'simulated' or not app.billing_open()
     or (v_price>0 and not app.can(p_org,'finance.manage')) then
    raise exception 'Se requiere permiso de Finanzas y pagos disponibles.' using errcode='42501';
  end if;
  -- Una licencia ya comprada se confirma con importe nuevo cero. Si otra sesión
  -- la usó primero se rechaza la operación en vez de generar otro cobro.
  if v_price>0 then
    perform pg_advisory_xact_lock(hashtextextended('credit:'||p_org::text,0));
    select * into credit from public.category_licenses where organization_id=p_org and category_id is null
      and voided_at is null order by purchased_at,id limit 1 for update;
    if found then
      if p_expected_cents is distinct from 0 then raise exception 'Hay una licencia disponible. Actualiza el torneo.' using errcode='22023'; end if;
      update public.category_licenses set competition_id=p_competition,category_id=p_category where id=credit.id;
      update public.tournament_categories set price_cents=credit.price_cents,paid_at=credit.purchased_at
        where organization_id=p_org and competition_id=p_competition and id=p_category;
      return p_category;
    end if;
  end if;
  if v_price is distinct from p_expected_cents then
    raise exception 'El importe cambió. Actualiza el torneo.' using errcode='22023';
  end if;
  if v_price > 0 then
    perform app.charge('license_category', p_org, v_price);
  end if;
  update public.tournament_categories set price_cents=v_price,paid_at=now()
    where organization_id=p_org and competition_id=p_competition and id=p_category;
  return p_category;
end;
$$;

create or replace function public.purchase_credentials(p_org uuid, p_quantity integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans%rowtype;
  v_provider text;
  v_last_year integer;
  v_unit integer;
  v_id uuid;
  v_paid_with text;
begin
  if not app.can(p_org, 'finance.manage') then
    raise exception 'Solo el propietario o quien registra finanzas puede comprar credenciales' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credentials:' || p_org::text, 0));
  select p.* into v_plan from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  select s.provider into v_provider from public.subscriptions s where s.organization_id = p_org;
  if p_quantity is null or not (p_quantity = any(v_plan.credential_pack_sizes)) then
    raise exception 'Elige un paquete válido: %', array_to_string(v_plan.credential_pack_sizes, ', ') using errcode = '22023';
  end if;
  if v_provider <> 'simulated' or not app.billing_open() then
    raise exception 'El cobro con tarjeta aún no está disponible' using errcode = 'P0001';
  end if;
  select c.purchased_last_year into v_last_year from app.credential_counts(p_org) c;
  v_unit := case when v_last_year + p_quantity >= v_plan.credential_bulk_threshold
                 then v_plan.credential_bulk_price_cents else v_plan.credential_price_cents end;
  v_paid_with := app.charge('credentials', p_org, p_quantity::bigint * v_unit);
  insert into public.credential_purchases (organization_id, quantity, unit_price_cents, total_cents, provider, status, purchased_by)
  values (p_org, p_quantity, v_unit, p_quantity * v_unit, v_paid_with, 'paid', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.purchase_extra_competition(p_org uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_price integer;
  v_provider text;
  v_id uuid;
  v_paid_with text;
begin
  if not app.can(p_org, 'finance.manage') then
    raise exception 'Solo el propietario o quien registra finanzas puede comprar un torneo extra' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_org::text, 0));
  if exists (select 1 from public.subscriptions s join public.plans p on p.id = s.plan_id
             where s.organization_id = p_org and p.max_active_competitions is null) then
    raise exception 'Este plan ya permite torneos ilimitados.' using errcode = '22023';
  end if;
  select p.extra_competition_price_cents, s.provider into v_price, v_provider
    from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  if v_provider is distinct from 'simulated' or not app.billing_open() then
    raise exception 'El cobro con tarjeta aún no está disponible' using errcode = 'P0001';
  end if;
  -- Un torneo extra sin usar a la vez: evita compras duplicadas por doble clic.
  if exists (select 1 from public.competition_extras e
             where e.organization_id = p_org and e.status = 'paid' and e.used_at is null) then
    raise exception 'Ya tienes un torneo extra disponible: crea tu torneo para usarlo'
      using errcode = 'P0001', hint = 'extra_competition_available';
  end if;
  v_paid_with := app.charge('extra_competition', p_org, v_price);
  insert into public.competition_extras (organization_id, price_cents, provider, status, purchased_by)
  values (p_org, v_price, v_paid_with, 'paid', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Las pantallas ofrecen comprar si los pagos están abiertos (simulado o Stripe de prueba).
create or replace function public.tournament_terms(p_org uuid)
returns table (category_price_cents integer, included_categories integer, credential_price_cents integer,
               writable boolean, can_buy boolean, requires_license boolean, available_credits bigint, max_category_teams integer)
language sql stable security definer set search_path = ''
as $$
  select p.category_price_cents, p.included_categories, p.credential_price_cents,
    app.org_is_writable(p_org), app.can(p_org, 'finance.manage') and s.provider = 'simulated' and app.billing_open(),
    p.id='silkka_pro', (select count(*) from public.category_licenses where organization_id=p_org
      and category_id is null and voided_at is null),p.max_category_teams
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org and app.can_as_admin(p_org, 'sports.manage')
$$;

-- ── Ejecutar una compra por tipo ────────────────────────────────────────────────────────
create function app.run_purchase(p_kind text, p jsonb) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
begin
  return case p_kind
    when 'start_license' then public.start_license(p ->> 'p_organization', (p ->> 'p_total_cents')::bigint, nullif(p ->> 'p_org', '')::uuid)
    when 'finish_signup' then public.finish_signup((p ->> 'p_org')::uuid, (p ->> 'p_quantity')::integer, (p ->> 'p_total_cents')::bigint)
    when 'license_category' then public.license_category((p ->> 'p_org')::uuid, (p ->> 'p_competition')::uuid,
      (p ->> 'p_category')::uuid, (p ->> 'p_expected_cents')::integer)
    when 'credentials' then public.purchase_credentials((p ->> 'p_org')::uuid, (p ->> 'p_quantity')::integer)
    when 'extra_competition' then public.purchase_extra_competition((p ->> 'p_org')::uuid)
  end;
end;
$$;
revoke all on function app.run_purchase(text, jsonb) from public, anon, authenticated, service_role;

-- ── Crear el pago en Stripe ─────────────────────────────────────────────────────────────
create function public.create_checkout(p_kind text, p_params jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_amount bigint;
  v_free boolean := false;
  v_msg text;
  v_order uuid := gen_random_uuid();
  v_org uuid;
  v_email text;
  v_label text;
  v_site text := app.site_url();
  v_session jsonb;
  v_custom_api boolean;
begin
  if u is null then raise exception 'Inicia sesión para comprar.' using errcode = '42501'; end if;
  if app.billing_mode() <> 'stripe_test' then
    raise exception 'Los pagos con tarjeta no están activos.' using errcode = '42501', hint = 'billing_not_stripe';
  end if;
  if app.stripe_key() is null then
    raise exception 'Los pagos con tarjeta no están disponibles por ahora.' using errcode = 'P0001', hint = 'stripe_not_ready';
  end if;
  if p_kind is null or p_kind not in ('start_license', 'finish_signup', 'license_category', 'credentials', 'extra_competition')
     or jsonb_typeof(p_params) is distinct from 'object' or length(p_params::text) > 2000 then
    raise exception 'Compra no válida.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('checkout:' || u::text, 0));
  if (select count(*) from public.payment_orders where user_id = u and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Hiciste muchos intentos de pago. Espera un momento.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  -- Ensayo de la compra real: valida igual y devuelve el importe. Todo lo que hizo se deshace.
  begin
    perform set_config('silkka.checkout', 'dry', true);
    perform app.run_purchase(p_kind, p_params);
    raise exception 'sin cobro' using errcode = 'SKFRE';
  exception
    when sqlstate 'SKDRY' then
      get stacked diagnostics v_msg = message_text;
      v_amount := v_msg::bigint;
    when sqlstate 'SKFRE' then
      v_free := true;
  end;
  perform set_config('silkka.checkout', '', true);
  if v_free then return jsonb_build_object('status', 'free'); end if;
  if v_amount is null or v_amount < 1000 then
    raise exception 'Importe no válido para pagar con tarjeta.' using errcode = '22023';
  end if;

  v_org := nullif(p_params ->> 'p_org', '')::uuid;
  select email into v_email from auth.users where id = u;
  v_label := case p_kind
    when 'start_license' then 'Silkka Pro · licencia de categoría'
    when 'finish_signup' then 'Silkka Pro · categorías adicionales'
    when 'license_category' then 'Silkka Pro · licencia de categoría'
    when 'credentials' then 'Credenciales de jugador (' || (p_params ->> 'p_quantity') || ')'
    else 'Torneo extra' end;

  insert into public.payment_orders (id, organization_id, user_id, kind, params, amount_cents)
  values (v_order, v_org, u, p_kind, p_params, v_amount);

  v_session := app.stripe_request('POST', '/v1/checkout/sessions', extensions.urlencode(jsonb_strip_nulls(jsonb_build_object(
    'mode', 'payment',
    'line_items[0][price_data][currency]', 'mxn',
    'line_items[0][price_data][unit_amount]', v_amount::text,
    'line_items[0][price_data][product_data][name]', v_label,
    'line_items[0][quantity]', '1',
    'success_url', v_site || '/pago/listo?orden=' || v_order,
    'cancel_url', v_site || '/pago/cancelado?orden=' || v_order,
    'client_reference_id', v_order::text,
    'metadata[order_id]', v_order::text,
    'customer_email', v_email,
    'expires_at', (extract(epoch from now() + interval '31 minutes'))::bigint::text,
    'locale', 'es-419'))), v_order::text);

  v_custom_api := exists (select 1 from vault.decrypted_secrets where name = 'stripe_api_url' and coalesce(decrypted_secret, '') <> '');
  if coalesce(v_session ->> 'id', '') !~ '^cs_test_[A-Za-z0-9]+$'
     or (not v_custom_api and coalesce(v_session ->> 'url', '') !~ '^https://checkout\.stripe\.com/') then
    raise exception 'Stripe respondió algo inesperado. No se hizo ningún cargo.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  update public.payment_orders set stripe_session_id = v_session ->> 'id' where id = v_order;
  return jsonb_build_object('status', 'checkout', 'order', v_order, 'url', v_session ->> 'url');
end;
$$;
revoke all on function public.create_checkout(text, jsonb) from public, anon, service_role;
grant execute on function public.create_checkout(text, jsonb) to authenticated;

-- ── Al volver de Stripe: confirmar con Stripe y aplicar ────────────────────────────────
create function public.apply_paid_order(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  s jsonb;
  v_id uuid;
  v_msg text;
begin
  select * into v from public.payment_orders where id = p_order and user_id = auth.uid() for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;

  if v.status = 'pending' then
    s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
    if s ->> 'status' = 'expired' then
      update public.payment_orders set status = 'expired' where id = v.id;
      return jsonb_build_object('status', 'expired', 'kind', v.kind);
    end if;
    if s ->> 'id' is distinct from v.stripe_session_id
       or s ->> 'payment_status' is distinct from 'paid'
       or (s ->> 'amount_total')::bigint is distinct from v.amount_cents
       or lower(s ->> 'currency') is distinct from 'mxn'
       or s ->> 'client_reference_id' is distinct from v.id::text then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set status = 'paid', paid_at = now(),
      stripe_payment_intent = left(s ->> 'payment_intent', 100)
    where id = v.id returning * into v;
    insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
    values (v.organization_id, v.user_id, 'payment.paid', 'payment_orders', v.id::text,
            jsonb_build_object('kind', v.kind, 'amount_cents', v.amount_cents, 'provider', 'stripe_test'));
  end if;

  if v.status = 'paid' then
    begin
      perform set_config('silkka.checkout', 'order:' || v.id, true);
      v_id := app.run_purchase(v.kind, v.params);
      if current_setting('silkka.checkout', true) is distinct from 'used:' || v.id then
        raise exception 'La compra ya no requería pago. Silkka revisará el reembolso.' using errcode = 'P0001';
      end if;
      perform set_config('silkka.checkout', '', true);
      update public.payment_orders set status = 'applied', applied_at = now(), result_id = v_id, last_error = null,
        organization_id = coalesce(organization_id, case when kind = 'start_license' then v_id end)
      where id = v.id returning * into v;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      perform set_config('silkka.checkout', '', true);
      update public.payment_orders set last_error = left(v_msg, 300) where id = v.id;
      return jsonb_build_object('status', 'failed', 'kind', v.kind, 'error', left(v_msg, 300));
    end;
  end if;

  return jsonb_build_object('status', v.status, 'kind', v.kind,
    'result', case when v.status = 'applied' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;
revoke all on function public.apply_paid_order(uuid) from public, anon, service_role;
grant execute on function public.apply_paid_order(uuid) to authenticated;
