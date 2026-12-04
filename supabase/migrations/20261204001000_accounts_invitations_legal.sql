-- Bloque A: documentos versionados, aceptaciones e invitaciones por enlace.
create table public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('privacy_notice', 'terms_organizer', 'terms_user')),
  version integer not null check (version > 0),
  title text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  legal_review_pending boolean not null default true,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (kind, version),
  check (status <> 'approved' or not legal_review_pending),
  check (published_at is null or not legal_review_pending or
    body like 'Borrador pendiente de revisión legal%')
);

create table public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  document_id uuid not null references public.legal_documents(id),
  accepted_at timestamptz not null default now(),
  unique (user_id, document_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role public.org_role not null,
  league_id uuid,
  team_id uuid,
  player_id uuid,
  email text not null check (email = lower(btrim(email)) and length(email) <= 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  invited_by uuid default auth.uid() references auth.users(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, league_id) references public.leagues(organization_id, id) on delete cascade,
  foreign key (organization_id, team_id) references public.teams(organization_id, id) on delete cascade,
  foreign key (organization_id, player_id) references public.players(organization_id, id) on delete cascade,
  check (player_id is null or role = 'player'),
  check ((team_id is not null) = (role in ('coach', 'player'))),
  check (league_id is null or role in ('league_admin', 'coordinator', 'referee')),
  check ((accepted_by is null) = (accepted_at is null)),
  check (accepted_at is null or revoked_at is null)
);
create index invitations_pending_idx on public.invitations(organization_id, expires_at)
  where accepted_at is null and revoked_at is null;

alter table public.legal_documents enable row level security;
alter table public.legal_documents force row level security;
alter table public.legal_acceptances enable row level security;
alter table public.legal_acceptances force row level security;
alter table public.invitations enable row level security;
alter table public.invitations force row level security;

revoke all on public.invitations, public.legal_documents, public.legal_acceptances
  from public, anon, authenticated, service_role;
grant select on public.legal_documents to anon, authenticated;
grant insert, update, delete on public.legal_documents to authenticated;
grant select on public.legal_acceptances to authenticated, service_role;

create policy legal_public_read on public.legal_documents for select to anon, authenticated
  using (published_at <= now());
create policy legal_superadmin_manage on public.legal_documents for all to authenticated
  using (app.is_platform_admin()) with check (app.is_platform_admin());
create policy legal_acceptances_read on public.legal_acceptances for select to authenticated
  using (user_id = auth.uid() or app.is_platform_admin());

create function app.protect_published_legal_document() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.published_at is not null then
    raise exception 'La versión publicada es inmutable. Crea una nueva versión.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger legal_documents_immutable before update or delete on public.legal_documents
  for each row execute function app.protect_published_legal_document();
create trigger legal_documents_touch before update on public.legal_documents
  for each row execute function app.touch_updated_at();

create function app.protect_legal_acceptance() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Las aceptaciones legales son inmutables' using errcode = '42501';
end;
$$;
create trigger legal_acceptances_immutable before update or delete on public.legal_acceptances
  for each row execute function app.protect_legal_acceptance();
create trigger legal_acceptances_no_truncate before truncate on public.legal_acceptances
  for each statement execute function app.protect_legal_acceptance();

create function app.pending_legal(p_organizer boolean) returns setof public.legal_documents
language sql stable security definer set search_path = ''
as $$
  select current_doc.*
  from (
    select distinct on (d.kind) d.*
    from public.legal_documents d
    where d.published_at <= now()
      and (d.kind <> 'terms_organizer' or p_organizer or exists (
        select 1 from public.memberships m where m.user_id = auth.uid() and m.role = 'owner'
      ))
    order by d.kind, d.version desc
  ) current_doc
  where auth.uid() is not null and not exists (
    select 1 from public.legal_acceptances a
    where a.user_id = auth.uid() and a.document_id = current_doc.id
  )
$$;

create function public.my_pending_legal(p_organizer boolean default false)
returns setof public.legal_documents
language sql stable security definer set search_path = ''
as $$ select * from app.pending_legal(p_organizer) $$;

create function public.accept_current_legal(
  p_organizer boolean default false, p_document_ids uuid[] default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_pending uuid[];
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para aceptar los documentos' using errcode = '42501';
  end if;
  select array_agg(d.id) into v_pending from app.pending_legal(p_organizer) d;
  if p_document_ids is not null and not (coalesce(v_pending, array[]::uuid[]) <@ p_document_ids) then
    raise exception 'Los documentos cambiaron. Revisa las versiones vigentes.' using errcode = 'P0001';
  end if;
  insert into public.legal_acceptances(document_id)
  select unnest(v_pending) on conflict (user_id, document_id) do nothing;
end;
$$;
create trigger legal_acceptances_audit after insert on public.legal_acceptances
  for each row execute function app.audit_trigger();

insert into public.legal_documents(kind, version, title, body, published_at) values
('privacy_notice', 1, 'Aviso de privacidad integral', $doc$Borrador pendiente de revisión legal

## Quién trata tus datos
Silkka Sports es operada por [POR DEFINIR: razón social], con domicilio en [POR DEFINIR: domicilio] y contacto en [POR DEFINIR: correo de privacidad]. Silkka es responsable de los datos de tu cuenta, la contratación y Player Plus. El organizador es responsable de los datos que registra sobre jugadores, árbitros, equipos y partidos. Silkka los trata por instrucciones del organizador como encargado, incluso al mostrar los datos que éste habilita en su portal.

## Qué recabamos y para qué
Usamos nombre, correo, credenciales protegidas, roles y actividad para administrar el acceso, verificar tu cuenta, brindar soporte y proteger el servicio. Usamos los datos de contratación y facturación para operar la suscripción. En Player Plus tratamos la membresía, los consentimientos, la declaración de aptitud y el calendario del equipo para habilitar y personalizar el contenido. El organizador puede registrar datos de contacto, edad, plantilla y actividad deportiva para operar su liga.

## Remisiones y transferencias
Proveedores de alojamiento, base de datos y autenticación pueden recibir datos para prestar servicios por cuenta de Silkka. Pueden operar fuera de México. Podremos comunicar los datos indispensables a autoridades competentes cuando proceda o a otros destinatarios con tu autorización cuando corresponda. La publicación de datos deportivos depende del organizador y de los permisos aplicables.

## Tus derechos
Puedes pedir acceso, rectificación, cancelación u oposición, así como limitar el uso o solicitar la revocación de tu consentimiento, en [POR DEFINIR: correo de privacidad]. Incluye tu nombre, medio de respuesta y una descripción de la solicitud. Te indicaremos cómo acreditar tu identidad de forma segura. Para datos que registró tu liga, contacta a tu organizador. Silkka atenderá sus instrucciones y ayudará a canalizar la solicitud.

## Menores, seguridad y cambios
Las invitaciones para reclamar perfiles de menores o con edad sin confirmar están deshabilitadas. El organizador debe gestionar los permisos de la madre, padre o tutor y limitar la exposición pública. Silkka aplica controles de acceso, separación por organización y auditoría. Conservamos los datos mientras sean necesarios para el servicio, según el contrato y las obligaciones aplicables. El aviso vigente y su fecha se publican en esta página. Si cambia, la plataforma pedirá una nueva aceptación.$doc$, now()),
('terms_organizer', 1, 'Términos para organizadores', $doc$Borrador pendiente de revisión legal

## Contratación
[POR DEFINIR: razón social], con domicilio en [POR DEFINIR: domicilio], proporciona Silkka Sports, una plataforma de software para gestionar ligas. Quien contrata declara tener facultades para representar a su organización. El organizador dirige los partidos y responde por las sedes, participantes, seguridad y reglas deportivas. Silkka no organiza partidos, custodia fondos ni responde por lesiones, sedes o conducta de terceros.

## Planes y suscripción
La contratación muestra las funciones, límites, periodicidad y precio en MXN con IVA incluido. El plan informa si tiene prueba y su duración. Cuando aplique, la activación y renovación siguen las condiciones mostradas al contratar. En el entorno de demostración los pagos son simulados. Una suscripción suspendida, cancelada o pendiente de pago conserva acceso de lectura conforme a su estado y restringe los cambios.

## Datos y terminación
El organizador decide qué datos deportivos registra y publica, confirma que tiene autorización para tratarlos y gestiona los permisos de tutores. Silkka trata esos datos por sus instrucciones. El organizador podrá solicitar la exportación de sus datos al terminar la relación, mediante [POR DEFINIR: correo de privacidad], según las condiciones de entrega y retención acordadas. El organizador mantiene sus propios respaldos.

## Responsabilidad y controversias
En la medida permitida por la ley aplicable, Silkka limita su responsabilidad a daños directos atribuibles al servicio y al importe pagado por el periodo afectado. Se conservan los derechos y responsabilidades que no puedan limitarse. Se aplica la ley mexicana y conocerán los tribunales competentes de [POR DEFINIR: ciudad y estado], sujetos a las reglas obligatorias de competencia.$doc$, now()),
('terms_user', 1, 'Términos de uso', $doc$Borrador pendiente de revisión legal

## Tu cuenta
[POR DEFINIR: razón social] opera Silkka Sports desde [POR DEFINIR: domicilio]. Usa tu propia cuenta, comparte solo datos que tengas permiso de tratar y protege tu contraseña. Avisa a tu organizador si pierdes acceso o detectas actividad extraña. Usa las funciones asignadas a tu rol.

## Conducta y contenido
Respeta a participantes y árbitros. Está prohibido suplantar a otra persona, divulgar datos privados sin autorización o modificar actas sin permiso. Captura los resultados e incidencias con precisión. Al subir contenido permites su uso para prestar el servicio. El organizador decide la publicación deportiva y puede retirar accesos conforme a las reglas de su liga.

## Alcance y controversias
Silkka proporciona software. Silkka no organiza partidos, custodia fondos ni responde por lesiones, sedes o conducta de terceros. Se aplican la ley mexicana y los tribunales competentes de [POR DEFINIR: ciudad y estado], respetando los derechos irrenunciables. Para temas de datos personales escribe a [POR DEFINIR: correo de privacidad].$doc$, now());

insert into public.platform_settings(key, value) values ('invitations.max_pending', '50');
alter table public.platform_settings add constraint invitations_max_pending_valid
  check (key <> 'invitations.max_pending' or
    (jsonb_typeof(value) = 'number' and value::numeric between 1 and 1000
      and value::numeric = trunc(value::numeric)));

create or replace function app.audit_payload(p_table text, p jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select case
    when p is null then null
    when p_table = 'invitations' then p - array['token_hash', 'email']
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
create trigger invitations_audit after insert or update or delete on public.invitations
  for each row execute function app.audit_trigger();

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
          case when v_trial then 'trialing' else 'incomplete' end::public.subscription_status,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end,
          case when v_trial then now() end,
          case when v_trial then now() + make_interval(days => v_plan.trial_days) end);

  insert into public.memberships (organization_id, user_id, role, created_by)
  values (v_org, v_user, 'owner', v_user);
  return v_org;
end;
$$;

create function app.can_invite(p_org uuid, p_role public.org_role) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_org_role(p_org, array['owner']::public.org_role[])
    or (p_role in ('coordinator', 'referee', 'coach', 'player')
      and app.has_org_role(p_org, array['league_admin']::public.org_role[]))
$$;

create function app.can_invite_in_scope(
  p_org uuid, p_role public.org_role, p_league uuid, p_team uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.can_invite(p_org, p_role) or (
    p_role in ('coordinator', 'referee', 'coach', 'player') and exists (
      select 1 from public.memberships a where a.organization_id = p_org
        and a.user_id = auth.uid() and a.role = 'league_admin'
        and a.league_id = coalesce(p_league, (
          select t.league_id from public.teams t where t.organization_id = p_org and t.id = p_team
        ))
    )
  )
$$;

-- Se conserva el trigger existente y se serializan las bajas de propietarios.
create or replace function app.protect_last_owner() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' then
    perform pg_advisory_xact_lock(hashtextextended('invitations:' || old.organization_id::text, 0));
  end if;
  if old.role = 'owner' and not exists (
    select 1 from public.memberships m
    where m.organization_id = old.organization_id and m.role = 'owner' and m.id <> old.id
  ) and exists (select 1 from public.organizations o where o.id = old.organization_id) then
    raise exception 'No se puede eliminar al último propietario de la organización'
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

-- Las altas de miembros desde la API pasan por la invitación o el onboarding.
revoke insert on public.memberships from public, anon, authenticated;
drop policy memberships_admin_insert on public.memberships;
drop policy memberships_admin_delete on public.memberships;
create policy memberships_admin_delete on public.memberships for delete to authenticated
  using (app.can_invite(organization_id, role));

create function public.create_invitation(
  p_org uuid, p_role public.org_role, p_email text,
  p_league uuid default null, p_team uuid default null, p_player uuid default null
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
  insert into public.invitations(organization_id, role, league_id, team_id, player_id, email, token_hash)
  values (p_org, p_role, p_league, p_team, p_player, v_email, extensions.digest(v_token, 'sha256'));
  return v_token;
end;
$$;

create function public.list_pending_invitations(p_org uuid)
returns table(id uuid, role public.org_role, league_id uuid, team_id uuid, player_id uuid, email text, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.role, i.league_id, i.team_id, i.player_id, i.email, i.expires_at
  from public.invitations i
  where i.organization_id = p_org and app.can_invite_in_scope(p_org, i.role, i.league_id, i.team_id)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
  order by i.created_at desc
$$;

create function public.preview_invitation(p_token text)
returns table(organization_name text, role public.org_role, scope_name text, email text, email_matches boolean, guardian_required boolean)
language sql stable security definer set search_path = ''
as $$
  select o.name, i.role, coalesce(t.name, l.name, 'Toda la organización'),
    case when auth.uid() is null then i.email end,
    coalesce(auth.uid() is null or i.accepted_by = auth.uid() or lower(u.email) = i.email, false),
    exists (
      select 1 from public.players p join public.players related on related.athlete_id = p.athlete_id
      where p.organization_id = i.organization_id and p.id = i.player_id and app.is_minor(related.birthdate)
    )
  from public.invitations i
  join public.organizations o on o.id = i.organization_id
  left join public.teams t on t.id = i.team_id
  left join public.leagues l on l.id = i.league_id
  left join auth.users u on u.id = auth.uid()
  where p_token ~ '^[0-9a-f]{64}$' and i.token_hash = extensions.digest(p_token, 'sha256')
    and i.revoked_at is null and (
      (i.accepted_at is null and i.expires_at > now()) or i.accepted_by = auth.uid())
$$;

create function public.revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.invitations i set revoked_at = clock_timestamp()
    where i.id = p_id and app.can_invite_in_scope(i.organization_id, i.role, i.league_id, i.team_id)
    and app.org_is_writable(i.organization_id)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > clock_timestamp();
  if not found then
    raise exception 'La invitación ya no está disponible o no puedes revocarla' using errcode = '42501';
  end if;
end;
$$;

create function public.accept_invitation(p_token text)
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

  insert into public.memberships(organization_id, user_id, role, league_id, team_id, created_by)
  values (v_org, v_user, v_inv.role, v_inv.league_id, v_inv.team_id, v_inv.invited_by)
  on conflict do nothing;
  if v_inv.role = 'referee' then
    update public.referees r set status = 'active' where r.organization_id = v_org and r.user_id = v_user;
    if not found then
      insert into public.referees(organization_id, user_id, display_name)
      select v_org, v_user, coalesce(
        (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_user), 'Árbitro');
    end if;
  end if;
  update public.invitations i set accepted_by = v_user, accepted_at = clock_timestamp() where i.id = v_inv.id;
  return query select v_inv.organization_id, v_inv.role;
end;
$$;

-- Las membresías acotadas conservan sus RLS existentes. Inicio solo necesita el
-- nombre de las organizaciones a las que pertenece la cuenta.
create function public.my_organization_roles()
returns table(organization_id uuid, name text, slug text, role public.org_role, league_id uuid, team_id uuid)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.slug, m.role, m.league_id, m.team_id
  from public.memberships m join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid()
  order by o.name, m.role
$$;

-- Desactiva la ficha arbitral cuando se retira la última membresía arbitral.
-- Se conserva el historial y el trigger de último propietario.
create function app.sync_removed_referee() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.memberships m where m.organization_id = old.organization_id
      and m.user_id = old.user_id and m.role = 'referee'
  ) then
    update public.referees r set status = 'archived'
      where r.organization_id = old.organization_id and r.user_id = old.user_id and r.status = 'active';
  end if;
  return null;
end;
$$;
create trigger memberships_remove_referee after delete on public.memberships
  for each row when (old.role = 'referee') execute function app.sync_removed_referee();

revoke execute on function app.protect_published_legal_document(), app.protect_legal_acceptance(),
  app.pending_legal(boolean), app.can_invite(uuid, public.org_role),
  app.can_invite_in_scope(uuid, public.org_role, uuid, uuid), app.sync_removed_referee()
  from public, anon, authenticated, service_role;
grant execute on function app.can_invite(uuid, public.org_role) to authenticated;
revoke execute on function public.my_pending_legal(boolean), public.accept_current_legal(boolean, uuid[]),
  public.create_invitation(uuid, public.org_role, text, uuid, uuid, uuid), public.list_pending_invitations(uuid),
  public.preview_invitation(text), public.revoke_invitation(uuid), public.accept_invitation(text), public.my_organization_roles()
  from public, anon, authenticated, service_role;
grant execute on function public.my_pending_legal(boolean), public.accept_current_legal(boolean, uuid[]),
  public.create_invitation(uuid, public.org_role, text, uuid, uuid, uuid), public.list_pending_invitations(uuid),
  public.revoke_invitation(uuid), public.accept_invitation(text), public.my_organization_roles() to authenticated;
grant execute on function public.preview_invitation(text) to anon, authenticated;

-- Autorización de alcance para las asignaciones y las credenciales del árbitro.
create function app.referee_league_allowed(p_org uuid, p_league uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    not exists (select 1 from public.memberships m
      where m.organization_id = p_org and m.user_id = auth.uid() and m.role = 'referee')
    or exists (select 1 from public.memberships m
      where m.organization_id = p_org and m.user_id = auth.uid() and m.role = 'referee'
        and (m.league_id is null or m.league_id = p_league))
$$;
revoke execute on function app.referee_league_allowed(uuid, uuid) from public, anon, authenticated, service_role;

-- Una ficha arbitral aceptada para una liga solo habilita sus asignaciones.
-- Las fichas históricas sin membresía arbitral mantienen su flujo anterior.
create or replace function app.is_assigned_referee(p_match uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.matches m
    join public.referees r on r.id = m.referee_id and r.organization_id = m.organization_id
    join public.competitions c on c.id = m.competition_id
    join public.seasons s on s.id = c.season_id
    where m.id = p_match and r.user_id = auth.uid() and r.status = 'active'
      and app.referee_league_allowed(m.organization_id, s.league_id)
  )
$$;

create function public.can_manage_team(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.org_is_writable(p_org) and (
    app.can_invite(p_org, 'referee') or exists (
      select 1 from public.memberships a where a.organization_id = p_org
        and a.user_id = auth.uid() and a.role = 'league_admin' and a.league_id is not null
    )
  )
$$;
revoke execute on function public.can_manage_team(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_manage_team(uuid) to authenticated;

-- El staff puede administrar la ficha deportiva sin asignar cuentas por fuera
-- de la invitación. Las asignaciones de partidos conservan sus permisos.
revoke insert, update on public.referees from public, anon, authenticated;
grant insert (organization_id, display_name, phone, status),
  update (display_name, phone, status) on public.referees to authenticated;

-- El bloque A solo habilita la gestión de invitaciones de la liga asignada.
-- Las RLS de operación deportiva permanecen igual (T-16).
create function public.work_team_members(p_org uuid)
returns table(id uuid, display_name text, role public.org_role, league_id uuid, team_id uuid, removable boolean)
language sql stable security definer set search_path = ''
as $$
  select m.id, coalesce(p.display_name, 'Miembro de Silkka'), m.role, m.league_id, m.team_id,
    app.can_invite_in_scope(p_org, m.role, m.league_id, m.team_id)
      and (m.role <> 'owner' or exists (select 1 from public.memberships b
        where b.organization_id = p_org and b.role = 'owner' and b.id <> m.id))
  from public.memberships m left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org and (
    app.can_invite(p_org, 'referee') or app.can_invite_in_scope(p_org, m.role, m.league_id, m.team_id)
  )
  order by p.display_name, m.id
$$;

create function public.invitation_scopes(p_org uuid)
returns table(league_id uuid, league_name text, team_id uuid, team_name text)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.name, t.id, t.name
  from public.leagues l left join public.teams t on t.organization_id = l.organization_id and t.league_id = l.id
  where l.organization_id = p_org and app.can_invite_in_scope(p_org, 'referee', l.id, null)
  order by l.name, t.name
$$;

create function public.invitation_players(p_org uuid, p_team uuid)
returns table(id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name from public.players p
  where p.organization_id = p_org and p.team_id = p_team
    and app.can_invite_in_scope(p_org, 'player', null, p_team)
  order by p.last_name, p.first_name, p.id
$$;

create function public.remove_team_member(p_org uuid, p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.org_is_writable(p_org) then
    raise exception 'No puedes quitar a este miembro' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitations:' || p_org::text, 0));
  delete from public.memberships m where m.id = p_id and m.organization_id = p_org
    and app.can_invite_in_scope(p_org, m.role, m.league_id, m.team_id);
  if not found then
    raise exception 'No puedes quitar a este miembro' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.work_team_members(uuid), public.invitation_scopes(uuid),
  public.invitation_players(uuid, uuid), public.remove_team_member(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.work_team_members(uuid), public.invitation_scopes(uuid),
  public.invitation_players(uuid, uuid), public.remove_team_member(uuid, uuid) to authenticated;

-- Los roles de equipo usan sus políticas específicas y las proyecciones
-- públicas, igual que los roles de liga usan accesos acotados.
create or replace function app.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m where m.organization_id = p_org
      and m.user_id = auth.uid() and m.league_id is null and m.team_id is null
  )
$$;

create or replace function public.verify_credential(p_token text)
returns table (player_id uuid, display_name text, team_name text, jersey_number smallint, photo_path text, is_suspended boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name || ' ' || p.last_name, t.name, p.jersey_number, p.photo_path, app.player_is_suspended(p.id)
  from public.players p join public.teams t on t.organization_id = p.organization_id and t.id = p.team_id
  where p.credential_token = p_token and p.status = 'active' and (
    app.is_org_staff(p.organization_id)
    or (app.is_referee_of_org(p.organization_id) and app.referee_league_allowed(p.organization_id, t.league_id))
  )
$$;

-- Una ficha archivada al retirar el acceso solo recupera el acceso arbitral
-- con una membresía vigente. Se conservan las fichas históricas ya activas.
create function app.guard_referee_reactivation() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'active' and old.status <> 'active' and new.user_id is not null
    and not exists (select 1 from public.memberships m where m.organization_id = new.organization_id
      and m.user_id = new.user_id and m.role = 'referee') then
    raise exception 'Invita a la cuenta para reactivar su acceso arbitral' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function app.guard_referee_reactivation() from public, anon, authenticated, service_role;
create trigger referees_guard_reactivation before update of status on public.referees
  for each row execute function app.guard_referee_reactivation();

-- El árbitro acotado necesita los nombres de los equipos de sus partidos,
-- también en ligas privadas. La condición conserva el alcance por liga.
create policy teams_assigned_referee_select on public.teams for select to authenticated
  using (exists (
    select 1 from public.matches m where m.organization_id = teams.organization_id
      and teams.id in (m.home_team_id, m.away_team_id) and app.is_assigned_referee(m.id)
  ));
