-- SEC-6400 · Arreglos de la revisión cruzada de GPT (docs/pedidos/REVISION-6400.md): pagos. Sigue en modo de prueba.
--
-- #1  La lista de reembolsos de Stripe se valida completa: fin explícito, sin repetidos, estados conocidos y
--     sin pasar de lo cobrado. Con cualquier duda no se entrega ni se retira nada.
-- #2  Anular una pendiente exige que Stripe confirme que su sesión quedó cerrada sin cobro.
-- #3  Lo devuelto por otro medio cuenta: se sabe cuánto falta y si se devolvió de más.
-- #4  Retirar la licencia inicial y abrir otro pago de la misma organización se esperan entre sí.
-- #5  Terminar gratis el alta primero cierra el pago que siguiera abierto para lo mismo.
-- #6  Una compra que no se pudo comprobar tras todos los intentos queda en «Requieren atención».
-- #7  El monitor solo dice que Stripe contesta cuando de verdad contestó.
-- #8  Un cobro tardío sin referencia la puede completar después.
-- #9  Cerrar un pago anterior también respeta la espera cuando Stripe acaba de fallar.
-- #18 `needs_decision` nunca vale NULL. #19 Los cobros sin orden no se ocultan por antigüedad.

-- ── #3 #18 Cuánto falta por devolver ────────────────────────────────────────────────────────
-- Solo de una compra retirada. Positivo: se debe. Negativo: se devolvió de más. Al registrar una devolución
-- por otro medio, `settled_cents` guarda lo que Stripe ya había devuelto: el resto se pagó por fuera.
create function app.refund_due(v public.payment_orders) returns bigint
language sql immutable set search_path = ''
as $$
  select case when v.status = 'applied' and v.delivery_decision is not distinct from 'removed'
    then coalesce(case when v.settled_at is not null then v.settled_cents end, v.paid_cents, v.amount_cents) - coalesce(v.refunded_cents, 0) end
$$;
revoke all on function app.refund_due(public.payment_orders) from public, anon, authenticated, service_role;

create or replace function app.refund_owed(v public.payment_orders) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(app.refund_due(v) > 0, false) $$;

create or replace function app.needs_decision(v public.payment_orders) returns boolean
language sql immutable set search_path = ''
as $$
  select app.refund_owed(v) or coalesce(v.status = 'applied' and v.delivery_decision is distinct from 'removed'
    and coalesce(v.refunded_cents, 0) > coalesce(v.decided_cents, 0), false)
$$;

