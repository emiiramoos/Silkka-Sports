-- L8 · Links de prueba gratis (propietario, 2026-12-29).
-- El superadmin crea un link por liga y lo manda por donde quiera. Quien lo abre con una cuenta confirmada se lo queda:
-- desde ese momento nadie más puede usarlo. Activa su liga en $0 y a los días de prueba queda en solo lectura.
-- Reglas: cada link es único (256 bits al azar), sirve UNA sola vez, se puede cancelar mientras no se active y vence.

-- ── Datos ───────────────────────────────────────────────────────────────────────────────────
alter table app.courtesy_grants
  add column token_hash bytea unique,          -- solo la huella: el link no se puede volver a leer ni desde la BD
  add column trial_days integer check (trial_days between 1 and 90),
  add column claimed_by uuid references auth.users (id) on delete set null,
  add column claimed_at timestamptz,
  add constraint courtesy_link_shape check (token_hash is null or (octet_length(token_hash) = 32 and trial_days is not null and expires_at is not null)),
  -- Una liga activada con un link siempre pasó antes por una sola persona.
  add constraint courtesy_link_claimed check (token_hash is null or used_at is null or claimed_at is not null);
create index courtesy_claimed on app.courtesy_grants (claimed_by) where claimed_by is not null;
-- Una prueba por cuenta, aunque cambie de correo o junte varios links.
create unique index courtesy_one_trial on app.courtesy_grants (claimed_by) where token_hash is not null and used_at is not null;

-- Última barrera de «una sola vez»: lo que ya se tomó, se usó o se canceló no se puede reabrir, ni con un error futuro
-- en otra función. Tampoco cambia el link de una fila.
create function app.keep_grant_spent() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.token_hash is distinct from old.token_hash
    or (old.claimed_at is not null and (new.claimed_at is distinct from old.claimed_at or new.claimed_by is distinct from old.claimed_by and new.claimed_by is not null))
    or (old.used_at is not null and new.used_at is distinct from old.used_at)
    or (old.cancelled_at is not null and new.cancelled_at is distinct from old.cancelled_at) then
    raise exception 'Una invitación usada o cancelada no se puede volver a abrir.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.keep_grant_spent() from public, anon, authenticated, service_role;
create trigger courtesy_spent before update on app.courtesy_grants for each row execute function app.keep_grant_spent();

-- Fin de la prueba gratis. Vacío: no está en prueba. El estado sigue «active» para que todo el panel funcione igual.
alter table public.subscriptions add column free_until timestamptz;

create function app.trial_over(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.subscriptions s where s.organization_id = p_org and s.free_until < now()) $$;
revoke all on function app.trial_over(uuid) from public, anon, authenticated, service_role;

create or replace function app.org_is_writable(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    join public.subscriptions s on s.organization_id = o.id
    join public.plans p on p.id = s.plan_id
    where o.id = p_org
      and o.status = 'active'
      and (s.free_until is null or s.free_until >= now())
      and (
        s.status = 'active'
        or (s.status = 'past_due' and s.current_period_end is not null
            and s.current_period_end + make_interval(days => p.grace_days) >= now())
        or (s.status = 'trialing' and s.trial_ends_at is not null
            and s.trial_ends_at + make_interval(days => p.grace_days) >= now())
        or (s.status = 'grace' and s.grace_ends_at is not null and s.grace_ends_at >= now())
      )
  );
$$;

-- Lo que no pasa por `org_is_writable` también se cierra al terminar la prueba: el alta a medias, los pases de Coach Pro
-- sin canjear, el escudo durante el alta y las fotos de solicitudes pendientes.
create function app.block_after_trial() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.trial_over(new.organization_id) then
    raise exception 'La prueba gratis de esta liga ya terminó.' using errcode = '42501', hint = 'subscription_not_writable';
  end if;
  return new;
end;
$$;
revoke all on function app.block_after_trial() from public, anon, authenticated, service_role;
create trigger signup_after_trial before update on app.organizer_signup for each row execute function app.block_after_trial();
create trigger pass_after_trial before update of redeemed_at on public.category_licenses
  for each row when (old.redeemed_at is null and new.redeemed_at is not null) execute function app.block_after_trial();

