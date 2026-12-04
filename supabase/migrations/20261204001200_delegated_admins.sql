-- REQUEST-008: delegación por función, con cupos compartidos con invitaciones.
alter table public.plans add column max_admins integer not null default 3 check (max_admins between 0 and 20);

create table public.permission_catalog (
  key text primary key,
  "group" text not null,
  label text not null,
  description text not null,
  sort_order integer not null
);
alter table public.permission_catalog enable row level security;
alter table public.permission_catalog force row level security;
revoke all on public.permission_catalog from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.permission_catalog to authenticated;
create policy permission_catalog_read on public.permission_catalog for select to authenticated using (true);
create policy permission_catalog_manage on public.permission_catalog for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());

insert into public.permission_catalog values
  ('sports.manage', 'Deporte', 'Gestionar operación deportiva', 'Edita ligas, temporadas, competiciones, sedes, equipos, jugadores y el calendario base.', 10),
  ('results.manage', 'Deporte', 'Gestionar resultados y sanciones', 'Captura, aprueba o corrige resultados, reprograma partidos y gestiona sanciones.', 20),
  ('members.manage', 'Equipo de trabajo', 'Gestionar equipo de trabajo', 'Invita y quita coordinadores, árbitros, entrenadores y jugadores.', 30),
  ('finance.view', 'Finanzas', 'Consultar finanzas', 'Consulta ingresos, gastos, adeudos, suscripción e importes de patrocinio.', 40),
  ('finance.manage', 'Finanzas', 'Registrar movimientos', 'Registra ingresos, gastos, adeudos e importes de patrocinio. Activa también la consulta para editar registros existentes.', 50),
  ('communications.publish', 'Comunicación', 'Publicar comunicados y patrocinadores', 'Gestiona comunicados y la información visible de patrocinadores.', 60),
  ('store.quotes', 'Tienda', 'Gestionar cotizaciones', 'Envía y consulta solicitudes de cotización en Silkka Store.', 70);

alter table public.memberships add column permissions text[];
alter table public.invitations add column permissions text[];

update public.memberships set permissions = array(select key from public.permission_catalog order by sort_order, key)
where role = 'league_admin';
update public.invitations set permissions = array(select key from public.permission_catalog order by sort_order, key)
where role = 'league_admin';
update public.invitations set revoked_at = clock_timestamp()
where role = 'owner' and accepted_at is null and revoked_at is null;

alter table public.memberships add constraint memberships_permissions_role
  check ((permissions is not null) = (role = 'league_admin'));
alter table public.invitations add constraint invitations_permissions_role
  check ((permissions is not null) = (role = 'league_admin'));

-- Las claves referenciadas se conservan. Se pueden editar sus textos.
create function app.protect_permission_key() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.key = old.key then return new; end if;
  if old.key in (
    'sports.manage', 'results.manage', 'members.manage', 'finance.view',
    'finance.manage', 'communications.publish', 'store.quotes'
  ) or exists (select 1 from public.memberships where permissions @> array[old.key])
     or exists (select 1 from public.invitations where permissions @> array[old.key]) then
    raise exception 'La clave de permiso está asignada' using errcode = '23503';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger permission_catalog_protect_key before delete or update of key on public.permission_catalog
  for each row execute function app.protect_permission_key();

create function app.validate_admin_permissions() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_key text;
begin
  if new.role <> 'league_admin' then return new; end if;
  if new.permissions is null then
    new.permissions := array(select key from public.permission_catalog order by sort_order, key);
  end if;
  if coalesce(array_ndims(new.permissions), 1) <> 1 then
    raise exception 'Selecciona permisos válidos del catálogo' using errcode = '22023';
  end if;
  foreach v_key in array new.permissions loop
    perform 1 from public.permission_catalog where key = v_key for key share;
    if not found then
      raise exception 'Selecciona permisos válidos del catálogo' using errcode = '22023';
    end if;
  end loop;
  new.permissions := array(select distinct p from unnest(new.permissions) p order by p);
  return new;
end;
$$;
create trigger memberships_validate_permissions before insert or update of role, permissions on public.memberships
  for each row execute function app.validate_admin_permissions();
create trigger invitations_validate_permissions before insert or update of role, permissions on public.invitations
  for each row execute function app.validate_admin_permissions();

