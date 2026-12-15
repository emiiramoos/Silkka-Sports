-- D-14. Los contratos anteriores siguen activos, fuera del catálogo.
update public.plans set is_public = false where is_public;
insert into public.plans (id,name,description,price_cents,trial_days,max_active_leagues,
  max_active_competitions,max_teams,max_players,max_admins,features,included_credentials,
  credential_price_cents,credential_bulk_price_cents,category_price_cents,included_categories)
select 'silkka_pro','Silkka Pro','Una liga y torneos ilimitados. Licencia por categoría.',
  0,0,1,null,max_teams,max_players,max_admins,features,0,5000,5000,250000,0
from public.plans where id = 'empresarial';

-- Los clientes históricos conservan la lectura de los límites de su contrato.
create policy contracted_plan on public.plans for select to authenticated using (
  exists (select 1 from public.subscriptions s where s.plan_id = plans.id
    and app.can_as_admin(s.organization_id,'sports.manage'))
);

-- Comunicar la regla explícita al editor, incluso para contratos sin límite de torneos.
drop function public.tournament_terms(uuid);
create function public.tournament_terms(p_org uuid)
returns table (category_price_cents integer, included_categories integer, credential_price_cents integer,
               writable boolean, can_buy boolean, requires_license boolean)
language sql stable security definer set search_path = ''
as $$
  select p.category_price_cents, p.included_categories, p.credential_price_cents,
    app.org_is_writable(p_org), app.can(p_org, 'finance.manage') and s.provider = 'simulated'
      and exists (select 1 from public.platform_settings where key='billing.mode' and value='"simulated"'::jsonb),
    p.id='silkka_pro'
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org and app.can_as_admin(p_org, 'sports.manage')
$$;
revoke all on function public.tournament_terms(uuid) from public, anon;
grant execute on function public.tournament_terms(uuid) to authenticated;

-- La cuenta se activa al crearla, sin prueba, vencimiento mensual ni primer cobro.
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
          case when v_plan.id = 'silkka_pro' then 'active' when v_trial then 'trialing' else 'incomplete' end::public.subscription_status,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end,
          case when v_trial then now() end,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end);

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);
  return v_org;
