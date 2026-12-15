-- Antes de la compra las políticas y disparadores de escritura ven una suscripción
-- incompleta. Tampoco sirve la activación mensual de contratos anteriores.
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
  if exists (select 1 from app.pending_legal(true)) then
    raise exception 'Acepta el aviso y los términos vigentes antes de crear tu organización' using errcode = '42501';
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
          case when v_plan.id = 'silkka_pro' then 'incomplete' when v_trial then 'trialing' else 'incomplete' end::public.subscription_status,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end,
          case when v_trial then now() end,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end);

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);
  return v_org;
end;
$$;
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
   where organization_id = p_org and status = 'incomplete' and plan_id <> 'silkka_pro';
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

update public.subscriptions s set status='incomplete'
  where s.plan_id='silkka_pro' and s.status='active'
  and not exists(select from public.category_licenses where organization_id=s.organization_id and voided_at is null);

alter table public.leagues add column city text, add column country text,
  add column play_days text[] not null default '{}', add column grounds text,
  add column social_links text;

-- El borrador no se expone en el catálogo de ligas ni se vuelca al registro de auditoría.
create table app.organizer_signup (
  organization_id uuid primary key references public.organizations on delete cascade,
  creator uuid not null references auth.users,
  full_name text not null check(length(full_name) between 2 and 120),
  phone text not null check(phone ~ '^\+?[0-9]{8,15}$'),
  curp_hash bytea not null,
  curp_masked text not null,
  league_id uuid not null default gen_random_uuid(),
  league_name text, city text, country text,
  modality public.modality, gender public.gender_branch, play_days text[], grounds text, social_links text,
  quantity integer, step integer not null default 2 check(step between 2 and 6),
  updated_at timestamptz not null default now()
);
alter table app.organizer_signup enable row level security;
alter table app.organizer_signup force row level security;
revoke all on app.organizer_signup from public,anon,authenticated,service_role;
create index creator_progress on app.organizer_signup(creator,updated_at);

create function public.panel_access(p_org uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists(select from public.memberships where user_id=auth.uid() and organization_id=p_org) then 'denied'
    when exists(select from public.subscriptions where organization_id=p_org and plan_id<>'silkka_pro')
      or exists(select from public.category_licenses where organization_id=p_org and voided_at is null) then 'ready'
    when app.has_org_role(p_org,array['owner']::public.org_role[]) then 'setup'
    else 'pending' end
$$;

create function public.signup_progress(p_org uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('org',s.organization_id,'organization',o.name,
    'fullName',s.full_name,'phone',s.phone,'mask',s.curp_masked,'league',s.league_id,
    'name',s.league_name,'city',s.city,'country',s.country,'modality',s.modality,'gender',s.gender,
    'days',s.play_days,'grounds',s.grounds,'social',s.social_links,'quantity',s.quantity,'step',s.step)
    from app.organizer_signup s join public.organizations o on o.id=s.organization_id
    where s.creator=auth.uid() and public.panel_access(s.organization_id)='setup'
      and (p_org is null or s.organization_id=p_org) order by s.updated_at desc limit 1),'{}'::jsonb)
$$;

