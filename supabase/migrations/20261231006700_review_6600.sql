-- SEC-6700 · Arreglos de la segunda revisión de GPT (docs/pedidos/REVISION-6600.md). Sigue en modo de prueba.
--
-- #1 #2 Una pendiente se anula con un cierre claro, o con un cobro ya observado (queda por reembolsar).
--       Ningún vencimiento borra la evidencia de un cobro.
-- #3    Terminar el alta espera a la compra que se esté abriendo para esa misma alta.
-- #4    Aplicar el pago del alta entrega las categorías que se pagaron.
-- #5    Se guarda cuánto se devolvió por fuera, no se supone que fue todo.
-- #6    Una compra reembolsada que ya no se puede comprobar también sale en atención.
-- #8 #11 Un evento se valida contra el partido de su organización y no se pasa a otro partido.
-- #9 #10 #13 Fichas arbitrales archivadas, atletas sin fichas y baja del árbitro de un partido en juego.
-- #14   La lista de reembolsos tampoco puede sumar más de lo cobrado con los que siguen en proceso.
-- #15   La espera cubre todos los cierres sin resolver.

-- ── #5 Dinero devuelto por fuera de Stripe ──────────────────────────────────────────────────
alter table public.payment_orders add column outside_cents bigint not null default 0 check (outside_cents >= 0);
update public.payment_orders set outside_cents = greatest(coalesce(paid_cents, amount_cents) - coalesce(settled_cents, 0), 0)
where settled_at is not null;

create or replace function app.refund_due(v public.payment_orders) returns bigint
language sql immutable set search_path = ''
as $$
  select case when v.status = 'applied' and v.delivery_decision is not distinct from 'removed'
    then coalesce(v.paid_cents, v.amount_cents) - coalesce(v.refunded_cents, 0) - v.outside_cents end
$$;

-- ── #1 #2 Evidencia del cobro y cierre ──────────────────────────────────────────────────────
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
  if s ->> 'status' = 'expired' and s ->> 'payment_status' is distinct from 'paid' and v.paid_cents is null then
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
    update public.payment_orders set last_error = 'Stripe confirmó el pago sin su referencia: revisar.', paid_cents = v_cents where id = v.id;
    return 'pending';
  end if;
  update public.payment_orders set status = 'paid', paid_at = now(), last_error = null, paid_via = p_via, paid_cents = v_cents,
    stripe_payment_intent = v_intent
  where id = v.id;
  perform app.payment_audit(v, 'payment.paid', p_via);
  return 'paid';
end;
$$;

