-- SEC-6200 · Arreglos de la revisión cruzada de GPT (docs/pedidos/REVISION-6100.md).
--
-- #1  Anular una pendiente también vence su sesión en Stripe. Si aun así llega un pago a una orden
--     cerrada, se guarda la evidencia y queda por reembolsar.
-- #2  Reembolso con estado propio (`refund_status`), comprobado con Stripe. Una orden reembolsada en
--     Stripe antes de aplicarse se anula sola al intentar aplicarla.
-- #3  Un solo pago abierto por destino (`target`): se reutiliza hasta su caducidad real, se recupera el
--     pago ya hecho y dos personas de la misma organización no pagan la misma categoría.
-- #4  Un aviso de una orden desconocida guarda su referencia y se puede reprocesar.
-- #5  Las pendientes que ya debieron vencer salen en «Requieren atención»; la lista tiene páginas.
-- #6  El webhook descarta por tamaño (en bytes) y fecha antes de leer el secreto.
-- #8  El motivo de anulación ya no va a la bitácora que lee la organización.
-- #9  La revisión del superadmin comparte el intervalo de 3 s y las llamadas a Stripe terminan antes
--     del límite de 8 s de la BD (con 10 s se perdía el intento).
-- #11 Anular exige el estado que vio el superadmin.
-- #12 La URL de pago lleva el ID exacto en su ruta y la sesión debe decir `livemode: false`.
-- #14 La bitácora distingue quién confirmó; la lista no expone la sesión ni errores internos.

alter table public.payment_orders
  add column target text check (char_length(target) <= 200),
  add column expires_at timestamptz,
  add column paid_cents bigint check (paid_cents >= 0),
  add column refund_status text check (refund_status in ('pending', 'done')),
  add column refunded_cents bigint check (refunded_cents >= 0),
  add column refunded_at timestamptz;
update public.payment_orders set expires_at = created_at + interval '31 minutes',
  paid_cents = case when paid_at is not null then amount_cents end;
update public.payment_orders set refund_status = 'pending' where status = 'void' and paid_at is not null;
create index payment_orders_target on public.payment_orders (target, created_at desc) where status in ('pending', 'paid');
create index payment_orders_refund on public.payment_orders (created_at desc) where refund_status = 'pending';

alter table app.stripe_events add column session_id text;
alter table public.payment_orders drop constraint payment_orders_paid_via_check;
alter table public.payment_orders add constraint payment_orders_paid_via_check
  check (paid_via in ('return', 'webhook', 'admin', 'system'));

-- #8 Motivos que ya se hubieran copiado (el detalle sigue en la orden).
update public.audit_log set data = data - 'reason' where action = 'payment.void' and data ? 'reason';

