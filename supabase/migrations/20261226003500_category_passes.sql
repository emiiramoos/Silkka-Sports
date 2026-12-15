-- D-14d. El límite se aplica también al publicar o inscribir por lote.
alter type public.modality add value if not exists 'rapido';
alter table public.plans
  add column max_category_teams integer not null default 20 check(max_category_teams>0),
  add column max_categories_per_order integer not null default 100 check(max_categories_per_order>0);

create function app.category_capacity() returns trigger language plpgsql security definer set search_path = '' as $$
declare capacity integer;
begin
  if tg_op='UPDATE' and (old.organization_id,old.category_id)=(new.organization_id,new.category_id) then return new; end if;
  perform 1 from public.tournament_categories where organization_id=new.organization_id and id=new.category_id for update;
  select p.max_category_teams into strict capacity from public.subscriptions s
    join public.plans p on p.id=s.plan_id where s.organization_id=new.organization_id;
  if (select count(*) from public.tournament_category_teams where organization_id=new.organization_id
      and competition_id=new.competition_id and category_id=new.category_id)>=capacity then
    raise exception 'Esta categoría admite hasta % equipos.',capacity using errcode='23514',hint='category_capacity';
  end if;
  return new;
end;
$$;
revoke all on function app.category_capacity() from public,anon,authenticated;
create trigger category_capacity before insert or update on public.tournament_category_teams
  for each row execute function app.category_capacity();

-- Una compra, una licencia y un pase. La vigencia se consulta en la competición
-- (fechas inmutables, cierre y cartas de D-14c). Nunca se recicla un código.
create table public.category_licenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  purchased_by uuid references auth.users on delete set null,
  purchased_at timestamptz not null default now(),
  price_cents integer not null check(price_cents>0),
  competition_id uuid,
  category_id uuid,
  code text unique not null check(code ~ '^[0-9]{12}$'),
  redeemed_at timestamptz,
  voided_at timestamptz,
  check ((competition_id is null)=(category_id is null)),
  foreign key (organization_id,competition_id,category_id)
    references public.tournament_categories(organization_id,competition_id,id) on delete set null (competition_id,category_id),
  unique(organization_id,id)
);
create unique index active_category_license on public.category_licenses(organization_id,category_id)
  where voided_at is null;
create index buyer_licenses on public.category_licenses(purchased_by,purchased_at);
alter table public.category_licenses enable row level security;
alter table public.category_licenses force row level security;
revoke all on public.category_licenses from public,anon,authenticated;
grant select on public.category_licenses to authenticated;
create policy buyer_only on public.category_licenses for select to authenticated
  using (purchased_by=auth.uid() and app.is_org_member(organization_id));

-- El correo confirmado del destinatario no se comparte con quien regaló el pase.
create table app.coach_claims (
  organization_id uuid not null,
  license_id uuid primary key,
  user_id uuid not null references auth.users,
  email text not null,
  redeemed_at timestamptz not null default now(),
  foreign key(organization_id,license_id) references public.category_licenses(organization_id,id)
);
create index coach_claim_user on app.coach_claims(user_id);
-- Un código inválido no tiene organización. El límite es global por cuenta.
create table app.coach_attempts (
  organization_id uuid references public.organizations on delete set null,
  user_id uuid not null references auth.users on delete cascade,
  tried_at timestamptz not null default clock_timestamp()
);
create index coach_rate on app.coach_attempts(user_id,tried_at);
alter table app.coach_claims enable row level security;
alter table app.coach_claims force row level security;
alter table app.coach_attempts enable row level security;
alter table app.coach_attempts force row level security;
revoke all on app.coach_attempts,app.coach_claims from public,anon,authenticated,service_role;

