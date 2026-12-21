-- SEC-5900 · Arreglos de la revisión cruzada de GPT (docs/pedidos/REVISION-5900.md).
--
-- #2 Límites: los intentos fallidos también cuentan (la orden queda en `error`) y cada orden se
--    consulta en Stripe como mucho una vez cada 3 s.
-- #3 Un mismo intento (persona, compra, parámetros e importe) reutiliza su sesión abierta: dos
--    pestañas no generan dos pagos.
-- #5 En el sitio publicado (`security_enforced`) se ignora `stripe_api_url`; la URL de pago siempre
--    debe ser de checkout.stripe.com y contener el ID de la sesión de prueba.
-- #6 Al consultar, primero se valida la identidad de la sesión y luego vencida/pagada; un pago con
--    importe o moneda distintos queda anotado para revisión.
-- #8 Ya no se manda el correo a Stripe; se guardan solo los parámetros previstos y normalizados.
-- #9 Si falta la fila `billing.mode`, las compras se cierran (no vuelven a simulado).
-- #10 La tabla de órdenes ya no se lee directo; los errores internos no se devuelven al usuario.
-- Extra: una orden sin organización solo vale para la licencia inicial.
-- Pendiente (siguiente etapa, BACKLOG T-11): webhook en el Worker, conciliación de pagos sin
-- regreso (#1), anulación/reembolso desde el superadmin (#4).

-- ── #9 Modo obligatorio ─────────────────────────────────────────────────────────────────
create or replace function app.billing_mode() returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select value #>> '{}' from public.platform_settings where key = 'billing.mode'), 'unset')
$$;

create function app.keep_billing_mode() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.key = 'billing.mode' and (tg_op = 'DELETE' or new.key <> 'billing.mode') then
    raise exception 'billing.mode no se puede borrar ni renombrar' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function app.keep_billing_mode() from public, anon, authenticated, service_role;
create trigger platform_settings_keep_billing_mode before update of key or delete on public.platform_settings
  for each row execute function app.keep_billing_mode();

-- ── Órdenes: estado de error, URL reutilizable, última consulta y sin lectura directa ───────
alter table public.payment_orders drop constraint payment_orders_status_check;
alter table public.payment_orders add constraint payment_orders_status_check
  check (status in ('pending', 'paid', 'applied', 'expired', 'error'));
alter table public.payment_orders
  add column checkout_url text check (checkout_url ~ '^https://checkout\.stripe\.com/'),
  add column checked_at timestamptz;
create index payment_orders_intent on public.payment_orders (user_id, kind, created_at desc) where status = 'pending';
revoke all on public.payment_orders from authenticated;

-- ── #5 URL de API alterna solo fuera del sitio publicado ─────────────────────────────────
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
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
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
    using errcode = 'P0001', hint = 'stripe_error';
end;
$$;

-- ── Orden sin organización: solo la licencia inicial ─────────────────────────────────────
create or replace function app.charge(p_kind text, p_org uuid, p_amount bigint) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_flag text := coalesce(current_setting('silkka.checkout', true), '');
  v_order public.payment_orders;
begin
  if v_flag = 'dry' then
    raise exception '%', p_amount using errcode = 'SKDRY';
  end if;
  if v_flag like 'order:%' then
    select * into v_order from public.payment_orders where id = substr(v_flag, 7)::uuid;
    if not found or v_order.status <> 'paid' or v_order.user_id is distinct from auth.uid()
       or v_order.kind <> p_kind or v_order.amount_cents <> p_amount
       or (v_order.organization_id is null and v_order.kind <> 'start_license')
       or (v_order.organization_id is not null and v_order.organization_id is distinct from p_org) then
      raise exception 'El pago no corresponde a esta compra.' using errcode = '22023', hint = 'order_mismatch';
    end if;
    perform set_config('silkka.checkout', 'used:' || v_order.id, true);
    return 'stripe';
  end if;
  if v_flag like 'used:%' then
    raise exception 'El pago ya se usó.' using errcode = '22023', hint = 'order_mismatch';
  end if;
  if app.billing_mode() = 'simulated' then
    return 'simulated';
  end if;
  raise exception 'Paga con tarjeta para completar esta compra.' using errcode = '42501', hint = 'checkout_required';
end;
$$;

-- ── #8 Parámetros previstos por compra, con su tipo ──────────────────────────────────────
create function app.checkout_params(p_kind text, p jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
begin
  return jsonb_strip_nulls(case p_kind
    when 'start_license' then jsonb_build_object('p_organization', btrim(p ->> 'p_organization'),
      'p_total_cents', (p ->> 'p_total_cents')::bigint, 'p_org', nullif(p ->> 'p_org', '')::uuid)
    when 'finish_signup' then jsonb_build_object('p_org', (p ->> 'p_org')::uuid,
      'p_quantity', (p ->> 'p_quantity')::integer, 'p_total_cents', (p ->> 'p_total_cents')::bigint)
    when 'license_category' then jsonb_build_object('p_org', (p ->> 'p_org')::uuid, 'p_competition', (p ->> 'p_competition')::uuid,
      'p_category', (p ->> 'p_category')::uuid, 'p_expected_cents', (p ->> 'p_expected_cents')::integer)
    when 'credentials' then jsonb_build_object('p_org', (p ->> 'p_org')::uuid, 'p_quantity', (p ->> 'p_quantity')::integer)
    when 'extra_competition' then jsonb_build_object('p_org', (p ->> 'p_org')::uuid)
  end);
exception when others then
  raise exception 'Compra no válida.' using errcode = '22023';
end;
$$;
revoke all on function app.checkout_params(text, jsonb) from public, anon, authenticated, service_role;

-- ── Crear el pago en Stripe ─────────────────────────────────────────────────────────────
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
  v_reuse public.payment_orders;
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

  -- Ensayo de la compra real: valida igual y devuelve el importe. Todo lo que hizo se deshace.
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

  -- #3 El mismo intento con su sesión aún abierta (vence a los 31 min) reutiliza la misma liga.
  select * into v_reuse from public.payment_orders
  where user_id = u and kind = p_kind and status = 'pending' and params = p and amount_cents = v_amount
    and checkout_url is not null and created_at > now() - interval '25 minutes'
  order by created_at desc limit 1;
  if found then
    return jsonb_build_object('status', 'checkout', 'order', v_reuse.id, 'url', v_reuse.checkout_url);
  end if;

  v_label := case p_kind
    when 'start_license' then 'Silkka Pro · licencia de categoría'
    when 'finish_signup' then 'Silkka Pro · categorías adicionales'
    when 'license_category' then 'Silkka Pro · licencia de categoría'
    when 'credentials' then 'Credenciales de jugador (' || (p ->> 'p_quantity') || ')'
    else 'Torneo extra' end;

  insert into public.payment_orders (id, organization_id, user_id, kind, params, amount_cents)
  values (v_order, nullif(p ->> 'p_org', '')::uuid, u, p_kind, p, v_amount);

  -- #2 Si Stripe falla, la orden queda en `error` (cuenta para el límite) y se avisa sin abortar.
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
    if coalesce(v_session ->> 'id', '') !~ '^cs_test_[A-Za-z0-9]+$'
       or coalesce(v_session ->> 'url', '') !~ '^https://checkout\.stripe\.com/'
       or position(v_session ->> 'id' in v_session ->> 'url') = 0 then
      raise exception 'Stripe respondió algo inesperado. No se hizo ningún cargo.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_msg = message_text;
    update public.payment_orders set status = 'error', last_error = left(v_msg, 300) where id = v_order;
    return jsonb_build_object('status', 'unavailable', 'error', left(v_msg, 300));
  end;
  update public.payment_orders set stripe_session_id = v_session ->> 'id', checkout_url = v_session ->> 'url' where id = v_order;
  return jsonb_build_object('status', 'checkout', 'order', v_order, 'url', v_session ->> 'url');
end;
$$;

-- ── Al volver de Stripe: confirmar con Stripe y aplicar ────────────────────────────────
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

  if v.status = 'pending' then
    -- #2 Una consulta a Stripe por orden cada 3 s.
    if v.checked_at > now() - interval '3 seconds' or v.stripe_session_id is null then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set checked_at = now() where id = v.id;
    begin
      s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
    exception when sqlstate 'P0001' then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end;
    -- #6 Primero, que la respuesta sea de esta sesión de prueba y de esta orden.
    if s ->> 'id' is distinct from v.stripe_session_id or coalesce(s ->> 'id', '') !~ '^cs_test_'
       or s ->> 'client_reference_id' is distinct from v.id::text or s ->> 'mode' is distinct from 'payment' then
      update public.payment_orders set last_error = 'Stripe respondió con otra sesión.' where id = v.id;
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    if s ->> 'status' = 'expired' then
      update public.payment_orders set status = 'expired' where id = v.id;
      return jsonb_build_object('status', 'expired', 'kind', v.kind);
    end if;
    if s ->> 'status' is distinct from 'complete' or s ->> 'payment_status' is distinct from 'paid' then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    if (s ->> 'amount_total')::bigint is distinct from v.amount_cents or lower(s ->> 'currency') is distinct from 'mxn' then
      update public.payment_orders set last_error = 'Stripe reportó un importe o moneda distintos: revisar.' where id = v.id;
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set status = 'paid', paid_at = now(), last_error = null,
      stripe_payment_intent = left(s ->> 'payment_intent', 100)
    where id = v.id returning * into v;
    insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
    values (v.organization_id, v.user_id, 'payment.paid', 'payment_orders', v.id::text,
            jsonb_build_object('kind', v.kind, 'amount_cents', v.amount_cents, 'provider', 'stripe_test'));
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
      -- #10 Solo los mensajes de negocio llegan a la persona.
      return jsonb_build_object('status', 'failed', 'kind', v.kind, 'error',
        case when v_state in ('P0001', '22023', '42501') then left(v_msg, 300) else 'No se pudo aplicar la compra.' end);
    end;
  end if;

  return jsonb_build_object('status', v.status, 'kind', v.kind,
    'result', case when v.status = 'applied' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;
