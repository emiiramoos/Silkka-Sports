-- SEC-7200 · Hallazgos de la revisión de GPT a 6700–7300 que Claude comprobó en el código (docs/pedidos/REVISION-7200.md).
-- Los números #N son los de ese reporte.

-- ── #7 Devolución por otro medio: repetir la misma no la suma dos veces ─────────────────────
-- Quien la registra dice cuánto veía ya devuelto por fuera; si no coincide, la orden cambió.
drop function public.admin_resolve_refund(uuid, text, text, bigint, bigint);
CREATE OR REPLACE FUNCTION public.admin_resolve_refund(p_order uuid, p_action text, p_note text, p_refunded bigint, p_outside bigint DEFAULT NULL::bigint, p_outside_seen bigint DEFAULT NULL::bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.payment_orders; v_note text := btrim(p_note); v_block text; v_decision text; v_competitions uuid[];
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  if app.step_up_required() and app.step_up_verified_until() is null then
    raise exception 'Confirma el cambio con el código que te enviamos por correo.' using errcode = '42501', hint = 'verificacion_requerida';
  end if;
  if p_action is null or p_action not in ('remove', 'keep', 'settle') then
    raise exception 'Elige si se retira o se deja la compra.' using errcode = '22023';
  end if;
  if v_note is null or char_length(v_note) not between 3 and 300 or v_note ~ '[[:cntrl:]]' then
    raise exception 'Escribe el motivo (3 a 300 caracteres).' using errcode = '22023';
  end if;
  select * into v from public.payment_orders where id = p_order for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;
  if not app.needs_decision(v) or p_refunded is distinct from v.refunded_cents then
    raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de decidir.' using errcode = 'P0001', hint = 'order_changed';
  end if;
  if p_action = 'settle' and p_outside_seen is distinct from v.outside_cents then
    raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de decidir.' using errcode = 'P0001', hint = 'order_changed';
  end if;
  if (v.delivery_decision is not distinct from 'removed') <> (p_action = 'settle') then
    raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de decidir.' using errcode = 'P0001', hint = 'order_changed';
  end if;

  if p_action = 'settle' and v.refund_open > 0 then
    raise exception 'Stripe todavía tiene un reembolso en proceso. Espera a que termine para no devolver dos veces.' using errcode = 'P0001', hint = 'refund_open';
  end if;
  -- #5 El reembolso falló y se devolvió dinero por otro medio. Se guarda el importe real, después de preguntarle
  -- a Stripe: si algo cambió no se registra nada. La decisión original se conserva.
  if p_action = 'settle' then
    p_outside := coalesce(p_outside, app.refund_due(v));
    if p_outside < 1 or v.outside_cents + p_outside > coalesce(v.paid_cents, v.amount_cents) then
      raise exception 'Revisa el importe devuelto: no puede ser cero ni pasar de lo que se cobró.' using errcode = '22023';
    end if;
    perform app.sync_refund(v.id, 'admin');
    select * into v from public.payment_orders where id = v.id;
    if v.refunded_cents is distinct from p_refunded or v.refund_open > 0 then return 'changed'; end if;
    update public.payment_orders set settled_at = now(), settled_by = auth.uid(), settled_note = v_note,
      settled_cents = coalesce(refunded_cents, 0), outside_cents = outside_cents + p_outside
    where id = v.id;
    perform app.payment_audit(v, 'payment.debt_settled', 'admin', jsonb_build_object('refunded_cents', v.refunded_cents, 'outside_cents', p_outside));
    return 'settled';
  end if;

  if p_action = 'remove' then
    -- #4 Espera a las compras de la organización que se estén abriendo: la comprobación ya las verá.
    if v.kind = 'start_license' and v.organization_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('checkout-org:' || v.organization_id, 0));
    end if;
    -- #20 Lo que diga Stripe en este momento, no la copia local. Si cambió se guarda y se vuelve a decidir.
    perform app.sync_refund(v.id, 'admin');
    select * into v from public.payment_orders where id = v.id;
    if v.refunded_cents is distinct from p_refunded then return 'changed'; end if;
    if v.organization_id is not null and v.kind in ('credentials', 'extra_competition') then
      -- Los mismos candados que toman la compra y el uso de cada cosa.
      perform pg_advisory_xact_lock(hashtextextended(case v.kind when 'credentials' then 'credentials:' else 'plan:' end || v.organization_id, 0));
      perform 1 from public.competition_extras where id = v.result_id for update;
    elsif v.organization_id is not null then
      -- #2 #7 Mismo orden que inscribir y comprar: torneo, categoría, suscripción, alta, saldo y licencias.
      select array_agg(distinct competition_id) into v_competitions from public.category_licenses
        where order_id = v.id and voided_at is null and competition_id is not null;
      perform 1 from public.competitions where organization_id = v.organization_id and id = any (v_competitions) order by id for update;
      perform 1 from public.tournament_categories where organization_id = v.organization_id and id in (
        select category_id from public.category_licenses where order_id = v.id and voided_at is null) order by id for update;
      perform 1 from public.subscriptions where organization_id = v.organization_id for update;
      perform 1 from app.organizer_signup where organization_id = v.organization_id for update;
      perform pg_advisory_xact_lock(hashtextextended('credit:' || v.organization_id, 0));
      perform 1 from public.category_licenses where order_id = v.id order by id for update;
      if exists (select from public.category_licenses where order_id = v.id and voided_at is null
          and competition_id is not null and competition_id <> all (coalesce(v_competitions, '{}'))) then
        raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de decidir.' using errcode = 'P0001', hint = 'order_changed';
      end if;
    end if;
    v_block := app.delivery_block(v);
    if v_block is not null then raise exception '%', v_block using errcode = 'P0001', hint = 'delivery_in_use'; end if;
    perform app.remove_delivery(v);
  end if;
  v_decision := case p_action when 'remove' then 'removed' else 'kept' end;
  update public.payment_orders set delivery_decision = v_decision, decision_note = v_note, decided_at = now(), decided_by = auth.uid(),
    decided_cents = coalesce(refunded_cents, 0)
  where id = v.id;
  perform app.payment_audit(v, case when p_action = 'remove' then 'payment.delivery_removed' else 'payment.delivery_kept' end, 'admin',
    jsonb_build_object('refunded_cents', v.refunded_cents));
  return v_decision;
