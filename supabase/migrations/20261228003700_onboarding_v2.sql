-- D-14e · Alta v2 (pedido del propietario, 2026-12-15).
-- 1. Primero se paga la licencia de $2,500 (liga + torneo + primera categoría) y después se responde el cuestionario.
-- 2. Ya no se pide CURP al creador de la liga: solo a jugadores. Se borran las huellas guardadas.
-- 3. Descuento por volumen al comprar más categorías en el alta. Los porcentajes viven en plans.
-- 4. El alta exige correo confirmado.

alter table public.plans add column volume_discounts jsonb not null default '[]'
  check (jsonb_typeof(volume_discounts) = 'array');
comment on column public.plans.volume_discounts is
  'Escalones [{min_categories, percent}] del alta. El escalón se elige con el total de categorías, incluida la ya pagada.';
update public.plans set volume_discounts = '[{"min_categories":3,"percent":10},{"min_categories":11,"percent":20}]'
  where id = 'silkka_pro';

create function app.volume_discount(p_plan text, p_categories integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(max((t->>'percent')::integer), 0)
  from public.plans p, jsonb_array_elements(p.volume_discounts) t
  where p.id = p_plan and (t->>'min_categories')::integer <= p_categories
    and (t->>'percent')::integer between 0 and 90
$$;
revoke all on function app.volume_discount(text, integer) from public, anon;
grant execute on function app.volume_discount(text, integer) to authenticated;

create function app.email_confirmed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from auth.users where id = auth.uid() and email_confirmed_at is not null)
$$;
revoke all on function app.email_confirmed() from public, anon;
grant execute on function app.email_confirmed() to authenticated;

-- Sin CURP del creador. La columna queda solo para no romper filas antiguas y se vacía.
alter table app.organizer_signup alter column curp_hash drop not null, alter column curp_masked drop not null,
  alter column full_name drop not null, alter column phone drop not null;
update app.organizer_signup set curp_hash = null, curp_masked = null;
alter table app.organizer_signup drop constraint organizer_signup_step_check;
alter table app.organizer_signup add constraint organizer_signup_step_check check (step between 1 and 6);
alter table app.organizer_signup alter column step set default 1;

-- El panel se abre al terminar el cuestionario, aunque la licencia ya esté pagada.
create or replace function public.panel_access(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists(select from public.memberships where user_id=auth.uid() and organization_id=p_org) then 'denied'
    when exists(select from public.subscriptions where organization_id=p_org and plan_id<>'silkka_pro') then 'ready'
    when exists(select from app.organizer_signup where organization_id=p_org and step<6) then
      case when app.has_org_role(p_org,array['owner']::public.org_role[]) then 'setup' else 'pending' end
    when exists(select from public.category_licenses where organization_id=p_org and voided_at is null) then 'ready'
    when app.has_org_role(p_org,array['owner']::public.org_role[]) then 'setup'
    else 'pending' end
$$;

create or replace function public.signup_progress(p_org uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('org',s.organization_id,'organization',o.name,
    'fullName',s.full_name,'phone',s.phone,'league',s.league_id,
    'name',s.league_name,'city',s.city,'country',s.country,'modality',s.modality,'gender',s.gender,
    'days',s.play_days,'grounds',s.grounds,'social',s.social_links,'quantity',s.quantity,'step',s.step)
    from app.organizer_signup s join public.organizations o on o.id=s.organization_id
    where s.creator=auth.uid() and public.panel_access(s.organization_id)='setup'
      and (p_org is null or s.organization_id=p_org) order by s.updated_at desc limit 1),'{}'::jsonb)
$$;

-- Paso 0: pago simulado de la primera licencia. Crea la organización o completa una ya creada sin licencia.
create function public.start_license(p_organization text, p_total_cents bigint, p_org uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); org uuid := p_org; plan public.plans%rowtype; league uuid;
begin
  if u is null or exists(select from app.pending_legal(true))
    or (select value from public.platform_settings where key='billing.mode') is distinct from '"simulated"'::jsonb then
    raise exception 'Compra simulada no disponible.' using errcode='42501';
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
  perform app.issue_license(org,u,plan.category_price_cents);
  update public.subscriptions set status='active' where organization_id=org;
  select id into league from public.leagues where organization_id=org and status='active' order by created_at limit 1;
  insert into app.organizer_signup(organization_id,creator,league_id,step)
    values(org,u,coalesce(league,gen_random_uuid()),1);
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(org,u,'license.simulated','organizations',org::text,jsonb_build_object('total_cents',p_total_cents));
  return org;
end;
$$;

