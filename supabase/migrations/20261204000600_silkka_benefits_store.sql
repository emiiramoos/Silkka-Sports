-- Beneficios Silkka y catálogo comercial.
alter type public.org_role add value if not exists 'finance';
alter table public.memberships drop constraint memberships_scope_valid;
alter table public.memberships add constraint memberships_scope_valid check (
  (role::text in ('owner', 'finance') and league_id is null and team_id is null)
  or (role in ('coach', 'player') and league_id is null)
  or (role in ('league_admin', 'coordinator', 'referee') and team_id is null)
);

create table public.benefit_programs (
  id text primary key,
  plan_id text unique references public.plans(id),
  audience text not null check (audience in ('organization', 'player')),
  name text not null,
  discount_pct numeric(5,2) not null check (discount_pct between 0 and 60),
  summary text not null,
  is_active boolean not null default false,
  valid_from date,
  valid_until date,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  check (valid_from <= valid_until),
  check (audience = 'organization' or plan_id is null)
);

create table public.benefit_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null,
  tier_group text not null check (tier_group in ('production', 'product_line', 'special')),
  requires_quote boolean not null default false,
  min_quantity integer check (min_quantity > 0),
  wholesale_terms text,
  conditions text,
  exclusions text,
  is_active boolean not null default true,
  sort_order integer not null default 0
);

create table public.benefit_program_categories (
  program_id text not null references public.benefit_programs(id) on delete cascade,
  category_id uuid not null references public.benefit_categories(id) on delete cascade,
  primary key (program_id, category_id)
);

create table public.store_products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.benefit_categories(id),
  sku text not null unique,
  name text not null,
  description text not null,
  unit text not null,
  public_price_cents bigint not null check (public_price_cents > 0),
  min_quantity integer not null default 1 check (min_quantity > 0),
  benefit_eligible boolean not null default true,
  requires_quote boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0
);

create table public.store_product_costs (
  product_id uuid primary key references public.store_products(id) on delete cascade,
  direct_cost_cents bigint not null check (direct_cost_cents >= 0)
);

create table public.partner_agreements (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('venue', 'referee', 'merchant', 'supplier')),
  partner_name text not null,
  benefit_text text not null,
  discount_pct numeric(5,2) check (discount_pct between 0 and 100),
  status text not null default 'negotiating' check (status in ('negotiating', 'active', 'ended')),
  is_public boolean not null default false,
  valid_from date,
  valid_until date,
  internal_notes text,
  check (valid_from <= valid_until)
);

create table public.store_quote_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  requested_by uuid default auth.uid() references auth.users(id) on delete set null,
  category_id uuid not null references public.benefit_categories(id),
  product_id uuid references public.store_products(id),
  quantity integer not null check (quantity > 0),
  notes text check (char_length(notes) <= 4000),
  status text not null default 'submitted'
    check (status in ('submitted', 'commercial_review', 'quoted', 'accepted', 'rejected', 'cancelled')),
  program_id text references public.benefit_programs(id),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 60),
  public_unit_price_cents bigint,
  final_unit_price_cents bigint,
  margin_ok boolean,
  exception_approved_by uuid references auth.users(id),
  exception_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index store_quote_requests_org_idx on public.store_quote_requests (organization_id, created_at desc);

insert into public.platform_settings (key, value) values ('store.min_gross_margin_pct', '30'::jsonb);
alter table public.platform_settings add constraint store_min_gross_margin_valid check (
  key <> 'store.min_gross_margin_pct' or
  case when jsonb_typeof(value) = 'number' then (value::numeric between 0 and 100) else false end
);