end;
$function$;
revoke all on function public.admin_resolve_refund(uuid, text, text, bigint, bigint, bigint) from public, anon, service_role;
grant execute on function public.admin_resolve_refund(uuid, text, text, bigint, bigint, bigint) to authenticated;

-- ── #8 #12 #13 #14 #39 Cortesías ────────────────────────────────────────────────────────────
-- #8 Cada cortesía lleva un identificador de quien la pide: reintentar no la entrega dos veces.
alter table app.courtesy_grants add column request_id uuid unique;
-- #14 Cancelar una invitación también pide el código por correo.
create trigger step_up_guard_cancel before update of cancelled_at on app.courtesy_grants
  for each statement execute function app.require_step_up();
drop function public.admin_grant_courtesy(uuid, integer, integer, text);
CREATE OR REPLACE FUNCTION public.admin_grant_courtesy(p_org uuid, p_categories integer, p_credentials integer, p_note text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_owner uuid; v_id uuid;
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  if p_categories is null or p_categories not between 0 and 100 or p_credentials is null or p_credentials not between 0 and 5000
     or p_categories + p_credentials = 0 then
    raise exception 'Elige hasta 100 categorías y hasta 5,000 credenciales.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo (3 a 300 letras).' using errcode = '22023';
  end if;
  -- #13 El motivo se conserva siempre: ahí no va el correo de nadie.
  if p_note like '%@%' then
    raise exception 'No escribas correos en el motivo.' using errcode = '22023';
  end if;
  perform 1 from public.subscriptions s join public.organizations o on o.id = s.organization_id
    where s.organization_id = p_org and s.plan_id = 'silkka_pro' and s.status = 'active' and o.status = 'active' for update of s;
  if not found then
    raise exception 'La organización necesita Silkka Pro activo.' using errcode = '22023';
  end if;
  if p_request is null then raise exception 'Falta el identificador de la cortesía.' using errcode = '22023'; end if;
  -- Con la suscripción apartada, un reintento ya ve la primera entrega.
  select id into v_id from app.courtesy_grants where request_id = p_request and organization_id = p_org
    and categories = p_categories and credentials = p_credentials;
  if found then return v_id; end if;
  select user_id into v_owner from public.memberships where organization_id = p_org and role = 'owner' order by created_at limit 1;
  if v_owner is null then raise exception 'La organización no tiene dueño.' using errcode = '22023'; end if;
  insert into app.courtesy_grants (organization_id, categories, credentials, note, created_by, used_at, request_id)
    values (p_org, p_categories, p_credentials, btrim(p_note), auth.uid(), now(), p_request) returning id into v_id;
  perform app.give_courtesy(p_org, v_owner, p_categories, p_credentials);
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (p_org, auth.uid(), true, 'courtesy.grant', 'courtesy_grants', v_id::text,
      jsonb_build_object('categories', p_categories, 'credentials', p_credentials));
  return v_id;
end;
$function$;
revoke all on function public.admin_grant_courtesy(uuid, integer, integer, text, uuid) from public, anon, service_role;
grant execute on function public.admin_grant_courtesy(uuid, integer, integer, text, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_invite_league(p_email text, p_categories integer, p_credentials integer, p_note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := lower(btrim(p_email)); v_id uuid;
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  if app.billing_mode() <> 'invite' then
    raise exception 'Las invitaciones solo se usan mientras las compras en línea están cerradas.' using errcode = 'P0001';
  end if;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Revisa el correo.' using errcode = '22023';
  end if;
  if p_categories is null or p_categories not between 1 and 100 or p_credentials is null or p_credentials not between 0 and 5000 then
    raise exception 'Elige de 1 a 100 categorías y hasta 5,000 credenciales.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo (3 a 300 letras).' using errcode = '22023';
  end if;
  -- #13 El motivo se conserva siempre: ahí no va el correo de nadie.
  if p_note like '%@%' then
    raise exception 'No escribas correos en el motivo.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invite:' || v_email, 0));
  -- Las vencidas dejan de guardar el correo; una nueva sustituye a la que siga abierta.
  update app.courtesy_grants set email = null where email is not null and expires_at <= now();
  update app.courtesy_grants set email = null, cancelled_at = now() where email = v_email;
  insert into app.courtesy_grants (email, categories, credentials, note, created_by, expires_at)
    values (v_email, p_categories, p_credentials, btrim(p_note), auth.uid(), now() + interval '60 days') returning id into v_id;
  insert into public.audit_log (actor_id, actor_is_platform_admin, action, entity, entity_id, data)
    values (auth.uid(), true, 'courtesy.invite', 'courtesy_grants', v_id::text,
      jsonb_build_object('categories', p_categories, 'credentials', p_credentials));
  return v_id;
end;
$function$;

-- Las abiertas van primero, para poder cancelarlas siempre, y una vencida ya no enseña el correo.
CREATE OR REPLACE FUNCTION public.admin_courtesies(p_org uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not app.is_platform_admin() then raise exception 'Solo superadministradores' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(row order by row ->> 'status' = 'open' desc, row ->> 'created_at' desc) from (
    select jsonb_build_object('id', g.id, 'email', case when g.expires_at > now() then g.email end, 'organization_id', g.organization_id, 'organization', o.name,
      'categories', g.categories, 'credentials', g.credentials, 'note', g.note, 'created_at', g.created_at, 'expires_at', g.expires_at,
      'status', case when g.cancelled_at is not null then 'cancelled' when g.used_at is not null then 'used'
                     when g.expires_at <= now() then 'expired' else 'open' end) as row
    from app.courtesy_grants g left join public.organizations o on o.id = g.organization_id
    where p_org is null or g.organization_id = p_org
    order by g.email is not null and g.expires_at > now() desc, g.created_at desc limit 200) t), '[]'::jsonb);
