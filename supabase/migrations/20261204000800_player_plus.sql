-- Player Plus: membresía individual y declaraciones privadas.
insert into public.benefit_programs
  (id, audience, name, discount_pct, summary, is_active, sort_order, membership_price_cents)
values ('player_plus', 'player', 'Player Plus', 5,
  '5% en productos y servicios elegibles de Silkka para uso personal. No incluye producción empresarial, pedidos colectivos ni proyectos especiales.',
  true, 3, 29900)
on conflict (id) do update set discount_pct = excluded.discount_pct,
  membership_price_cents = excluded.membership_price_cents, is_active = excluded.is_active;

create table public.wellness_documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'responsibility_terms' check (kind = 'responsibility_terms'),
  version integer not null check (version > 0),
  title text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  legal_review_pending boolean not null default true,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (kind, version),
  check (status <> 'approved' or not legal_review_pending)
);

create table public.wellness_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  document_id uuid not null references public.wellness_documents(id),
  accepted_at timestamptz not null default now(),
  unique (user_id, document_id)
);

create table public.wellness_readiness (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  declared_fit_at timestamptz,
  medical_clearance_declared_at timestamptz,
  check (num_nonnulls(declared_fit_at, medical_clearance_declared_at) = 1)
);

create table public.player_plus_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id),
  status text not null default 'active' check (status in ('active', 'cancelled', 'expired')),
  billing_mode text not null default 'simulated' check (billing_mode = 'simulated'),
  price_cents bigint not null check (price_cents > 0),
  started_at timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancelled_at timestamptz
);

create table public.wellness_content (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  category text not null check (category in ('training', 'nutrition', 'hydration', 'recovery', 'sleep')),
  day_from integer not null,
  day_to integer not null,
  positions text[],
  audience text not null default 'adult' check (audience in ('adult', 'minor')),
  title text not null,
  instructions text not null,
  rationale text not null,
  "references" jsonb not null,
  precautions text not null,
  review_status text not null default 'draft' check (review_status in ('draft', 'approved')),
  reviewer_name text,
  reviewer_license text,
  reviewed_at timestamptz,
  version integer not null default 1 check (version > 0),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  check (-5 <= day_from and day_from <= day_to and day_to <= 2),
  check (positions is null or (cardinality(positions) > 0 and positions <@ array['POR','DEF','MED','DEL'])),
  check (jsonb_typeof("references") = 'array' and "references" <> '[]'::jsonb
    and "references" <@ '[1,2,3,4,5,6,7]'::jsonb),
  check (review_status <> 'approved' or (
    nullif(btrim(reviewer_name), '') is not null and
    nullif(btrim(reviewer_license), '') is not null and reviewed_at is not null))
);

-- Se conserva el contrato de auditoría de 0600. Las declaraciones, el
-- consentimiento y las membresías individuales quedan fuera del historial.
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
    when p_table = 'wellness_content' then p - array['reviewer_name', 'reviewer_license']
    else app.redact(p)
  end
$$;

do $$
declare t text;
begin
  foreach t in array array['wellness_documents', 'wellness_consents', 'wellness_readiness',
    'player_plus_memberships', 'wellness_content']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    if t in ('wellness_documents', 'wellness_content') then
      execute format('create policy wellness_admin on public.%I for all to authenticated using (app.is_platform_admin()) with check (app.is_platform_admin())', t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create trigger wellness_audit after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t);
      execute format('create trigger wellness_touch before update on public.%I for each row execute function app.touch_updated_at()', t);
    end if;
  end loop;
end
$$;

create function app.current_wellness_document() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.id from public.wellness_documents d
  where d.kind = 'responsibility_terms' and d.published_at <= now()
  order by d.version desc limit 1
$$;

create function app.protect_published_wellness_document() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.published_at <= now() then
    raise exception using errcode = '42501', message = 'Publica una nueva versión para cambiar los términos vigentes o históricos';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create trigger wellness_document_history before update or delete on public.wellness_documents
  for each row execute function app.protect_published_wellness_document();

