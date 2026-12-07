-- =============================================================================
-- Credenciales de jugador con cobro y registro al partido por QR
-- (propietario, 2026-12-07; ADR-0015 y BUSINESS_MODEL §Credenciales).
--
-- * Cada plan incluye pocas credenciales por año; las demás se compran en
--   paquetes (pago simulado hasta Stripe). Precios y paquetes viven en `plans`.
-- * Una credencial es por jugador y organización y dura 12 meses.
-- * Antes del partido el árbitro registra a cada jugador escaneando su QR
--   (o a mano, con revisión del organizador). Solo los registrados pueden
--   tener eventos en el acta cuando la regla `require_checkin` está activa.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Configuración comercial en los planes
-- ---------------------------------------------------------------------------
alter table public.plans
  add column included_credentials integer not null default 0 check (included_credentials >= 0),
  add column credential_price_cents integer not null default 3500 check (credential_price_cents > 0),
  add column credential_bulk_price_cents integer not null default 2900 check (credential_bulk_price_cents > 0),
  add column credential_bulk_threshold integer not null default 1000 check (credential_bulk_threshold > 0),
  add column credential_pack_sizes integer[] not null default '{25,50,100,250}'
    check (cardinality(credential_pack_sizes) between 1 and 10 and 0 < all(credential_pack_sizes));

update public.plans set included_credentials = case id
  when 'organizador' then 40 when 'profesional' then 120 when 'empresarial' then 300 else included_credentials end;

-- ---------------------------------------------------------------------------
-- 2. Tablas
-- ---------------------------------------------------------------------------
create table public.credential_purchases (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  quantity         integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents > 0),
  total_cents      integer not null check (total_cents = quantity * unit_price_cents),
  currency         char(3) not null default 'MXN',
  provider         text not null default 'simulated' check (provider in ('simulated', 'stripe')),
  status           text not null default 'paid' check (status in ('pending', 'paid', 'cancelled')),
  purchased_by     uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (organization_id, id)
);
create index credential_purchases_org_idx on public.credential_purchases (organization_id, created_at);

create table public.player_credentials (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  player_id       uuid not null,
  source          text not null check (source in ('included', 'purchased')),
  activated_at    timestamptz not null default now(),
  starts_at       timestamptz not null default now(),
  expires_at      timestamptz not null,
  activated_by    uuid references auth.users (id) on delete set null,
  check (expires_at > starts_at),
  foreign key (organization_id, player_id) references public.players (organization_id, id) on delete cascade,
  unique (organization_id, id)
);
create index player_credentials_player_idx on public.player_credentials (player_id, expires_at);
create index player_credentials_org_idx on public.player_credentials (organization_id, source, activated_at);

create table public.match_checkins (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  match_id            uuid not null,
  team_id             uuid not null,
  player_id           uuid not null,
  client_checkin_id   uuid not null unique,  -- idempotencia de la sincronización sin señal
  method              text not null check (method in ('qr', 'manual')),
  checked_in_at       timestamptz not null,  -- hora del dispositivo
  recorded_by         uuid references auth.users (id) on delete set null,
  suspension_conflict boolean not null default false,
  review_status       text not null check (review_status in ('not_required', 'pending', 'approved', 'rejected')),
  reviewed_by         uuid references auth.users (id) on delete set null,
  reviewed_at         timestamptz,
  review_note         text check (char_length(review_note) <= 500),
  created_at          timestamptz not null default now(),
  foreign key (organization_id, match_id) references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, team_id) references public.teams (organization_id, id),
  foreign key (organization_id, player_id) references public.players (organization_id, id) on delete cascade,
  unique (match_id, player_id)
);
create index match_checkins_pending_idx on public.match_checkins (organization_id, review_status) where review_status = 'pending';