end;
$function$;

-- #12 El correo de una invitación vencida se borra cada día, aunque nadie vuelva a invitar.
select cron.schedule('silkka-limpieza', '17 9 * * *', $job$
  delete from cron.job_run_details where start_time < now() - interval '7 days' and jobid in (select jobid from cron.job where jobname like 'silkka-%');
  delete from app.stripe_events where received_at < now() - interval '180 days' and result <> 'unknown_paid';
  update app.courtesy_grants set email = null where email is not null and expires_at <= now();
$job$);

-- #44 Con precio cero o de centavos (o al redondear el descuento por volumen) una compra salía gratis, incluso con las
-- compras cerradas. Lo gratis se da con una cortesía.
alter table public.plans add constraint plans_category_price_floor check (category_price_cents >= 1000);

-- ── #16 #17 #18 #19 Reglas ──────────────────────────────────────────────────────────────────
-- #16 Las sanciones de un partido salen de las reglas con las que empezó, no de las de hoy.
CREATE OR REPLACE FUNCTION app.apply_card_sanctions(p_match uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_match public.matches%rowtype;
  v_red integer;
  v_double integer;
  v_every integer;
  v_yellow_matches integer;
  v_row record;
  v_total integer;
  v_k integer;
  v_created integer := 0;
  v_count integer;
  v_day date;
begin
  select * into v_match from public.matches where id = p_match;
  if not found then return 0; end if;
  -- Dos actas del mismo torneo aprobadas a la vez: la segunda espera y ya cuenta las amarillas de la primera.
  perform pg_advisory_xact_lock(hashtextextended('sanciones:' || v_match.competition_id, 0));
  v_red := coalesce((v_match.rulebook ->> 'red_card_matches')::integer, app.discipline_rule(v_match.competition_id, 'red_card_matches', 1));
  v_double := coalesce((v_match.rulebook ->> 'double_yellow_matches')::integer, app.discipline_rule(v_match.competition_id, 'double_yellow_matches', 1));
  v_every := coalesce((v_match.rulebook ->> 'yellow_cards_for_suspension')::integer, app.discipline_rule(v_match.competition_id, 'yellow_cards_for_suspension', 5));
  v_yellow_matches := coalesce((v_match.rulebook ->> 'yellow_suspension_matches')::integer, app.discipline_rule(v_match.competition_id, 'yellow_suspension_matches', 1));
  v_day := coalesce(v_match.scheduled_at::date, current_date);

  -- Expulsiones del partido.
  for v_row in
    select e.player_id,
           count(*) filter (where e.type = 'red_card') as reds,
           count(*) filter (where e.type = 'yellow_card') as yellows
    from public.match_events e
    where e.match_id = p_match and not e.voided and e.player_id is not null
      and e.type in ('red_card', 'yellow_card')
    group by e.player_id
  loop
    if v_row.reds > 0 and v_red > 0 then
      insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
      values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_red,
              'Tarjeta roja', v_day, 'red_card', 'red:' || p_match || ':' || v_row.player_id)
      on conflict (auto_key) do nothing;
      get diagnostics v_count = row_count;
      v_created := v_created + v_count;
    elsif v_row.reds = 0 and v_row.yellows >= 2 and v_double > 0 then
      insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
      values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_double,
              'Doble amarilla (expulsión)', v_day, 'double_yellow', 'double:' || p_match || ':' || v_row.player_id)
      on conflict (auto_key) do nothing;
      get diagnostics v_count = row_count;
      v_created := v_created + v_count;
    end if;
  end loop;

  -- Acumulación: amarillas de la competición que no terminaron en expulsión.
  if v_every > 0 and v_yellow_matches > 0 then
    for v_row in
      select e.player_id, count(*) as yellows
      from public.match_events e
      join public.matches m on m.id = e.match_id
      where m.competition_id = v_match.competition_id and m.status in ('approved', 'forfeit')
        and e.type = 'yellow_card' and not e.voided and e.player_id is not null
        and e.player_id in (select player_id from public.match_events where match_id = p_match and type = 'yellow_card' and not voided)
        and not exists (
          select 1 from public.match_events x where x.match_id = e.match_id and x.player_id = e.player_id and not x.voided
            and (x.type = 'red_card' or (x.type = 'yellow_card' and x.id <> e.id)))
      group by e.player_id
    loop
      v_total := v_row.yellows / v_every;
      for v_k in 1 .. v_total loop
        insert into public.sanctions (organization_id, player_id, match_id, competition_id, matches_suspended, reason, starts_on, source, auto_key)
        values (v_match.organization_id, v_row.player_id, p_match, v_match.competition_id, v_yellow_matches,
                'Acumulación de ' || (v_k * v_every) || ' amarillas', v_day, 'yellow_accumulation',
                'yellow:' || v_match.competition_id || ':' || v_row.player_id || ':' || v_k)
        on conflict (auto_key) do nothing;
        get diagnostics v_count = row_count;
        v_created := v_created + v_count;
      end loop;
    end loop;
  end if;
  return v_created;
