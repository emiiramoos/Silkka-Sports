-- El token original se entrega una vez. La identidad de la persona sigue viviendo en athletes.
create table public.team_registration_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  team_id uuid not null,
  token_hash bytea not null unique,
  max_uses smallint not null default 30 check (max_uses between 1 and 60),
  expires_at timestamptz not null default now() + interval '14 days',
  revoked_at timestamptz,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '30 days'),
  foreign key (organization_id,team_id) references public.teams(organization_id,id) on delete cascade,
  unique (organization_id,team_id,id)
);
create table public.player_registrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  team_id uuid not null, link_id uuid not null,
  user_id uuid not null references auth.users on delete cascade,
  first_name text not null check (length(first_name) between 1 and 80),
  last_name text not null check (length(last_name) between 1 and 80),
  birthdate date not null, sport_name text check (length(sport_name) <= 40),
  position text check (position in ('POR','DEF','MED','DEL')),
  jersey_number smallint check (jersey_number between 0 and 99),
  phone text check (length(phone) <= 30),
  curp_hash bytea not null, curp_masked text not null, curp_consent_at timestamptz not null,
  photo_path text, status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reject_reason text, reviewed_by uuid references auth.users on delete set null, reviewed_at timestamptz,
  player_id uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (organization_id,player_id) references public.players(organization_id,id) on delete set null (player_id) deferrable initially deferred,
  foreign key (organization_id,team_id,link_id) references public.team_registration_links(organization_id,team_id,id) on delete cascade
);
create unique index registration_pending_team on public.player_registrations(user_id,team_id) where status = 'pending';
create index registration_link_uses on public.player_registrations(link_id) where status in ('pending','approved');
create index registration_org_status on public.player_registrations(organization_id,status);
alter table public.team_registration_links enable row level security;
alter table public.team_registration_links force row level security;
alter table public.player_registrations enable row level security;
alter table public.player_registrations force row level security;
revoke all on public.team_registration_links, public.player_registrations from public, anon, authenticated, service_role;
grant select (id,organization_id,team_id,max_uses,expires_at,revoked_at,created_by,created_at)
  on public.team_registration_links to authenticated;
grant select (id,organization_id,team_id,link_id,user_id,first_name,last_name,birthdate,sport_name,position,jersey_number,
  phone,curp_masked,curp_consent_at,photo_path,status,reject_reason,reviewed_by,reviewed_at,player_id,created_at,updated_at)
  on public.player_registrations to authenticated;
create policy registration_links_staff on public.team_registration_links for select to authenticated
  using (app.can(organization_id,'sports.manage'));
create policy registrations_owner_staff on public.player_registrations for select to authenticated
  using (user_id = auth.uid() or app.can(organization_id,'sports.manage'));