create or replace function public.save_signup(p_step integer,p_data jsonb,p_org uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); d app.organizer_signup%rowtype; days text[]; qty integer; v_phone text;
begin
  if u is null or p_org is null or exists(select from app.pending_legal(true)) or not app.email_confirmed()
    or public.panel_access(p_org)<>'setup' then
    raise exception 'Revisa tu cuenta.' using errcode='42501';
  end if;
  select * into d from app.organizer_signup where organization_id=p_org for update;
  if not found or d.creator<>u or p_step is null or p_step not between 1 and least(4,d.step) then
    raise exception 'Revisa el paso del alta.' using errcode='42501';
  end if;
  if p_step=1 then
    v_phone:=regexp_replace(coalesce(p_data->>'phone',''),'[\s()-]','','g');
    if length(btrim(coalesce(p_data->>'fullName',''))) not between 2 and 120 or v_phone !~ '^\+?\d{8,15}$' then
      raise exception 'Revisa tu nombre y teléfono.' using errcode='22023';
    end if;
    update app.organizer_signup set full_name=btrim(p_data->>'fullName'),phone=v_phone,
      step=greatest(step,2),updated_at=now() where organization_id=p_org;
  elsif p_step=2 then
    if length(btrim(coalesce(p_data->>'name',''))) not between 2 and 120
      or length(btrim(coalesce(p_data->>'city',''))) not between 1 and 100
      or length(btrim(coalesce(p_data->>'country',''))) not between 1 and 100 then
      raise exception 'Completa el nombre, la ciudad y el país.' using errcode='22023';
    end if;
    update app.organizer_signup set league_name=btrim(p_data->>'name'),city=btrim(p_data->>'city'),
      country=btrim(p_data->>'country'),step=greatest(step,3),updated_at=now() where organization_id=p_org;
  elsif p_step=3 then
    days:=array(select w from unnest(array['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']) with ordinality as t(w,n)
      where w in (select jsonb_array_elements_text(p_data->'days')) order by n);
    if exists(select from jsonb_array_elements_text(coalesce(p_data->'days','[]'::jsonb)) as x(day) where x.day <> all(days))
      or cardinality(days)=0 or p_data->>'modality' is null or p_data->>'gender' is null
      or length(btrim(coalesce(p_data->>'grounds',''))) not between 1 and 300 or length(p_data->>'social')>500 then
      raise exception 'Completa los datos de juego.' using errcode='22023';
    end if;
    update app.organizer_signup set modality=(p_data->>'modality')::public.modality,gender=(p_data->>'gender')::public.gender_branch,
      play_days=days,grounds=btrim(p_data->>'grounds'),social_links=nullif(btrim(p_data->>'social'),''),
      step=greatest(step,4),updated_at=now() where organization_id=p_org;
  else
    -- Total de categorías del torneo, contando la que ya se pagó.
    qty:=(p_data->>'quantity')::integer;
    if qty is null or qty not between 1 and (select max_categories_per_order from public.plans where id='silkka_pro') then
      raise exception 'Revisa la cantidad de categorías.' using errcode='22023';
    end if;
    update app.organizer_signup set quantity=qty,step=5,updated_at=now() where organization_id=p_org;
  end if;
  return p_org;
end;
$$;

-- Cierre del alta: compra las categorías extra con el descuento del escalón y crea la liga privada.
create function public.finish_signup(p_org uuid,p_quantity integer,p_total_cents bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d app.organizer_signup%rowtype; plan public.plans%rowtype; extra integer; unit bigint; pct integer;
begin
  if not app.has_org_role(p_org,array['owner']::public.org_role[]) or exists(select from app.pending_legal(true))
    or not app.email_confirmed()
    or (select value from public.platform_settings where key='billing.mode') is distinct from '"simulated"'::jsonb then
    raise exception 'Compra simulada no disponible.' using errcode='42501';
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
    values(p_org,auth.uid(),'categories.simulated','organizations',p_org::text,
      jsonb_build_object('quantity',p_quantity,'extra',extra,'discount_pct',pct,'total_cents',p_total_cents));
  return d.league_id;
end;
$$;

drop function public.buy_first_categories(uuid,integer,bigint);
revoke all on function public.start_license(text,bigint,uuid),public.finish_signup(uuid,integer,bigint) from public,anon;
grant execute on function public.start_license(text,bigint,uuid),public.finish_signup(uuid,integer,bigint) to authenticated;

-- Aviso de privacidad v3: el creador de la liga ya no entrega CURP.
insert into public.legal_documents(kind,version,title,body,published_at,legal_review_pending)
select kind,3,title,body||$doc$

## Alta de organizadores
Para activar tu licencia y configurar tu liga guardamos el nombre de la organización, tu nombre y teléfono, los datos de la liga, sus días, sedes, redes y el escudo opcional. Conservamos cada paso al continuar para que puedas retomar el alta. Al creador de la liga no le pedimos CURP. La CURP solo se solicita a jugadores, con su consentimiento, para identificarlos como persona única. El escudo se guarda en almacenamiento privado. Si haces pública la liga, sus datos deportivos, ubicación, sedes y redes pueden ser públicos.

## Licencias y pases de Coach Pro
Registramos las compras simuladas y los pases para entregarlos a quien compra. Al canjear guardamos la cuenta y el correo confirmado para reservar el derecho a Coach Pro y avisarte cuando esté disponible. Registramos los intentos para prevenir abusos y auditamos el canje. Quien regala el pase puede consultar su estado, sin ver el correo de quien lo recibió.$doc$,now(),true
from public.legal_documents where kind='privacy_notice' and version=1;