create function app.player_plus_eligible(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.athletes a join public.players p on p.athlete_id = a.id
    where a.user_id = p_user
    group by a.id having not bool_or(app.is_minor(p.birthdate))
  )
$$;

create function app.has_player_plus() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.player_plus_memberships m
    join public.athletes a on a.id = m.athlete_id and a.user_id = m.user_id
    where m.user_id = auth.uid() and m.status = 'active' and m.current_period_end >= now()
  )
$$;

create function app.can_view_wellness_plan() returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_player_plus() and app.player_plus_eligible(auth.uid())
    and exists (select 1 from public.wellness_consents c
      where c.user_id = auth.uid() and c.document_id = app.current_wellness_document())
    and exists (select 1 from public.wellness_readiness r where r.user_id = auth.uid())
$$;

revoke all on function app.player_plus_eligible(uuid), app.protect_published_wellness_document(),
  app.current_wellness_document(), app.has_player_plus(), app.can_view_wellness_plan()
  from public, anon, authenticated, service_role;
grant execute on function app.current_wellness_document(), app.can_view_wellness_plan() to authenticated;

create policy wellness_current_document on public.wellness_documents for select to authenticated
  using (id = app.current_wellness_document());

grant select, insert (document_id) on public.wellness_consents to authenticated;
create policy wellness_own_consent on public.wellness_consents for select to authenticated
  using (user_id = auth.uid());
create policy wellness_accept_terms on public.wellness_consents for insert to authenticated
  with check (user_id = auth.uid() and document_id = app.current_wellness_document());

grant select, insert, delete, update (declared_fit_at, medical_clearance_declared_at) on public.wellness_readiness to authenticated;
create policy wellness_own_readiness on public.wellness_readiness for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.player_plus_memberships to authenticated;
create policy player_plus_membership_select on public.player_plus_memberships for select to authenticated
  using (user_id = auth.uid() or app.is_platform_admin());
create policy wellness_member_content on public.wellness_content for select to authenticated
  using (audience = 'adult' and is_active and app.can_view_wellness_plan());

-- Estado de la cuenta que llama. La posición por partido se devuelve en el calendario.
create function public.my_player_plus_profile()
returns table (
  eligible boolean, "position" text, membership_active boolean, can_view_plan boolean, document_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select app.player_plus_eligible(auth.uid()), (
    select p.position from public.athletes a join public.players p on p.athlete_id = a.id
    where a.user_id = auth.uid() and p.status = 'active' and p.position is not null
    order by p.updated_at desc, p.id limit 1
  ), app.has_player_plus(), app.can_view_wellness_plan(), app.current_wellness_document()
$$;

create function public.activate_player_plus() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_athlete uuid;
  v_price bigint;
  v_id uuid;
begin
  if not app.player_plus_eligible(v_user) then
    raise exception using errcode = '42501', message = 'Player Plus está disponible para mayores de 18 años';
  end if;
  select a.id into strict v_athlete from public.athletes a where a.user_id = v_user;
  perform pg_advisory_xact_lock(hashtextextended('player_plus:' || v_user::text, 0));

  if not exists (select 1 from public.wellness_consents c
    where c.user_id = v_user and c.document_id = app.current_wellness_document()) then
    raise exception using errcode = '42501', message = 'Acepta los términos de responsabilidad vigentes';
  end if;
  if not exists (select 1 from public.wellness_readiness r where r.user_id = v_user) then
    raise exception using errcode = '42501', message = 'Registra tu declaración de aptitud';
  end if;
  if (select s.value from public.platform_settings s where s.key = 'billing.mode')
      is distinct from '"simulated"'::jsonb then
    raise exception using errcode = '42501', message = 'La activación simulada no está disponible';
  end if;
  select b.membership_price_cents into v_price from public.benefit_programs b
    where b.id = 'player_plus' and b.is_active
      and (b.valid_from is null or b.valid_from <= current_date)
      and (b.valid_until is null or b.valid_until >= current_date);
  if v_price is null then
    raise exception using errcode = '42501', message = 'Player Plus no está disponible';
  end if;

  select id into v_id from public.player_plus_memberships where user_id = v_user;
  if app.has_player_plus() then return v_id; end if;

  insert into public.player_plus_memberships (user_id, athlete_id, price_cents, current_period_end)
  values (v_user, v_athlete, v_price, now() + interval '30 days')
  on conflict (user_id) do update
    set athlete_id = excluded.athlete_id, status = 'active', price_cents = excluded.price_cents,
        started_at = excluded.started_at, current_period_end = excluded.current_period_end, cancelled_at = null
  returning id into v_id;
  return v_id;
end
$$;

create function public.cancel_player_plus() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('player_plus:' || auth.uid()::text, 0));
  update public.player_plus_memberships set status = 'cancelled', cancelled_at = now()
  where user_id = auth.uid() and status = 'active' and current_period_end >= now();