create function public.save_signup(p_step integer,p_data jsonb,p_org uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org uuid:=p_org; u uuid:=auth.uid(); c text; d app.organizer_signup%rowtype;
  days text[]; qty integer; league uuid;
begin
  if u is null or exists(select from app.pending_legal(true)) then raise exception 'Revisa tu cuenta.' using errcode='42501'; end if;
  if org is null and p_step=1 then
    perform pg_advisory_xact_lock(hashtextextended('orgs:'||u::text,0));
    if public.signup_progress() <> '{}'::jsonb then raise exception 'Ya tienes un alta en curso. Recarga la página.'; end if;
    org:=public.create_organization(p_data->>'organization','org-'||gen_random_uuid()::text,'silkka_pro');
  end if;
  if public.panel_access(org)<>'setup' or not exists(select from public.subscriptions s join public.organizations o on o.id=s.organization_id
    where s.organization_id=org and o.status='active' and s.status='incomplete' and s.plan_id='silkka_pro' for update of s) then
    raise exception 'Alta no disponible.' using errcode='42501';
  end if;
  select * into d from app.organizer_signup where organization_id=org for update;
  if (d.creator is not null and d.creator<>u) or p_step is null or p_step not between 1 and least(4,coalesce(d.step,1)) then
    raise exception 'Revisa el paso del alta.' using errcode='42501';
  end if;
  if p_step=1 then
    if coalesce(p_data->>'curp','')<>'' or d.curp_hash is null then c:=app.normalize_curp(p_data->>'curp'); end if;
    select id into league from public.leagues where organization_id=org and status='active' order by created_at limit 1;
    insert into app.organizer_signup(organization_id,creator,full_name,phone,curp_hash,curp_masked,league_id)
      values(org,u,btrim(p_data->>'fullName'),p_data->>'phone',
        case when c is null then d.curp_hash else app.curp_hash(c) end,
        coalesce(left(c,4)||repeat('*',12)||right(c,2),d.curp_masked),coalesce(league,gen_random_uuid()))
      on conflict(organization_id) do update set full_name=excluded.full_name,phone=excluded.phone,
        curp_hash=excluded.curp_hash,curp_masked=excluded.curp_masked,step=2,updated_at=now();
  elsif p_step=2 then
    if length(btrim(coalesce(p_data->>'name',''))) not between 2 and 120
      or length(btrim(coalesce(p_data->>'city',''))) not between 1 and 100
      or length(btrim(coalesce(p_data->>'country',''))) not between 1 and 100 then
      raise exception 'Completa el nombre, la ciudad y el país.' using errcode='22023';
    end if;
    update app.organizer_signup set league_name=btrim(p_data->>'name'),city=btrim(p_data->>'city'),
      country=btrim(p_data->>'country'),step=3,updated_at=now() where organization_id=org;
  elsif p_step=3 then
    -- Orden de la semana, sin duplicados. Un día desconocido deja el arreglo incompleto.
    days:=array(select w from unnest(array['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']) with ordinality as t(w,n)
      where w in (select jsonb_array_elements_text(p_data->'days')) order by n);
    if exists(select from jsonb_array_elements_text(coalesce(p_data->'days','[]'::jsonb)) as x(day) where x.day <> all(days)) then
      raise exception 'Completa los datos de juego.' using errcode='22023';
    end if;
    if cardinality(days)=0 or array_position(days,null) is not null or not days <@ array['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']
      or p_data->>'modality' is null or p_data->>'gender' is null
      or length(btrim(coalesce(p_data->>'grounds',''))) not between 1 and 300 or length(p_data->>'social')>500 then
      raise exception 'Completa los datos de juego.' using errcode='22023';
    end if;
    update app.organizer_signup set modality=(p_data->>'modality')::public.modality,gender=(p_data->>'gender')::public.gender_branch,
      play_days=days,grounds=btrim(p_data->>'grounds'),social_links=nullif(btrim(p_data->>'social'),''),step=4,updated_at=now()
      where organization_id=org;
  else
    qty:=(p_data->>'quantity')::integer;
    if qty is null or qty not between 1 and (select max_categories_per_order from public.plans where id='silkka_pro') then
      raise exception 'Revisa la cantidad de categorías.' using errcode='22023';
    end if;
    update app.organizer_signup set quantity=qty,step=5,updated_at=now() where organization_id=org;
  end if;
  return org;
end;
$$;

create function public.buy_first_categories(p_org uuid,p_quantity integer,p_total_cents bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d app.organizer_signup%rowtype; plan public.plans%rowtype;
begin
  if not app.has_org_role(p_org,array['owner']::public.org_role[]) or exists(select from app.pending_legal(true))
    or (select value from public.platform_settings where key='billing.mode') is distinct from '"simulated"'::jsonb then
    raise exception 'Compra simulada no disponible.' using errcode='42501';
  end if;
  select p.* into plan from public.subscriptions s join public.plans p on p.id=s.plan_id
    join public.organizations o on o.id=s.organization_id where s.organization_id=p_org and o.status='active'
    and s.provider='simulated' and s.status='incomplete' and p.id='silkka_pro' and p.is_active for update of s for share of p,o;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  select * into d from app.organizer_signup where organization_id=p_org and creator=auth.uid() and step=5 for update;
  if not found or d.quantity is distinct from p_quantity or p_quantity not between 1 and plan.max_categories_per_order
    or p_total_cents is distinct from plan.category_price_cents::bigint*p_quantity or plan.category_price_cents<=0 then
    raise exception 'Revisa el cuestionario, la cantidad y el precio vigente.' using errcode='22023';
  end if;
  for i in 1..p_quantity loop perform app.issue_license(p_org,auth.uid(),plan.category_price_cents); end loop;
  update public.subscriptions set status='active' where organization_id=p_org;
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
      jsonb_build_object('quantity',p_quantity,'total_cents',p_total_cents));
  return d.league_id;
end;
$$;
revoke all on function public.panel_access(uuid),public.signup_progress(uuid),public.save_signup(integer,jsonb,uuid),
  public.buy_first_categories(uuid,integer,bigint) from public,anon;
grant execute on function public.panel_access(uuid),public.signup_progress(uuid),public.save_signup(integer,jsonb,uuid),
  public.buy_first_categories(uuid,integer,bigint) to authenticated;

-- Escudo privado con nombre fijo. No se confía en una ruta enviada dentro del formulario.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('league-logos','league-logos',false,307200,array['image/webp','image/png','image/jpeg']);
create function app.manage_league_logo(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from app.organizer_signup d where d.creator=auth.uid() and d.step<6
    and public.panel_access(d.organization_id)='setup' and p_path=d.organization_id::text||'/'||d.league_id::text||'/logo')
    or exists(select from public.leagues l where p_path=l.organization_id::text||'/'||l.id::text||'/logo'
      and app.can_as_admin(l.organization_id,'sports.manage') and app.org_is_writable(l.organization_id))
$$;
revoke all on function app.manage_league_logo(text) from public,anon;
grant execute on function app.manage_league_logo(text) to authenticated;
create policy league_logo_access on storage.objects for all to authenticated
  using(bucket_id='league-logos' and app.manage_league_logo(name))
  with check(bucket_id='league-logos' and app.manage_league_logo(name));

-- Nueva versión, sin modificar recibos ni textos publicados.
insert into public.legal_documents(kind,version,title,body,published_at,legal_review_pending)
select kind,2,title,body||$doc$

## Alta de organizadores
Para configurar tu liga guardamos tu nombre y teléfono, los datos de la liga, sus días, sedes, redes y el escudo opcional. Conservamos cada paso al continuar para que puedas retomar el alta. De tu CURP guardamos una huella criptográfica y una versión enmascarada para identificar al creador. Solo validamos su estructura, sin consultar a RENAPO. El escudo se guarda en almacenamiento privado. Si haces pública la liga, sus datos deportivos, ubicación, sedes y redes pueden ser públicos.

## Licencias y pases de Coach Pro
Registramos las compras simuladas y los pases para entregarlos a quien compra. Al canjear guardamos la cuenta y el correo confirmado para reservar el derecho a Coach Pro y avisarte cuando esté disponible. Registramos los intentos para prevenir abusos y auditamos el canje. Quien regala el pase puede consultar su estado, sin ver el correo de quien lo recibió.$doc$,now(),true
from public.legal_documents where kind='privacy_notice' and version=1;

create or replace function public.publish_league(p_org uuid, p_draft jsonb, p_fixtures jsonb)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid := (p_draft->>'id')::uuid;
  v_season uuid := gen_random_uuid();
  v_competition uuid := gen_random_uuid();
  v_slug text;
  v_venue jsonb;
  v_team_count integer;
  v_category uuid;
begin
  perform app.require_league_builder(p_org);
  perform app.lock_schedule(p_org);
  -- Reintento tras una respuesta perdida: el identificador persistido se reutiliza.
  select slug into v_slug from public.leagues where id = v_league and organization_id = p_org;
  if found and exists(select from public.seasons where organization_id=p_org and league_id=v_league) then return v_slug; end if;
  if p_draft->>'timezone' is not null then
    perform public.set_league_timezone(p_org, p_draft->>'timezone');
  end if;
  if v_league is null or nullif(btrim(p_draft#>>'{season,name}'), '') is null
    or nullif(btrim(p_draft#>>'{competition,name}'), '') is null
    or p_draft#>>'{season,starts_on}' is null or p_draft#>>'{season,ends_on}' is null then
    raise exception 'Completa los datos de la liga, temporada y competición.';
  end if;
  -- El alta ya dejó una liga privada, aún sin temporada ni equipos.
  if v_slug is not null then
    if exists(select from public.teams where organization_id=p_org and league_id=v_league)
      or not exists(select from app.organizer_signup where organization_id=p_org and league_id=v_league and step=6) then
      raise exception 'Esta liga ya está configurada.';
    end if;
    update public.leagues set name=btrim(p_draft->>'name'),modality=(p_draft->>'modality')::public.modality,
      gender=(p_draft->>'gender')::public.gender_branch,settings=p_draft->'settings',is_public=(p_draft->>'is_public')::boolean
      where organization_id=p_org and id=v_league;
  else
  v_slug := app.league_slug(p_org, p_draft->>'name');
  insert into public.leagues (id, organization_id, name, slug, modality, gender, settings, is_public)
    values (v_league, p_org, btrim(p_draft->>'name'), v_slug, (p_draft->>'modality')::public.modality,
      (p_draft->>'gender')::public.gender_branch, p_draft->'settings', (p_draft->>'is_public')::boolean);
  end if;
  insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on)
    values (v_season, p_org, v_league, btrim(p_draft#>>'{season,name}'),
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);
  insert into public.competitions (id, organization_id, season_id, name, category, format, rules, starts_on, ends_on)
    values (v_competition, p_org, v_season, btrim(p_draft#>>'{competition,name}'), nullif(btrim(p_draft#>>'{competition,category}'), ''),
      (p_draft#>>'{competition,format}')::public.competition_format, p_draft#>'{competition,rules}',
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);

  for v_venue in select value from jsonb_array_elements(coalesce(p_draft->'venues', '[]'::jsonb))
  loop
    -- Las sedes elegidas se referencian en los partidos. Solo se crean aquí las nuevas.
    perform public.save_league_venue(p_org, v_venue, v_venue->'availability');
  end loop;
  insert into public.teams (id, organization_id, league_id, name, short_name, primary_color)
    select t.id, p_org, v_league, btrim(t.name), nullif(btrim(t.short_name), ''), t.primary_color
    from jsonb_to_recordset(p_draft->'teams') as t(id uuid, name text, short_name text, primary_color text);
  get diagnostics v_team_count = row_count;
  if v_team_count < 2 then
    raise exception 'Agrega al menos dos equipos.';
  end if;

  -- El asistente inicial publica el calendario y confirma su primera categoría juntos.
  if exists (select 1 from public.subscriptions where organization_id=p_org and plan_id='silkka_pro') then
    v_category := public.draft_category(p_org,v_competition,
      coalesce(nullif(btrim(p_draft#>>'{competition,category}'),''),'Libre'));
    perform public.license_category(p_org,v_competition,v_category,(p_draft->>'license_cents')::integer);
    perform public.enroll_category_teams(p_org,v_competition,v_category,
      array(select id from public.teams where organization_id=p_org and league_id=v_league));
  end if;
  perform public.save_schedule(v_competition, p_fixtures);
  return v_slug;
exception when data_exception or check_violation or not_null_violation then
  raise exception 'Revisa los nombres, fechas y reglas de la liga.';
end;
$$;
