-- D-15a. El mismo ajuste alimenta el formulario, la RPC y el valor por omisión de la tabla.
alter table public.platform_settings add constraint valid_registration_max check (
  key <> 'registration.max_per_link' or (jsonb_typeof(value)='number'
    and value::text ~ '^[1-9][0-9]{0,4}$' and value::integer <= 32767)
);
create function public.registration_max_per_link() returns smallint
language sql stable security definer set search_path = '' as $$
  select value::integer::smallint from public.platform_settings where key='registration.max_per_link'
$$;
revoke all on function public.registration_max_per_link() from public,anon;
grant execute on function public.registration_max_per_link() to authenticated;

-- Bajar el cupo no cancela solicitudes pendientes ni borra inscripciones aprobadas.
create function app.cap_registration_links() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.team_registration_links set max_uses=new.value::integer
    where max_uses>new.value::integer;
  return new;
end;
$$;
revoke all on function app.cap_registration_links() from public,anon,authenticated,service_role;
create trigger cap_registration_links after insert or update of value on public.platform_settings
  for each row when (new.key='registration.max_per_link') execute function app.cap_registration_links();
insert into public.platform_settings(key,value) values ('registration.max_per_link','25');
alter table public.team_registration_links
  alter column max_uses set default public.registration_max_per_link(),
  drop constraint team_registration_links_max_uses_check,
  add constraint team_registration_links_max_uses_check
    check (max_uses between 1 and public.registration_max_per_link());

-- Ninguna clave nueva puede duplicar un link aún sin revocar, incluso con
-- instantánea fija. Se prioriza un link vigente sobre otro más nuevo ya vencido.
with ranked as (
  select id, row_number() over (partition by organization_id,team_id
    order by (expires_at>now()) desc,created_at desc,id desc) as n
  from public.team_registration_links where revoked_at is null
)
update public.team_registration_links l set revoked_at=now()
  from ranked r where r.id=l.id and r.n>1;
create unique index registration_one_link_per_team
  on public.team_registration_links(organization_id,team_id) where revoked_at is null;

create or replace function public.create_team_registration_link(
  p_team uuid,p_days int default 14,p_max_uses int default public.registration_max_per_link()
) returns text language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
  token text;
  cap integer := public.registration_max_per_link();
begin
  select organization_id into org from public.teams where id=p_team and status='active' for share;
  perform app.manage_registration(org);
  if cap is null or p_days is null or p_days not between 1 and 30
    or p_max_uses is null or p_max_uses not between 1 and cap then
    raise exception 'Elige entre 1 y 30 días y entre 1 y % lugares.',cap using errcode='22023';
  end if;
  -- Los envíos toman primero el link y luego FOR SHARE del equipo. Otro FOR SHARE
  -- es compatible con ellos. Solo las emisiones necesitan serializarse entre sí.
  perform pg_advisory_xact_lock(hashtextextended('registration-team:'||p_team::text,0));
  update public.team_registration_links set revoked_at=now()
    where organization_id=org and team_id=p_team and revoked_at is null;
  token := encode(extensions.gen_random_bytes(32),'hex');
  insert into public.team_registration_links(organization_id,team_id,token_hash,expires_at,max_uses,created_by)
    values(org,p_team,extensions.digest(token,'sha256'),now()+make_interval(days=>p_days),p_max_uses,auth.uid());
  return token;
end;
$$;

-- La vista previa sigue sin revelar datos del equipo cuando ya no hay lugar.
create function public.registration_full_message(p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select format('Este link ya llegó a %s %s. Pide al administrador de tu liga que hable con Silkka si necesitan más lugares.',
    l.max_uses,case when l.max_uses=1 then 'jugador' else 'jugadores' end)
  from public.team_registration_links l join public.teams t on t.id=l.team_id and t.organization_id=l.organization_id
  where l.token_hash=extensions.digest(p_token,'sha256') and l.revoked_at is null and l.expires_at>now()
    and t.status='active' and app.org_is_writable(l.organization_id) and app.registration_uses(l.id)>=l.max_uses
$$;
revoke all on function public.registration_full_message(text) from public;
grant execute on function public.registration_full_message(text) to anon,authenticated;

-- El alta y la inscripción son una sola transacción. El insert respeta la RLS
-- del solicitante y enroll_category_teams comprueba liga, permisos, licencia y cupo.
create function public.create_category_team(p_org uuid,p_league uuid,p_competition uuid,p_category uuid,
  p_name text,p_short_name text,p_color text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare team uuid;
begin
  insert into public.teams(organization_id,league_id,name,short_name,primary_color)
    values(p_org,p_league,btrim(p_name),nullif(btrim(p_short_name),''),p_color) returning id into team;
  perform public.enroll_category_teams(p_org,p_competition,p_category,array[team]);
  return team;
end;
$$;
revoke all on function public.create_category_team(uuid,uuid,uuid,uuid,text,text,text) from public,anon;
grant execute on function public.create_category_team(uuid,uuid,uuid,uuid,text,text,text) to authenticated;