end;
$function$;

-- #17 Las reglas se guardan solo al empezar. Un partido anterior al reglamento que se aprueba o se reanuda sigue sin
-- ellas: no se le atribuyen las de hoy. Si ya tuvo goles o tarjetas y se reprograma, conserva las suyas.
CREATE OR REPLACE FUNCTION app.keep_match_rulebook()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_played boolean := tg_op = 'UPDATE' and exists (select from public.match_events e where e.match_id = old.id and not e.voided);
begin
  new.rulebook := case when tg_op = 'UPDATE' then old.rulebook end;
  if new.status = 'cancelled' or (new.status = 'scheduled' and not v_played) then
    new.rulebook := null;
  elsif new.rulebook is null and new.status in ('in_progress', 'submitted', 'approved')
    and (tg_op = 'INSERT' or (old.status in ('scheduled', 'suspended') and not v_played)) then
    new.rulebook := app.competition_rulebook(new.competition_id);
  end if;
  return new;
end;
$function$;

-- #18 Un cambio de la liga no puede dejar imposible un torneo con excepciones. #19 La cancha se aparta con el descanso real.
CREATE OR REPLACE FUNCTION public.save_rulebook(p_league uuid, p_competition uuid, p_rules jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org uuid;
  v_modality public.modality;
  v_settings jsonb;
  v_base jsonb;
  v_rulebook jsonb;
  v_full jsonb;
  v_shared jsonb := '{}';
  v_key text;
  v_min integer;
  v_max integer;
  c_shared constant text[] := array['play_minutes', 'red_card_matches', 'double_yellow_matches', 'yellow_cards_for_suspension', 'yellow_suspension_matches'];
begin
  select l.organization_id, l.modality, l.settings into v_org, v_modality, v_settings from public.leagues l where l.id = p_league
  for no key update;
  if v_org is null or not app.can(v_org, 'sports.manage') or (p_competition is not null and not exists (
      select from public.competitions c join public.seasons s on s.id = c.season_id where c.id = p_competition and s.league_id = p_league)) then
    raise exception 'Sin autorización para cambiar las reglas' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_org) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object' or length(p_rules::text) > 6000 then
    raise exception 'Reglas no válidas.' using errcode = '22023';
  end if;
  foreach v_key in array c_shared loop
    v_min := case v_key when 'play_minutes' then 20 else 0 end;
    v_max := case v_key when 'play_minutes' then 120 else 20 end;
    if p_rules ? v_key then
      if jsonb_typeof(p_rules -> v_key) <> 'number' or (p_rules ->> v_key) !~ '^[0-9]{1,3}$'
         or (p_rules ->> v_key)::integer not between v_min and v_max then
        raise exception 'Revisa los valores de las reglas.' using errcode = '22023';
      end if;
      v_shared := v_shared || jsonb_build_object(v_key, p_rules -> v_key);
    elsif p_competition is null then
      raise exception 'Faltan el tiempo de juego o las tarjetas.' using errcode = '22023';
    end if;
  end loop;
  v_rulebook := p_rules - c_shared;
  perform app.check_rulebook(v_rulebook);
  v_base := app.rulebook_defaults(v_modality) || case when p_competition is null then '{}'::jsonb else coalesce(v_settings -> 'rulebook', '{}'::jsonb) end;
  v_full := v_base || v_rulebook;
  if (v_full ->> 'min_players')::integer > (v_full ->> 'players')::integer then
    raise exception 'El mínimo para jugar no puede pasar de los jugadores en cancha.' using errcode = '22023';
  end if;
  if p_competition is null and exists (
      select from public.competitions c join public.seasons s on s.id = c.season_id,
        lateral (select v_full || coalesce(c.rules -> 'rulebook', '{}'::jsonb) as r) x
      where s.league_id = p_league and c.status = 'active' and c.finished_at is null
        -- Un torneo vencido o deshabilitado ya no se puede editar: no debe frenar a la liga.
        and c.ends_on >= (now() at time zone (select o.timezone from public.organizations o where o.id = v_org))::date
        and not exists (select from public.tournament_letters t where t.competition_id = c.id and t.category_id is null)
        and (x.r ->> 'min_players')::integer > (x.r ->> 'players')::integer) then
    raise exception 'Un torneo de esta liga tiene su propio mínimo o máximo de jugadores y no queda bien con este cambio. Ajusta primero ese torneo.' using errcode = '22023';
  end if;
  -- Lo que es igual a la base no se guarda: si la base cambia, lo hereda.
  select coalesce(jsonb_object_agg(key, value), '{}') into v_rulebook from jsonb_each(v_rulebook) where value is distinct from v_base -> key;

  perform set_config('silkka.rulebook', 'on', true);
  if p_competition is null then
    update public.leagues set settings = settings || v_shared || jsonb_build_object('rulebook', v_rulebook) where id = p_league;
  else
    update public.competitions set rules = (rules - c_shared) || v_shared || jsonb_build_object('rulebook', v_rulebook)
      -- La cancha se reserva para el partido y su descanso, como en el armador.
      || case when v_shared ? 'play_minutes' and coalesce(rules ->> 'match_duration_minutes', '') ~ '^[0-9]{1,3}$'
           then jsonb_build_object('match_duration_minutes', greatest((rules ->> 'match_duration_minutes')::integer, (v_shared ->> 'play_minutes')::integer + (v_full ->> 'half_time_minutes')::integer))
           else '{}'::jsonb end
    where id = p_competition;
  end if;
  perform set_config('silkka.rulebook', '', true);