-- ── #9 Tiempo máximo por llamada: siempre por debajo del límite de la BD ───────────────────
create or replace function app.stripe_request(p_method text, p_path text, p_form text default null, p_idempotency text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text := app.stripe_key();
  v_base text := 'https://api.stripe.com';
  v_status integer;
  v_content text;
  v_body jsonb;
  v_headers extensions.http_header[];
begin
  if v_key is null then
    raise exception 'Los pagos con tarjeta no están disponibles por ahora.' using errcode = 'P0001', hint = 'stripe_not_ready';
  end if;
  if not app.security_enforced() then
    select coalesce((select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'stripe_api_url'), v_base)
      into v_base;
  end if;
  v_headers := array[extensions.http_header('Authorization', 'Bearer ' || v_key)];
  if p_idempotency is not null then
    v_headers := v_headers || extensions.http_header('Idempotency-Key', p_idempotency);
  end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', case when p_path = '/v1/checkout/sessions' then '6000' else '3000' end);
    select r.status, r.content into v_status, v_content
    from extensions.http((p_method, v_base || p_path, v_headers,
      'application/x-www-form-urlencoded', p_form)::extensions.http_request) r;
  exception when others then
    raise exception 'No hubo conexión con Stripe. Intenta de nuevo.' using errcode = 'P0001', hint = 'stripe_unavailable';
  end;
  begin v_body := v_content::jsonb; exception when others then v_body := null; end;
  if v_status between 200 and 299 and jsonb_typeof(v_body) = 'object' then
    return v_body;
  end if;
  raise exception '%', case
    when v_status in (401, 403) then 'Stripe rechazó la llave. Avisa a Silkka.'
    when v_status = 429 then 'Stripe está ocupado. Intenta en un momento.'
    else 'Stripe no pudo procesar el pago (HTTP ' || coalesce(v_status::text, '?') || ').' end
    using errcode = 'P0001', hint = case when v_status = 404 then 'stripe_not_found' else 'stripe_error' end;
end;
$$;

-- ── Bitácora y mensajes ─────────────────────────────────────────────────────────────────
-- #14 Quién lo hizo: el comprador al volver, el superadmin al revisar, nadie (sistema) en los demás casos.
create function app.payment_audit(v public.payment_orders, p_action text, p_via text, p_data jsonb default '{}') returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (v.organization_id, case p_via when 'return' then v.user_id when 'admin' then auth.uid() end, p_via = 'admin',
          p_action, 'payment_orders', v.id::text,
          jsonb_build_object('kind', v.kind, 'amount_cents', v.amount_cents, 'provider', 'stripe_test', 'via', p_via) || p_data)
$$;
revoke all on function app.payment_audit(public.payment_orders, text, text, jsonb) from public, anon, authenticated, service_role;

-- Solo salen los mensajes de negocio; los de PostgreSQL se resumen.
create function app.payment_error(p_state text, p_message text) returns text
language sql immutable set search_path = ''
as $$
  select case when p_state in ('P0001', '22023', '42501') and p_message !~* '^(permission denied|must be |new row violates)'
    then left(p_message, 300) else 'No se pudo aplicar la compra.' end
$$;
revoke all on function app.payment_error(text, text) from public, anon, authenticated, service_role;

-- ── #1 #12 Sesión de Stripe contra su orden (la fila ya está bloqueada) ───────────────────
create or replace function app.order_from_session(p_order uuid, s jsonb, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  v_ours boolean;
  v_cents bigint := case when s ->> 'amount_total' ~ '^[0-9]{1,15}$' then (s ->> 'amount_total')::bigint end;
begin
  select * into v from public.payment_orders where id = p_order;
  if v.status in ('paid', 'applied') then return v.status; end if;

  -- Una orden en `error` no conoce su sesión: solo se acepta para dejar evidencia, nunca para entregar.
  v_ours := coalesce(s ->> 'id', '') ~ '^cs_test_[A-Za-z0-9]+$'
    and (s ->> 'id' = v.stripe_session_id or (v.status = 'error' and v.stripe_session_id is null))
    and s ->> 'client_reference_id' = v.id::text and s ->> 'mode' = 'payment' and s -> 'livemode' = 'false'::jsonb;

  if v.status <> 'pending' then
    if v_ours and v.paid_cents is null and s ->> 'status' = 'complete' and s ->> 'payment_status' = 'paid' then
      update public.payment_orders set paid_at = now(), paid_via = p_via, paid_cents = coalesce(v_cents, amount_cents),
        stripe_session_id = s ->> 'id', stripe_payment_intent = left(s ->> 'payment_intent', 100), refund_status = 'pending',
        last_error = 'Stripe cobró esta orden cuando ya estaba cerrada. No se entregó: hay que reembolsar.'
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
      paid_cents = coalesce(v_cents, 0), stripe_payment_intent = left(s ->> 'payment_intent', 100)
    where id = v.id;
    return 'pending';
  end if;
  update public.payment_orders set status = 'paid', paid_at = now(), last_error = null, paid_via = p_via, paid_cents = v_cents,
    stripe_payment_intent = left(s ->> 'payment_intent', 100)
  where id = v.id;
  perform app.payment_audit(v, 'payment.paid', p_via);
  return 'paid';
end;
$$;

-- #1 Vence en Stripe la sesión de una orden pendiente. Si ya se pagó, la orden queda pagada.
create function app.close_checkout(p_order uuid, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; s jsonb; v_hint text;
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
      if v_hint is distinct from 'stripe_not_found' or v.expires_at is null or v.expires_at > now() then raise; end if;
      update public.payment_orders set status = 'expired', last_error = null where id = v.id;
      return 'expired';
    end;
  end;
  if s ->> 'status' = 'open' then
    raise exception 'Stripe no cerró el pago abierto. Intenta de nuevo.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  return app.order_from_session(v.id, s, p_via);
end;
$$;
revoke all on function app.close_checkout(uuid, text) from public, anon, authenticated, service_role;

-- #2 Reembolsos de la orden según Stripe. Una orden pagada con cualquier reembolso ya no se aplica.
create function app.sync_refund(p_order uuid, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  b jsonb;
  v_sum bigint;
  v_open integer;
  v_state text;
begin
  select * into v from public.payment_orders where id = p_order;
  if coalesce(v.stripe_payment_intent, '') !~ '^pi_[A-Za-z0-9_]+$' or v.status = 'applied' or v.refund_status = 'done' then
    return v.refund_status;
  end if;
  b := app.stripe_request('GET', '/v1/refunds?limit=100&payment_intent=' || v.stripe_payment_intent);
  if jsonb_typeof(b -> 'data') is distinct from 'array' then
    raise exception 'Stripe respondió algo inesperado.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  select coalesce(sum((r ->> 'amount')::numeric) filter (where r ->> 'status' = 'succeeded'), 0)::bigint,
    count(*) filter (where r ->> 'status' in ('succeeded', 'pending', 'requires_action'))
  into v_sum, v_open
  from jsonb_array_elements(b -> 'data') r
  where r ->> 'payment_intent' = v.stripe_payment_intent and jsonb_typeof(r -> 'amount') = 'number';
  if v_open = 0 then return v.refund_status; end if;

  v_state := case when v_sum >= coalesce(v.paid_cents, v.amount_cents) then 'done' else 'pending' end;
  update public.payment_orders set refund_status = v_state, refunded_cents = v_sum,
    refunded_at = case when v_state = 'done' then now() end, last_error = null,
    voided_at = case when status = 'paid' then now() else voided_at end,
    void_reason = case when status = 'paid' then 'Se reembolsó en Stripe antes de aplicarse.' else void_reason end,
    status = case when status = 'paid' then 'void' else status end
  where id = v.id;
  if v.status = 'paid' then perform app.payment_audit(v, 'payment.void', p_via, '{"previous": "paid"}'); end if;
  if v_state = 'done' then perform app.payment_audit(v, 'payment.refunded', p_via, jsonb_build_object('refunded_cents', v_sum)); end if;
  return v_state;
end;
$$;
revoke all on function app.sync_refund(uuid, text) from public, anon, authenticated, service_role;

-- ── #3 Destino de la compra ──────────────────────────────────────────────────────────────
-- Lo que se compra una sola vez se reserva entre todas las personas autorizadas; los paquetes que se
-- pueden repetir solo reconocen el reintento de la misma persona con los mismos datos.
create function app.checkout_target(p_kind text, p jsonb, p_user uuid) returns text
language sql immutable set search_path = ''
as $$
  select p_kind || ':' || case p_kind
    when 'start_license' then coalesce(p ->> 'p_org', 'persona:' || p_user)
    when 'finish_signup' then p ->> 'p_org'
    when 'license_category' then (p ->> 'p_org') || ':' || (p ->> 'p_category')
    else p_user || ':' || p::text end
$$;
revoke all on function app.checkout_target(text, jsonb, uuid) from public, anon, authenticated, service_role;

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
  if v_free then return jsonb_build_object('status', 'free'); end if;
  if v_amount is null or v_amount < 1000 then
    raise exception 'Importe no válido para pagar con tarjeta.' using errcode = '22023';
  end if;

  -- #3 Antes de abrir otro pago se resuelve el que ya exista para el mismo destino.
  v_target := app.checkout_target(p_kind, p, u);
  perform pg_advisory_xact_lock(hashtextextended('checkout-target:' || v_target, 0));
  for v_prev in select * from public.payment_orders where target = v_target and status in ('pending', 'paid')
    order by (status = 'paid') desc, created_at desc for update
  loop
    v_state := v_prev.status;
    if v_state = 'pending' then
      if v_prev.user_id = u and v_prev.params = p and v_prev.amount_cents = v_amount and v_prev.checkout_url is not null
         and v_prev.expires_at > now() + interval '2 minutes' then
        return jsonb_build_object('status', 'checkout', 'order', v_prev.id, 'url', v_prev.checkout_url);
      end if;
      if v_prev.user_id <> u and v_prev.expires_at > now() then
        return jsonb_build_object('status', 'unavailable',
          'error', 'Otra persona de tu organización está pagando esta compra. Intenta de nuevo en unos minutos.');
      end if;
      begin
        v_state := app.close_checkout(v_prev.id, 'system');
      exception when sqlstate 'P0001' then
        get stacked diagnostics v_msg = message_text;
        return jsonb_build_object('status', 'unavailable', 'error', left(v_msg, 300));
      end;
    end if;
    if v_state = 'paid' and v_prev.user_id = u then
      return jsonb_build_object('status', 'paid', 'order', v_prev.id);
    elsif v_state = 'paid' then
      return jsonb_build_object('status', 'unavailable',
        'error', 'Otra persona de tu organización ya pagó esta compra. Falta que entre a Silkka y la aplique.');
    elsif v_state = 'pending' then
      return jsonb_build_object('status', 'unavailable',
        'error', 'Stripe sigue revisando un pago anterior de esta compra. No vuelvas a pagar: escríbenos si tarda.');
    end if;
  end loop;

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

-- ── Al volver de Stripe ─────────────────────────────────────────────────────────────────
create or replace function public.apply_paid_order(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payment_orders;
  s jsonb;
  v_id uuid;
  v_msg text;
  v_state text;
begin
  select * into v from public.payment_orders where id = p_order and user_id = auth.uid() for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;

  if v.status in ('pending', 'paid') then
    if v.checked_at > now() - interval '3 seconds' or (v.status = 'pending' and v.stripe_session_id is null) then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set checked_at = now() where id = v.id;
    begin
      if v.status = 'pending' then
        s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
        perform app.order_from_session(v.id, s, 'return');
      else
        -- #2 Se pagó antes (webhook o intento anterior): comprobar que no se haya reembolsado.
        perform app.sync_refund(v.id, 'return');
      end if;
    exception when sqlstate 'P0001' then
      update public.payment_orders set last_error = 'No se pudo consultar a Stripe.' where id = v.id and last_error is null;
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end;
    select * into v from public.payment_orders where id = v.id;
  end if;

  if v.status = 'paid' then
    begin
      perform set_config('silkka.checkout', 'order:' || v.id, true);
      v_id := app.run_purchase(v.kind, v.params);
      if current_setting('silkka.checkout', true) is distinct from 'used:' || v.id then
        raise exception 'La compra ya no requería pago. Silkka revisará el reembolso.' using errcode = 'P0001';
      end if;
      perform set_config('silkka.checkout', '', true);
      update public.payment_orders set status = 'applied', applied_at = now(), result_id = v_id, last_error = null,
        organization_id = coalesce(organization_id, case when kind = 'start_license' then v_id end)
      where id = v.id returning * into v;
    exception when others then
      get stacked diagnostics v_msg = message_text, v_state = returned_sqlstate;
      perform set_config('silkka.checkout', '', true);
      update public.payment_orders set last_error = left(v_state || ': ' || v_msg, 300) where id = v.id;
      return jsonb_build_object('status', 'failed', 'kind', v.kind, 'error', app.payment_error(v_state, v_msg));
    end;
  end if;

  -- Una orden vencida o con error que sí se cobró se muestra como anulada (hay un reembolso en curso).
  return jsonb_build_object('status', case when v.refund_status is not null then 'void' else v.status end, 'kind', v.kind,
    'result', case when v.status = 'applied' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;

-- ── Webhook ─────────────────────────────────────────────────────────────────────────────
create or replace function public.stripe_webhook(p_payload text, p_signature text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_secret text;
  v_t text;
  v_expected text;
  v_ok boolean := false;
  v_part text;
  e jsonb;
  s jsonb;
  v_event app.stripe_events;
  v_type text;
  v_order uuid;
  v public.payment_orders;
  v_result text;
  v_new integer;
begin
  -- #6 Descartes baratos primero: tamaño en bytes y fecha (Stripe firma «t.payload»; hasta 5 min).
  v_t := case when octet_length(p_signature) <= 2000 then substring(p_signature from '(?:^|,)t=([0-9]{1,12})(?:,|$)') end;
  if p_payload is null or octet_length(p_payload) > 262144 or v_t is null
     or abs(extract(epoch from now()) - v_t::bigint) > 300 then
    raise exception 'Firma no válida.' using errcode = '42501', hint = 'bad_signature';
  end if;
  if app.billing_mode() = 'stripe_test' then
    select decrypted_secret into v_secret from vault.decrypted_secrets
    where name = 'stripe_webhook_secret' and decrypted_secret ~ '^whsec_[A-Za-z0-9+/=_-]{10,}$';
  end if;
  if v_secret is null then
    raise exception 'Webhook no disponible.' using errcode = 'P0001', hint = 'webhook_not_ready';
  end if;
  v_expected := 'v1=' || encode(extensions.hmac(v_t || '.' || p_payload, v_secret, 'sha256'), 'hex');
  foreach v_part in array string_to_array(p_signature, ',') loop
    if v_part = v_expected then v_ok := true; end if;
  end loop;
  if not v_ok then
    raise exception 'Firma no válida.' using errcode = '42501', hint = 'bad_signature';
  end if;

  begin e := p_payload::jsonb; exception when others then e := null; end;
  if jsonb_typeof(e) is distinct from 'object' or coalesce(e ->> 'id', '') !~ '^evt_[A-Za-z0-9]+$'
     or (e -> 'livemode') is distinct from 'false'::jsonb then
    raise exception 'Evento no válido.' using errcode = '22023', hint = 'bad_event';
  end if;
  v_type := left(coalesce(e ->> 'type', ''), 100);
  insert into app.stripe_events (id, type, result) values (e ->> 'id', v_type, 'received') on conflict (id) do nothing;
  get diagnostics v_new = row_count;
  select * into v_event from app.stripe_events where id = e ->> 'id' for update;
  -- #4 Un aviso cuya orden no se encontró se vuelve a intentar; los demás se procesan una sola vez.
  if v_new = 0 and v_event.result not in ('unknown_order', 'unknown_paid') then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if v_type not in ('checkout.session.completed', 'checkout.session.async_payment_succeeded',
                    'checkout.session.async_payment_failed', 'checkout.session.expired') then
    update app.stripe_events set result = 'ignored' where id = v_event.id;
    return jsonb_build_object('ok', true);
  end if;
  s := e -> 'data' -> 'object';
  if coalesce(s ->> 'client_reference_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_order := (s ->> 'client_reference_id')::uuid;
  end if;
  update app.stripe_events set order_id = v_order, session_id = substring(s ->> 'id' from '^cs_test_[A-Za-z0-9]{1,200}$')
  where id = v_event.id;
  select * into v from public.payment_orders where id = v_order for update;
  if not found then
    update app.stripe_events set result = case when s ->> 'payment_status' = 'paid' then 'unknown_paid' else 'unknown_order' end
    where id = v_event.id;
    -- Durante la primera hora se pide a Stripe que insista: la orden puede estar por confirmarse.
    return jsonb_build_object('ok', true, 'retry', v_order is not null and v_event.received_at > now() - interval '1 hour');
  end if;

  if v_type = 'checkout.session.async_payment_failed' and v.status = 'pending' then
    if s ->> 'id' = v.stripe_session_id then
      update public.payment_orders set last_error = 'Stripe reportó que el pago no se completó.' where id = v.id;
      v_result := 'payment_failed';
    else
      v_result := 'other_session';
    end if;
  else
    v_result := app.order_from_session(v.id, s, 'webhook');
    if v.status <> 'pending' and v_result = v.status then v_result := 'already_' || v_result; end if;
  end if;
  update app.stripe_events set result = v_result where id = v_event.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ── Pagos confirmados por aplicar del usuario ─────────────────────────────────────────────
drop function public.my_paid_orders();
create function public.my_paid_orders()
returns table (id uuid, kind text, amount_cents bigint, organization_id uuid, organization_name text, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.kind, o.amount_cents, o.organization_id, coalesce(org.name::text, o.params ->> 'p_organization'), o.paid_at
  from public.payment_orders o
  left join public.organizations org on org.id = o.organization_id
  where o.user_id = auth.uid() and o.status = 'paid'
  order by o.paid_at
$$;
revoke all on function public.my_paid_orders() from public, anon, service_role;
grant execute on function public.my_paid_orders() to authenticated;

-- ── Superadmin ──────────────────────────────────────────────────────────────────────────
drop function public.admin_payment_orders(text, integer);
create function public.admin_payment_orders(p_status text default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, paid_cents bigint, refund_status text, refunded_cents bigint,
               refunded_at timestamptz, payment_ref text, overdue boolean, can_check boolean)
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
      -- La referencia del pago solo hace falta para encontrarlo y reembolsarlo en Stripe.
      case when o.status = 'paid' or o.refund_status is not null then o.stripe_payment_intent end,
      x.overdue,
      case when o.status = 'paid' or o.refund_status = 'pending' then o.stripe_payment_intent is not null
           when o.status in ('pending', 'void') and o.refund_status is null then o.stripe_session_id is not null
           else false end
    from public.payment_orders o
    cross join lateral (select o.status = 'pending' and coalesce(o.expires_at < now() - interval '10 minutes', true) as overdue) x
    left join public.organizations org on org.id = o.organization_id
    left join auth.users u on u.id = o.user_id
    where (p_status is null or o.status = p_status
       or (p_status = 'attention' and (o.status = 'paid' or o.refund_status = 'pending'
           or (o.status = 'pending' and (o.last_error is not null or x.overdue)))))
      and (p_before is null or (o.created_at, o.id) < (p_before, coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by o.created_at desc, o.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke all on function public.admin_payment_orders(text, integer, timestamptz, uuid) from public, anon, service_role;
grant execute on function public.admin_payment_orders(text, integer, timestamptz, uuid) to authenticated;

-- #4 Pagos que Stripe avisó y que no corresponden a ninguna orden de Silkka (últimos 90 días).
create function public.admin_unmatched_payments() returns table (event_id text, session_id text, order_id uuid, received_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return query select e.id, e.session_id, e.order_id, e.received_at from app.stripe_events e
    where e.result = 'unknown_paid' and e.order_id is not null and e.received_at > now() - interval '90 days'
    order by e.received_at desc limit 20;
end;
$$;
revoke all on function public.admin_unmatched_payments() from public, anon, service_role;
grant execute on function public.admin_unmatched_payments() to authenticated;

-- Revisar con Stripe: el pago de una pendiente (o anulada) o el reembolso de una cobrada.
drop function public.admin_check_payment_order(uuid);
create function public.admin_check_payment_order(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  select * into v from public.payment_orders where id = p_order for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;
  if v.checked_at > now() - interval '3 seconds' then
    raise exception 'Se acaba de revisar. Espera unos segundos.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  update public.payment_orders set checked_at = now() where id = v.id;
  if v.status = 'paid' or v.refund_status = 'pending' then
    perform app.sync_refund(v.id, 'admin');
  elsif v.status in ('pending', 'void') and v.refund_status is null and v.stripe_session_id is not null then
    perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'admin');
  end if;
  select * into v from public.payment_orders where id = v.id;
  return jsonb_build_object('status', v.status, 'refund', v.refund_status);
end;
$$;
revoke all on function public.admin_check_payment_order(uuid) from public, anon, service_role;
grant execute on function public.admin_check_payment_order(uuid) to authenticated;

-- Anular una orden que no debe aplicarse. Pide el código por correo y el estado que vio el superadmin.
-- Devuelve 'void', o 'paid' si el pago entró mientras tanto (entonces no se anula nada).
drop function public.admin_void_payment_order(uuid, text);
create function public.admin_void_payment_order(p_order uuid, p_reason text, p_expected text) returns text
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
  if v.status = 'pending' and app.close_checkout(v.id, 'admin') = 'paid' then return 'paid'; end if;
  update public.payment_orders set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason, last_error = null,
    refund_status = case when paid_cents is not null then 'pending' end
  where id = v.id returning * into v;
  perform app.payment_audit(v, 'payment.void', 'admin', jsonb_build_object('previous', v_previous));
  return 'void';
end;
$$;
revoke all on function public.admin_void_payment_order(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_void_payment_order(uuid, text, text) to authenticated;