create or replace function app.close_checkout(p_order uuid, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; s jsonb; v_hint text; v_state text;
begin
  select * into v from public.payment_orders where id = p_order;
  if v.status <> 'pending' then return v.status; end if;
  if v.stripe_session_id is null then
    update public.payment_orders set status = 'expired' where id = v.id;
    return 'expired';
  end if;
  begin
    s := app.stripe_request('POST', '/v1/checkout/sessions/' || v.stripe_session_id || '/expire', '');
  exception when sqlstate 'P0001' then
    -- Ya terminó (pagada o vencida) o no hubo respuesta: manda lo que diga la consulta.
    begin
      s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
    exception when sqlstate 'P0001' then
      get stacked diagnostics v_hint = pg_exception_hint;
      -- La cuenta de Stripe ya no la conoce y su plazo pasó: nadie puede pagarla.
      if v_hint is distinct from 'stripe_not_found' or v.expires_at is null or v.expires_at > now() or v.paid_cents is not null then raise; end if;
      update public.payment_orders set status = 'expired', last_error = null where id = v.id;
      return 'expired';
    end;
  end;
  if s ->> 'status' = 'open' then
    raise exception 'Stripe no cerró el pago abierto. Intenta de nuevo.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  -- Un pago en proceso todavía puede cobrarse: no se libera la compra. A los 7 días ya se resolvió.
  if s ->> 'id' = v.stripe_session_id and s ->> 'status' = 'complete' and s ->> 'payment_status' = 'unpaid' and v.paid_cents is null then
    if v.created_at > now() - interval '7 days' then
      raise exception 'Stripe sigue procesando un pago de esta compra. No vuelvas a pagar: revisa más tarde.' using errcode = 'P0001', hint = 'stripe_processing';
    end if;
    update public.payment_orders set status = 'expired', last_error = null where id = v.id;
    return 'expired';
  end if;
  v_state := app.order_from_session(v.id, s, p_via);
  -- Ni cerrada, ni cobrada, ni con un motivo: la respuesta no dice qué pasó.
  if v_state = 'pending' and exists (select from public.payment_orders where id = v.id and last_error is null and paid_cents is null) then
    raise exception 'Stripe respondió algo inesperado.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  return v_state;
end;
$$;

-- Devuelve 'void', 'paid' si el pago entró mientras tanto, 'void_charged' si se anuló con un cobro ya observado,
-- o 'review' si no se sabe.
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
  -- Si ya se vio un cobro, se cierra sin entregar y queda por reembolsar: no hace falta que Stripe aclare más.
  if v.status = 'pending' and v.paid_cents is null then
    case app.close_checkout(v.id, 'admin')
      when 'paid' then return 'paid';
      when 'expired' then null;
      else
        select * into v from public.payment_orders where id = p_order;
        if v.paid_cents is null then return 'review'; end if;
    end case;
  end if;
  update public.payment_orders set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason, last_error = null,
    refund_status = case when paid_cents is not null then 'pending' end
  where id = v.id returning * into v;
  perform app.payment_audit(v, 'payment.void', 'admin', jsonb_build_object('previous', v_previous));
  return case when v_previous = 'pending' and v.paid_cents is not null then 'void_charged' else 'void' end;
end;
$$;

-- ── #14 Reembolsos ──────────────────────────────────────────────────────────────────────────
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
        or jsonb_typeof(r -> 'amount') is distinct from 'number' or coalesce(r ->> 'amount', '') !~ '^[1-9][0-9]{0,14}$'
        or coalesce(r ->> 'status', '') not in ('succeeded', 'pending', 'requires_action', 'failed', 'canceled'))
     or (select count(distinct r ->> 'id') <> count(*) from jsonb_array_elements(v_items) r) then
    raise exception 'Stripe entregó una lista de reembolsos que no se puede comprobar.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  select coalesce(sum((r ->> 'amount')::bigint) filter (where r ->> 'status' = 'succeeded'), 0)::bigint,
    count(*) filter (where r ->> 'status' in ('succeeded', 'pending', 'requires_action')),
    count(*) filter (where r ->> 'status' in ('pending', 'requires_action'))
  into v_sum, v_open, v_live
  from jsonb_array_elements(v_items) r;
  -- #14 Contando también los que siguen en proceso.
  if (select sum((r ->> 'amount')::bigint) from jsonb_array_elements(v_items) r
      where r ->> 'status' in ('succeeded', 'pending', 'requires_action')) > coalesce(v.paid_cents, v.amount_cents) then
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

