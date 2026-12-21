-- T-11b · Webhook de Stripe (modo de prueba), pagos por aplicar y pagos en el superadmin.
-- Cierra REVISION-5900 #1 (pagos sin regreso) y #4 (anular una orden pagada sin aplicar).
--
-- * Stripe → Worker (/api/stripe/webhook) → `public.stripe_webhook(payload, firma)`. La BD verifica
--   la firma con el secreto `stripe_webhook_secret` del Vault (whsec_…): el Worker no guarda llaves.
-- * Cada evento se guarda una vez (`app.stripe_events`); un reenvío no hace nada.
-- * El webhook solo marca la orden como pagada. La compra se aplica cuando el comprador vuelve
--   (regreso de Stripe o aviso «pago por aplicar» con `my_paid_orders`), con sus permisos de siempre.
-- * El superadmin ve las órdenes, las revisa con Stripe y anula (con código por correo) las que no
--   se deben aplicar. El reembolso se hace en el panel de Stripe.

-- ── Órdenes: anulación y de dónde llegó el pago ──────────────────────────────────────────
alter table public.payment_orders drop constraint payment_orders_status_check;
alter table public.payment_orders add constraint payment_orders_status_check
  check (status in ('pending', 'paid', 'applied', 'expired', 'error', 'void'));
alter table public.payment_orders
  add column paid_via text check (paid_via in ('return', 'webhook', 'admin')),
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users(id) on delete set null,
  add column void_reason text check (char_length(void_reason) between 3 and 300);
create index payment_orders_open on public.payment_orders (status, created_at desc) where status in ('pending', 'paid');

-- ── Eventos recibidos (idempotencia) ─────────────────────────────────────────────────────
create table app.stripe_events (
  id text primary key check (id ~ '^evt_[A-Za-z0-9]+$'),
  type text not null,
  order_id uuid,
  result text not null,
  received_at timestamptz not null default now()
);
alter table app.stripe_events enable row level security;
alter table app.stripe_events force row level security;
revoke all on app.stripe_events from public, anon, authenticated, service_role;

-- ── Validación común de una sesión de Stripe contra su orden (la fila ya está bloqueada) ──
create function app.order_from_session(p_order uuid, s jsonb, p_via text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders;
begin
  select * into v from public.payment_orders where id = p_order;
  if v.status <> 'pending' then return v.status; end if;
  if s ->> 'id' is distinct from v.stripe_session_id or coalesce(s ->> 'id', '') !~ '^cs_test_'
     or s ->> 'client_reference_id' is distinct from v.id::text or s ->> 'mode' is distinct from 'payment' then
    update public.payment_orders set last_error = 'Stripe respondió con otra sesión.' where id = v.id;
    return 'pending';
  end if;
  if s ->> 'status' = 'expired' then
    update public.payment_orders set status = 'expired' where id = v.id;
    return 'expired';
  end if;
  if s ->> 'status' is distinct from 'complete' or s ->> 'payment_status' is distinct from 'paid' then
    return 'pending';
  end if;
  if (s ->> 'amount_total')::bigint is distinct from v.amount_cents or lower(s ->> 'currency') is distinct from 'mxn' then
    update public.payment_orders set last_error = 'Stripe reportó un importe o moneda distintos: revisar.' where id = v.id;
    return 'pending';
  end if;
  update public.payment_orders set status = 'paid', paid_at = now(), last_error = null, paid_via = p_via,
    stripe_payment_intent = left(s ->> 'payment_intent', 100)
  where id = v.id;
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v.organization_id, v.user_id, 'payment.paid', 'payment_orders', v.id::text,
          jsonb_build_object('kind', v.kind, 'amount_cents', v.amount_cents, 'provider', 'stripe_test', 'via', p_via));
  return 'paid';
end;
$$;
revoke all on function app.order_from_session(uuid, jsonb, text) from public, anon, authenticated, service_role;