end;
$function$;

-- ── #9 #23 #24 Fallas de pantalla ───────────────────────────────────────────────────────────
-- #9 Ya no se guarda texto libre: solo el tipo de falla, los mensajes conocidos del navegador (que nombran código, no
-- personas) y el archivo y línea. Lo demás queda como «sin detalle».
create or replace function app.clean_error(p text) returns text
language sql immutable set search_path = ''
as $$
  select case when v = '' then '' else left(
    coalesce(substring(v from '^([A-Z][A-Za-z]{0,30}Error|Error|[A-Z][A-Za-z]{0,30}Exception)\M'), 'Falla') || ': '
    || coalesce(
      substring(v from $re$(Cannot (?:read|set) properties of (?:undefined|null)(?: \((?:reading|setting) '[A-Za-z_$][A-Za-z0-9_$]{0,40}'\))?)$re$),
      substring(v from $re$([A-Za-z_$][A-Za-z0-9_$.]{0,60} is not (?:a function|defined|iterable|a constructor|an object))$re$),
      substring(v from '(Minified React error #[0-9]{1,4})'),
      substring(v from '(Maximum call stack size exceeded|Rendered (?:more|fewer) hooks than)'),
      'sin detalle')
    || coalesce(' ' || substring(v from '(\[[A-Za-z0-9_-]{1,60}\.js:[0-9]{1,6}:[0-9]{1,7}\])$'), ''), 200) end
  from (select btrim(left(coalesce(p, ''), 1200)) as v) t