create function app.can(p_org uuid, p_permission text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m join public.permission_catalog pc on pc.key = p_permission
    where m.organization_id = p_org and m.user_id = auth.uid()
      and m.league_id is null and m.team_id is null
      and (
        m.role = 'owner'
        or (m.role = 'league_admin' and p_permission = any(m.permissions))
        or (m.role = 'coordinator' and p_permission in ('sports.manage', 'results.manage', 'communications.publish'))
        or (m.role = 'finance' and p_permission in ('finance.view', 'store.quotes'))
      )
  )
$$;
revoke all on function app.can(uuid, text) from public, anon, authenticated;
grant execute on function app.can(uuid, text) to authenticated;

-- Las operaciones históricamente reservadas a owner/admin deben recibir
-- la clave desde esa misma membresía, incluso si la cuenta combina roles.
create function app.can_as_admin(p_org uuid, p_permission text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = auth.uid()
      and m.league_id is null and m.team_id is null
      and (m.role = 'owner' or (m.role = 'league_admin' and p_permission = any(m.permissions)))
  )
$$;
revoke all on function app.can_as_admin(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.can_as_admin(uuid, text) to authenticated;

create or replace function app.is_org_finance(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  -- El rol finance existente es comercial.
  select app.can_as_admin(p_org, 'finance.view')
$$;

create or replace function app.can_manage_store_quotes(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select app.can(p_org, 'store.quotes') $$;

create function public.my_permissions(p_org uuid) returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(pc.key order by pc.sort_order, pc.key), array[]::text[])
  from public.permission_catalog pc
  where app.can(p_org, pc.key) or (
    pc.key = 'members.manage' and exists (
      select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
        and m.role = 'league_admin' and m.league_id is not null and pc.key = any(m.permissions)
    )
  )
$$;
revoke all on function public.my_permissions(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_permissions(uuid) to authenticated;

-- La suscripción proporciona el límite vigente. El mismo candado protege el
-- conteo y la conversión de una invitación en membresía.
create table app.admin_capacity_serialization (
  organization_id uuid primary key references public.organizations(id) on delete cascade
);
alter table app.admin_capacity_serialization enable row level security;
alter table app.admin_capacity_serialization force row level security;
revoke all on app.admin_capacity_serialization from public, anon, authenticated, service_role;
create function app.assert_admin_capacity(p_org uuid, p_new integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer;
  v_used bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('invitations:' || p_org::text, 0));
  -- Escribe la fila para que una transacción con instantánea fija detecte
  -- una reserva concurrente y PostgreSQL le pida reintentar.
  insert into app.admin_capacity_serialization (organization_id) values (p_org)
    on conflict (organization_id) do update set organization_id = excluded.organization_id;
  select p.max_admins into v_max from public.subscriptions s
    join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  select
    (select count(*) from public.memberships m where m.organization_id = p_org and m.role = 'league_admin')
    + (select count(*) from public.invitations i where i.organization_id = p_org and i.role = 'league_admin'
        and i.accepted_at is null and i.revoked_at is null and i.expires_at > clock_timestamp())
    into v_used;
  if v_used + p_new > coalesce(v_max, 0) then
    raise exception 'Tu plan permite % administradores. Quita uno para invitar a otro.', coalesce(v_max, 0)
      using errcode = 'P0001';
  end if;
end;
$$;

create function app.reserve_admin_slot() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role <> 'league_admin' then return new; end if;
  if tg_table_name = 'invitations' then
    if new.accepted_at is not null or new.revoked_at is not null or new.expires_at <= clock_timestamp() then
      return new;
    end if;
    if tg_op = 'UPDATE' then
      if old.role = 'league_admin' and old.organization_id = new.organization_id
        and old.accepted_at is null and old.revoked_at is null and old.expires_at > clock_timestamp() then
        return new;
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    if old.role = 'league_admin' and old.organization_id = new.organization_id then return new; end if;
  end if;
  perform app.assert_admin_capacity(new.organization_id, 1);
  return new;
end;
$$;
create trigger memberships_reserve_admin before insert or update of role, organization_id on public.memberships
  for each row execute function app.reserve_admin_slot();
create trigger invitations_reserve_admin before insert or update of role, organization_id, accepted_at, revoked_at, expires_at
  on public.invitations for each row execute function app.reserve_admin_slot();

revoke all on function app.assert_admin_capacity(uuid, integer), app.reserve_admin_slot(),
  app.validate_admin_permissions(), app.protect_permission_key() from public, anon, authenticated, service_role;

create or replace function app.can_invite(p_org uuid, p_role public.org_role) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_org_role(p_org, array['owner']::public.org_role[])
    or (p_role in ('coordinator', 'referee', 'coach', 'player') and app.can(p_org, 'members.manage'))
$$;

create or replace function app.can_invite_in_scope(
  p_org uuid, p_role public.org_role, p_league uuid, p_team uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.can_invite(p_org, p_role) or (
    p_role in ('coordinator', 'referee', 'coach', 'player') and exists (
      select 1 from public.memberships a where a.organization_id = p_org
        and a.user_id = auth.uid() and a.role = 'league_admin' and 'members.manage' = any(a.permissions)
        and a.league_id = coalesce(p_league, (
          select t.league_id from public.teams t where t.organization_id = p_org and t.id = p_team
        ))
    )
  )
$$;

create or replace function public.can_manage_team(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.org_is_writable(p_org) and 'members.manage' = any(public.my_permissions(p_org))
$$;

create function public.set_admin_permissions(p_membership uuid, p_permissions text[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_org uuid;
begin
  select m.organization_id into v_org from public.memberships m
  where m.id = p_membership and m.role = 'league_admin' and m.user_id <> auth.uid()
    and app.has_org_role(m.organization_id, array['owner']::public.org_role[]);
  if not found then
    raise exception 'Solo el propietario puede editar los permisos de otros administradores' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitations:' || v_org::text, 0));
  if not app.has_org_role(v_org, array['owner']::public.org_role[]) or not app.org_is_writable(v_org) then
    raise exception 'No puedes cambiar permisos en esta organización' using errcode = '42501';
  end if;
  if p_permissions is null then
    raise exception 'Selecciona permisos válidos del catálogo' using errcode = '22023';
  end if;
  -- memberships_audit registra el arreglo anterior y el nuevo.
  update public.memberships set permissions = p_permissions
    where id = p_membership and organization_id = v_org and role = 'league_admin' and user_id <> auth.uid();
  if not found then
    raise exception 'Administrador no disponible' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.set_admin_permissions(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.set_admin_permissions(uuid, text[]) to authenticated;

drop function public.create_invitation(uuid, public.org_role, text, uuid, uuid, uuid);
create or replace function public.create_invitation(
  p_org uuid, p_role public.org_role, p_email text,
  p_league uuid default null, p_team uuid default null, p_player uuid default null,
  p_permissions text[] default null
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
  v_email text := lower(btrim(p_email));
  v_limit integer;
begin
  if app.can_invite_in_scope(p_org, p_role, p_league, p_team) is not true or not app.org_is_writable(p_org) then
    raise exception 'No puedes gestionar invitaciones para esta organización' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitations:' || p_org::text, 0));
  if app.can_invite_in_scope(p_org, p_role, p_league, p_team) is not true or not app.org_is_writable(p_org) then
    raise exception 'No puedes gestionar invitaciones para esta organización' using errcode = '42501';
  end if;
  if p_role = 'owner' then
    raise exception 'La transferencia de propiedad se hará con soporte de Silkka' using errcode = '42501';
  end if;
  if p_role = 'league_admin' and exists (select 1 from auth.users where id = auth.uid() and lower(email) = v_email) then
    raise exception 'Usa el correo de otra persona para delegar la administración' using errcode = '22023';
  end if;
  if p_role <> 'league_admin' and p_permissions is not null then
    raise exception 'Solo los administradores reciben permisos por función' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Escribe un correo electrónico válido' using errcode = '22023';
  end if;
  if p_role is null or (p_league is not null and (
       p_role not in ('league_admin', 'coordinator', 'referee') or not exists (
         select 1 from public.leagues l where l.organization_id = p_org and l.id = p_league)))
     or ((p_team is not null) <> (p_role in ('coach', 'player')))
     or (p_team is not null and not exists (
         select 1 from public.teams t where t.organization_id = p_org and t.id = p_team))
     or (p_player is not null and (p_role <> 'player' or not exists (
         select 1 from public.players p where p.organization_id = p_org and p.id = p_player and p.team_id = p_team))) then
    raise exception 'Selecciona un alcance válido para este rol' using errcode = '22023';
  end if;
  if p_player is not null and exists (
    select 1 from public.players p
    join public.players related on related.athlete_id = p.athlete_id
    where p.organization_id = p_org and p.id = p_player and app.is_minor(related.birthdate)
  ) then
    raise exception 'Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente)' using errcode = 'P0001';
  end if;
  select s.value::integer into v_limit from public.platform_settings s where s.key = 'invitations.max_pending';
  if (select count(*) from public.invitations i where i.organization_id = p_org
      and i.accepted_at is null and i.revoked_at is null and i.expires_at > clock_timestamp()) >= coalesce(v_limit, 50) then
    raise exception 'La organización alcanzó su límite de invitaciones pendientes' using errcode = 'P0001';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.invitations(organization_id, role, league_id, team_id, player_id, email, token_hash, permissions)
  values (p_org, p_role, p_league, p_team, p_player, v_email, extensions.digest(v_token, 'sha256'), p_permissions);
  return v_token;
end;
$$;
revoke all on function public.create_invitation(uuid, public.org_role, text, uuid, uuid, uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.create_invitation(uuid, public.org_role, text, uuid, uuid, uuid, text[]) to authenticated;

create or replace function public.accept_invitation(p_token text)
returns table(organization_id uuid, role public.org_role)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_inv public.invitations%rowtype;
  v_org uuid;
  v_player public.players%rowtype;
  v_claimed uuid;
begin
  if v_user is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'La invitación ya no está disponible' using errcode = 'P0001';
  end if;
  select i.organization_id into v_org from public.invitations i where i.token_hash = extensions.digest(p_token, 'sha256');
  if not found then
    raise exception 'La invitación ya no está disponible' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitations:' || v_org::text, 0));
  select * into v_inv from public.invitations i
    where i.token_hash = extensions.digest(p_token, 'sha256') for update;
  if not found or v_inv.revoked_at is not null or
      (v_inv.accepted_at is not null and v_inv.accepted_by <> v_user) or
      (v_inv.accepted_at is null and v_inv.expires_at <= clock_timestamp()) then
    raise exception 'La invitación ya no está disponible' using errcode = 'P0001';
  end if;
  if v_inv.accepted_by = v_user then
    return query select v_inv.organization_id, v_inv.role;
    return;
  end if;
  if v_inv.role = 'league_admin' and v_inv.invited_by = v_user then
    raise exception 'Usa el correo de otra persona para delegar la administración' using errcode = '22023';
  end if;
  if v_inv.role = 'owner' then
    raise exception 'La transferencia de propiedad se hará con soporte de Silkka' using errcode = '42501';
  end if;
  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed
    from auth.users u where u.id = v_user for share;
  if v_email is distinct from v_inv.email or v_confirmed is null then
    raise exception 'Entra con la cuenta de correo confirmada a la que se envió la invitación' using errcode = 'P0001';
  end if;
  if not app.org_is_writable(v_org) then
    raise exception 'La invitación ya no está disponible' using errcode = 'P0001';
  end if;
  if exists (select 1 from app.pending_legal(v_inv.role = 'owner')) then
    raise exception 'Acepta los documentos vigentes para continuar' using errcode = 'P0001';
  end if;

  if v_inv.role = 'player' and v_inv.player_id is not null then
    select * into v_player from public.players p
      where p.organization_id = v_org and p.id = v_inv.player_id and p.team_id = v_inv.team_id for share;
    if not found then
      raise exception 'El perfil ya no pertenece al equipo de la invitación' using errcode = 'P0001';
    end if;
    select a.user_id into v_claimed from public.athletes a where a.id = v_player.athlete_id for update;
    if app.is_minor(v_player.birthdate) or exists (select 1 from public.players p
       where p.athlete_id = v_player.athlete_id and app.is_minor(p.birthdate)) then
      raise exception 'Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente)' using errcode = 'P0001';
    end if;
    if v_claimed is not null and v_claimed <> v_user then
      raise exception 'Este perfil ya está vinculado a otra cuenta' using errcode = 'P0001';
    end if;
    begin
      update public.athletes set user_id = v_user where id = v_player.athlete_id and user_id is null;
    exception when unique_violation then
      raise exception 'Tu cuenta ya está vinculada a otro perfil de jugador' using errcode = 'P0001';
    end;
  end if;

  if v_inv.role = 'league_admin' then
    perform app.assert_admin_capacity(v_org, 0);
  end if;
  -- Consume la reserva antes de insertar y revierte todo si falla el alta.
  update public.invitations i set accepted_by = v_user, accepted_at = clock_timestamp() where i.id = v_inv.id;
  if v_inv.role <> 'league_admin' or not exists (
    select 1 from public.memberships m where m.organization_id = v_org and m.user_id = v_user
      and m.role = v_inv.role and m.league_id is not distinct from v_inv.league_id and m.team_id is null
  ) then
    insert into public.memberships(organization_id, user_id, role, league_id, team_id, created_by, permissions)
    values (v_org, v_user, v_inv.role, v_inv.league_id, v_inv.team_id, v_inv.invited_by, v_inv.permissions)
    on conflict do nothing;
  end if;
  if v_inv.role = 'referee' then
    update public.referees r set status = 'active' where r.organization_id = v_org and r.user_id = v_user;
    if not found then
      insert into public.referees(organization_id, user_id, display_name)
      select v_org, v_user, coalesce(
        (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_user), 'Árbitro');
    end if;
  end if;
  return query select v_inv.organization_id, v_inv.role;
end;
$$;

create or replace function app.lock_match_for(p_match uuid, p_allow_referee boolean)
returns public.matches
language plpgsql security definer
set search_path = ''
as $$
declare v public.matches%rowtype;
begin
  -- 1) Filtro previo: no bloquear filas ajenas.
  perform 1 from public.matches m
   where m.id = p_match
     and (app.can(m.organization_id, 'results.manage') or (p_allow_referee and app.is_assigned_referee(m.id)));
  if not found then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  -- 2) Bloqueo y 3) nueva comprobación con la versión vigente de la fila.
  select * into v from public.matches where id = p_match for update;
  if not found or not (app.can(v.organization_id, 'results.manage') or (p_allow_referee and app.is_assigned_referee(v.id))) then
    raise exception 'Partido no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  return v;
end;
$$;

create or replace function public.submit_match_result(p_match uuid, p_home smallint, p_away smallint, p_note text default null)
returns public.match_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_staff boolean;
  v_approval text;
  v_status public.match_status;
begin
  v_match := app.lock_match_for(p_match, true);
  v_staff := app.can(v_match.organization_id, 'results.manage');
  if not (v_match.status in ('scheduled', 'in_progress') or (v_staff and v_match.status = 'submitted')) then
    raise exception 'El partido ya no admite captura (estado %)', v_match.status using errcode = 'P0001';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 then
    raise exception 'Marcador inválido: ambos valores son obligatorios y no negativos' using errcode = '22023';
  end if;
  select coalesce(c.rules ->> 'result_approval', l.settings ->> 'result_approval', 'required') into v_approval
  from public.competitions c join public.seasons s on s.id = c.season_id join public.leagues l on l.id = s.league_id
  where c.id = v_match.competition_id;
  v_status := case when v_approval = 'auto' then 'approved'::public.match_status else 'submitted'::public.match_status end;

  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set home_score = p_home, away_score = p_away, status = v_status,
         result_note = coalesce(p_note, result_note), submitted_at = now(),
         approved_at = case when v_status = 'approved' then now() end,
         approved_by = null
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
  return v_status;
end;
$$;

-- Las políticas de lectura deportivas conservan sus predicados vigentes.
do $$
declare
  v record;
  v_condition text;
begin
  for v in select * from (values
    ('seasons', 'sports.manage'), ('competitions', 'sports.manage'), ('venues', 'sports.manage'),
    ('teams', 'sports.manage'), ('players', 'sports.manage'), ('referees', 'sports.manage'),
    ('player_team_history', 'sports.manage'), ('sanctions', 'results.manage'),
    ('announcements', 'communications.publish'), ('matches', 'sports.manage')
  ) as permissions(table_name, permission)
  loop
    v_condition := format('app.can(organization_id, %L)', v.permission);
    execute format('alter policy %I on public.%I with check (%s)', v.table_name || '_staff_insert', v.table_name, v_condition);
    if v.table_name = 'matches' then
      v_condition := '(' || v_condition || ' or app.can(organization_id, ''results.manage''))';
    end if;
    execute format('alter policy %I on public.%I using (%s) with check (%s)',
      v.table_name || '_staff_update', v.table_name, v_condition, v_condition);
    v_condition := format('app.can(organization_id, %L)', v.permission);
    execute format('alter policy %I on public.%I using (%s)', v.table_name || '_staff_delete', v.table_name, v_condition);
  end loop;
end;
$$;

alter policy leagues_admin_insert on public.leagues with check (
  app.can_as_admin(organization_id, 'sports.manage')
);
alter policy leagues_staff_update on public.leagues
  using (app.can(organization_id, 'sports.manage')) with check (app.can(organization_id, 'sports.manage'));

drop policy match_events_staff_all on public.match_events;
create policy match_events_staff_insert on public.match_events for insert to authenticated
  with check (app.can(organization_id, 'results.manage'));
create policy match_events_staff_update on public.match_events for update to authenticated
  using (app.can(organization_id, 'results.manage')) with check (app.can(organization_id, 'results.manage'));
create policy match_events_staff_delete on public.match_events for delete to authenticated
  using (app.can(organization_id, 'results.manage'));

drop policy finance_write on public.finance_entries;
create policy finance_insert on public.finance_entries for insert to authenticated
  with check (app.can(organization_id, 'finance.manage'));
create policy finance_update on public.finance_entries for update to authenticated
  using (app.is_org_finance(organization_id) and app.can(organization_id, 'finance.manage'))
  with check (app.is_org_finance(organization_id) and app.can(organization_id, 'finance.manage'));
create policy finance_delete on public.finance_entries for delete to authenticated
  using (app.is_org_finance(organization_id) and app.can(organization_id, 'finance.manage'));

drop policy sponsors_finance_write on public.sponsors;
create policy sponsors_insert on public.sponsors for insert to authenticated
  with check (app.can_as_admin(organization_id, 'communications.publish'));
create policy sponsors_update on public.sponsors for update to authenticated
  using (app.can(organization_id, 'finance.manage') or app.can_as_admin(organization_id, 'communications.publish'))
  with check (app.can(organization_id, 'finance.manage') or app.can_as_admin(organization_id, 'communications.publish'));
create policy sponsors_delete on public.sponsors for delete to authenticated
  using (app.can(organization_id, 'finance.manage') and app.can_as_admin(organization_id, 'communications.publish'));

create function app.protect_sponsor_permissions() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    -- La presencia de un importe privado no altera la respuesta de borrado.
    if not (app.can(old.organization_id, 'finance.manage')
      and app.can_as_admin(old.organization_id, 'communications.publish')) then
      raise exception 'Eliminar un patrocinador requiere permisos de comunicación y finanzas' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.amount_cents is not null and not app.can(new.organization_id, 'finance.manage') then
      raise exception 'No puedes registrar importes de patrocinio' using errcode = '42501';
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'amount_cents') is distinct from (to_jsonb(old) - 'amount_cents')
     and not app.can_as_admin(new.organization_id, 'communications.publish') then
    raise exception 'No puedes editar la información pública del patrocinador' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger sponsors_check_permissions before insert or update or delete on public.sponsors
  for each row execute function app.protect_sponsor_permissions();

-- El calendario inicial es deportivo. Cambiar fecha o sede de un partido
-- existente es reprogramar, incluso si sigue en estado programado.
create function app.protect_match_schedule_permissions() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.scheduled_at, new.venue_id) is distinct from (old.scheduled_at, old.venue_id)
    and not app.can(old.organization_id, 'results.manage') then
    raise exception 'No puedes reprogramar este partido' using errcode = '42501';
  end if;
  if (new.id, new.competition_id, new.round, new.stage, new.home_team_id, new.away_team_id, new.referee_id, new.created_at)
      is distinct from
     (old.id, old.competition_id, old.round, old.stage, old.home_team_id, old.away_team_id, old.referee_id, old.created_at)
    and not app.can(old.organization_id, 'sports.manage') then
    raise exception 'No puedes editar el calendario base' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger matches_check_schedule_permissions before update on public.matches
  for each row execute function app.protect_match_schedule_permissions();

create function app.protect_result_deletion() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not app.can(old.organization_id, 'results.manage') then
    raise exception 'No puedes eliminar eventos o sanciones' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger match_events_check_delete before delete on public.match_events
  for each row execute function app.protect_result_deletion();
create trigger sanctions_check_delete before delete on public.sanctions
  for each row execute function app.protect_result_deletion();

revoke all on function app.protect_sponsor_permissions(), app.protect_match_schedule_permissions(),
  app.protect_result_deletion() from public, anon, authenticated, service_role;

-- Los intentos de UPDATE sobre el importe exigen permiso incluso si el
-- valor que envió el cliente coincide con el importe actual.
create function app.require_sponsor_amount_permission() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not (
    app.can(old.organization_id, 'finance.manage') and app.is_org_finance(old.organization_id)
  ) then
    raise exception 'No puedes editar importes de patrocinio' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger sponsors_check_amount before update of amount_cents on public.sponsors
  for each row execute function app.require_sponsor_amount_permission();
revoke all on function app.require_sponsor_amount_permission() from public, anon, authenticated, service_role;

create function public.can_edit_teams(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select app.can(p_org, 'sports.manage') and app.org_is_writable(p_org) $$;
revoke all on function public.can_edit_teams(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_edit_teams(uuid) to authenticated;