end;
$$;
create or replace function public.purchase_extra_competition(p_org uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_price integer;
  v_provider text;
  v_id uuid;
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
  if v_provider is distinct from 'simulated' then
    raise exception 'El cobro con tarjeta aún no está disponible' using errcode = 'P0001';
  end if;
  -- Un torneo extra sin usar a la vez: evita compras duplicadas por doble clic.
  if exists (select 1 from public.competition_extras e
             where e.organization_id = p_org and e.status = 'paid' and e.used_at is null) then
    raise exception 'Ya tienes un torneo extra disponible: crea tu torneo para usarlo'
      using errcode = 'P0001', hint = 'extra_competition_available';
  end if;
  insert into public.competition_extras (organization_id, price_cents, provider, status, purchased_by)
  values (p_org, v_price, 'simulated', 'paid', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Todas las categorías de D-13 ya se habían confirmado al crearlas.
alter table public.tournament_categories add column paid_at timestamptz;
update public.tournament_categories set paid_at = created_at;
create trigger category_payment_audit after update of paid_at on public.tournament_categories
  for each row execute function app.audit_trigger();

create table public.tournament_category_teams (
  organization_id uuid not null,
  competition_id uuid not null,
  category_id uuid not null,
  team_id uuid not null,
  primary key (organization_id,competition_id,category_id,team_id),
  foreign key (organization_id,competition_id,category_id)
    references public.tournament_categories(organization_id,competition_id,id) on delete cascade,
  foreign key (organization_id,team_id) references public.teams(organization_id,id) on delete cascade
);
create index category_teams_by_team on public.tournament_category_teams(organization_id,team_id);
alter table public.tournament_category_teams enable row level security;
alter table public.tournament_category_teams force row level security;
revoke all on public.tournament_category_teams from public,anon,authenticated;
grant select on public.tournament_category_teams to authenticated;
create policy category_teams_read on public.tournament_category_teams for select to authenticated
  using (app.can_as_admin(organization_id,'sports.manage'));

insert into public.tournament_category_teams
select distinct cp.organization_id,cp.competition_id,cp.category_id,p.team_id
from public.tournament_category_players cp
join public.players p on p.organization_id=cp.organization_id and p.id=cp.player_id
join public.teams t on t.organization_id=p.organization_id and t.id=p.team_id
join public.competitions c on c.organization_id=cp.organization_id and c.id=cp.competition_id
join public.seasons s on s.organization_id=c.organization_id and s.id=c.season_id and s.league_id=t.league_id;

-- Siempre bloquear primero el torneo. Serializa alta, compra, inscripción y cierre.
create function app.lock_open_tournament(p_org uuid,p_competition uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_league uuid;
begin
  perform app.require_league_builder(p_org);
  select l.id into v_league from public.competitions c
    join public.seasons s on s.organization_id=c.organization_id and s.id=c.season_id
    join public.leagues l on l.organization_id=s.organization_id and l.id=s.league_id
    where c.organization_id=p_org and c.id=p_competition and c.finished_at is null
      and c.status='active' and s.status='active' and l.status='active'
    for update of c for share of s,l;
  if not found then raise exception 'Torneo no disponible.' using errcode='42501'; end if;
  return v_league;
end;
$$;
revoke all on function app.lock_open_tournament(uuid,uuid) from public,anon,authenticated;

create function public.draft_category(p_org uuid,p_competition uuid,p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform app.lock_open_tournament(p_org,p_competition);
  insert into public.tournament_categories(organization_id,competition_id,name,price_cents,created_by)
    values(p_org,p_competition,btrim(p_name),0,auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

create function public.license_category(p_org uuid,p_competition uuid,p_category uuid,p_expected_cents integer)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_price integer; v_provider text; v_paid timestamptz;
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
  if v_price is distinct from p_expected_cents then
    raise exception 'El importe cambió. Actualiza el torneo.' using errcode='22023';
  end if;
  update public.tournament_categories set price_cents=v_price,paid_at=now()
    where organization_id=p_org and competition_id=p_competition and id=p_category;
  return p_category;
end;
$$;

create function app.check_category_license() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.tournament_categories
    where organization_id=new.organization_id and competition_id=new.competition_id
      and id=new.category_id and paid_at is not null for share;
  if not found then
    raise exception 'Primero activa la licencia de la categoría.' using errcode='23514',hint='category_unpaid';
  end if;
  return new;
end;
$$;
revoke all on function app.check_category_license() from public,anon,authenticated;
create trigger require_team_license before insert or update on public.tournament_category_teams
  for each row execute function app.check_category_license();
create trigger require_player_license before insert or update on public.tournament_category_players
  for each row execute function app.check_category_license();

create function public.enroll_category_teams(p_org uuid,p_competition uuid,p_category uuid,p_teams uuid[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_league uuid; v_count integer;
begin
  v_league := app.lock_open_tournament(p_org,p_competition);
  perform 1 from public.teams where organization_id=p_org and league_id=v_league and status='active'
    and id=any(p_teams) order by id for share;
  get diagnostics v_count = row_count;
  if v_count=0 or v_count<>cardinality(p_teams) then
    raise exception 'Selecciona equipos activos de esta liga.' using errcode='22023';
  end if;
  insert into public.tournament_category_teams(organization_id,competition_id,category_id,team_id)
    select p_org,p_competition,p_category,id from unnest(p_teams) u(id);
  return v_count;
end;
$$;

revoke all on function public.draft_category(uuid,uuid,text), public.license_category(uuid,uuid,uuid,integer),
  public.enroll_category_teams(uuid,uuid,uuid,uuid[]) from public,anon;
grant execute on function public.draft_category(uuid,uuid,text), public.license_category(uuid,uuid,uuid,integer),
  public.enroll_category_teams(uuid,uuid,uuid,uuid[]) to authenticated;

-- Compatibilidad D-13. Compra e inscripción atómicas con la misma validación.
create or replace function public.create_tournament_category(p_org uuid,p_competition uuid,p_name text,
  p_players uuid[],p_expected_cents integer) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_teams uuid[]; v_count integer;
begin
  if coalesce(cardinality(p_players),0)=0 or p_name is null or char_length(btrim(p_name)) not between 2 and 80 then
    raise exception 'Revisa la categoría y los expedientes.' using errcode='22023';
  end if;
  v_id := public.draft_category(p_org,p_competition,p_name);
  perform public.license_category(p_org,p_competition,v_id,p_expected_cents);
  perform 1 from public.players where organization_id=p_org and status='active' and team_id is not null
    and id=any(p_players) order by id for share;
  get diagnostics v_count = row_count;
  if v_count<>cardinality(p_players) then raise exception 'Revisa los expedientes.' using errcode='22023'; end if;
  select array_agg(distinct team_id) into v_teams from public.players where organization_id=p_org and id=any(p_players);
  perform public.enroll_category_teams(p_org,p_competition,v_id,v_teams);
  insert into public.tournament_category_players(organization_id,competition_id,category_id,player_id)
    select p_org,p_competition,v_id,id from unnest(p_players) u(id);
  return v_id;
end;
$$;

-- No se puede eludir la licencia con un alta directa de partido o credencial.
create function app.require_licensed_teams() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.subscriptions where organization_id=new.organization_id and plan_id='silkka_pro')
    then return new; end if;
  if tg_table_name='matches' then
    if (select count(distinct t.team_id) from public.tournament_category_teams t
      where t.organization_id=new.organization_id and t.competition_id=new.competition_id
        and t.team_id in (new.home_team_id,new.away_team_id))<>2 then
      raise exception 'Inscribe ambos equipos en categorías con licencia de este torneo.' using errcode='23514',hint='category_unpaid';
    end if;
  elsif not exists (select 1 from public.players p
    join public.tournament_category_teams t on t.organization_id=p.organization_id and t.team_id=p.team_id
    join public.competitions c on c.organization_id=t.organization_id and c.id=t.competition_id
    where p.organization_id=new.organization_id and p.id=new.player_id and c.status='active' and c.finished_at is null) then
    raise exception 'El equipo necesita una categoría con licencia vigente.' using errcode='23514',hint='category_unpaid';
  end if;
  return new;
end;
$$;
revoke all on function app.require_licensed_teams() from public,anon,authenticated;
create trigger match_license before insert or update of competition_id,home_team_id,away_team_id on public.matches
  for each row execute function app.require_licensed_teams();
create trigger credential_license before insert on public.player_credentials
  for each row execute function app.require_licensed_teams();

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
  if found then return v_slug; end if;
  if p_draft->>'timezone' is not null then
    perform public.set_league_timezone(p_org, p_draft->>'timezone');
  end if;
  if v_league is null or nullif(btrim(p_draft#>>'{season,name}'), '') is null
    or nullif(btrim(p_draft#>>'{competition,name}'), '') is null
    or p_draft#>>'{season,starts_on}' is null or p_draft#>>'{season,ends_on}' is null then
    raise exception 'Completa los datos de la liga, temporada y competición.';
  end if;
  v_slug := app.league_slug(p_org, p_draft->>'name');
  insert into public.leagues (id, organization_id, name, slug, modality, gender, settings, is_public)
    values (v_league, p_org, btrim(p_draft->>'name'), v_slug, (p_draft->>'modality')::public.modality,
      (p_draft->>'gender')::public.gender_branch, p_draft->'settings', (p_draft->>'is_public')::boolean);
  insert into public.seasons (id, organization_id, league_id, name, starts_on, ends_on)
    values (v_season, p_org, v_league, btrim(p_draft#>>'{season,name}'),
      (p_draft#>>'{season,starts_on}')::date, (p_draft#>>'{season,ends_on}')::date);
  insert into public.competitions (id, organization_id, season_id, name, category, format, rules)
    values (v_competition, p_org, v_season, btrim(p_draft#>>'{competition,name}'), nullif(btrim(p_draft#>>'{competition,category}'), ''),
      (p_draft#>>'{competition,format}')::public.competition_format, p_draft#>'{competition,rules}');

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