$$;
-- Lo guardado con la regla anterior podía traer nombres: se borra. Solo son avisos técnicos de los últimos 30 días.
delete from app.client_errors;
-- #24 Se cuenta por hora, no por día: 9 fallas en la mañana y una en la tarde no son una pantalla caída.
alter table app.client_errors add column slot timestamptz not null default date_trunc('hour', now());
alter table app.client_errors drop constraint client_errors_pkey, add primary key (slot, signature);

create or replace function public.report_client_error(p_message text, p_page text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_message text;
  v_page text := substring(p_page from '^/([a-z-]{0,24})(?=/|$)');
begin
  if coalesce(btrim(p_message), '') = '' then return; end if;
  begin
    perform app.throttle_public('client_error', 5, 200, interval '1 hour');
  exception when raise_exception then return;
  end;
  v_message := app.clean_error(p_message);
  -- Solo secciones que existen: el resto de la dirección puede llevar nombres, enlaces privados o códigos.
  v_page := case when v_page in ('admin', 'arbitro', 'codigo', 'como-funciona', 'contacto', 'cuenta', 'entrar', 'inicio', 'inscripcion',
    'invitacion', 'l', 'mi-credencial', 'nosotros', 'onboarding', 'pago', 'panel', 'partido', 'player-plus', 'precios', 'recuperar',
    'restablecer', 'tienda') then '/' || v_page else '/' end;
  insert into app.client_errors as e (signature, message, page)
  values (extensions.digest(v_page || ' ' || v_message, 'sha256'), v_message, v_page)
  on conflict (slot, signature) do update set hits = e.hits + 1, last_seen = now();
end;
$$;

-- ── #25 #26 #27 #28 #37 Revisión automática ─────────────────────────────────────────────────
-- #26 Sin llave de Stripe ya no se le pregunta nada: una falla vieja no debe avisar cada día.
CREATE OR REPLACE FUNCTION app.payment_problem()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when app.billing_mode() = 'stripe_test' and app.stripe_key() is null then 'key'
    when not coalesce((select bool_or(active) from cron.job where jobname = 'silkka-pagos'), false)
      or coalesce((select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
           where j.jobname = 'silkka-pagos' and d.status = 'succeeded'), '-infinity') < now() - interval '15 minutes' then 'stopped'
    when app.stripe_key() is not null and (select failing_since from app.payment_runs) < now() - interval '15 minutes' then 'stripe'
    when exists (select from public.payment_orders where next_check_at < now() - interval '1 hour') then 'late' end
$function$;

create function app.database_limit_mb() returns integer
language sql stable security definer set search_path = ''
as $$ select coalesce((select (value #>> '{}')::integer from public.platform_settings where key = 'database.limit_mb'), 500) $$;
revoke all on function app.database_limit_mb() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app.system_problems()
 RETURNS TABLE(code text, detail text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select 'payments', case app.payment_problem()
    when 'key' then 'Falta la llave de Stripe: nadie puede pagar.'
    when 'stopped' then 'La revisión automática de pagos está detenida.'
    when 'stripe' then 'Stripe no responde a las revisiones de pagos.'
    else 'Hay pagos sin revisar desde hace más de una hora.' end
  where app.payment_problem() is not null
  union all
  select 'jobs', 'Una tarea automática está apagada, falló o no ha corrido: ' || string_agg(distinct name, ', ' order by name) || '.'
  from (
    select replace(j.jobname, 'silkka-', '') as name from cron.job j
    left join lateral (select d.status from cron.job_run_details d where d.jobid = j.jobid and d.status in ('succeeded', 'failed')
      order by d.start_time desc limit 1) r on true
    where j.jobname like 'silkka-%' and j.jobname <> 'silkka-pagos' and (not j.active or r.status = 'failed')
    union all
    -- #25 La limpieza corre una vez al día: que falte o lleve más de un día sin terminar también es una falla.
    select 'limpieza' where not exists (select from cron.job where jobname = 'silkka-limpieza')
      or (exists (select from cron.job_run_details d join cron.job j on j.jobid = d.jobid
            where j.jobname = 'silkka-vigilancia' and d.start_time < now() - interval '26 hours')
        and not exists (select from cron.job_run_details d join cron.job j on j.jobid = d.jobid
            where j.jobname = 'silkka-limpieza' and d.status = 'succeeded' and d.start_time > now() - interval '26 hours'))
  ) f
  having count(*) > 0
  union all
  select 'emails', 'En las últimas 24 horas no salieron ' || n || ' correos de Silkka.'
  from (select (select count(*) from public.contact_replies where delivery = 'failed' and created_at > now() - interval '1 day')
             + (select count(*) from public.org_notices where email_status in ('failed', 'partial') and created_at > now() - interval '1 day') as n) f
  where n >= 2
  union all
  -- #37 Si alguien borra el ajuste se vigila contra el límite del plan gratuito.
  select 'space', 'La base de datos usa ' || app.database_mb() || ' de ' || app.database_limit_mb() || ' MB.'
  where app.database_mb() >= app.database_limit_mb() * 0.8
  union all
  (select 'screens', 'La sección ' || page || ' falló ' || sum(hits) || ' veces en las últimas dos horas.'
  from app.client_errors
  where slot >= date_trunc('hour', now()) - interval '1 hour'
  group by page having sum(hits) >= 10 order by sum(hits) desc, page limit 1)
$function$;

-- #28 Si falla otra tarea el mismo día se avisa de nuevo: antes esperaba 24 horas por compartir el aviso.
CREATE OR REPLACE PROCEDURE app.check_system()
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $procedure$
declare
  v_due text[];
  v_text text;
  v_to text;
  v_result jsonb;
  v_sent boolean := false;
begin
  insert into app.system_alerts as a (code, detail) select p.code, p.detail from app.system_problems() p
  on conflict (code) do update set detail = excluded.detail, resolved_at = null,
    since = case when a.resolved_at is null then a.since else now() end,
    notified_at = case when a.code = 'jobs' and a.detail <> excluded.detail then null else a.notified_at end;
  update app.system_alerts set resolved_at = now()
  where resolved_at is null and code not in (select p.code from app.system_problems() p);
  delete from app.client_errors where day < current_date - 30;
  update app.system_state set checked_at = now();

  select array_agg(code), string_agg('- ' || detail, E'\n' order by code) into v_due, v_text from app.system_alerts
  where resolved_at is null and since <= now() - interval '10 minutes'
    and (notified_at is null or notified_at < now() - interval '24 hours');
  if v_due is null or not app.email_configured() then return; end if;
  for v_to in
    select lower(u.email) from public.platform_admins p join auth.users u on u.id = p.user_id
    where u.email_confirmed_at is not null and u.email not like '%.test' order by 1 limit 5
  loop
    continue when not app.email_reserve('alert', v_to);
    v_result := app.send_email('Silkka Sports <avisos@silkkasports.com.mx>', v_to, 'Silkka necesita atención',
      'Hola:' || E'\n\n' || 'La revisión automática encontró esto:' || E'\n\n' || v_text || E'\n\n'
        || 'Míralo en ' || app.site_url() || '/admin' || E'\n\n' || 'Si sigue igual, te avisamos otra vez mañana.' || E'\n\n' || 'Silkka Sports');
    v_sent := v_sent or coalesce((v_result ->> 'ok')::boolean, false);
  end loop;
  if v_sent then update app.system_alerts set notified_at = now() where code = any (v_due); end if;
end;
$procedure$;

-- #27 El panel dice si los avisos por correo pueden salir.
CREATE OR REPLACE FUNCTION public.admin_system_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'checked_at', (select checked_at from app.system_state),
    'running', coalesce((select checked_at > now() - interval '30 minutes' from app.system_state), false),
    'problems', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'detail', detail, 'since', since) order by since)
      from app.system_alerts where resolved_at is null), '[]'),
    'errors', coalesce((select jsonb_agg(to_jsonb(e)) from (
      select page, message, sum(hits)::integer as hits, max(last_seen) as last_seen from app.client_errors
      where day > current_date - 7 group by page, message order by max(last_seen) desc limit 20) e), '[]'),
    'database_mb', app.database_mb(),
    'limit_mb', app.database_limit_mb(), 'emails_ready', app.email_configured());
end;
$function$;