-- La auditoría de cotizaciones es accesible al propietario. Ocultar sus campos
-- internos aun cuando se registran cambios realizados por el superadmin.
create or replace function app.audit_payload(p_table text, p jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select case
    when p is null then null
    when p_table = 'players' then (
      select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      from jsonb_each(p) e
      where e.key in ('id', 'organization_id', 'team_id', 'jersey_number', 'position', 'status', 'created_at', 'updated_at'))
    when p_table = 'store_quote_requests' then p - array['margin_ok', 'exception_approved_by', 'exception_reason', 'notes']
    when p_table = 'store_product_costs' then p - 'direct_cost_cents'
    else app.redact(p)
  end
$$;

do $$
declare t text;
begin
  foreach t in array array['benefit_programs', 'benefit_categories', 'benefit_program_categories',
    'store_products', 'store_product_costs', 'partner_agreements', 'store_quote_requests']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t || '_audit', t);
    if t <> 'store_quote_requests' then
      execute format('create policy store_admin on public.%I for all to authenticated using (app.is_platform_admin()) with check (app.is_platform_admin())', t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    end if;
  end loop;
end
$$;

create trigger benefit_programs_touch before update on public.benefit_programs
  for each row execute function app.touch_updated_at();
create trigger store_quote_requests_touch before update on public.store_quote_requests
  for each row execute function app.touch_updated_at();

grant select on public.benefit_programs, public.benefit_categories,
  public.benefit_program_categories, public.store_products to anon;
create policy store_program_public on public.benefit_programs for select to anon, authenticated
  using (is_active and (valid_from is null or valid_from <= current_date)
                   and (valid_until is null or valid_until >= current_date));
create policy store_category_public on public.benefit_categories for select to anon, authenticated using (is_active);
create policy store_assignment_public on public.benefit_program_categories for select to anon, authenticated
  using (exists (select 1 from public.benefit_programs p where p.id = program_id)
     and exists (select 1 from public.benefit_categories c where c.id = category_id));
create policy store_product_public on public.store_products for select to anon, authenticated
  using (is_active and exists (select 1 from public.benefit_categories c where c.id = category_id));

create view public.public_partner_agreements with (security_barrier = true) as
  select id, kind, partner_name, benefit_text, discount_pct, valid_from, valid_until
  from public.partner_agreements
  where status = 'active' and is_public
    and (valid_from is null or valid_from <= current_date)
    and (valid_until is null or valid_until >= current_date);
revoke all on public.public_partner_agreements from public, anon, authenticated;
grant select on public.public_partner_agreements to anon, authenticated;

-- league_admin es el rol administrativo existente. El arreglo se convierte al
-- ejecutar la función, después de que la migración confirme el valor finance.
create function app.can_manage_store_quotes(p_org uuid) returns boolean
language plpgsql stable set search_path = ''
as $$
begin
  return app.has_org_role(p_org, array['owner', 'league_admin', 'finance']::public.org_role[]);
end;
$$;
revoke execute on function app.can_manage_store_quotes(uuid) from public, anon, authenticated;
grant execute on function app.can_manage_store_quotes(uuid) to authenticated;

create policy store_quote_read on public.store_quote_requests for select to authenticated
  using (app.is_platform_admin() or app.can_manage_store_quotes(organization_id));
create policy store_quote_update on public.store_quote_requests for update to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());
grant select (id, organization_id, requested_by, category_id, product_id, quantity, notes, status,
  program_id, discount_pct, public_unit_price_cents, final_unit_price_cents, created_at, updated_at),
  update (status) on public.store_quote_requests to authenticated;

create view public.admin_store_quote_requests with (security_barrier = true) as
  select * from public.store_quote_requests where app.is_platform_admin();
revoke all on public.admin_store_quote_requests from public, anon, authenticated;
grant select on public.admin_store_quote_requests to authenticated;