end
$$;

create function app.player_plus_matches(p_days integer, p_recent boolean)
returns table (id uuid, scheduled_at timestamptz, opponent text, venue text, "position" text)
language sql stable security definer set search_path = ''
as $$
  select distinct m.id, m.scheduled_at, opponent.name, v.name, p.position
  from public.athletes a
  join public.players p on p.athlete_id = a.id and p.status = 'active'
  join public.matches m on m.organization_id = p.organization_id and p.team_id in (m.home_team_id, m.away_team_id)
  join public.teams opponent on opponent.id = case when m.home_team_id = p.team_id then m.away_team_id else m.home_team_id end
  left join public.public_venues v on v.id = m.venue_id
  where a.user_id = auth.uid() and app.can_view_wellness_plan()
    and (
      (not p_recent and m.status = 'scheduled' and m.scheduled_at >= now())
      or (p_recent and m.status in ('in_progress', 'submitted', 'approved')
        and m.scheduled_at >= now() - interval '3 days' and m.scheduled_at < now())
    )
    and m.scheduled_at < now() + least(greatest(coalesce(p_days, 14), 1), 31) * interval '1 day'
  order by m.scheduled_at, m.id
$$;

create function public.my_upcoming_matches(p_days integer default 14)
returns table (id uuid, scheduled_at timestamptz, opponent text, venue text, "position" text)
language sql stable security definer set search_path = ''
as $$ select * from app.player_plus_matches(p_days, false) $$;

create function public.my_recent_player_plus_matches()
returns table (id uuid, scheduled_at timestamptz, opponent text, venue text, "position" text)
language sql stable security definer set search_path = ''
as $$ select * from app.player_plus_matches(2, true) $$;

revoke all on function app.player_plus_matches(integer, boolean) from public, anon, authenticated, service_role;
revoke all on function public.my_recent_player_plus_matches() from public, anon, authenticated, service_role;
grant execute on function public.my_recent_player_plus_matches() to authenticated;

revoke all on function public.my_player_plus_profile(), public.activate_player_plus(),
  public.cancel_player_plus(), public.my_upcoming_matches(integer) from public, anon, authenticated, service_role;
grant execute on function public.my_player_plus_profile(), public.activate_player_plus(),
  public.cancel_player_plus(), public.my_upcoming_matches(integer) to authenticated;

-- Cotización personal al omitir organización; conserva las reglas y el margen de 0600.
create or replace function public.store_price_quote(p_product uuid, p_quantity integer, p_org uuid default null)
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
  if p_org is null and app.has_player_plus() and app.player_plus_eligible(auth.uid())
    and not requires_quote and v_product.benefit_eligible
    and p_quantity >= greatest(v_product.min_quantity, v_category.min_quantity)
  then
    select b.id, b.discount_pct into program_id, discount_pct
    from public.benefit_programs b
    join public.benefit_program_categories bc on bc.program_id = b.id and bc.category_id = v_category.id
    where b.id = 'player_plus' and b.is_active
      and (b.valid_from is null or b.valid_from <= current_date)
      and (b.valid_until is null or b.valid_until >= current_date);
  elsif app.is_org_member(p_org) and app.org_is_writable(p_org)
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