-- ── #8 Cobro tardío ──────────────────────────────────────────────────────────────────────
create or replace function app.order_from_session(p_order uuid, s jsonb, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  v_ours boolean;
  v_intent text := substring(s ->> 'payment_intent' from '^pi_[A-Za-z0-9_]{1,97}$');
  v_cents bigint := case when s ->> 'amount_total' ~ '^[0-9]{1,15}$' then (s ->> 'amount_total')::bigint end;
begin
  select * into v from public.payment_orders where id = p_order;
  if v.status in ('paid', 'applied') then return v.status; end if;

  -- Una orden en `error` no conoce su sesión: solo se acepta para dejar evidencia, nunca para entregar.
  v_ours := coalesce(s ->> 'id', '') ~ '^cs_test_[A-Za-z0-9]+$'
    and (s ->> 'id' = v.stripe_session_id or (v.status = 'error' and v.stripe_session_id is null))
    and s ->> 'client_reference_id' = v.id::text and s ->> 'mode' = 'payment' and s -> 'livemode' = 'false'::jsonb;

  if v.status <> 'pending' then
    -- #8 El cobro ya se conocía, pero sin su referencia: se completa sin repetir la bitácora.
    if v_ours and v.paid_cents is not null and v.stripe_payment_intent is null and v_intent is not null
       and s ->> 'status' = 'complete' and s ->> 'payment_status' = 'paid' then
      update public.payment_orders set stripe_payment_intent = v_intent, paid_cents = coalesce(v_cents, paid_cents),
        checks = 0, next_check_at = now(),
        last_error = 'Stripe cobró esta orden cuando ya estaba cerrada. No se entregó: hay que reembolsar.'
          || case when lower(s ->> 'currency') is distinct from 'mxn' or v_cents is distinct from v.amount_cents
             then ' El importe o la moneda no son los esperados: revísalo en su panel.' else '' end
      where id = v.id;
      return 'late_payment';
    end if;
    if v_ours and v.paid_cents is null and s ->> 'status' = 'complete' and s ->> 'payment_status' = 'paid' then
      update public.payment_orders set paid_at = now(), paid_via = p_via, paid_cents = coalesce(v_cents, amount_cents),
        stripe_session_id = s ->> 'id', stripe_payment_intent = v_intent, refund_status = 'pending',
        last_error = 'Stripe cobró esta orden cuando ya estaba cerrada. No se entregó: hay que reembolsar.'
          || case when v_cents is distinct from v.amount_cents or lower(s ->> 'currency') is distinct from 'mxn' or v_intent is null
             then ' El importe, la moneda o la referencia no son los esperados: revísalo en su panel.' else '' end
      where id = v.id;
      perform app.payment_audit(v, 'payment.late', p_via, jsonb_build_object('previous', v.status));
      return 'late_payment';
    end if;
    return v.status;
  end if;

  if v_ours is not true then
    update public.payment_orders set last_error = 'Stripe respondió con otra sesión.' where id = v.id;
    return 'pending';
  end if;
  if s ->> 'status' = 'expired' then
    update public.payment_orders set status = 'expired', last_error = null where id = v.id;
    return 'expired';
  end if;
  if s ->> 'status' is distinct from 'complete' or s ->> 'payment_status' is distinct from 'paid' then
    update public.payment_orders set last_error = null where id = v.id and last_error = 'No se pudo consultar a Stripe.';
    return 'pending';
  end if;
  if v_cents is distinct from v.amount_cents or lower(s ->> 'currency') is distinct from 'mxn' then
    update public.payment_orders set last_error = 'Stripe reportó un importe o moneda distintos: revisar.',
      paid_cents = coalesce(v_cents, 0), stripe_payment_intent = v_intent
    where id = v.id;
    return 'pending';
  end if;
  -- Sin referencia no se podría saber si ya se reembolsó: no se entrega.
  if v_intent is null then
    update public.payment_orders set last_error = 'Stripe confirmó el pago sin su referencia: revisar.' where id = v.id;
    return 'pending';
  end if;
  update public.payment_orders set status = 'paid', paid_at = now(), last_error = null, paid_via = p_via, paid_cents = v_cents,
    stripe_payment_intent = v_intent
  where id = v.id;
  perform app.payment_audit(v, 'payment.paid', p_via);
  return 'paid';
end;
$$;

-- ── #1 Reembolsos ───────────────────────────────────────────────────────────────────────
create or replace function app.sync_refund(p_order uuid, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  b jsonb;
  v_sum bigint;
  v_open integer;
  v_state text;
  v_after text := '';
  v_items jsonb := '[]';
  v_live integer;
  c_failed constant text := 'Stripe reportó que un reembolso no se completó. Revísalo en su panel.';
begin
  select * into v from public.payment_orders where id = p_order;
  if coalesce(v.stripe_payment_intent, '') !~ '^pi_[A-Za-z0-9_]+$' then
    -- #12 Una pagada sin referencia no se puede comprobar, así que tampoco se entrega.
    if v.status = 'paid' then raise exception 'Falta la referencia del pago en Stripe.' using errcode = 'P0001', hint = 'stripe_error'; end if;
    return v.refund_status;
  end if;
  -- #6 Todas las páginas o nada: con una lista incompleta no se decide.
  for i in 1..6 loop
    b := app.stripe_request('GET', '/v1/refunds?limit=100&payment_intent=' || v.stripe_payment_intent || v_after);
    -- #1 Sin un fin explícito no se sabe si la lista está completa.
    if jsonb_typeof(b -> 'data') is distinct from 'array' or jsonb_typeof(b -> 'has_more') is distinct from 'boolean' then
      raise exception 'Stripe respondió algo inesperado.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
    v_items := v_items || (b -> 'data');
    exit when b -> 'has_more' = 'false'::jsonb;
    v_after := '&starting_after=' || substring(b -> 'data' -> -1 ->> 'id' from '^[A-Za-z0-9_]{1,200}$');
    if v_after is null or i = 6 then
      raise exception 'Stripe no entregó la lista completa de reembolsos.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
  end loop;
  -- #1 Cada reembolso una sola vez, de este pago, con estado conocido e importe entero.
  if exists (select from jsonb_array_elements(v_items) r
      where coalesce(r ->> 'id', '') !~ '^[A-Za-z0-9_]{1,200}$' or r ->> 'payment_intent' is distinct from v.stripe_payment_intent
        or coalesce(r ->> 'amount', '') !~ '^[1-9][0-9]{0,14}$'
        or coalesce(r ->> 'status', '') not in ('succeeded', 'pending', 'requires_action', 'failed', 'canceled'))
     or (select count(distinct r ->> 'id') <> count(*) from jsonb_array_elements(v_items) r) then
    raise exception 'Stripe entregó una lista de reembolsos que no se puede comprobar.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  select coalesce(sum((r ->> 'amount')::bigint) filter (where r ->> 'status' = 'succeeded'), 0)::bigint,
    count(*) filter (where r ->> 'status' in ('succeeded', 'pending', 'requires_action')),
    count(*) filter (where r ->> 'status' in ('pending', 'requires_action'))
  into v_sum, v_open, v_live
  from jsonb_array_elements(v_items) r;
  if v_sum > coalesce(v.paid_cents, v.amount_cents) then
    raise exception 'Stripe reportó más dinero devuelto que cobrado: revísalo en su panel.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  if v_open = 0 and v.refund_status is null then
    update public.payment_orders set last_error = null where id = v.id and last_error in ('No se pudo consultar a Stripe.', 'Stripe no reconoce este pago.');
    return null;
  end if;

  v_state := case
    when v_sum > 0 and v_sum >= coalesce(v.paid_cents, v.amount_cents) then 'done'
    when v_open > 0 or v.status <> 'applied' then 'pending' end;
  update public.payment_orders set refund_status = v_state, refunded_cents = v_sum, refund_open = v_live,
    refunded_at = case when v_state = 'done' then coalesce(refunded_at, now()) end,
    -- Un reembolso puede fallar días después de darse por hecho: el dinero vuelve a la cuenta de Stripe.
    last_error = case when v_sum < coalesce(v.refunded_cents, 0) then c_failed
      when v_state is distinct from 'done' and last_error = c_failed then c_failed end,
    voided_at = case when status = 'paid' then now() else voided_at end,
    void_reason = case when status = 'paid' then 'Se reembolsó en Stripe antes de aplicarse.' else void_reason end,
    status = case when status = 'paid' then 'void' else status end
  where id = v.id;
  if v.status = 'paid' then perform app.payment_audit(v, 'payment.void', p_via, '{"previous": "paid"}'); end if;
  if v_sum is distinct from coalesce(v.refunded_cents, 0) then
    perform app.payment_audit(v, case when v_sum < v.refunded_cents then 'payment.refund_failed' when v_state = 'done' then 'payment.refunded'
      else 'payment.refund_partial' end, p_via, jsonb_build_object('refunded_cents', v_sum));
  end if;
  return v_state;
end;
$$;

-- ── #5 Alta gratis con un pago abierto ───────────────────────────────────────────────────
create or replace function public.finish_signup(p_org uuid, p_quantity integer, p_total_cents bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d app.organizer_signup%rowtype; plan public.plans%rowtype; extra integer; unit bigint; pct integer;
  v_paid_with text := 'simulated';
begin
  if not app.has_org_role(p_org,array['owner']::public.org_role[]) or exists(select from app.pending_legal(true))
    or not app.email_confirmed() or not app.billing_open() then
    raise exception 'Compra no disponible por ahora.' using errcode='42501';
  end if;
  select p.* into plan from public.subscriptions s join public.plans p on p.id=s.plan_id
    join public.organizations o on o.id=s.organization_id where s.organization_id=p_org and o.status='active'
    and s.provider='simulated' and s.status='active' and p.id='silkka_pro' and p.is_active for update of s for share of p,o;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  select * into d from app.organizer_signup where organization_id=p_org and creator=auth.uid() and step=5 for update;
  -- #5 Un pago abierto para esta misma alta se podría cobrar después de terminarla.
  if coalesce(current_setting('silkka.checkout',true),'')='' and exists(select from public.payment_orders
      where organization_id=p_org and kind='finish_signup' and status in ('pending','paid')) then
    raise exception 'Tienes un pago de esta compra sin terminar. Vuelve a intentar en un momento.' using errcode='P0001', hint='checkout_open';
  end if;
  extra:=p_quantity-1;
  pct:=app.volume_discount(plan.id,p_quantity);
  unit:=plan.category_price_cents::bigint*(100-pct)/100;
  if d.organization_id is null or d.quantity is distinct from p_quantity or p_quantity not between 1 and plan.max_categories_per_order
    or p_total_cents is distinct from unit*extra then
    raise exception 'Revisa el cuestionario, la cantidad y el precio vigente.' using errcode='22023';
  end if;
  if unit*extra > 0 then
    v_paid_with := app.charge('finish_signup', p_org, unit*extra);
  end if;
  for i in 1..extra loop perform app.issue_license(p_org,auth.uid(),unit::integer); end loop;
  if exists(select from public.leagues where organization_id=p_org and id=d.league_id) then
    update public.leagues set name=d.league_name,modality=d.modality,gender=d.gender,city=d.city,country=d.country,
      play_days=d.play_days,grounds=d.grounds,social_links=d.social_links where organization_id=p_org and id=d.league_id;
  else
    insert into public.leagues(id,organization_id,name,slug,is_public,modality,gender,city,country,play_days,grounds,social_links)
      values(d.league_id,p_org,d.league_name,app.league_slug(p_org,d.league_name),false,d.modality,d.gender,
        d.city,d.country,d.play_days,d.grounds,d.social_links);
  end if;
  update app.organizer_signup set step=6,updated_at=now() where organization_id=p_org;
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(p_org,auth.uid(),'categories.'||v_paid_with,'organizations',p_org::text,
      jsonb_build_object('quantity',p_quantity,'extra',extra,'discount_pct',pct,'total_cents',p_total_cents));
  return d.league_id;
end;
$$;

-- ── #4 #5 #9 Compras ─────────────────────────────────────────────────────────────────────
create or replace function public.create_checkout(p_kind text, p_params jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  p jsonb;
  v_amount bigint;
  v_free boolean := false;
  v_msg text;
  v_order uuid := gen_random_uuid();
  v_target text;
  v_prev public.payment_orders;
  v_state text;
  v_label text;
  v_site text := app.site_url();
  v_session jsonb;
begin
  if u is null then raise exception 'Inicia sesión para comprar.' using errcode = '42501'; end if;
  if app.billing_mode() <> 'stripe_test' then
    raise exception 'Los pagos con tarjeta no están activos.' using errcode = '42501', hint = 'billing_not_stripe';
  end if;
  if app.stripe_key() is null then
    raise exception 'Los pagos con tarjeta no están disponibles por ahora.' using errcode = 'P0001', hint = 'stripe_not_ready';
  end if;
  if p_kind is null or p_kind not in ('start_license', 'finish_signup', 'license_category', 'credentials', 'extra_competition')
     or jsonb_typeof(p_params) is distinct from 'object' or length(p_params::text) > 2000 then
    raise exception 'Compra no válida.' using errcode = '22023';
  end if;
  p := app.checkout_params(p_kind, p_params);
  perform pg_advisory_xact_lock(hashtextextended('checkout:' || u::text, 0));
  if (select count(*) from public.payment_orders where user_id = u and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Hiciste muchos intentos de pago. Espera un momento.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  -- #4 Compartido entre compras; retirar la licencia inicial lo toma completo y espera a que terminen.
  if p ->> 'p_org' is not null then
    perform pg_advisory_xact_lock_shared(hashtextextended('checkout-org:' || (p ->> 'p_org'), 0));
  end if;
  -- #5 Primero se aparta el destino y se espera a quien lo esté aplicando: así el ensayo ya ve su resultado.
  v_target := app.checkout_target(p_kind, p, u);
  perform pg_advisory_xact_lock(hashtextextended('checkout-target:' || v_target, 0));
  perform 1 from public.payment_orders where target = v_target and status in ('pending', 'paid') order by id for update;

  -- Ensayo de la compra real: valida permisos y datos, y devuelve el importe. Todo se deshace.
  begin
    perform set_config('silkka.checkout', 'dry', true);
    perform app.run_purchase(p_kind, p);
    raise exception 'sin cobro' using errcode = 'SKFRE';
  exception
    when sqlstate 'SKDRY' then
      get stacked diagnostics v_msg = message_text;
      v_amount := v_msg::bigint;
    when sqlstate 'SKFRE' then
      v_free := true;
  end;
  perform set_config('silkka.checkout', '', true);
  if not v_free and coalesce(v_amount, 0) < 1000 then
    raise exception 'Importe no válido para pagar con tarjeta.' using errcode = '22023';
  end if;

  -- #3 #5 Antes de abrir otro pago, o de hacerlo gratis, se resuelve el que ya exista para el mismo destino.
  for v_prev in select * from public.payment_orders where target = v_target and status in ('pending', 'paid')
    order by (status = 'paid') desc, created_at desc for update
  loop
    v_state := v_prev.status;
    if v_state = 'pending' then
      if v_prev.user_id = u and v_prev.params = p and v_prev.amount_cents = v_amount and v_prev.checkout_url is not null
         and v_prev.expires_at > now() + interval '2 minutes' then
        return jsonb_build_object('status', 'checkout', 'order', v_prev.id, 'url', v_prev.checkout_url);
      end if;
      if v_prev.user_id is distinct from u and v_prev.expires_at > now() then
        return jsonb_build_object('status', 'unavailable',
          'error', 'Otra persona de tu organización está pagando esta compra. Intenta de nuevo en unos minutos.');
      end if;
      -- #9 Si Stripe acaba de fallar para esta orden, no se le insiste de inmediato.
      if v_prev.checked_at > now() - interval '3 seconds' and v_prev.last_error is not null then
        return jsonb_build_object('status', 'unavailable', 'error', 'Se acaba de revisar un pago anterior de esta compra. Espera unos segundos.');
      end if;
      begin
        v_state := app.close_checkout(v_prev.id, 'system');
      exception when sqlstate 'P0001' then
        get stacked diagnostics v_msg = message_text;
        update public.payment_orders set checked_at = now(), last_error = coalesce(last_error, 'No se pudo consultar a Stripe.') where id = v_prev.id;
        return jsonb_build_object('status', 'unavailable', 'error', left(v_msg, 300));
      end;
    end if;
    if v_state = 'paid' and v_prev.user_id = u then
      return jsonb_build_object('status', 'paid', 'order', v_prev.id);
    elsif v_state = 'paid' and v_prev.user_id is null then
      return jsonb_build_object('status', 'unavailable',
        'error', 'Esta compra ya se pagó desde una cuenta que se eliminó. No vuelvas a pagar: escríbenos para resolverlo.');
    elsif v_state = 'paid' then
      return jsonb_build_object('status', 'unavailable',
        'error', 'Otra persona de tu organización ya pagó esta compra. Falta que entre a Silkka y la aplique.');
    elsif v_state = 'pending' then
      return jsonb_build_object('status', 'unavailable',
        'error', 'Stripe sigue revisando un pago anterior de esta compra. No vuelvas a pagar: escríbenos si tarda.');
    end if;
  end loop;
  if v_free then return jsonb_build_object('status', 'free'); end if;

  v_label := case p_kind
    when 'start_license' then 'Silkka Pro · licencia de categoría'
    when 'finish_signup' then 'Silkka Pro · categorías adicionales'
    when 'license_category' then 'Silkka Pro · licencia de categoría'
    when 'credentials' then 'Credenciales de jugador (' || (p ->> 'p_quantity') || ')'
    else 'Torneo extra' end;

  insert into public.payment_orders (id, organization_id, user_id, kind, params, amount_cents, target, expires_at)
  values (v_order, nullif(p ->> 'p_org', '')::uuid, u, p_kind, p, v_amount, v_target, now() + interval '31 minutes');

  -- Si Stripe falla, la orden queda en `error` (cuenta para el límite) y se avisa sin abortar.
  begin
    v_session := app.stripe_request('POST', '/v1/checkout/sessions', extensions.urlencode(jsonb_build_object(
      'mode', 'payment',
      -- #13 Solo tarjeta: se confirma al momento.
      'payment_method_types[0]', 'card',
      'line_items[0][price_data][currency]', 'mxn',
      'line_items[0][price_data][unit_amount]', v_amount::text,
      'line_items[0][price_data][product_data][name]', v_label,
      'line_items[0][quantity]', '1',
      'success_url', v_site || '/pago/listo?orden=' || v_order,
      'cancel_url', v_site || '/pago/cancelado?orden=' || v_order,
      'client_reference_id', v_order::text,
      'metadata[order_id]', v_order::text,
      'expires_at', (extract(epoch from now() + interval '31 minutes'))::bigint::text,
      'locale', 'es-419')), v_order::text);
    -- #12 El ID exacto, como segmento de la ruta de Checkout, y entorno de prueba explícito.
    if coalesce(v_session ->> 'id', '') !~ '^cs_test_[A-Za-z0-9]+$'
       or (v_session -> 'livemode') is distinct from 'false'::jsonb
       or coalesce(v_session ->> 'url', '') !~ ('^https://checkout\.stripe\.com/([a-z]+/)+' || (v_session ->> 'id') || '([?#]|$)') then
      raise exception 'Stripe respondió algo inesperado. No se hizo ningún cargo.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_msg = message_text;
    update public.payment_orders set status = 'error', last_error = left(v_msg, 300) where id = v_order;
    return jsonb_build_object('status', 'unavailable', 'error', left(v_msg, 300));
  end;
  update public.payment_orders set stripe_session_id = v_session ->> 'id', checkout_url = v_session ->> 'url',
    expires_at = case when v_session ->> 'expires_at' ~ '^[0-9]{9,11}$' then to_timestamp((v_session ->> 'expires_at')::bigint) else expires_at end
  where id = v_order;
  return jsonb_build_object('status', 'checkout', 'order', v_order, 'url', v_session ->> 'url');
end;
$$;

-- ── #2 Anular ───────────────────────────────────────────────────────────────────────────────
-- Devuelve 'void', 'paid' si el pago entró mientras tanto, o 'review' si Stripe no aclaró si se cobró.
create or replace function public.admin_void_payment_order(p_order uuid, p_reason text, p_expected text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_reason text := btrim(p_reason); v_previous text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  if app.step_up_required() and app.step_up_verified_until() is null then
    raise exception 'Confirma el cambio con el código que te enviamos por correo.' using errcode = '42501', hint = 'verificacion_requerida';
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 300 or v_reason ~ '[[:cntrl:]]' then
    raise exception 'Escribe el motivo (3 a 300 caracteres).' using errcode = '22023';
  end if;
  select * into v from public.payment_orders where id = p_order for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;
  if v.status not in ('pending', 'paid') then
    raise exception 'Solo se anulan órdenes pendientes o pagadas sin aplicar.' using errcode = '22023';
  end if;
  if p_expected is distinct from v.status then
    raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de anular.' using errcode = 'P0001', hint = 'order_changed';
  end if;
  v_previous := v.status;
  if v.status = 'pending' then
    -- #2 `pending` significa que Stripe no lo aclaró: se conserva el motivo y no se anula. A los 7 días un
    -- pago sin cobrar ya no se puede completar.
    case app.close_checkout(v.id, 'admin')
      when 'paid' then return 'paid';
      when 'expired' then null;
      else
        select * into v from public.payment_orders where id = p_order;
        if v.last_error is not null or v.paid_cents is not null then return 'review'; end if;
    end case;
  end if;
  update public.payment_orders set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason, last_error = null,
    refund_status = case when paid_cents is not null then 'pending' end
  where id = v.id returning * into v;
  perform app.payment_audit(v, 'payment.void', 'admin', jsonb_build_object('previous', v_previous));
  return 'void';
end;
$$;

-- ── #3 #4 Retirar y registrar una devolución ─────────────────────────────────────────────
create or replace function public.admin_resolve_refund(p_order uuid, p_action text, p_note text, p_refunded bigint) returns text
language plpgsql volatile security definer set search_path = ''
as $$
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
  if (v.delivery_decision is not distinct from 'removed') <> (p_action = 'settle') then
    raise exception 'La orden cambió mientras la revisabas. Mírala otra vez antes de decidir.' using errcode = 'P0001', hint = 'order_changed';
  end if;

  if p_action = 'settle' and v.refund_open > 0 then
    raise exception 'Stripe todavía tiene un reembolso en proceso. Espera a que termine para no devolver dos veces.' using errcode = 'P0001', hint = 'refund_open';
  end if;
  -- #3 El reembolso falló y se devolvió el dinero por otro medio. La decisión original se conserva.
  if p_action = 'settle' then
    update public.payment_orders set settled_at = now(), settled_by = auth.uid(), settled_note = v_note, settled_cents = coalesce(refunded_cents, 0)
    where id = v.id;
    perform app.payment_audit(v, 'payment.debt_settled', 'admin', jsonb_build_object('refunded_cents', v.refunded_cents, 'outside_cents', app.refund_due(v)));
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
$$;

-- ── #6 #7 Revisión automática ────────────────────────────────────────────────────────────
create or replace function app.reconcile_order(p_order uuid) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_hint text; v_done text := 'ok';
begin
  select * into v from public.payment_orders where id = p_order and next_check_at <= now() for update skip locked;
  if not found then return 'skipped'; end if;
  v.checks := v.checks + 1;
  update public.payment_orders set checked_at = now(), checks = v.checks, next_check_at = app.payment_next_check(v) where id = v.id;
  begin
    if v.status = 'pending' then
      if v.stripe_session_id is null then
        update public.payment_orders set status = 'expired' where id = v.id;
        v_done := 'local';
      else
        perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'system');
      end if;
    elsif v.stripe_payment_intent is not null then
      perform app.sync_refund(v.id, 'system');
    elsif v.paid_cents is not null and v.stripe_session_id is not null then
      -- #8 Se cobró tarde y falta su referencia.
      perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'system');
    else
      v_done := 'local';
    end if;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    if v_hint = 'stripe_not_found' then
      -- La cuenta de Stripe ya no la conoce y su plazo pasó: nadie puede pagarla.
      update public.payment_orders set status = 'expired', last_error = null where id = v.id and status = 'pending' and expires_at < now();
      -- #6 Un pago que Stripe no reconoce tampoco se pudo comprobar.
      update public.payment_orders set last_error = coalesce(last_error, 'Stripe no reconoce este pago.') where id = v.id and status <> 'expired';
      return 'not_found';
    end if;
    -- Falla general (sin conexión, llave rechazada, Stripe saturado): no gasta un intento.
    if v_hint in ('stripe_unavailable', 'stripe_not_ready') then
      update public.payment_orders set checks = v.checks - 1, next_check_at = now() + interval '10 minutes' where id = v.id;
      return 'stop';
    end if;
    -- Falla de esta orden: gasta el intento, queda a la vista y se sigue con las demás.
    update public.payment_orders set last_error = coalesce(last_error, 'No se pudo consultar a Stripe.') where id = v.id;
    -- #7 Solo una respuesta de Stripe demuestra que hay comunicación.
    return case when v_hint = 'stripe_error' then 'failed' else 'local' end;
  end;
  return v_done;
end;
$$;

create or replace procedure app.reconcile_payments(p_limit integer default 10)
language plpgsql
as $$
declare v_id uuid; v_result text; v_heard boolean := false;
begin
  if app.stripe_key() is null then return; end if;
  for i in 1..p_limit loop
    v_id := null;
    select id into v_id from public.payment_orders where next_check_at <= pg_catalog.now()
      order by next_check_at limit 1 for update skip locked;
    exit when v_id is null;
    v_result := app.reconcile_order(v_id);
    commit;
    v_heard := v_heard or v_result in ('ok', 'failed', 'not_found');
    exit when v_result = 'stop';
  end loop;
  -- Sin nada que revisar no se sabe si Stripe contesta: se conserva lo último que se supo.
  if v_result = 'stop' then
    update app.payment_runs set failing_since = coalesce(failing_since, pg_catalog.now());
  elsif v_heard then
    update app.payment_runs set failing_since = null, last_ok = pg_catalog.now();
  end if;
end;
$$;

-- ── #3 #6 Superadmin ─────────────────────────────────────────────────────────────────────
drop function public.admin_payment_orders(text, integer, timestamptz, uuid);
create function public.admin_payment_orders(p_status text default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, paid_cents bigint, refund_status text, refunded_cents bigint,
               refunded_at timestamptz, payment_ref text, overdue boolean, can_check boolean,
               buyer_deleted boolean, needs_decision boolean, remove_block text, delivery_decision text, decision_note text, decided_at timestamptz,
               refund_open integer, settled_at timestamptz, settled_note text, refund_due bigint, unverified boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return query
    select o.id, o.kind, o.status, o.amount_cents, o.organization_id, org.name::text, u.email::text,
      o.created_at, o.paid_at, o.applied_at, o.voided_at, o.paid_via,
      case when o.last_error ~ '^[0-9A-Z]{5}: ' then app.payment_error(left(o.last_error, 5), substr(o.last_error, 8)) else o.last_error end,
      o.void_reason, o.paid_cents, o.refund_status, o.refunded_cents, o.refunded_at,
      -- La referencia sirve para encontrar el pago en Stripe, también para reembolsar uno ya aplicado.
      o.stripe_payment_intent,
      x.overdue,
      case when o.status = 'pending' or o.stripe_payment_intent is null then o.stripe_session_id is not null and o.status not in ('paid', 'applied') else true end,
      o.user_id is null, x.decide,
      case when x.decide then app.delivery_block(o) end,
      o.delivery_decision, o.decision_note, o.decided_at,
      o.refund_open, o.settled_at, o.settled_note, app.refund_due(o), x.unverified
    from public.payment_orders o
    cross join lateral (select o.status = 'pending' and coalesce(o.expires_at < now() - interval '10 minutes', true) as overdue,
      app.needs_decision(o) as decide,
      -- #6 Se acabaron los intentos y Stripe nunca lo aclaró.
      o.status in ('applied', 'void', 'expired', 'error') and o.paid_cents is not null and o.next_check_at is null and o.last_error is not null
        and o.refund_status is distinct from 'done' as unverified) x
    left join public.organizations org on org.id = o.organization_id
    left join auth.users u on u.id = o.user_id
    where (p_status is null or o.status = p_status
       or (p_status = 'attention' and (o.status = 'paid' or (o.refund_status = 'pending' and o.status <> 'applied') or x.decide or x.unverified or app.refund_due(o) < 0
           -- #4 Un reembolso que sigue en proceso después de todas las revisiones.
           or (o.refund_open > 0 and o.next_check_at is null)
           or (o.status = 'pending' and (o.last_error is not null or x.overdue)))))
      and (p_before is null or (o.created_at, o.id) < (p_before, coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by o.created_at desc, o.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke all on function public.admin_payment_orders(text, integer, timestamptz, uuid) from public, anon, service_role;
grant execute on function public.admin_payment_orders(text, integer, timestamptz, uuid) to authenticated;

create or replace function public.admin_unmatched_payments() returns table (event_id text, session_id text, order_id uuid, received_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return query select e.id, e.session_id, e.order_id, e.received_at from app.stripe_events e
    where e.result = 'unknown_paid' order by e.received_at desc, e.id limit 200;
end;
$$;