do $$
declare t text;
begin
  foreach t in array array['credential_purchases', 'player_credentials', 'match_checkins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create trigger %I before update of organization_id on public.%I for each row execute function app.immutable_tenant()', t || '_immutable_tenant', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t || '_audit', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Solo lectura por RLS; toda escritura pasa por las RPC de abajo.
create policy credential_purchases_select on public.credential_purchases for select to authenticated
  using (app.can(organization_id, 'finance.view') or app.can(organization_id, 'sports.manage'));
create policy player_credentials_select on public.player_credentials for select to authenticated
  using (app.is_org_staff(organization_id) or app.can(organization_id, 'sports.manage')
         or app.can(organization_id, 'finance.view'));
create policy match_checkins_select on public.match_checkins for select to authenticated
  using (app.is_org_staff(organization_id) or app.can(organization_id, 'results.manage')
         or app.is_assigned_referee(match_id) or app.is_team_coach(organization_id, team_id));

-- ---------------------------------------------------------------------------
-- 3. Funciones auxiliares
-- ---------------------------------------------------------------------------
create function app.credential_valid_until(p_player uuid, p_at timestamptz default now()) returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select max(pc.expires_at) from public.player_credentials pc
  where pc.player_id = p_player and pc.starts_at <= p_at and pc.expires_at > p_at
$$;
revoke all on function app.credential_valid_until(uuid, timestamptz) from public, anon, authenticated, service_role;

create function app.credential_counts(p_org uuid)
returns table (included_total integer, included_used integer, purchased_total integer, purchased_used integer,
               purchased_last_year integer)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce((select p.included_credentials from public.subscriptions s join public.plans p on p.id = s.plan_id
              where s.organization_id = p_org), 0),
    (select count(*)::integer from public.player_credentials pc where pc.organization_id = p_org
       and pc.source = 'included' and pc.activated_at > now() - interval '12 months'),
    (select coalesce(sum(cp.quantity), 0)::integer from public.credential_purchases cp
       where cp.organization_id = p_org and cp.status = 'paid'),
    (select count(*)::integer from public.player_credentials pc where pc.organization_id = p_org and pc.source = 'purchased'),
    (select coalesce(sum(cp.quantity), 0)::integer from public.credential_purchases cp
       where cp.organization_id = p_org and cp.status = 'paid' and cp.created_at > now() - interval '12 months')
$$;
revoke all on function app.credential_counts(uuid) from public, anon, authenticated, service_role;

-- Regla de la competición o de la liga; por omisión el registro es obligatorio.
create function app.match_requires_checkin(p_match uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(c.rules ->> 'require_checkin', l.settings ->> 'require_checkin', 'true')::boolean
  from public.matches m join public.competitions c on c.id = m.competition_id
  join public.seasons s on s.id = c.season_id join public.leagues l on l.id = s.league_id
  where m.id = p_match
$$;
revoke all on function app.match_requires_checkin(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Compra y activación de credenciales
-- ---------------------------------------------------------------------------
create function public.credential_balance(p_org uuid)
returns table (included_total integer, included_used integer, purchased_total integer, purchased_used integer,
               available integer, unit_price_cents integer, bulk_price_cents integer, bulk_threshold integer,
               purchased_last_year integer, pack_sizes integer[])
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (app.can(p_org, 'sports.manage') or app.can(p_org, 'finance.view')) then
    raise exception 'Sin autorización' using errcode = '42501';
  end if;
  return query
  select c.included_total, c.included_used, c.purchased_total, c.purchased_used,
         greatest(c.included_total - c.included_used, 0) + greatest(c.purchased_total - c.purchased_used, 0),
         p.credential_price_cents, p.credential_bulk_price_cents, p.credential_bulk_threshold,
         c.purchased_last_year, p.credential_pack_sizes
  from app.credential_counts(p_org) c
  cross join public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org;
end;
$$;

create function public.purchase_credentials(p_org uuid, p_quantity integer) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan public.plans%rowtype;
  v_provider text;
  v_last_year integer;
  v_unit integer;
  v_id uuid;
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
  if v_provider <> 'simulated' then
    raise exception 'El cobro con tarjeta aún no está disponible' using errcode = 'P0001';
  end if;
  select c.purchased_last_year into v_last_year from app.credential_counts(p_org) c;
  v_unit := case when v_last_year + p_quantity >= v_plan.credential_bulk_threshold
                 then v_plan.credential_bulk_price_cents else v_plan.credential_price_cents end;
  insert into public.credential_purchases (organization_id, quantity, unit_price_cents, total_cents, provider, status, purchased_by)
  values (p_org, p_quantity, v_unit, p_quantity * v_unit, 'simulated', 'paid', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Activa (o renueva) la credencial de varios jugadores en una sola operación:
-- todo o nada. Usa primero las incluidas en el plan y después las compradas.
create function public.activate_player_credentials(p_org uuid, p_players uuid[]) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_counts record;
  v_free_included integer;
  v_free_purchased integer;
  v_player uuid;
  v_current timestamptz;
  v_start timestamptz;
  v_activated integer := 0;
  v_skipped integer := 0;
  v_needed integer;
begin
  if not app.can(p_org, 'sports.manage') then
    raise exception 'Sin autorización para activar credenciales' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if p_players is null or cardinality(p_players) = 0 or cardinality(p_players) > 500 then
    raise exception 'Selecciona entre 1 y 500 jugadores' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_players) u(id)
             where not exists (select 1 from public.players p where p.id = u.id and p.organization_id = p_org and p.status = 'active')) then
    raise exception 'Hay jugadores que no pertenecen a la organización o están archivados' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credentials:' || p_org::text, 0));
  select * into v_counts from app.credential_counts(p_org);
  v_free_included := greatest(v_counts.included_total - v_counts.included_used, 0);
  v_free_purchased := greatest(v_counts.purchased_total - v_counts.purchased_used, 0);

  -- Solo se renuevan credenciales vencidas o que vencen en los próximos 30 días.
  select count(*) into v_needed from (select distinct id from unnest(p_players) u(id)) u
   where coalesce(app.credential_valid_until(u.id), '-infinity') <= now() + interval '30 days';
  if v_needed > v_free_included + v_free_purchased then
    raise exception 'Te faltan % credenciales. Compra un paquete para continuar.', v_needed - v_free_included - v_free_purchased
      using errcode = 'P0001', hint = 'credentials_insufficient';
  end if;

  for v_player in select distinct id from unnest(p_players) u(id) loop
    v_current := app.credential_valid_until(v_player);
    if v_current is not null and v_current > now() + interval '30 days' then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_start := greatest(now(), coalesce(v_current, now()));
    insert into public.player_credentials (organization_id, player_id, source, starts_at, expires_at, activated_by)
    values (p_org, v_player, case when v_free_included > 0 then 'included' else 'purchased' end,
            v_start, v_start + interval '12 months', auth.uid());
    if v_free_included > 0 then v_free_included := v_free_included - 1; end if;
    v_activated := v_activated + 1;
  end loop;
  return jsonb_build_object('activated', v_activated, 'skipped', v_skipped);
end;
$$;

-- Reemite el código del QR (credencial perdida o compartida). No se cobra.
create function public.rotate_player_credential(p_player uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.players where id = p_player;
  if v_org is null or not app.can(v_org, 'sports.manage') then
    raise exception 'Jugador no encontrado o sin autorización' using errcode = '42501';
  end if;
  update public.players set credential_token = encode(extensions.gen_random_bytes(18), 'base64') where id = p_player;
end;
$$;

-- Credenciales del propio jugador (para mostrar su QR).
create function public.my_credentials()
returns table (player_id uuid, organization_name text, team_name text, display_name text, jersey_number smallint,
               credential_token text, valid_until timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, o.name, t.name, coalesce(p.sport_name, p.first_name || ' ' || p.last_name), p.jersey_number,
         p.credential_token, app.credential_valid_until(p.id)
  from public.athletes a
  join public.players p on p.athlete_id = a.id and p.status = 'active'
  join public.organizations o on o.id = p.organization_id
  left join public.teams t on t.organization_id = p.organization_id and t.id = p.team_id
  where a.user_id = auth.uid() and auth.uid() is not null
$$;

-- ---------------------------------------------------------------------------
-- 5. Plantilla del partido para el árbitro (también en ligas privadas, T-06).
--    Se descarga con señal y permite validar el QR sin conexión: el
--    dispositivo compara el SHA-256 del código escaneado con `token_sha256`.
-- ---------------------------------------------------------------------------
create function public.referee_match_roster(p_match uuid)
returns table (player_id uuid, team_id uuid, display_name text, jersey_number smallint, photo_path text,
               credential_valid_until timestamptz, is_suspended boolean, token_sha256 text, require_checkin boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not (app.is_assigned_referee(p_match) or app.can(v_match.organization_id, 'results.manage')) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  return query
  select p.id, p.team_id, p.first_name || ' ' || p.last_name, p.jersey_number, p.photo_path,
         app.credential_valid_until(p.id), app.player_is_suspended(p.id),
         encode(extensions.digest(p.credential_token, 'sha256'), 'hex'), app.match_requires_checkin(p_match)
  from public.players p
  where p.organization_id = v_match.organization_id and p.status = 'active'
    and p.team_id in (v_match.home_team_id, v_match.away_team_id)
  order by p.team_id, p.jersey_number nulls last, p.last_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Registro al partido (sincronización por lotes, idempotente)
--    p_items: [{client_checkin_id, player_id, method: 'qr'|'manual', checked_in_at}]
-- ---------------------------------------------------------------------------
create function public.sync_match_checkins(p_match uuid, p_items jsonb)
returns table (client_checkin_id uuid, outcome text, message text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_match public.matches%rowtype;
  v_item jsonb;
  v_client uuid;
  v_player public.players%rowtype;
  v_method text;
  v_at timestamptz;
  v_existing public.match_checkins%rowtype;
  v_suspended boolean;
  v_review text;
begin
  v_match := app.lock_match_for(p_match, true);
  if v_match.status not in ('scheduled', 'in_progress') then
    raise exception 'El partido ya no admite registros (estado %)', v_match.status using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 80 then
    raise exception 'Envía entre 1 y 80 registros' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_client := null;
    begin
      v_client := (v_item ->> 'client_checkin_id')::uuid;
      v_method := v_item ->> 'method';
      v_at := (v_item ->> 'checked_in_at')::timestamptz;
      if v_client is null or v_method not in ('qr', 'manual') or v_at is null then
        raise exception 'Registro incompleto' using errcode = '22023';
      end if;

      select * into v_existing from public.match_checkins c
       where c.client_checkin_id = v_client or (c.match_id = p_match and c.player_id = (v_item ->> 'player_id')::uuid)
       limit 1;
      if found then
        if v_existing.match_id <> p_match then
          raise exception 'Identificador de registro repetido' using errcode = '23505';
        end if;
        client_checkin_id := v_client; outcome := 'duplicate'; message := v_existing.review_status;
        return next; continue;
      end if;

      select * into v_player from public.players p
       where p.id = (v_item ->> 'player_id')::uuid and p.organization_id = v_match.organization_id;
      if not found or v_player.status <> 'active'
         or v_player.team_id is null or v_player.team_id not in (v_match.home_team_id, v_match.away_team_id) then
        raise exception 'El jugador no pertenece a los equipos del partido' using errcode = '23514';
      end if;
      if v_at > now() + interval '10 minutes'
         or (v_match.scheduled_at is not null and v_at < v_match.scheduled_at - interval '1 day') then
        raise exception 'La hora del registro no corresponde al partido' using errcode = '22023';
      end if;
      if app.credential_valid_until(v_player.id, least(v_at, now())) is null then
        raise exception 'El jugador no tiene credencial vigente' using errcode = 'P0001', hint = 'credential_required';
      end if;

      v_suspended := app.player_is_suspended(v_player.id);
      v_review := case when v_method = 'manual' or v_suspended then 'pending' else 'not_required' end;
      insert into public.match_checkins (organization_id, match_id, team_id, player_id, client_checkin_id, method,
                                         checked_in_at, recorded_by, suspension_conflict, review_status)
      values (v_match.organization_id, p_match, v_player.team_id, v_player.id, v_client, v_method,
              v_at, auth.uid(), v_suspended, v_review);
      client_checkin_id := v_client;
      outcome := case when v_review = 'pending' then 'pending_review' else 'accepted' end;
      message := case when v_suspended then 'Jugador con suspensión: queda para revisión del organizador'
                      when v_method = 'manual' then 'Registro sin QR: queda para revisión del organizador' end;
      return next;
    exception when others then
      client_checkin_id := v_client; outcome := 'rejected'; message := sqlerrm;
      return next;
    end;
  end loop;
end;
$$;

create function public.review_match_checkin(p_checkin uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.match_checkins%rowtype;
begin
  select * into v from public.match_checkins where id = p_checkin for update;
  if not found or not app.can(v.organization_id, 'results.manage') then
    raise exception 'Registro no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if v.review_status <> 'pending' then
    raise exception 'Este registro ya fue revisado' using errcode = 'P0001';
  end if;
  update public.match_checkins
     set review_status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
   where id = p_checkin;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Solo jugadores registrados en el acta
--    Sin usuario (seed o backend privilegiado) no aplica, como enforce_writable.
-- ---------------------------------------------------------------------------
create function app.require_event_checkin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not app.match_requires_checkin(new.match_id) then
    return new;
  end if;
  if new.player_id is not null and not exists (
       select 1 from public.match_checkins c where c.match_id = new.match_id and c.player_id = new.player_id
         and c.review_status <> 'rejected') then
    raise exception 'El jugador no está registrado en el partido' using errcode = '23514', hint = 'checkin_required';
  end if;
  if new.related_player_id is not null and not exists (
       select 1 from public.match_checkins c where c.match_id = new.match_id and c.player_id = new.related_player_id
         and c.review_status <> 'rejected') then
    raise exception 'El jugador relacionado no está registrado en el partido' using errcode = '23514', hint = 'checkin_required';
  end if;
  return new;
end;
$$;
revoke all on function app.require_event_checkin() from public, anon, authenticated, service_role;
create trigger match_events_require_checkin before insert or update of player_id, related_player_id
  on public.match_events for each row execute function app.require_event_checkin();


-- La regla `require_checkin` la decide Silkka, no el organizador: desactivarla
-- permitiría jugar sin credenciales. Para usuarios que no son administradores
-- de la plataforma se conserva el valor anterior (o se quita al crear).
create function app.protect_checkin_rule() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_col text := case when tg_table_name = 'leagues' then 'settings' else 'rules' end;
        v_new jsonb; v_old jsonb;
begin
  if auth.uid() is null or app.is_platform_admin() then
    return new;
  end if;
  v_new := coalesce(to_jsonb(new) -> v_col, '{}'::jsonb) - 'require_checkin';
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old) -> v_col;
    if v_old ? 'require_checkin' then
      v_new := v_new || jsonb_build_object('require_checkin', v_old -> 'require_checkin');
    end if;
  end if;
  new := jsonb_populate_record(new, jsonb_build_object(v_col, v_new));
  return new;
end;
$$;
revoke all on function app.protect_checkin_rule() from public, anon, authenticated, service_role;
create trigger leagues_protect_checkin_rule before insert or update of settings on public.leagues
  for each row execute function app.protect_checkin_rule();
create trigger competitions_protect_checkin_rule before insert or update of rules on public.competitions
  for each row execute function app.protect_checkin_rule();

-- ---------------------------------------------------------------------------
-- 8. Permisos de ejecución
-- ---------------------------------------------------------------------------
revoke all on function public.credential_balance(uuid) from public, anon;
revoke all on function public.purchase_credentials(uuid, integer) from public, anon;
revoke all on function public.activate_player_credentials(uuid, uuid[]) from public, anon;
revoke all on function public.rotate_player_credential(uuid) from public, anon;
revoke all on function public.my_credentials() from public, anon;
revoke all on function public.referee_match_roster(uuid) from public, anon;
revoke all on function public.sync_match_checkins(uuid, jsonb) from public, anon;
revoke all on function public.review_match_checkin(uuid, boolean, text) from public, anon;
grant execute on function public.credential_balance(uuid) to authenticated;
grant execute on function public.purchase_credentials(uuid, integer) to authenticated;
grant execute on function public.activate_player_credentials(uuid, uuid[]) to authenticated;
grant execute on function public.rotate_player_credential(uuid) to authenticated;
grant execute on function public.my_credentials() to authenticated;
grant execute on function public.referee_match_roster(uuid) to authenticated;
grant execute on function public.sync_match_checkins(uuid, jsonb) to authenticated;
grant execute on function public.review_match_checkin(uuid, boolean, text) to authenticated;