create function app.issue_license(p_org uuid,p_buyer uuid,p_cents integer,p_comp uuid default null,
  p_category uuid default null,p_paid timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare digits text; b integer;
begin
  loop
    digits := '';
    -- Rechazo de 250..255 para que todos los dígitos sean equiprobables.
    while length(digits)<12 loop
      b := get_byte(extensions.gen_random_bytes(1),0);
      if b<250 then digits:=digits||(b%10)::text; end if;
    end loop;
    insert into public.category_licenses(organization_id,purchased_by,price_cents,competition_id,category_id,code,purchased_at)
      values(p_org,p_buyer,p_cents,p_comp,p_category,digits,p_paid) on conflict(code) do nothing;
    exit when found;
  end loop;
end;
$$;
revoke all on function app.issue_license(uuid,uuid,integer,uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

-- Las licencias históricas se atribuyen al actor del pago cuando consta en auditoría.
select app.issue_license(c.organization_id,coalesce(
  (select a.actor_id from public.audit_log a where a.organization_id=c.organization_id
    and a.entity_id=c.id::text and a.entity='tournament_categories' and a.actor_id is not null
    order by a.id desc limit 1),c.created_by,
  -- Sin autor registrado, el pase de regalo queda con la persona dueña de la organización.
  (select m.user_id from public.memberships m where m.organization_id=c.organization_id and m.role='owner'
    order by m.created_at limit 1)),c.price_cents,c.competition_id,c.id,c.paid_at)
from public.tournament_categories c where c.paid_at is not null and c.price_cents>0;

create function app.sync_license() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='DELETE' or new.paid_at is null then
    update public.category_licenses set voided_at=now() where organization_id=old.organization_id
      and category_id=old.id and voided_at is null;
  elsif new.price_cents>0 and not exists(select from public.category_licenses where organization_id=new.organization_id
      and category_id=new.id and voided_at is null) then
    perform app.issue_license(new.organization_id,coalesce(auth.uid(),new.created_by),new.price_cents,new.competition_id,new.id,new.paid_at);
  end if;
  return coalesce(new,old);
end;
$$;
revoke all on function app.sync_license() from public,anon,authenticated;
create trigger purchase_pass after insert or update of paid_at on public.tournament_categories
  for each row when (new.paid_at is not null) execute function app.sync_license();
create trigger cancel_pass before delete or update of paid_at on public.tournament_categories
  for each row when (old.paid_at is not null) execute function app.sync_license();

create function public.redeem_coach_pass(p_code text,p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); address text; gift public.category_licenses%rowtype;
begin
  if u is null or exists(select from app.pending_legal(false)) then raise exception 'Revisa tu cuenta.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('coach:'||u::text,0));
  delete from app.coach_attempts where user_id=u and tried_at<=clock_timestamp()-interval '1 hour';
  if (select count(*) from app.coach_attempts where user_id=u)>=5 then return 'limited'; end if;
  -- Devolver estado (sin excepción) conserva también los intentos fallidos.
  insert into app.coach_attempts(user_id) values(u);
  select lower(email) into address from auth.users where id=u and email_confirmed_at is not null for share;
  if address is null or address is distinct from lower(btrim(p_email)) then return 'email'; end if;
  update public.category_licenses set redeemed_at=now()
    where code=p_code and voided_at is null and redeemed_at is null returning * into gift;
  if not found then return 'invalid'; end if;
  insert into app.coach_claims(organization_id,license_id,user_id,email) values(gift.organization_id,gift.id,u,address);
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(gift.organization_id,u,'coach.redeemed','category_licenses',gift.id::text,'{}');
  return 'saved';
end;
$$;
create function public.has_coach_pass() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from app.coach_claims where user_id=auth.uid())
$$;
revoke all on function public.redeem_coach_pass(text,text),public.has_coach_pass() from public,anon;
grant execute on function public.redeem_coach_pass(text,text),public.has_coach_pass() to authenticated;

insert into public.benefit_programs(id,plan_id,audience,name,discount_pct,summary,is_active)
values('silkka_pro','silkka_pro','organization','Silkka Pro',10,'Producción de uniformes y productos de línea Silkka.',true);
insert into public.benefit_program_categories(program_id,category_id)
  select 'silkka_pro',id from public.benefit_categories where slug in ('uniformes-deportivos','uniformes-staff','productos-linea');

-- El contrato por categoría no tiene período mensual. Se conservan mínimos, margen y Player Plus.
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
      and ((s.plan_id='silkka_pro' and s.status='active' and exists (
        select from public.category_licenses cl where cl.organization_id=p_org and cl.voided_at is null))
        or (s.current_period_start <= now()
      and ((s.status = 'active' and s.current_period_end >= now())
        or (s.status = 'trialing' and s.trial_ends_at >= now()))))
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
drop function public.tournament_terms(uuid);
create function public.tournament_terms(p_org uuid)
returns table (category_price_cents integer, included_categories integer, credential_price_cents integer,
               writable boolean, can_buy boolean, requires_license boolean, available_credits bigint, max_category_teams integer)
language sql stable security definer set search_path = ''
as $$
  select p.category_price_cents, p.included_categories, p.credential_price_cents,
    app.org_is_writable(p_org), app.can(p_org, 'finance.manage') and s.provider = 'simulated'
      and exists (select 1 from public.platform_settings where key='billing.mode' and value='"simulated"'::jsonb),
    p.id='silkka_pro', (select count(*) from public.category_licenses where organization_id=p_org
      and category_id is null and voided_at is null),p.max_category_teams
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org and app.can_as_admin(p_org, 'sports.manage')
$$;
revoke all on function public.tournament_terms(uuid) from public, anon;
grant execute on function public.tournament_terms(uuid) to authenticated;
create or replace function public.license_category(p_org uuid,p_competition uuid,p_category uuid,p_expected_cents integer)
returns uuid language plpgsql security definer set search_path = ''
as $$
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
  if v_provider is distinct from 'simulated' or
     (select value from public.platform_settings where key='billing.mode') is distinct from '"simulated"'::jsonb
     or (v_price>0 and not app.can(p_org,'finance.manage')) then
    raise exception 'Se requiere pago simulado y permiso de Finanzas.' using errcode='42501';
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
  update public.tournament_categories set price_cents=v_price,paid_at=now()
    where organization_id=p_org and competition_id=p_competition and id=p_category;
  return p_category;
end;
$$;

create function public.open_category(p_org uuid,p_competition uuid,p_name text,p_use_credit boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare category uuid;
begin
  category:=public.draft_category(p_org,p_competition,p_name);
  if p_use_credit then perform public.license_category(p_org,p_competition,category,0); end if;
  return category;
end;
$$;
revoke all on function public.open_category(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.open_category(uuid,uuid,text,boolean) to authenticated;