create function public.store_price_quote(p_product uuid, p_quantity integer, p_org uuid default null)
returns table (
  public_unit_price_cents bigint, discount_pct numeric, final_unit_price_cents bigint,
  total_cents numeric, savings_cents numeric, program_id text, eligible boolean,
  requires_quote boolean, needs_commercial_review boolean, reason text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_product public.store_products%rowtype;
  v_category public.benefit_categories%rowtype;
  v_cost bigint;
  v_min_margin numeric;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Indica una cantidad positiva' using errcode = '22023';
  end if;

  select p.* into v_product from public.store_products p where p.id = p_product and p.is_active;
  select c.* into v_category from public.benefit_categories c where c.id = v_product.category_id and c.is_active;
  if not found then
    raise exception 'Producto no disponible' using errcode = '22023';
  end if;

  public_unit_price_cents := v_product.public_price_cents;
  requires_quote := v_product.requires_quote or v_category.requires_quote or v_category.tier_group = 'special';
  if app.is_org_member(p_org) and app.org_is_writable(p_org)
    and v_product.benefit_eligible and p_quantity >= greatest(v_product.min_quantity, v_category.min_quantity)
  then
    select b.id, b.discount_pct into program_id, discount_pct
    from public.subscriptions s
    join public.benefit_programs b on b.plan_id = s.plan_id
    join public.benefit_program_categories bc on bc.program_id = b.id and bc.category_id = v_category.id
    where s.organization_id = p_org
      and s.current_period_start <= now()
      and ((s.status = 'active' and s.current_period_end >= now())
        or (s.status = 'trialing' and s.trial_ends_at >= now()))
      and b.audience = 'organization' and b.is_active
      and (b.valid_from is null or b.valid_from <= current_date)
      and (b.valid_until is null or b.valid_until >= current_date);
  end if;

  eligible := program_id is not null;
  discount_pct := coalesce(discount_pct, 0);
  final_unit_price_cents := round(public_unit_price_cents * (1 - discount_pct / 100));
  total_cents := final_unit_price_cents::numeric * p_quantity;
  savings_cents := (public_unit_price_cents - final_unit_price_cents)::numeric * p_quantity;

  select c.direct_cost_cents into v_cost from public.store_product_costs c where c.product_id = p_product;
  select s.value::numeric into v_min_margin from public.platform_settings s where s.key = 'store.min_gross_margin_pct';
  needs_commercial_review := v_cost is not null and
    (final_unit_price_cents::numeric - v_cost) * 100 < final_unit_price_cents::numeric * coalesce(v_min_margin, 30);
  reason := case when needs_commercial_review then 'Sujeto a revisión comercial' end;
  return next;
end;
$$;

create function public.create_quote_request(p_org uuid, p_category uuid, p_quantity integer,
  p_product uuid default null, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_category public.benefit_categories%rowtype;
  v_program text;
  v_discount numeric;
  v_public_price bigint;
  v_final_price bigint;
  v_review boolean;
  v_id uuid;
begin
  if not app.can_manage_store_quotes(p_org) or not app.org_is_writable(p_org) then
    raise exception 'No puedes solicitar cotizaciones para esta organización' using errcode = '42501';
  end if;

  if p_quantity is null or p_quantity <= 0 or char_length(p_notes) > 4000 then
    raise exception 'Verifica la cantidad y las notas de la solicitud' using errcode = '22023';
  end if;

  select c.* into v_category from public.benefit_categories c where c.id = p_category and c.is_active for share;
  if not found then
    raise exception 'Categoría no disponible' using errcode = '22023';
  end if;

  if p_product is not null then
    perform 1 from public.store_products p where p.id = p_product and p.category_id = p_category and p.is_active for share;
    if not found then
      raise exception 'Producto no disponible en esta categoría' using errcode = '22023';
    end if;
    select q.program_id, q.discount_pct, q.public_unit_price_cents, q.final_unit_price_cents, q.needs_commercial_review
      into v_program, v_discount, v_public_price, v_final_price, v_review
    from public.store_price_quote(p_product, p_quantity, p_org) q;
  end if;

  insert into public.store_quote_requests (
    organization_id, category_id, product_id, quantity, notes, status,
    program_id, discount_pct, public_unit_price_cents, final_unit_price_cents, margin_ok
  ) values (
    p_org, p_category, p_product, p_quantity, p_notes,
    case when v_review or v_category.requires_quote or v_category.tier_group = 'special'
         then 'commercial_review' else 'submitted' end,
    v_program, coalesce(v_discount, 0), v_public_price, v_final_price, not v_review
  ) returning id into v_id;
  return v_id;
end;
$$;

create function public.approve_quote_exception(p_request uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Acceso exclusivo de superadministración' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Indica el motivo de la excepción' using errcode = '22023';
  end if;
  update public.store_quote_requests
    set exception_approved_by = auth.uid(), exception_reason = btrim(p_reason), status = 'quoted'
    where id = p_request and status = 'commercial_review';
  if not found then
    raise exception 'No hay una solicitud pendiente de revisión' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.store_price_quote(uuid, integer, uuid),
  public.create_quote_request(uuid, uuid, integer, uuid, text), public.approve_quote_exception(uuid, text)
  from public, anon, authenticated;
grant execute on function public.store_price_quote(uuid, integer, uuid) to anon, authenticated;
grant execute on function public.create_quote_request(uuid, uuid, integer, uuid, text),
  public.approve_quote_exception(uuid, text) to authenticated;