-- ── #3 #4 Terminar el alta ──────────────────────────────────────────────────────────────────
create or replace function public.finish_signup(p_org uuid, p_quantity integer, p_total_cents bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d app.organizer_signup%rowtype; plan public.plans%rowtype; extra integer; unit bigint; pct integer;
  v_paid_with text := 'simulated';
begin
  if not app.has_org_role(p_org,array['owner']::public.org_role[]) or exists(select from app.pending_legal(true))
    or not app.email_confirmed() or not app.billing_open() then
    raise exception 'Compra no disponible por ahora.' using errcode='42501';
  end if;
  -- #3 Antes de tomar filas: espera a la compra de esta alta que todavía no confirma, para poder verla.
  if coalesce(current_setting('silkka.checkout',true),'')='' then
    perform pg_advisory_xact_lock(hashtextextended('checkout-target:'||app.checkout_target('finish_signup',jsonb_build_object('p_org',p_org),auth.uid()),0));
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
  -- #4 Lo pagado manda: si la cantidad cambió en otra pestaña, se entregan las categorías que se cobraron.
  if current_setting('silkka.checkout',true) like 'order:%' and d.organization_id is not null then d.quantity:=p_quantity; end if;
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
  update app.organizer_signup set step=6,quantity=p_quantity,updated_at=now() where organization_id=p_org;
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(p_org,auth.uid(),'categories.'||v_paid_with,'organizations',p_org::text,
      jsonb_build_object('quantity',p_quantity,'extra',extra,'discount_pct',pct,'total_cents',p_total_cents));
  return d.league_id;
end;
$$;

-- ── #15 Espera tras un cierre sin resolver ──────────────────────────────────────────────────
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
        update public.payment_orders set checked_at = clock_timestamp(), last_error = coalesce(last_error, 'No se pudo consultar a Stripe.') where id = v_prev.id;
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
      update public.payment_orders set checked_at = clock_timestamp() where id = v_prev.id;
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

-- ── #5 Registrar una devolución ─────────────────────────────────────────────────────────────
drop function public.admin_resolve_refund(uuid, text, text, bigint);
create function public.admin_resolve_refund(p_order uuid, p_action text, p_note text, p_refunded bigint, p_outside bigint default null) returns text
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
$$;
revoke all on function public.admin_resolve_refund(uuid, text, text, bigint, bigint) from public, anon, service_role;
grant execute on function public.admin_resolve_refund(uuid, text, text, bigint, bigint) to authenticated;

-- ── #2 Revisión automática ──────────────────────────────────────────────────────────────────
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
      update public.payment_orders set status = 'expired', last_error = null where id = v.id and status = 'pending' and expires_at < now() and paid_cents is null;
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

-- ── #5 #6 Superadmin ────────────────────────────────────────────────────────────────────────
drop function public.admin_payment_orders(text, integer, timestamptz, uuid);
create function public.admin_payment_orders(p_status text default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, paid_cents bigint, refund_status text, refunded_cents bigint,
               refunded_at timestamptz, payment_ref text, overdue boolean, can_check boolean,
               buyer_deleted boolean, needs_decision boolean, remove_block text, delivery_decision text, decision_note text, decided_at timestamptz,
               refund_open integer, settled_at timestamptz, settled_note text, refund_due bigint, unverified boolean, outside_cents bigint)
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
      o.refund_open, o.settled_at, o.settled_note, app.refund_due(o), x.unverified, o.outside_cents
    from public.payment_orders o
    cross join lateral (select o.status = 'pending' and coalesce(o.expires_at < now() - interval '10 minutes', true) as overdue,
      app.needs_decision(o) as decide,
      -- #6 Se acabaron los intentos y Stripe nunca lo aclaró.
      o.status in ('applied', 'void', 'expired', 'error') and o.paid_cents is not null and o.next_check_at is null
        and o.last_error in ('No se pudo consultar a Stripe.', 'Stripe no reconoce este pago.') as unverified) x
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

-- ── #9 Ficha arbitral archivada ─────────────────────────────────────────────────────────────
create or replace function app.reject_outsider() returns trigger
language plpgsql stable security definer set search_path = ''
as $$
begin
  if app.is_app_user() and not app.is_platform_admin()
     and not exists (select from public.memberships m where m.organization_id = new.organization_id and m.user_id = auth.uid())
     and not exists (select from public.referees r where r.organization_id = new.organization_id and r.user_id = auth.uid() and r.status = 'active') then
    raise exception 'new row violates row-level security policy for table "%"', tg_table_name using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ── #10 Atleta sin fichas ───────────────────────────────────────────────────────────────────
create or replace function app.guard_player_league() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_league uuid;
  v_team text;
  v_league_name text;
begin
  -- Como en las políticas de 1200, solo el gestor deportivo puede consultar el destino.
  if app.is_app_user() then
    if tg_op = 'UPDATE' and new.organization_id is distinct from old.organization_id then
      return new;
    end if;
    if not app.can(new.organization_id, 'sports.manage') then
      return new;
    end if;
  end if;

  if (tg_op = 'INSERT' or new.athlete_id is distinct from old.athlete_id)
     and current_setting('app.registration_athlete', true) is distinct from new.athlete_id::text
     and not exists (select 1 from public.players p where p.athlete_id = new.athlete_id and p.organization_id = new.organization_id)
     -- Ajeno, sin fichas o inexistente: la misma respuesta. El que crea `players_athlete` nace en esta transacción.
     and (exists (select 1 from public.players p where p.athlete_id = new.athlete_id)
       or not exists (select 1 from public.athletes a where a.id = new.athlete_id and (a.created_at = now() or not app.is_app_user()))) then
    raise exception 'Ese perfil de jugador no está disponible en esta organización' using errcode = '42501';
  end if;
  if new.status <> 'active' or new.team_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = new.status and old.team_id is not distinct from new.team_id
     and old.athlete_id = new.athlete_id then
    return new;
  end if;
  -- Equipo de otra organización: lo rechaza la FK (organization_id, team_id) sin nombrar nada ajeno.
  select t.league_id into v_league from public.teams t
   where t.id = new.team_id and t.organization_id = new.organization_id;
  if not found then
    return new;
  end if;
  -- Serializa las altas simultáneas de la misma persona.
  perform pg_advisory_xact_lock(hashtextextended('athlete:' || new.athlete_id::text, 0));
  -- La liga es de esta organización, así que el conflicto (si hay) también.
  select t.name, l.name into v_team, v_league_name
    from public.players p
    join public.teams t on t.id = p.team_id
    join public.leagues l on l.id = t.league_id
   where p.athlete_id = new.athlete_id and p.id <> new.id and p.status = 'active'
     and p.organization_id = new.organization_id and t.league_id = v_league
   limit 1;
  if found then
    raise exception '% % ya juega en % (%). En una misma liga solo puede estar en un equipo a la vez: usa Transferir para cambiarlo de equipo',
      new.first_name, new.last_name, v_team, v_league_name using errcode = 'P0001', hint = 'player_same_league';
  end if;
  return new;
end;
$$;

-- ── #13 Baja del árbitro con un partido en juego ────────────────────────────────────────────
create or replace function app.guard_match_referee() returns trigger
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and new.referee_id is distinct from old.referee_id
     and old.status not in ('scheduled', 'suspended')
     -- Al borrar un árbitro, la FK vacía la referencia de sus partidos jugados, pero no la de uno en juego.
     and not (old.status <> 'in_progress' and new.referee_id is null and not exists (select from public.referees r where r.id = old.referee_id)) then
    raise exception 'Solo se cambia el árbitro de un partido que no ha empezado' using errcode = 'P0001', hint = 'match_started';
  end if;
  return new;
end;
$$;

-- ── #8 #11 Eventos ──────────────────────────────────────────────────────────────────────────
create or replace function app.protect_official_events() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_status public.match_status;
begin
  if auth.uid() is null or current_setting('silkka.result_rpc', true) = 'on' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and (new.match_id, new.organization_id) is distinct from (old.match_id, old.organization_id) then
    raise exception 'Un evento no se pasa a otro partido: quítalo y captúralo donde va' using errcode = '42501';
  end if;
  -- `for share`: si se está aprobando el acta, espera y lee el estado definitivo.
  select status into v_status from public.matches where id = coalesce(new.match_id, old.match_id)
    and organization_id = coalesce(new.organization_id, old.organization_id) for share;
  if v_status in ('approved', 'forfeit') then
    raise exception 'Los eventos de un partido con resultado oficial no se modifican directamente' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