create or replace function app.link_is_licensed(p_org uuid, p_team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not app.trial_over(p_org)
    and (not exists (select 1 from public.subscriptions s where s.organization_id = p_org and s.plan_id = 'silkka_pro')
      or app.has_valid_category(p_org, p_team))
$$;

create or replace function app.manage_league_logo(p_path text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(select from app.organizer_signup d where d.creator=auth.uid() and d.step<6 and not app.trial_over(d.organization_id)
    and public.panel_access(d.organization_id)='setup' and p_path=d.organization_id::text||'/'||d.league_id::text||'/logo')
    or exists(select from public.leagues l where p_path=l.organization_id::text||'/'||l.id::text||'/logo'
      and app.can_as_admin(l.organization_id,'sports.manage') and app.org_is_writable(l.organization_id))
$$;

-- ── Superadmin ──────────────────────────────────────────────────────────────────────────────
-- El código por correo se pide dentro de cada función del superadmin, no en la tabla: así una cuenta superadmin también
-- puede activar su propia liga con un link.
create function app.assert_step_up() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if app.step_up_required() and app.step_up_verified_until() is null then
    raise exception 'Confirma el cambio con el código que te enviamos por correo.' using errcode = '42501', hint = 'verificacion_requerida';
  end if;
end;
$$;
revoke all on function app.assert_step_up() from public, anon, authenticated, service_role;

create or replace function public.admin_set_subscription_status(p_org uuid, p_status public.subscription_status, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_grace integer;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  perform app.assert_step_up();
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Se requiere un motivo' using errcode = '22023';
  end if;
  select p.grace_days into v_grace
  from public.subscriptions s join public.plans p on p.id = s.plan_id where s.organization_id = p_org;
  if not found then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;
  update public.subscriptions set status = p_status,
         grace_ends_at = case when p_status = 'grace' then now() + make_interval(days => v_grace) else grace_ends_at end
   where organization_id = p_org;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), true, 'admin_set_subscription_status', 'subscriptions', p_org::text,
          jsonb_build_object('status', p_status, 'reason', p_reason));
end;
$$;

-- Devuelve el link una sola vez. Con el correo configurado, el trigger de la tabla pide el código.
create function public.admin_create_trial_link(p_credentials integer, p_days integer, p_note text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex'); v_id uuid; v_expires timestamptz := now() + interval '15 days';
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  if app.billing_mode() <> 'invite' then
    raise exception 'Los links de prueba solo se usan mientras las compras en línea están cerradas.' using errcode = 'P0001';
  end if;
  if p_credentials is null or p_credentials not between 0 and 1000 or p_days is null or p_days not between 1 and 90 then
    raise exception 'Elige hasta 1,000 credenciales y de 1 a 90 días.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 or p_note like '%@%' then
    raise exception 'Escribe para quién es (3 a 300 letras), sin correos.' using errcode = '22023';
  end if;
  insert into app.courtesy_grants (token_hash, trial_days, categories, credentials, note, created_by, expires_at)
    values (sha256(convert_to(v_token, 'UTF8')), p_days, 1, p_credentials, btrim(p_note), auth.uid(), v_expires) returning id into v_id;
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (auth.uid(), true, 'trial.link', 'courtesy_grants', v_id::text, jsonb_build_object('credentials', p_credentials, 'days', p_days));
  return jsonb_build_object('id', v_id, 'token', v_token, 'expires_at', v_expires);
end;
$$;

create or replace function public.admin_cancel_invite(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  update app.courtesy_grants set cancelled_at = now(), email = null
    where id = p_id and used_at is null and cancelled_at is null
      and (email is not null or (token_hash is not null and expires_at > now()));
  if not found then raise exception 'La invitación ya se usó o se canceló.' using errcode = 'P0002'; end if;
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (auth.uid(), true, 'courtesy.cancel', 'courtesy_grants', p_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.admin_courtesies(p_org uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(row order by row ->> 'status' in ('open', 'claimed') desc, row ->> 'created_at' desc) from (
    select jsonb_build_object('id', g.id, 'email', case when g.used_at is null and g.cancelled_at is null and g.expires_at > now() then coalesce(g.email, c.email) end, 'organization_id', g.organization_id, 'organization', o.name,
      'categories', g.categories, 'credentials', g.credentials, 'note', g.note, 'created_at', g.created_at, 'expires_at', g.expires_at,
      'trial_days', g.trial_days, 'link', g.token_hash is not null,
      'status', case when g.cancelled_at is not null then 'cancelled' when g.used_at is not null then 'used'
                     when g.expires_at <= now() then 'expired' when g.claimed_at is not null then 'claimed' else 'open' end) as row
    from app.courtesy_grants g left join public.organizations o on o.id = g.organization_id left join auth.users c on c.id = g.claimed_by
    where p_org is null or g.organization_id = p_org
    order by g.used_at is null and g.cancelled_at is null and g.expires_at > now() desc, g.created_at desc limit 200) t), '[]'::jsonb);
end;
$$;

-- Con días: alarga la prueba. Sin días: la liga ya pagó (por fuera) y deja de vencer.
-- `p_seen` es la fecha que se veía en pantalla: repetir el botón no suma días dos veces.
create function public.admin_set_trial(p_org uuid, p_days integer, p_seen timestamptz, p_note text) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare v_until timestamptz;
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  perform app.assert_step_up();
  if p_days is not null and p_days not between 1 and 90 then raise exception 'Elige de 1 a 90 días.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 or p_note like '%@%' then
    raise exception 'Escribe el motivo (3 a 300 letras), sin correos.' using errcode = '22023';
  end if;
  select free_until into v_until from public.subscriptions where organization_id = p_org for update;
  if v_until is null then raise exception 'Esta liga no está en prueba.' using errcode = 'P0002'; end if;
  if v_until is distinct from p_seen then raise exception 'La prueba ya cambió. Recarga la página.' using errcode = '40001'; end if;
  v_until := case when p_days is not null then greatest(v_until, now()) + make_interval(days => p_days) end;
  update public.subscriptions set free_until = v_until where organization_id = p_org;
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (p_org, auth.uid(), true, case when p_days is null then 'trial.activate' else 'trial.extend' end, 'subscriptions', p_org::text,
      jsonb_build_object('days', p_days, 'until', v_until, 'note', btrim(p_note)));
  return v_until;
end;
$$;

-- ── Quien recibe el link ────────────────────────────────────────────────────────────────────
-- Lo que se ve al abrirlo, con o sin cuenta. No lo gasta.
create function public.trial_link(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('categories', g.categories, 'credentials', g.credentials, 'days', g.trial_days,
      'status', case when g.cancelled_at is not null then 'cancelled' when g.used_at is not null then 'used'
                     when g.expires_at <= now() then 'expired'
                     when g.claimed_by = auth.uid() then 'mine' when g.claimed_at is not null then 'used' else 'open' end)
    from app.courtesy_grants g
    where p_token ~ '^[0-9a-f]{64}$' and g.token_hash = sha256(convert_to(p_token, 'UTF8')) and app.billing_mode() = 'invite'),
    jsonb_build_object('status', 'invalid'))
$$;

-- Aquí se gasta. La fila se aparta: si dos personas lo abren a la vez, la segunda espera y ya lo encuentra usado.
create function public.claim_trial_link(p_token text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_email text; v app.courtesy_grants;
begin
  if v_user is null then raise exception 'Autenticación requerida' using errcode = '42501'; end if;
  select lower(email) into v_email from auth.users where id = v_user and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirma tu correo antes de usar el link.' using errcode = '42501', hint = 'email_not_confirmed';
  end if;
  if app.billing_mode() <> 'invite' then raise exception 'Los links de prueba no están disponibles.' using errcode = 'P0001'; end if;
  -- El mismo candado que toma el alta: tomar un link y activar otro no pueden cruzarse en la misma cuenta.
  perform pg_advisory_xact_lock(hashtextextended('orgs:' || v_user::text, 0));
  select * into v from app.courtesy_grants
    where p_token ~ '^[0-9a-f]{64}$' and token_hash = sha256(convert_to(p_token, 'UTF8')) for update;
  if not found then raise exception 'Este link no es válido. Pide uno nuevo.' using errcode = 'P0002', hint = 'link_invalid'; end if;
  if v.cancelled_at is not null then raise exception 'Este link se canceló. Pide uno nuevo.' using errcode = 'P0002', hint = 'link_cancelled'; end if;
  if v.used_at is null and v.claimed_by = v_user and v.expires_at > clock_timestamp() then return; end if; -- la misma persona, otro clic
  if v.claimed_at is not null or v.used_at is not null then
    raise exception 'Este link ya se usó. Cada link sirve una sola vez.' using errcode = 'P0002', hint = 'link_used';
  end if;
  if v.expires_at <= clock_timestamp() then raise exception 'Este link venció. Pide uno nuevo.' using errcode = 'P0002', hint = 'link_expired'; end if;
  if exists (select from app.courtesy_grants where claimed_by = v_user and token_hash is not null and used_at is not null) then
    raise exception 'Tu cuenta ya usó una prueba gratis. Escríbenos para seguir.' using errcode = '42501', hint = 'trial_used';
  end if;
  if app.my_invite() is not null then
    raise exception 'Ya tienes una invitación lista para activar tu liga.' using errcode = '42501', hint = 'invite_ready';
  end if;
  update app.courtesy_grants set claimed_by = v_user, claimed_at = now(),
    expires_at = greatest(expires_at, now() + interval '15 days') where id = v.id;
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
    values (v_user, 'trial.claim', 'courtesy_grants', v.id::text, '{}'::jsonb);
end;
$$;

-- La invitación por correo sigue al correo; el link, a la cuenta que lo tomó (aunque cambie de correo).
-- Si alguien tiene las dos, gana la del correo: no vence.
create or replace function app.my_invite() returns uuid
language sql stable security definer set search_path = ''
as $$
  select g.id from app.courtesy_grants g join auth.users u on u.id = auth.uid()
  where u.email_confirmed_at is not null and g.expires_at > now()
    and (g.email = lower(u.email) or (g.token_hash is not null and g.claimed_by = u.id and g.used_at is null and g.cancelled_at is null))
  order by g.email is null limit 1
$$;

create or replace function app.use_invite(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v app.courtesy_grants;
begin
  select * into v from app.courtesy_grants where id = app.my_invite() for update;
  -- Tras esperar el candado se vuelve a mirar: pudo cancelarse o usarse mientras tanto.
  if not found or v.used_at is not null or v.cancelled_at is not null or v.expires_at <= clock_timestamp() or p_user is distinct from auth.uid()
    or (case when v.token_hash is null then v.email is null else v.claimed_by is distinct from p_user end) then
    raise exception 'La invitación ya no está disponible. Escríbenos.' using errcode = '42501', hint = 'invite_required';
  end if;
  update app.courtesy_grants set used_at = now(), organization_id = p_org, email = null where id = v.id;
  perform app.give_courtesy(p_org, p_user, v.categories, v.credentials);
  -- Los días cuentan desde que activa su liga.
  if v.trial_days is not null then
    update public.subscriptions set free_until = now() + make_interval(days => v.trial_days) where organization_id = p_org;
  else
    -- Entró con una invitación completa: el link que tuviera guardado ya no le sirve para otra liga.
    update app.courtesy_grants set expires_at = now() where claimed_by = p_user and used_at is null and cancelled_at is null and expires_at > now();
  end if;
end;
$$;

create or replace function public.billing_info() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('mode', app.billing_mode(), 'ready', app.billing_open())
    || case when app.billing_mode() = 'invite' then jsonb_build_object('invite',
         (select jsonb_build_object('categories', g.categories, 'credentials', g.credentials, 'trial_days', g.trial_days)
          from app.courtesy_grants g where g.id = app.my_invite())) else '{}'::jsonb end
$$;

revoke all on function public.admin_create_trial_link(integer, integer, text), public.admin_set_trial(uuid, integer, timestamptz, text),
  public.claim_trial_link(text), public.trial_link(text) from public, anon, service_role;
grant execute on function public.admin_create_trial_link(integer, integer, text), public.admin_set_trial(uuid, integer, timestamptz, text),
  public.claim_trial_link(text) to authenticated;
grant execute on function public.trial_link(text) to anon, authenticated;

-- El superadmin ve cuándo termina la prueba (el resto de la función es el de 5200).
CREATE OR REPLACE FUNCTION public.admin_org_overview(p_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  result jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'organization', (
      select jsonb_build_object(
        'id', o.id, 'name', o.name, 'slug', o.slug, 'city', o.city, 'status', o.status,
        'contact_email', o.contact_email, 'contact_phone', o.contact_phone,
        'timezone', o.timezone, 'created_at', o.created_at)
      from public.organizations o where o.id = p_org),
    'subscription', (
      select jsonb_build_object(
        'plan_id', s.plan_id, 'plan_name', p.name, 'status', s.status,
        'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
        'grace_ends_at', s.grace_ends_at, 'free_until', s.free_until, 'cancel_at_period_end', s.cancel_at_period_end)
      from public.subscriptions s
      left join public.plans p on p.id = s.plan_id
      where s.organization_id = p_org),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'role', m.role, 'name', pr.display_name, 'email', u.email,
        'league', l.name, 'since', m.created_at) order by m.role, m.created_at)
      from public.memberships m
      left join public.profiles pr on pr.id = m.user_id
      left join auth.users u on u.id = m.user_id
      left join public.leagues l on l.id = m.league_id
      where m.organization_id = p_org
        and m.role in ('owner', 'league_admin', 'coordinator', 'finance')), '[]'::jsonb),
    'totals', jsonb_build_object(
      'leagues', (select count(*) from public.leagues l where l.organization_id = p_org),
      'teams', (select count(*) from public.teams t where t.organization_id = p_org and t.status = 'active'),
      'players', (select count(*) from public.players pl where pl.organization_id = p_org and pl.status::text = 'active'),
      'tournaments', (select count(*) from public.competitions c where c.organization_id = p_org),
      'categories', (select count(*) from public.tournament_categories tc where tc.organization_id = p_org),
      'active_categories', (select count(*) from public.tournament_categories tc
                             where tc.organization_id = p_org and tc.paid_at is not null and tc.finished_at is null)),
    'leagues', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'status', l.status, 'is_public', l.is_public,
        'modality', l.modality, 'gender', l.gender, 'city', l.city,
        'teams', (select count(*) from public.teams t where t.league_id = l.id and t.status = 'active'),
        'players', (select count(*) from public.players pl join public.teams t on t.id = pl.team_id
                     where t.league_id = l.id and pl.status::text = 'active'),
        'tournaments', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'name', c.name, 'status', c.status, 'format', c.format,
            'season', se.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'finished_at', c.finished_at,
            'categories', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', tc.id, 'name', tc.name, 'paid_at', tc.paid_at, 'finished_at', tc.finished_at,
                'price_cents', tc.price_cents,
                'licensed', exists (select 1 from public.category_licenses cl
                                     where cl.category_id = tc.id and cl.voided_at is null),
                'teams', (select count(*) from public.tournament_category_teams ct where ct.category_id = tc.id),
                'players', (select count(*) from public.players pl
                             join public.tournament_category_teams ct on ct.team_id = pl.team_id
                             where ct.category_id = tc.id and pl.status = 'active'),
                'matches', (select count(*) from public.matches ma where ma.category_id = tc.id and ma.status <> 'cancelled'),
                'played', (select count(*) from public.matches ma where ma.category_id = tc.id and ma.status in ('approved', 'forfeit')))
                order by tc.created_at)
              from public.tournament_categories tc where tc.competition_id = c.id), '[]'::jsonb))
            order by c.created_at desc)
          from public.competitions c
          join public.seasons se on se.id = c.season_id
          where se.league_id = l.id), '[]'::jsonb))
        order by l.created_at)
      from public.leagues l where l.organization_id = p_org), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action, 'entity', a.entity,
                                          'by_platform', a.actor_is_platform_admin) order by a.created_at desc)
      from (select * from public.audit_log a
             where a.organization_id = p_org and a.action <> 'admin_view_organization'
             order by a.created_at desc limit 10) a), '[]'::jsonb)
  ) into result;

  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), true, 'admin_view_organization', 'organizations', p_org::text, '{}'::jsonb);

  return result;
end;
$function$;