-- ── Al volver de Stripe: misma lógica, ahora compartida; una orden anulada no se aplica ──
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
    if v.checked_at > now() - interval '3 seconds' or v.stripe_session_id is null then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set checked_at = now() where id = v.id;
    begin
      s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
    exception when sqlstate 'P0001' then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end;
    perform app.order_from_session(v.id, s, 'return');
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
      return jsonb_build_object('status', 'failed', 'kind', v.kind, 'error',
        case when v_state in ('P0001', '22023', '42501') then left(v_msg, 300) else 'No se pudo aplicar la compra.' end);
    end;
  end if;

  return jsonb_build_object('status', v.status, 'kind', v.kind,
    'result', case when v.status = 'applied' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;

-- ── Webhook ─────────────────────────────────────────────────────────────────────────────
create function public.stripe_webhook(p_payload text, p_signature text) returns jsonb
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
  v_type text;
  v_order uuid;
  v public.payment_orders;
  v_result text;
  v_new integer;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets
  where name = 'stripe_webhook_secret' and decrypted_secret ~ '^whsec_[A-Za-z0-9+/=_-]{10,}$';
  if v_secret is null or app.billing_mode() <> 'stripe_test' then
    raise exception 'Webhook no disponible.' using errcode = 'P0001', hint = 'webhook_not_ready';
  end if;
  if p_payload is null or p_signature is null or length(p_payload) > 262144 or length(p_signature) > 2000 then
    raise exception 'Firma no válida.' using errcode = '42501', hint = 'bad_signature';
  end if;
  -- Stripe firma «t.payload» con HMAC-SHA256; se acepta hasta 5 min de diferencia.
  v_t := substring(p_signature from '(?:^|,)t=([0-9]{1,12})(?:,|$)');
  if v_t is null or abs(extract(epoch from now()) - v_t::bigint) > 300 then
    raise exception 'Firma no válida.' using errcode = '42501', hint = 'bad_signature';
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
    raise exception 'Evento no válido.' using errcode = '22023';
  end if;
  v_type := left(coalesce(e ->> 'type', ''), 100);
  insert into app.stripe_events (id, type, result) values (e ->> 'id', v_type, 'received') on conflict (id) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then return jsonb_build_object('ok', true, 'duplicate', true); end if;

  if v_type not in ('checkout.session.completed', 'checkout.session.async_payment_succeeded',
                    'checkout.session.async_payment_failed', 'checkout.session.expired') then
    update app.stripe_events set result = 'ignored' where id = e ->> 'id';
    return jsonb_build_object('ok', true);
  end if;
  s := e -> 'data' -> 'object';
  if coalesce(s ->> 'client_reference_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_order := (s ->> 'client_reference_id')::uuid;
  end if;
  select * into v from public.payment_orders where id = v_order for update;
  if not found then
    update app.stripe_events set result = 'unknown_order' where id = e ->> 'id';
    return jsonb_build_object('ok', true);
  end if;

  if v.status <> 'pending' then
    v_result := 'already_' || v.status;
  elsif v_type = 'checkout.session.async_payment_failed' then
    if s ->> 'id' = v.stripe_session_id then
      update public.payment_orders set last_error = 'Stripe reportó que el pago no se completó.' where id = v.id;
    end if;
    v_result := 'payment_failed';
  else
    v_result := app.order_from_session(v.id, s, 'webhook');
  end if;
  update app.stripe_events set order_id = v.id, result = v_result where id = e ->> 'id';
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.stripe_webhook(text, text) from public, service_role;
grant execute on function public.stripe_webhook(text, text) to anon, authenticated;

-- ── Pagos confirmados por aplicar del usuario (aviso en la app) ───────────────────────────
create function public.my_paid_orders() returns table (id uuid, kind text, amount_cents bigint, organization_id uuid, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.kind, o.amount_cents, o.organization_id, o.paid_at
  from public.payment_orders o
  where o.user_id = auth.uid() and o.status = 'paid'
  order by o.paid_at
$$;
revoke all on function public.my_paid_orders() from public, anon, service_role;
grant execute on function public.my_paid_orders() to authenticated;

-- ── Superadmin ──────────────────────────────────────────────────────────────────────────
create function public.admin_payment_orders(p_status text default null, p_limit integer default 100)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, stripe_session_id text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return query
    select o.id, o.kind, o.status, o.amount_cents, o.organization_id, org.name::text, u.email::text,
      o.created_at, o.paid_at, o.applied_at, o.voided_at, o.paid_via, o.last_error, o.void_reason, o.stripe_session_id
    from public.payment_orders o
    left join public.organizations org on org.id = o.organization_id
    left join auth.users u on u.id = o.user_id
    where p_status is null or o.status = p_status
       or (p_status = 'attention' and (o.status = 'paid' or (o.status = 'pending' and o.last_error is not null)))
    order by o.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke all on function public.admin_payment_orders(text, integer) from public, anon, service_role;
grant execute on function public.admin_payment_orders(text, integer) to authenticated;

-- Revisar con Stripe una orden pendiente (por si el webhook no llegó).
create function public.admin_check_payment_order(p_order uuid) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; s jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  select * into v from public.payment_orders where id = p_order for update;
  if not found then raise exception 'Pago no encontrado.' using errcode = 'P0002'; end if;
  if v.status <> 'pending' or v.stripe_session_id is null then return v.status; end if;
  s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
  update public.payment_orders set checked_at = now() where id = v.id;
  return app.order_from_session(v.id, s, 'admin');
end;
$$;
revoke all on function public.admin_check_payment_order(uuid) from public, anon, service_role;
grant execute on function public.admin_check_payment_order(uuid) to authenticated;

-- Anular una orden que no debe aplicarse (p. ej. se reembolsó en Stripe). Pide el código por correo.
create function public.admin_void_payment_order(p_order uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_reason text := btrim(p_reason);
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
  update public.payment_orders set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
  where id = v.id;
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v.organization_id, auth.uid(), 'payment.void', 'payment_orders', v.id::text,
          jsonb_build_object('kind', v.kind, 'amount_cents', v.amount_cents, 'previous', v.status, 'reason', v_reason));
end;
$$;
revoke all on function public.admin_void_payment_order(uuid, text) from public, anon, service_role;
grant execute on function public.admin_void_payment_order(uuid, text) to authenticated;
