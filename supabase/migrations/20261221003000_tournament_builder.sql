-- T-35. Una competición ocupa un solo lugar aunque tenga varias categorías.
-- Se conservan los cupos ya contratados y los extras de 2400.
alter table public.plans
  alter column max_active_competitions set default 1,
  add column category_price_cents integer not null default 250000 check (category_price_cents >= 0),
  add column included_categories integer not null default 0 check (included_categories >= 0),
  alter column credential_price_cents set default 5000,
  alter column credential_bulk_price_cents set default 5000;
update public.plans set credential_price_cents = 5000, credential_bulk_price_cents = 5000;

-- Al iniciar desde cero, la liga queda privada. Si no se elige temporada se
-- proponen las mismas fechas que en el armador. Todo revierte si falta cupo.
create function public.create_tournament(p_org uuid, p_name text, p_league uuid default null,
  p_season uuid default null, p_league_name text default null, p_modality public.modality default 'f7')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid := p_league;
  v_season uuid := p_season;
  v_today date;
  v_id uuid;
begin
  perform app.require_league_builder(p_org);
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then
    raise exception 'El nombre debe tener entre 2 y 120 caracteres.' using errcode = '22023';
  end if;
  if v_league is null then
    if p_season is not null or p_league_name is null or char_length(btrim(p_league_name)) not between 2 and 120 then
      raise exception 'Escribe el nombre de la liga.' using errcode = '22023';
    end if;
    insert into public.leagues (organization_id, slug, name, is_public, modality, gender)
      values (p_org, 'liga-' || gen_random_uuid()::text, btrim(p_league_name), false, p_modality, 'mixto')
      returning id into v_league;
  else
    perform 1 from public.leagues where organization_id = p_org and id = v_league and status = 'active' for share;
    if not found then raise exception 'Liga no disponible.' using errcode = '42501'; end if;
  end if;
  if v_season is null then
    select (now() at time zone o.timezone)::date into v_today from public.organizations o where o.id = p_org;
    insert into public.seasons (organization_id, league_id, name, starts_on, ends_on)
      values (p_org, v_league, 'Temporada ' || to_char(v_today, 'YYYY-MM-DD'), v_today, v_today + 120)
      returning id into v_season;
  else
    perform 1 from public.seasons where organization_id = p_org and id = v_season
      and league_id = v_league and status = 'active' for share;
    if not found then raise exception 'Temporada no disponible.' using errcode = '42501'; end if;
  end if;
  insert into public.competitions (organization_id, season_id, name)
    values (p_org, v_season, btrim(p_name)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_tournament(uuid,text,uuid,uuid,text,public.modality) from public, anon;
grant execute on function public.create_tournament(uuid,text,uuid,uuid,text,public.modality) to authenticated;

-- Una imagen privada por competición. El nombre es determinista y no lo elige el cliente.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tournament-covers', 'tournament-covers', false, 307200, array['image/png','image/webp']);

create function app.can_access_cover(p_name text, p_write boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.competitions c
    where c.id = app.photo_path_id(p_name, 2)
      and p_name = c.organization_id::text || '/' || c.id::text || '/cover'
      and app.can_as_admin(c.organization_id, 'sports.manage')
      and (not p_write or (app.org_is_writable(c.organization_id) and c.status = 'active' and c.finished_at is null)))
$$;
revoke all on function app.can_access_cover(text,boolean) from public, anon;
grant execute on function app.can_access_cover(text,boolean) to authenticated;
create policy tournament_cover_read on storage.objects for select to authenticated
  using (bucket_id = 'tournament-covers' and app.can_access_cover(name, false));
create policy tournament_cover_create on storage.objects for insert to authenticated
  with check (bucket_id = 'tournament-covers' and app.can_access_cover(name, true));
create policy tournament_cover_replace on storage.objects for update to authenticated
  using (bucket_id = 'tournament-covers' and app.can_access_cover(name, true))
  with check (bucket_id = 'tournament-covers' and app.can_access_cover(name, true));

-- El precio pagado queda congelado. No hay datos personales duplicados ni escrituras directas.
create table public.tournament_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  competition_id uuid not null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  price_cents integer not null check (price_cents >= 0),
  provider text not null default 'simulated' check (provider = 'simulated'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, competition_id) references public.competitions(organization_id, id) on delete cascade,
  unique (organization_id, competition_id, id)
);
create unique index category_name_once on public.tournament_categories (organization_id, competition_id, lower(name));
create table public.tournament_category_players (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  competition_id uuid not null,
  category_id uuid not null,
  player_id uuid not null,
  primary key (organization_id, competition_id, player_id),
  foreign key (organization_id, competition_id, category_id)
    references public.tournament_categories(organization_id, competition_id, id) on delete cascade,
  foreign key (organization_id, player_id) references public.players(organization_id, id) on delete cascade
);
create index category_players_by_player on public.tournament_category_players(organization_id, player_id);
alter table public.tournament_categories enable row level security;
alter table public.tournament_categories force row level security;
alter table public.tournament_category_players enable row level security;
alter table public.tournament_category_players force row level security;
revoke all on public.tournament_categories, public.tournament_category_players from public, anon, authenticated;
grant select on public.tournament_categories, public.tournament_category_players to authenticated;
create policy categories_read on public.tournament_categories for select to authenticated
  using (app.can_as_admin(organization_id, 'sports.manage'));