create function app.manage_registration(p_org uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_org is null or not app.can(p_org,'sports.manage') then
    raise exception 'Sin autorización para gestionar inscripciones.' using errcode = '42501';
  end if;
  if not app.org_is_writable(p_org) then
    raise exception 'La suscripción está en solo lectura.' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
end;
$$;

create function public.create_team_registration_link(p_team uuid,p_days int default 14,p_max_uses int default 30)
returns text language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
  token text;
begin
  select organization_id into org from public.teams where id = p_team and status = 'active' for share;
  perform app.manage_registration(org);
  if p_days is null or p_days not between 1 and 30 or p_max_uses is null or p_max_uses not between 1 and 60 then
    raise exception 'Elige entre 1 y 30 días y entre 1 y 60 lugares.' using errcode = '22023';
  end if;
  token := encode(extensions.gen_random_bytes(32),'hex');
  insert into public.team_registration_links(organization_id,team_id,token_hash,expires_at,max_uses,created_by)
    values(org,p_team,extensions.digest(token,'sha256'),now()+make_interval(days=>p_days),p_max_uses,auth.uid());
  return token;
end;
$$;

create function public.revoke_team_registration_link(p_link uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  select organization_id into org from public.team_registration_links where id = p_link;
  perform app.manage_registration(org);
  update public.team_registration_links set revoked_at = coalesce(revoked_at,now()) where id = p_link;
end;
$$;

create function app.registration_uses(p_link uuid) returns integer language sql stable set search_path = '' as $$
  select count(*)::int from public.player_registrations where link_id = p_link and status in ('pending','approved');
$$;
create function public.list_team_registration_links(p_org uuid)
returns table(id uuid, team_id uuid, team_name text, expires_at timestamptz, revoked_at timestamptz, max_uses smallint, uses int)
language sql stable security definer set search_path = '' as $$
  select l.id,t.id,t.name,l.expires_at,l.revoked_at,l.max_uses,app.registration_uses(l.id)
  from public.team_registration_links l join public.teams t on t.id=l.team_id
  where l.organization_id=p_org and app.can(p_org,'sports.manage') order by l.created_at desc;
$$;

create function public.preview_team_registration(p_token text)
returns table(organization_id uuid, organization_name text, league_name text, team_name text, logo_path text,
              expires_at timestamptz, remaining int, registration_status text)
language sql stable security definer set search_path = '' as $$
  select o.id,o.name,g.name,t.name,t.logo_path,l.expires_at,l.max_uses-app.registration_uses(l.id),
    (select r.status from public.player_registrations r where r.link_id=l.id and r.user_id=auth.uid() order by r.created_at desc limit 1)
  from public.team_registration_links l join public.teams t on t.id=l.team_id
  join public.leagues g on g.id=t.league_id join public.organizations o on o.id=l.organization_id
  where l.token_hash=extensions.digest(p_token,'sha256') and l.revoked_at is null and l.expires_at>now()
    and t.status='active' and app.org_is_writable(o.id) and l.max_uses>app.registration_uses(l.id);
$$;

-- Tanto al enviar como al aprobar: vuelve a comprobar la cuenta, el CURP y la liga.
create function app.registration_athlete(p_user uuid,p_hash bytea,p_league uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  account public.athletes;
  identity_row public.athletes;
begin
  perform pg_advisory_xact_lock(hashtextextended('registration-user:' || p_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended('curp:' || encode(p_hash,'hex'),0));
  select * into account from public.athletes where user_id=p_user for update;
  if account.curp_hash is not null and account.curp_hash <> p_hash then
    raise exception 'El CURP no coincide con el de tu cuenta.' using errcode='22023', hint='curp_mismatch_account';
  end if;
  select * into identity_row from public.athletes where curp_hash=p_hash for update;
  if identity_row.user_id is not null and identity_row.user_id <> p_user then
    raise exception 'Este CURP ya está ligado a otra cuenta. Escríbenos a soporte.' using errcode='22023', hint='curp_other_account';
  end if;
  -- Un perfil sin cuenta que otra organización registró con este CURP no se reclama con un link:
  -- saber un CURP no prueba ser esa persona. Esa organización debe invitarla (reclamo con su revisión).
  if identity_row.id is not null and identity_row.user_id is null and account.id is distinct from identity_row.id
     and exists(select 1 from public.players p join public.leagues g on g.id=p_league
       where p.athlete_id=identity_row.id and p.organization_id<>g.organization_id) then
    raise exception 'Este CURP ya lo registró otra liga de Silkka. Pide a esa liga que te invite para ligar tu cuenta y conservar tu historial; después vuelve a este link.'
      using errcode='22023', hint='curp_claim_required';
  end if;
  if exists(select 1 from public.players p join public.teams t on t.id=p.team_id
    where p.athlete_id in (account.id,identity_row.id) and t.league_id=p_league and p.status='active') then
    raise exception 'Ya tienes una inscripción activa en esta liga.' using errcode='22023', hint='player_same_league';
  end if;
  if account.id is not null and identity_row.id is not null and account.id <> identity_row.id then
    raise exception 'Tu cuenta y tu CURP tienen historiales separados. Escríbenos a soporte para reunirlos.'
      using errcode='22023', hint='curp_mismatch_account';
  end if;
  return coalesce(account.id,identity_row.id);
end;
$$;

create function public.submit_player_registration(p_token text,p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  l public.team_registration_links;
  r public.player_registrations;
  league uuid;
  c text;
begin
  if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null) then
    raise exception 'Confirma tu correo para inscribirte.' using errcode='42501', hint='registration_email';
  end if;
  if exists(select 1 from app.pending_legal(false)) then
    raise exception 'Acepta los documentos pendientes para inscribirte.' using errcode='42501', hint='registration_legal';
  end if;
  select * into l from public.team_registration_links where token_hash=extensions.digest(p_token,'sha256') for share;
  if not found then raise exception 'El link de inscripción no está disponible.' using errcode='22023'; end if;
  -- El bloqueo de fila protege la vigencia; el del link serializa la reserva del último lugar.
  perform pg_advisory_xact_lock(hashtextextended('registration-link:' || l.id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('registration-user:' || u::text,0));
  select league_id into league from public.teams where id=l.team_id and status='active' for share;
  if league is null or l.revoked_at is not null or l.expires_at<=clock_timestamp() or not app.org_is_writable(l.organization_id) then
    raise exception 'El link de inscripción no está disponible.' using errcode='22023';
  end if;
  select id into r.id from public.player_registrations where team_id=l.team_id and user_id=u and status='pending';
  if found then return r.id; end if;
  if app.registration_uses(l.id)>=l.max_uses then
    raise exception 'El link ya no tiene lugares disponibles.' using errcode='22023';
  end if;
  if (p_data->'curp_consent') is distinct from 'true'::jsonb then
    raise exception 'Acepta el uso de tu CURP para identificarte.' using errcode='22023';
  end if;
  c := app.normalize_curp(p_data->>'curp');
  r.birthdate := app.curp_birthdate(c);
  if (p_data->>'birthdate') is distinct from to_char(r.birthdate,'YYYY-MM-DD') then
    raise exception 'La fecha de nacimiento no coincide con el CURP.' using errcode='22023', hint='curp_birthdate_mismatch';
  end if;
  if app.is_minor(r.birthdate) then
    raise exception 'Si eres menor de edad, pide al organizador de tu liga que te inscriba' using errcode='22023', hint='registration_minor';
  end if;
  r.curp_hash := app.curp_hash(c);
  perform app.registration_athlete(u,r.curp_hash,league);
  r.first_name := btrim(regexp_replace(p_data->>'first_name','\s+',' ','g'));
  r.last_name := btrim(regexp_replace(p_data->>'last_name','\s+',' ','g'));
  r.sport_name := nullif(btrim(p_data->>'sport_name'),'');
  r.phone := nullif(btrim(p_data->>'phone'),'');
  r.position := nullif(btrim(p_data->>'position'),'');
  if coalesce(length(r.first_name),0) not between 1 and 80 or coalesce(length(r.last_name),0) not between 1 and 80 then
    raise exception 'Escribe nombre y apellidos de hasta 80 caracteres.' using errcode='22023';
  end if;
  if length(r.sport_name)>40 or length(r.phone)>30 or r.position not in ('POR','DEF','MED','DEL') then
    raise exception 'Revisa el apodo, la posición y el teléfono.' using errcode='22023';
  end if;
  if nullif(p_data->>'jersey_number','') !~ '^[0-9]{1,2}$' then
    raise exception 'El número debe estar entre 0 y 99.' using errcode='22023';
  end if;
  r.jersey_number := nullif(p_data->>'jersey_number','')::smallint;
  insert into public.player_registrations(organization_id,team_id,link_id,user_id,first_name,last_name,birthdate,sport_name,
    position,jersey_number,phone,curp_hash,curp_masked,curp_consent_at)
  values(l.organization_id,l.team_id,l.id,u,r.first_name,r.last_name,r.birthdate,r.sport_name,r.position,r.jersey_number,r.phone,
    r.curp_hash,left(c,4)||repeat('*',12)||right(c,2),now()) returning id into r.id;
  return r.id;
end;
$$;

create function app.registration_photo_matches(p_path text,p_org uuid,p_id uuid) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_path collate "C" ~ ('^reg/'||p_org::text||'/'||p_id::text||'/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'),false);
$$;
create function public.set_registration_photo(p_registration uuid,p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.player_registrations;
begin
  select * into r from public.player_registrations where id=p_registration and user_id=auth.uid() and status='pending' for update;
  if not found then raise exception 'Solicitud no disponible.' using errcode='42501'; end if;
  if not app.registration_photo_matches(p_path,r.organization_id,r.id) then
    raise exception 'La foto no pertenece a esta solicitud.' using errcode='22023', hint='photo_path_invalid';
  end if;
  perform 1 from storage.objects where bucket_id='player-photos' and name=p_path for share;
  if not found then raise exception 'La foto aún no se ha subido.' using errcode='22023',hint='photo_missing'; end if;
  update public.player_registrations set photo_path=p_path,updated_at=now() where id=r.id;
end;
$$;

create function public.cancel_player_registration(p_registration uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.player_registrations set status='cancelled',updated_at=now()
  where id=p_registration and user_id=auth.uid() and status='pending';
  if not found then raise exception 'Solicitud no disponible.' using errcode='42501'; end if;
end;
$$;

create function public.my_player_registrations(p_token text)
returns table(id uuid, organization_id uuid, organization_name text, league_name text, team_name text, logo_path text,
              status text, reject_reason text, player_id uuid, photo_path text)
language sql stable security definer set search_path = '' as $$
  select r.id,o.id,o.name,g.name,t.name,t.logo_path,r.status,r.reject_reason,r.player_id,
    case when r.status <> 'pending' or exists(select 1 from storage.objects f where f.bucket_id='player-photos' and f.name=r.photo_path)
      then r.photo_path end
  from public.player_registrations r join public.organizations o on o.id=r.organization_id
  join public.teams t on t.id=r.team_id join public.leagues g on g.id=t.league_id
  where r.user_id=auth.uid() and (p_token is null or exists(select 1 from public.team_registration_links l
    where l.token_hash=extensions.digest(p_token,'sha256') and (l.id=r.link_id or (r.status='pending' and l.team_id=r.team_id))))
  order by r.created_at desc;
$$;
create function public.my_player_registrations()
returns table(id uuid, organization_id uuid, organization_name text, league_name text, team_name text, logo_path text,
              status text, reject_reason text, player_id uuid, photo_path text)
language sql stable security definer set search_path = '' as $$
  select * from public.my_player_registrations(null::text);
$$;
create function public.list_player_registrations(p_org uuid,p_status text default 'pending')
returns table(id uuid, team_id uuid, team_name text, league_name text, first_name text, last_name text, sport_name text,
  birthdate date, age int, "position" text, jersey_number smallint, phone text, curp_masked text, photo_path text,
  existing_curp boolean, duplicate_name boolean)
language sql stable security definer set search_path = '' as $$
  select r.id,t.id,t.name,g.name,r.first_name,r.last_name,r.sport_name,r.birthdate,extract(year from age(r.birthdate))::int,
    r.position,r.jersey_number,r.phone,r.curp_masked,r.photo_path,
    exists(select 1 from public.athletes a join public.players p on p.athlete_id=a.id where a.curp_hash=r.curp_hash and p.organization_id=p_org),
    exists(select 1 from public.players p join public.teams other on other.id=p.team_id where other.league_id=g.id
      and lower(p.first_name)=lower(r.first_name) and lower(p.last_name)=lower(r.last_name))
  from public.player_registrations r join public.teams t on t.id=r.team_id join public.leagues g on g.id=t.league_id
  where r.organization_id=p_org and app.can(p_org,'sports.manage') and r.status=p_status order by r.created_at,r.id;
$$;

create or replace function app.guard_player_league() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_team text;
  v_league_name text;
begin
  if (tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id)
     and current_setting('app.registration_athlete', true) is distinct from new.athlete_id::text
     and exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id <> new.organization_id)
     and not exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id = new.organization_id) then
    raise exception 'Ese perfil de jugador pertenece a otra organización' using errcode = '42501';
  end if;
  if new.status <> 'active' or new.team_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = new.status and old.team_id is not distinct from new.team_id
     and old.athlete_id = new.athlete_id then
    return new;
  end if;
  -- Serializa las altas simultáneas de la misma persona.
  perform pg_advisory_xact_lock(hashtextextended('athlete:' || new.athlete_id::text, 0));
  select t.league_id into v_league from public.teams t where t.id = new.team_id;
  select t.name, l.name into v_team, v_league_name
    from public.players p
    join public.teams t on t.id = p.team_id
    join public.leagues l on l.id = t.league_id
   where p.athlete_id = new.athlete_id and p.id <> new.id and p.status = 'active' and t.league_id = v_league
   limit 1;
  if found then
    raise exception '% % ya juega en % (%). En una misma liga solo puede estar en un equipo a la vez: usa Transferir para cambiarlo de equipo',
      new.first_name, new.last_name, v_team, v_league_name using errcode = 'P0001', hint = 'player_same_league';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_player_league() from public, anon, authenticated, service_role;

create function public.approve_player_registration(p_registration uuid,p_jersey smallint default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.player_registrations;
  league uuid;
  athlete uuid;
  new_player uuid := gen_random_uuid();
  jersey smallint;
  failure_hint text;
begin
  select * into r from public.player_registrations where id=p_registration for update;
  perform app.manage_registration(r.organization_id);
  if r.user_id=auth.uid() then raise exception 'Otra persona debe revisar tu solicitud.' using errcode='42501'; end if;
  if r.status<>'pending' then raise exception 'Esta solicitud ya fue atendida.' using errcode='22023'; end if;
  perform 1 from storage.objects where bucket_id='player-photos' and name=r.photo_path for share;
  if not found then raise exception 'Falta la foto de la solicitud.' using errcode='22023',hint='photo_missing'; end if;
  select league_id into league from public.teams where id=r.team_id and status='active' for share;
  if not found then raise exception 'El equipo está dado de baja.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan:'||r.organization_id::text,0));
  jersey := coalesce(p_jersey,r.jersey_number);
  if jersey not between 0 and 99 then raise exception 'El número debe estar entre 0 y 99.' using errcode='22023'; end if;
  if app.player_jersey_taken(r.organization_id,r.team_id,jersey,new_player) then
    raise exception 'El número % ya lo usa otro jugador del equipo.',jersey using errcode='22023',hint='player_jersey';
  end if;
  athlete := app.registration_athlete(r.user_id,r.curp_hash,league);
  if athlete is null then
    insert into public.athletes(user_id,curp_hash,curp_masked,curp_set_at)
      values(r.user_id,r.curp_hash,r.curp_masked,now()) returning id into athlete;
  else
    update public.athletes set user_id=r.user_id,curp_hash=r.curp_hash,curp_masked=r.curp_masked,
      curp_set_at=coalesce(curp_set_at,now()) where id=athlete;
  end if;
  -- La FK diferida permite validar la foto contra la solicitud aprobada en el BEFORE INSERT.
  update public.player_registrations set status='approved',player_id=new_player,reviewed_by=auth.uid(),
    reviewed_at=now(),updated_at=now() where id=r.id;
  perform set_config('app.registration_athlete',athlete::text,true);
  insert into public.players(id,organization_id,team_id,athlete_id,first_name,last_name,birthdate,sport_name,position,jersey_number,phone,photo_path)
    values(new_player,r.organization_id,r.team_id,athlete,r.first_name,r.last_name,r.birthdate,r.sport_name,r.position,jersey,r.phone,r.photo_path);
  perform set_config('app.registration_athlete','',true);
  insert into public.memberships(organization_id,user_id,role,team_id,created_by)
    values(r.organization_id,r.user_id,'player',r.team_id,auth.uid()) on conflict do nothing;
  -- El QR queda listo al aprobar: usa una credencial incluida o comprada si queda alguna.
  -- Sin saldo la aprobación sigue y el panel muestra "Activar credenciales".
  begin
    perform public.activate_player_credentials(r.organization_id,array[new_player]);
  exception when others then
    get stacked diagnostics failure_hint = pg_exception_hint;
    if failure_hint is distinct from 'credentials_insufficient' then raise; end if;
  end;
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(r.organization_id,auth.uid(),'player.registration_approved','players',new_player::text,jsonb_build_object('registration',r.id,'team',r.team_id));
  return new_player;
end;
$$;
create function public.reject_player_registration(p_registration uuid,p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.player_registrations;
begin
  select * into r from public.player_registrations where id=p_registration for update;
  perform app.manage_registration(r.organization_id);
  if r.status<>'pending' then raise exception 'Esta solicitud ya fue atendida.' using errcode='22023'; end if;
  p_reason := btrim(regexp_replace(p_reason,'\s+',' ','g'));
  if coalesce(length(p_reason),0) not between 3 and 200 then
    raise exception 'Escribe un motivo de entre 3 y 200 caracteres.' using errcode='22023';
  end if;
  update public.player_registrations set status='rejected',reject_reason=p_reason,reviewed_at=now(),reviewed_by=auth.uid(),
    updated_at=now() where id=r.id;
  return r.photo_path;
end;
$$;

create function app.photo_path_id(p_path text, p_segment integer) returns uuid
language sql immutable set search_path = '' as $$
  select case when part ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then part::uuid end
  from split_part(p_path,'/',p_segment) part;
$$;

create or replace function app.player_photo_owner(p_name text)
returns table (organization_id uuid, player_id uuid, team_id uuid, birthdate date, guardian_consent_at timestamptz, athlete_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.organization_id,p.id,p.team_id,p.birthdate,p.guardian_consent_at,p.athlete_id from public.players p
  where p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
    and p.organization_id::text=split_part(p_name,'/',1) and p.id=app.photo_path_id(p_name,2)
  union all
  select p.organization_id,p.id,p.team_id,p.birthdate,p.guardian_consent_at,p.athlete_id
  from public.player_registrations r join public.players p on p.id=r.player_id
  where p_name like 'reg/%' and r.id=app.photo_path_id(p_name,3) and r.status='approved'
    and r.organization_id=p.organization_id and r.photo_path=p_name and p.photo_path=p_name;
$$;

create or replace function app.can_view_player_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.player_registrations r
    where r.id=app.photo_path_id(p_name,3) and app.registration_photo_matches(p_name,r.organization_id,r.id)
    and (r.user_id=auth.uid() or app.can(r.organization_id,'sports.manage')))
  or exists (select 1 from app.player_photo_owner(p_name) o
    where app.is_org_staff(o.organization_id) or app.is_platform_admin()
      or (o.team_id is not null and app.is_team_coach(o.organization_id,o.team_id)) or app.is_own_athlete(o.athlete_id)
      or exists(select 1 from public.matches m where m.organization_id=o.organization_id
        and o.team_id in (m.home_team_id,m.away_team_id) and m.status in ('scheduled','in_progress')
        and m.scheduled_at between now()-interval '1 day' and now()+interval '7 days' and app.is_assigned_referee(m.id)));
$$;

create function app.can_write_registration_photo(p_path text,p_delete boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.player_registrations;
begin
  if p_path not like 'reg/%' then return false; end if;
  select * into r from public.player_registrations where id=app.photo_path_id(p_path,3)
    and app.registration_photo_matches(p_path,organization_id,id) for share;
  if not found then return false; end if;
  if r.status='pending' and r.user_id=auth.uid() then return true; end if;
  -- Tras sustituir o quitar la foto aprobada, el personal puede limpiar el archivo anterior.
  return p_delete and app.can(r.organization_id,'sports.manage') and app.org_is_writable(r.organization_id)
    and (r.status='rejected' or (r.status='approved' and r.photo_path=p_path and not exists(
      select 1 from public.players p where p.id=r.player_id and p.photo_path=p_path)));
end;
$$;
alter policy player_photos_insert on storage.objects with check
  (bucket_id='player-photos' and name not like 'reg/%' and app.can_write_player_photo(name));
alter policy player_photos_update on storage.objects using
  (bucket_id='player-photos' and name not like 'reg/%' and app.can_write_player_photo(name)) with check
  (bucket_id='player-photos' and name not like 'reg/%' and app.can_write_player_photo(name));
alter policy player_photos_delete on storage.objects using
  (bucket_id='player-photos' and name not like 'reg/%' and app.can_write_player_photo(name));
create policy registration_photo_insert on storage.objects for insert to authenticated
  with check(bucket_id='player-photos' and app.can_write_registration_photo(name,false));
create policy registration_photo_delete on storage.objects for delete to authenticated
  using(bucket_id='player-photos' and app.can_write_registration_photo(name,true));

create or replace function app.validate_player_photo_path() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.photo_path is null or (tg_op='UPDATE' and new.photo_path is not distinct from old.photo_path) then return new; end if;
  if auth.uid() is null then return new; end if; -- Seed y procesos internos.
  if not (new.photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$'
    and split_part(new.photo_path,'/',1)=new.organization_id::text and split_part(new.photo_path,'/',2)=new.id::text)
    and not exists(select 1 from public.player_registrations r where r.organization_id=new.organization_id and r.player_id=new.id
      and r.status='approved' and r.photo_path=new.photo_path and app.registration_photo_matches(new.photo_path,r.organization_id,r.id)) then
    raise exception 'La foto no pertenece a este jugador.' using errcode='22023',hint='photo_path_invalid';
  end if;
  if app.is_minor(new.birthdate) and new.guardian_consent_at is null then
    raise exception 'Para guardar la foto de un menor se necesita el consentimiento del tutor.' using errcode='42501',hint='guardian_consent_required';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='player-photos' and name=new.photo_path) then
    raise exception 'La foto aún no se ha subido.' using errcode='22023',hint='photo_missing';
  end if;
  return new;
end;
$$;
drop trigger players_photo_path on public.players;
create trigger players_photo_path before insert or update of photo_path on public.players
  for each row execute function app.validate_player_photo_path();

revoke all on function app.manage_registration(uuid),app.registration_uses(uuid),app.registration_athlete(uuid,bytea,uuid),
  app.registration_photo_matches(text,uuid,uuid),app.photo_path_id(text,integer),app.player_photo_owner(text),app.can_view_player_photo(text),
  app.can_write_registration_photo(text,boolean),app.validate_player_photo_path()
  from public,anon,authenticated,service_role;
grant execute on function app.can_view_player_photo(text),app.can_write_registration_photo(text,boolean) to authenticated;
revoke all on function public.create_team_registration_link(uuid,int,int),public.revoke_team_registration_link(uuid),
  public.list_team_registration_links(uuid),public.preview_team_registration(text),public.submit_player_registration(text,jsonb),
  public.set_registration_photo(uuid,text),public.cancel_player_registration(uuid),public.my_player_registrations(text),public.my_player_registrations(),
  public.list_player_registrations(uuid,text),public.approve_player_registration(uuid,smallint),public.reject_player_registration(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.preview_team_registration(text) to anon,authenticated;
grant execute on function public.create_team_registration_link(uuid,int,int),public.revoke_team_registration_link(uuid),
  public.list_team_registration_links(uuid),public.submit_player_registration(text,jsonb),public.set_registration_photo(uuid,text),
  public.cancel_player_registration(uuid),public.my_player_registrations(text),public.my_player_registrations(),public.list_player_registrations(uuid,text),
  public.approve_player_registration(uuid,smallint),public.reject_player_registration(uuid,text) to authenticated;
