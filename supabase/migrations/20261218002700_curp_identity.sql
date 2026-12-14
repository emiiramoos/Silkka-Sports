-- Secreto global de la instalación. No contiene datos de ningún tenant.
create table app.private_settings (
  key text primary key,
  value text not null,
  organization_id uuid references public.organizations on delete cascade,
  check (key <> 'curp_pepper' or organization_id is null)
);
alter table app.private_settings enable row level security;
revoke all on app.private_settings from public, anon, authenticated, service_role;
insert into app.private_settings(key,value) values ('curp_pepper', encode(extensions.gen_random_bytes(32), 'hex'));

create function app.normalize_curp(p_curp text) returns text
language plpgsql stable set search_path = '' as $$
declare
  -- El mismo conjunto de espacios Unicode que /\s/g en JavaScript.
  c text := upper(translate(p_curp, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF',''));
  birthday date;
  total integer := 0;
begin
  if c is null or c collate "C" !~ '^[A-Z][AEIOUX][A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9][0-9]$' then
    raise exception 'Revisa los 18 caracteres del CURP.' using errcode = '22023', hint = 'curp_invalid';
  end if;
  begin
    birthday := make_date((case when substr(c,17,1) ~ '[0-9]' then 1900 else 2000 end) + substr(c,5,2)::int,
                          substr(c,7,2)::int, substr(c,9,2)::int);
  exception when datetime_field_overflow then
    raise exception 'La fecha de nacimiento del CURP no existe.' using errcode = '22023', hint = 'curp_invalid';
  end;
  if birthday > current_date then
    raise exception 'La fecha de nacimiento del CURP es futura.' using errcode = '22023', hint = 'curp_invalid';
  end if;
  for i in 1..17 loop
    total := total + (strpos('0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ', substr(c,i,1)) - 1) * (19-i);
  end loop;
  if (10-total%10)%10 <> right(c,1)::int then
    raise exception 'El dígito verificador del CURP es incorrecto.' using errcode = '22023', hint = 'curp_invalid';
  end if;
  return c;
end;
$$;

create function app.curp_hash(p_curp text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.hmac(app.normalize_curp(p_curp), s.value, 'sha256') from app.private_settings s where s.key = 'curp_pepper';
$$;
create function app.curp_birthdate(p_curp text) returns date
language sql stable set search_path = '' as $$
  select ((case when substr(c,17,1) ~ '[0-9]' then '19' else '20' end) || substr(c,5,6))::date
  from app.normalize_curp(p_curp) c;
$$;
revoke all on function app.normalize_curp(text), app.curp_hash(text), app.curp_birthdate(text) from public, anon, authenticated, service_role;

alter table public.athletes
  add column curp_hash bytea unique,
  add column curp_masked text,
  add column curp_set_at timestamptz,
  add constraint athlete_curp_complete check (num_nonnulls(curp_hash, curp_masked, curp_set_at) in (0, 3));
revoke select on public.athletes from public, anon, authenticated, service_role;
grant select (id, sport_code, user_id, public_profile, created_at) on public.athletes to authenticated, service_role;

create function public.set_player_curp(p_player uuid, p_curp text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.players;
  a public.athletes;
  c text;
  h bytea;
  birthday date;
  masked text;
  existing uuid;
  local_name text;
begin
  p := app.player_for_management(p_player);
  c := app.normalize_curp(p_curp);
  birthday := app.curp_birthdate(c);
  if (app.is_minor(birthday) or (p.birthdate is not null and app.is_minor(p.birthdate))) and p.guardian_consent_at is null then
    raise exception 'Se requiere el consentimiento del tutor.' using errcode = '42501', hint = 'guardian_consent_required';
  end if;
  if p.birthdate is not null and p.birthdate <> birthday then
    raise exception 'La fecha de nacimiento no coincide con el CURP.' using errcode = '22023', hint = 'curp_birthdate_mismatch';
  end if;
  h := app.curp_hash(c);
  perform pg_advisory_xact_lock(hashtextextended('curp:' || encode(h,'hex'),0));
  select * into strict a from public.athletes where id = p.athlete_id for update;
  if a.user_id is not null and a.curp_hash is not null then
    raise exception 'El CURP está ligado a una cuenta. Pide el cambio a soporte.' using errcode = '42501', hint = 'curp_locked';
  end if;
  if a.curp_hash = h then return a.curp_masked; end if;
  select id into existing from public.athletes where curp_hash = h and id <> a.id;
  if found then
    select concat(j.first_name,' ',j.last_name,' (',coalesce(t.name,'sin equipo'),')') into local_name
      from public.players j left join public.teams t on t.id = j.team_id
      where j.organization_id = p.organization_id and j.athlete_id = existing order by j.created_at limit 1;
    if found then
      raise exception 'Este CURP ya pertenece a %.', local_name using errcode = '22023', hint = 'curp_taken_here';
    end if;
    raise exception 'Este CURP ya está registrado en Silkka. Pide al jugador que se inscriba con el link de su equipo para conservar su historial.' using errcode = '22023', hint = 'curp_taken';
  end if;
  masked := left(c,4) || repeat('*',12) || right(c,2);
  update public.athletes set curp_hash = h, curp_masked = masked, curp_set_at = now() where id = a.id;
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
    values (p.organization_id,auth.uid(),'player.curp_set','players',p.id::text,jsonb_build_object('athlete',a.id));
  return masked;
end;
$$;

-- El editor guarda los demás cambios y el CURP en una sola transacción.
create function public.update_player_with_curp(p_player uuid, p_data jsonb, p_curp text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.update_player(p_player,p_data);
  return public.set_player_curp(p_player,p_curp);
end;
$$;

create function public.player_curp_status(p_org uuid) returns table(player_id uuid, curp_masked text)
language sql stable security definer set search_path = '' as $$
  select p.id, a.curp_masked from public.players p join public.athletes a on a.id = p.athlete_id
  where p.organization_id = p_org and a.curp_masked is not null
    and (app.can(p_org,'sports.manage') or app.is_org_staff(p_org));
$$;
revoke all on function public.set_player_curp(uuid,text), public.update_player_with_curp(uuid,jsonb,text), public.player_curp_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.set_player_curp(uuid,text), public.update_player_with_curp(uuid,jsonb,text), public.player_curp_status(uuid) to authenticated;