create policy category_players_read on public.tournament_category_players for select to authenticated
  using (app.can_as_admin(organization_id, 'sports.manage'));
create trigger categories_audit after insert or delete on public.tournament_categories
  for each row execute function app.audit_trigger();

-- Se valida la cotización otra vez al confirmar. El bloqueo serializa cupos
-- incluidos, cierre y doble envío. Los expedientes son los de la liga del torneo.
create function public.create_tournament_category(p_org uuid, p_competition uuid, p_name text,
  p_players uuid[], p_expected_cents integer)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_league uuid;
  v_id uuid;
  v_price integer;
  v_count integer;
  v_provider text;
begin
  perform app.require_league_builder(p_org);
  if coalesce(cardinality(p_players), 0) = 0 or p_name is null or char_length(btrim(p_name)) not between 2 and 80 then
    raise exception 'Escribe la categoría y selecciona al menos un jugador.' using errcode = '22023';
  end if;
  select s.league_id into v_league from public.competitions c
    join public.seasons s on s.organization_id = c.organization_id and s.id = c.season_id
    join public.leagues l on l.organization_id = s.organization_id and l.id = s.league_id
    where c.organization_id = p_org and c.id = p_competition and c.finished_at is null
      and c.status = 'active' and s.status = 'active' and l.status = 'active'
    for update of c for share of s, l;
  if not found then raise exception 'Torneo no disponible.' using errcode = '42501'; end if;
  select count(*) into v_count from public.tournament_categories
    where organization_id = p_org and competition_id = p_competition;
  select case when v_count < p.included_categories then 0 else p.category_price_cents end, s.provider
    into v_price, v_provider from public.subscriptions s join public.plans p on p.id = s.plan_id
    where s.organization_id = p_org for share of s, p;
  if v_provider is distinct from 'simulated' then raise exception 'Solo se admite pago simulado.'; end if;
  perform app.require_league_builder(p_org);
  if v_price > 0 and not app.can(p_org, 'finance.manage') then
    raise exception 'Se requiere permiso de finanzas.' using errcode = '42501';
  end if;
  if p_expected_cents is distinct from v_price then
    raise exception 'El precio cambió. Actualiza el torneo y confirma el nuevo importe.' using errcode = '22023';
  end if;
  perform 1 from public.players p join public.teams t on t.organization_id = p.organization_id and t.id = p.team_id
    where p.organization_id = p_org and t.league_id = v_league and p.status = 'active' and t.status = 'active'
      and p.id = any(p_players) order by p.id for share of p, t;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_players) then
    raise exception 'Revisa los expedientes activos de esta liga.' using errcode = '22023';
  end if;
  insert into public.tournament_categories (organization_id, competition_id, name, price_cents, created_by)
    values (p_org, p_competition, btrim(p_name), v_price, auth.uid()) returning id into v_id;
  insert into public.tournament_category_players (organization_id, competition_id, category_id, player_id)
    select p_org, p_competition, v_id, u.id from unnest(p_players) as u(id);
  return v_id;
end;
$$;
revoke all on function public.create_tournament_category(uuid,uuid,text,uuid[],integer) from public, anon;
grant execute on function public.create_tournament_category(uuid,uuid,text,uuid[],integer) to authenticated;

-- El administrador deportivo no necesita ver la suscripción ni las finanzas para cotizar.
create function public.tournament_terms(p_org uuid)
returns table (category_price_cents integer, included_categories integer, credential_price_cents integer,
               writable boolean, can_buy boolean)
language sql stable security definer set search_path = ''
as $$
  select p.category_price_cents, p.included_categories, p.credential_price_cents,
    app.org_is_writable(p_org), app.can(p_org, 'finance.manage') and s.provider = 'simulated'
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org and app.can_as_admin(p_org, 'sports.manage')
$$;
revoke all on function public.tournament_terms(uuid) from public, anon;
grant execute on function public.tournament_terms(uuid) to authenticated;

-- La restricción de 0500 protege torneos con partidos. También se conservan
-- la liga y la temporada al asignar el primer expediente, antes del calendario.
create function app.guard_category_season() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.season_id is distinct from old.season_id and exists (
    select 1 from public.tournament_categories tc where tc.organization_id = old.organization_id and tc.competition_id = old.id
  ) then
    raise exception 'El torneo ya tiene categorías y no puede cambiar de temporada.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_category_season() from public, anon, authenticated;
create trigger competition_category_season before update of season_id on public.competitions
  for each row execute function app.guard_category_season();
