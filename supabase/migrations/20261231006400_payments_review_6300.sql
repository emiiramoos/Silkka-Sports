-- SEC-6400 · Arreglos de la revisión cruzada de GPT (docs/pedidos/REVISION-6300.md). Sigue en modo de prueba.
--
-- #1  Antes de TODA entrega se le pregunta a Stripe si hubo reembolso, y cada compra entregada se vuelve a
--     revisar después (1 h, 1, 7, 30 y 60 días), aunque Stripe no avise.
-- #2 #7 #10 Cada licencia guarda la orden que la creó. Retirar toma los candados en el mismo orden que
--     comprar e inscribir, y solo anula lo de esa orden: ya no se borra ninguna licencia.
-- #3  Una compra retirada cuyo reembolso falló sigue en atención hasta que se devuelva el dinero o se
--     registre que se resolvió por otro medio. La decisión original no se pierde.
-- #4 #6 Se cuentan aparte los reembolsos en proceso, se leen todas las páginas y se puede volver a revisar
--     cualquier cobro.
-- #5  Un torneo extra se reserva por organización y las órdenes viejas también reservan su destino.
-- #8 #14 Un error de una sola orden ya no detiene a las demás; el monitor distingue si Stripe no contesta.
-- #9  Retirar la licencia inicial exige suscripción activa y ninguna otra compra por resolver.
-- #12 Un pago sin referencia no se entrega.
-- #13 Solo tarjeta (nada de efectivo, que tarda días); un pago rechazado libera el destino y uno en
--     proceso no se puede anular.
-- #15 Los pagos sin orden no se purgan. #16 La contraseña del Worker se renueva sin cortar el servicio.
-- #17 Presupuesto total de tiempo por petición. #20 Antes de retirar se vuelve a consultar a Stripe.

-- ── Datos ───────────────────────────────────────────────────────────────────────────────
alter table public.payment_orders
  add column refund_open integer not null default 0 check (refund_open >= 0),
  add column settled_at timestamptz,
  add column settled_by uuid references auth.users (id) on delete set null,
  add column settled_note text check (char_length(settled_note) between 3 and 300),
  add column settled_cents bigint check (settled_cents >= 0);

-- #10 De qué orden nació cada licencia. Las anteriores se ligan solo si no hay duda.
alter table public.category_licenses add column order_id uuid references public.payment_orders (id) on delete set null;
create index category_licenses_order on public.category_licenses (order_id) where order_id is not null;
update public.category_licenses l set order_id = o.id from public.payment_orders o
where o.organization_id = l.organization_id and o.applied_at = l.purchased_at
  and o.kind in ('start_license', 'finish_signup', 'license_category')
  and not exists (select from public.payment_orders x where x.id <> o.id and x.organization_id = o.organization_id and x.applied_at = o.applied_at);

-- `app.charge` deja «used:<orden>» en la transacción que entrega; sin orden (modo simulado) queda vacío.
create or replace function app.issue_license(p_org uuid, p_buyer uuid, p_cents integer, p_comp uuid default null,
  p_category uuid default null, p_paid timestamptz default now()) returns void
language plpgsql security definer set search_path = ''
as $$
declare digits text; b integer; v_order uuid := substring(current_setting('silkka.checkout', true) from '^used:(.{36})$')::uuid;
begin
  loop
    digits := '';
    -- Rechazo de 250..255 para que todos los dígitos sean equiprobables.
    while length(digits)<12 loop
      b := get_byte(extensions.gen_random_bytes(1),0);
      if b<250 then digits:=digits||(b%10)::text; end if;
    end loop;
    insert into public.category_licenses(organization_id,purchased_by,price_cents,competition_id,category_id,code,purchased_at,order_id)
      values(p_org,p_buyer,p_cents,p_comp,p_category,digits,p_paid,v_order) on conflict(code) do nothing;
    exit when found;
  end loop;
end;
$$;

-- #5 Solo puede haber un torneo extra sin usar por organización: se reserva entre todos sus responsables.
create or replace function app.checkout_target(p_kind text, p jsonb, p_user uuid) returns text
language sql immutable set search_path = ''
as $$
  select p_kind || ':' || case p_kind
    when 'start_license' then coalesce(p ->> 'p_org', 'persona:' || p_user)
    when 'finish_signup' then p ->> 'p_org'
    when 'extra_competition' then p ->> 'p_org'
    when 'license_category' then (p ->> 'p_org') || ':' || (p ->> 'p_category')
    else p_user || ':' || p::text end
$$;
update public.payment_orders set target = app.checkout_target(kind, params, user_id)
where status in ('pending', 'paid') and (target is null or kind = 'extra_competition');

-- ── #17 Tiempo total por petición y #8 fallas generales aparte de las de una orden ─────────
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
  v_ms integer := case when p_path = '/v1/checkout/sessions' then 6000 else 3000 end;
begin
  if v_key is null then
    raise exception 'Los pagos con tarjeta no están disponibles por ahora.' using errcode = 'P0001', hint = 'stripe_not_ready';
  end if;
  if not app.security_enforced() then
    select coalesce((select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'stripe_api_url'), v_base)
      into v_base;
  end if;
  -- Desde la API la BD corta a los 8 s: todas las llamadas de una petición caben en 7. El cron no tiene ese límite.
  if coalesce(current_setting('request.method', true), '') <> '' then
    v_ms := least(v_ms, 7000 - (extract(epoch from clock_timestamp() - statement_timestamp()) * 1000)::integer);
    if v_ms < 1000 then
      raise exception 'Stripe tardó demasiado. Intenta de nuevo.' using errcode = 'P0001', hint = 'stripe_unavailable';
    end if;
  end if;
  v_headers := array[extensions.http_header('Authorization', 'Bearer ' || v_key)];
  if p_idempotency is not null then
    v_headers := v_headers || extensions.http_header('Idempotency-Key', p_idempotency);
  end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', v_ms::text);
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
    using errcode = 'P0001', hint = case when v_status = 404 then 'stripe_not_found'
      when v_status in (401, 403, 429) or v_status >= 500 then 'stripe_unavailable' else 'stripe_error' end;
end;
$$;

-- ── #12 #13 Sesión de Stripe contra su orden ────────────────────────────────────────────────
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
    if v_ours and v.paid_cents is null and s ->> 'status' = 'complete' and s ->> 'payment_status' = 'paid' then
      update public.payment_orders set paid_at = now(), paid_via = p_via, paid_cents = coalesce(v_cents, amount_cents),
        stripe_session_id = s ->> 'id', stripe_payment_intent = v_intent, refund_status = 'pending',
        last_error = 'Stripe cobró esta orden cuando ya estaba cerrada. No se entregó: hay que reembolsar.'
          || case when v_cents is null or lower(s ->> 'currency') is distinct from 'mxn' or v_intent is null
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

create or replace function app.close_checkout(p_order uuid, p_via text) returns text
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
  -- Un pago en proceso todavía puede cobrarse: no se libera la compra. A los 7 días ya se resolvió.
  if s ->> 'status' = 'complete' and s ->> 'payment_status' = 'unpaid' and v.created_at > now() - interval '7 days' then
    raise exception 'Stripe sigue procesando un pago de esta compra. No vuelvas a pagar: revisa más tarde.' using errcode = 'P0001', hint = 'stripe_processing';
  end if;
  return app.order_from_session(v.id, s, p_via);
end;
$$;

-- ── #1 #4 Cuándo toca revisar cada orden ────────────────────────────────────────────────────
-- Retirada con dinero que volvió a la cuenta de Stripe: se le debe a quien compró.
create function app.refund_owed(v public.payment_orders) returns boolean
language sql immutable set search_path = ''
as $$
  select v.status = 'applied' and v.delivery_decision = 'removed' and v.refund_status is distinct from 'done'
    and (v.settled_at is null or coalesce(v.refunded_cents, 0) < v.settled_cents)
$$;
revoke all on function app.refund_owed(public.payment_orders) from public, anon, authenticated, service_role;

create or replace function app.payment_next_check(v public.payment_orders) returns timestamptz
language sql stable set search_path = ''
as $$
  select now() + case
    when v.status = 'pending' then case when v.checks < 12 then
      coalesce((array['10 minutes', '25 minutes', '1 hour', '3 hours', '6 hours'])[v.checks + 1], '1 day')::interval end
    -- Algo sin terminar: a diario, hasta 30 veces. Después queda en «Requieren atención».
    when v.status = 'paid' or v.refund_open > 0 or app.refund_owed(v) or (v.refund_status = 'pending' and v.status <> 'applied') then
      case when v.checks = 0 and v.status <> 'paid' then interval '1 hour' when v.checks < 30 then interval '1 day' end
    -- Entregada: por si se reembolsa y el aviso no llega.
    when v.status = 'applied' then (array['1 hour', '1 day', '7 days', '30 days', '60 days'])[v.checks + 1]::interval
    -- Reembolsada: el banco puede rechazarlo días después.
    when v.refund_status = 'done' then (array['1 day', '7 days', '30 days'])[v.checks + 1]::interval
  end
$$;

create or replace function app.payment_schedule() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.status, new.refund_status, new.refunded_cents, new.refund_open, new.delivery_decision, new.settled_at)
     is distinct from (old.status, old.refund_status, old.refunded_cents, old.refund_open, old.delivery_decision, old.settled_at) then
    new.checks := 0;
    new.next_check_at := app.payment_next_check(new);
  end if;
  return new;
end;
$$;
drop trigger payment_orders_schedule on public.payment_orders;
create trigger payment_orders_schedule before insert or update of status, refund_status, refunded_cents, refund_open, delivery_decision, settled_at
  on public.payment_orders for each row execute function app.payment_schedule();
update public.payment_orders o set checks = 0, next_check_at = now() where o.status = 'applied' or o.refund_status is not null;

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
    if jsonb_typeof(b -> 'data') is distinct from 'array' then
      raise exception 'Stripe respondió algo inesperado.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
    v_items := v_items || (b -> 'data');
    exit when (b -> 'has_more') is distinct from 'true'::jsonb;
    v_after := '&starting_after=' || substring(b -> 'data' -> -1 ->> 'id' from '^[A-Za-z0-9_]{1,200}$');
    if v_after is null or i = 6 then
      raise exception 'Stripe no entregó la lista completa de reembolsos.' using errcode = 'P0001', hint = 'stripe_error';
    end if;
  end loop;
  select coalesce(sum((r ->> 'amount')::numeric) filter (where r ->> 'status' = 'succeeded'), 0)::bigint,
    count(*) filter (where r ->> 'status' in ('succeeded', 'pending', 'requires_action')),
    count(*) filter (where r ->> 'status' in ('pending', 'requires_action'))
  into v_sum, v_open, v_live
  from jsonb_array_elements(v_items) r
  where r ->> 'payment_intent' = v.stripe_payment_intent and jsonb_typeof(r -> 'amount') = 'number';
  if v_open = 0 and v.refund_status is null then
    update public.payment_orders set last_error = null where id = v.id and last_error = 'No se pudo consultar a Stripe.';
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

-- ── #3 Falta decidir ─────────────────────────────────────────────────────────────────────────
-- Hay dinero devuelto de algo entregado que nadie ha visto, o se retiró la compra y el dinero no se devolvió.
create or replace function app.needs_decision(v public.payment_orders) returns boolean
language sql immutable set search_path = ''
as $$
  select app.refund_owed(v) or (v.status = 'applied' and v.delivery_decision is distinct from 'removed'
    and coalesce(v.refunded_cents, 0) > coalesce(v.decided_cents, 0))
$$;

-- El saldo de credenciales es uno solo: un paquete se puede retirar mientras queden sin asignar tantas como trae.
create or replace function app.delivery_block(v public.payment_orders) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare v_free integer; v_licenses integer;
begin
  if v.status <> 'applied' or v.delivery_decision = 'removed' then return 'Lo comprado ya se retiró.'; end if;
  if v.refund_status is distinct from 'done' then return 'El reembolso no es por el total.'; end if;
  if v.organization_id is null then return 'La organización ya no existe.'; end if;

  if v.kind = 'credentials' then
    if not exists (select from public.credential_purchases where id = v.result_id and organization_id = v.organization_id and status = 'paid') then
      return 'El paquete ya no está activo.';
    end if;
    select c.purchased_total - c.purchased_used into v_free from app.credential_counts(v.organization_id) c;
    return (select 'El paquete es de ' || quantity || ' credenciales y solo quedan ' || greatest(v_free, 0) || ' sin asignar.'
      from public.credential_purchases where id = v.result_id and v_free < quantity);
  elsif v.kind = 'extra_competition' then
    return case when not exists (select from public.competition_extras where id = v.result_id and organization_id = v.organization_id
      and status = 'paid' and used_at is null) then 'El torneo extra ya se usó.' end;
  end if;

  select count(*) into v_licenses from public.category_licenses l
    where l.organization_id = v.organization_id and l.order_id = v.id and l.voided_at is null;
  if v_licenses = 0 or v_licenses <> (case when v.kind = 'finish_signup' then (v.params ->> 'p_quantity')::integer - 1 else 1 end) then
    return 'La licencia ya no está activa.';
  end if;
  if exists (select from public.category_licenses l where l.organization_id = v.organization_id and l.order_id = v.id
      and l.voided_at is null and l.redeemed_at is not null) then
    return 'Ya se canjeó un código para regalar de esta compra.';
  end if;
  if exists (select from public.category_licenses l
      join public.competitions c on c.organization_id = l.organization_id and c.id = l.competition_id
      join public.organizations o on o.id = l.organization_id
      where l.organization_id = v.organization_id and l.order_id = v.id and l.voided_at is null
        and (c.finished_at is not null or c.ends_on < (now() at time zone o.timezone)::date
          or exists (select from public.tournament_category_teams t where t.organization_id = l.organization_id and t.category_id = l.category_id)
          or exists (select from public.matches m where m.organization_id = l.organization_id and m.category_id = l.category_id)
          or exists (select from public.tournament_letters x where x.organization_id = l.organization_id
            and x.competition_id = l.competition_id and (x.category_id is null or x.category_id = l.category_id)))) then
    return 'La categoría ya tiene equipos o partidos, o su torneo ya terminó.';
  end if;
  if v.kind = 'start_license' and (
      exists (select from public.category_licenses l where l.organization_id = v.organization_id and l.order_id is distinct from v.id
        and (l.voided_at is null or l.redeemed_at is not null))
      or exists (select from public.tournament_categories k where k.organization_id = v.organization_id and k.paid_at is not null
        and not exists (select from public.category_licenses l where l.organization_id = k.organization_id and l.category_id = k.id
          and l.order_id = v.id and l.voided_at is null))) then
    return 'Es la licencia inicial y la organización tiene otras categorías activas.';
  end if;
  -- #9 Sin la licencia inicial la organización pierde el acceso.
  if v.kind = 'start_license' then
    if not exists (select from public.subscriptions s where s.organization_id = v.organization_id and s.plan_id = 'silkka_pro' and s.status = 'active') then
      return 'Es la licencia inicial y la suscripción de la organización no está activa.';
    end if;
    if exists (select from public.credential_purchases c where c.organization_id = v.organization_id and c.status = 'paid')
       or exists (select from public.competition_extras x where x.organization_id = v.organization_id and x.status = 'paid')
       or exists (select from public.payment_orders o where o.organization_id = v.organization_id and o.id <> v.id and o.status in ('pending', 'paid')) then
      return 'Es la licencia inicial y la organización tiene otras compras. Resuélvelas primero.';
    end if;
  end if;
  return null;
end;
$$;

create or replace function app.remove_delivery(v public.payment_orders) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if v.kind = 'credentials' then
    update public.credential_purchases set status = 'cancelled' where id = v.result_id and organization_id = v.organization_id;
    return;
  elsif v.kind = 'extra_competition' then
    update public.competition_extras set status = 'cancelled' where id = v.result_id and organization_id = v.organization_id;
    return;
  end if;
  -- La categoría vuelve a quedar sin licencia (el trigger anula la licencia); las que no se usaron se anulan aquí.
  update public.tournament_categories k set paid_at = null
    from public.category_licenses l where l.organization_id = v.organization_id and l.order_id = v.id and l.voided_at is null
      and k.organization_id = l.organization_id and k.id = l.category_id;
  update public.category_licenses set voided_at = now()
    where organization_id = v.organization_id and order_id = v.id and voided_at is null;
  if v.kind = 'start_license' then
    -- La organización regresa a «creada, sin pagar»: su dueño puede volver a comprar desde el alta.
    delete from app.organizer_signup where organization_id = v.organization_id;
    update public.subscriptions set status = 'incomplete' where organization_id = v.organization_id and status = 'active';
  end if;
end;
$$;

-- Volver a comprar la licencia inicial: ahora las anuladas se conservan como historial.
create or replace function public.start_license(p_organization text, p_total_cents bigint, p_org uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); org uuid := p_org; plan public.plans%rowtype; league uuid; v_paid_with text;
begin
  if u is null or exists(select from app.pending_legal(true)) or not app.billing_open() then
    raise exception 'Compra no disponible por ahora.' using errcode='42501';
  end if;
  if not app.email_confirmed() then
    raise exception 'Confirma tu correo antes de comprar.' using errcode='42501', hint='email_not_confirmed';
  end if;
  select * into plan from public.plans where id='silkka_pro' and is_active;
  if not found or plan.category_price_cents<=0 or p_total_cents is distinct from plan.category_price_cents::bigint then
    raise exception 'El precio cambió. Recarga la página.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('orgs:'||u::text,0));
  if org is null then
    if public.signup_progress() <> '{}'::jsonb then raise exception 'Ya tienes un alta en curso. Recarga la página.'; end if;
    org := public.create_organization(p_organization,'org-'||gen_random_uuid()::text,'silkka_pro');
  elsif not app.has_org_role(org,array['owner']::public.org_role[])
    or exists(select from app.organizer_signup where organization_id=org)
    or exists(select from public.category_licenses where organization_id=org and voided_at is null) then
    raise exception 'Alta no disponible.' using errcode='42501';
  end if;
  perform 1 from public.subscriptions s join public.organizations o on o.id=s.organization_id
    where s.organization_id=org and o.status='active' and s.provider='simulated' and s.status='incomplete'
      and s.plan_id='silkka_pro' for update of s;
  if not found then raise exception 'Verifica el estado de la compra.' using errcode='42501'; end if;
  v_paid_with := app.charge('start_license', org, plan.category_price_cents);
  perform app.issue_license(org,u,plan.category_price_cents);
  update public.subscriptions set status='active' where organization_id=org;
  select id into league from public.leagues where organization_id=org and status='active' order by created_at limit 1;
  insert into app.organizer_signup(organization_id,creator,league_id,step)
    values(org,u,coalesce(league,gen_random_uuid()),1);
  insert into public.audit_log(organization_id,actor_id,action,entity,entity_id,data)
    values(org,u,'license.'||v_paid_with,'organizations',org::text,jsonb_build_object('total_cents',p_total_cents));
  return org;
end;
$$;

-- El superadmin decide. Devuelve removed, kept, settled o «changed» si Stripe reporta otro importe.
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

  -- #3 El reembolso falló y se devolvió el dinero por otro medio. La decisión original se conserva.
  if p_action = 'settle' then
    update public.payment_orders set settled_at = now(), settled_by = auth.uid(), settled_note = v_note, settled_cents = coalesce(refunded_cents, 0)
    where id = v.id;
    perform app.payment_audit(v, 'payment.debt_settled', 'admin', jsonb_build_object('refunded_cents', v.refunded_cents));
    return 'settled';
  end if;

  if p_action = 'remove' then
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

-- ── #8 #14 Revisión automática ──────────────────────────────────────────────────────────────
create table app.payment_runs (
  id boolean primary key default true check (id),
  last_ok timestamptz,
  failing_since timestamptz
);
alter table app.payment_runs enable row level security;
alter table app.payment_runs force row level security;
revoke all on app.payment_runs from public, anon, authenticated, service_role;
insert into app.payment_runs default values;

create or replace function app.reconcile_order(p_order uuid) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_hint text;
begin
  select * into v from public.payment_orders where id = p_order and next_check_at <= now() for update skip locked;
  if not found then return 'skipped'; end if;
  v.checks := v.checks + 1;
  update public.payment_orders set checked_at = now(), checks = v.checks, next_check_at = app.payment_next_check(v) where id = v.id;
  begin
    if v.status = 'pending' then
      if v.stripe_session_id is null then
        update public.payment_orders set status = 'expired' where id = v.id;
      else
        perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'system');
      end if;
    else
      perform app.sync_refund(v.id, 'system');
    end if;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    if v_hint = 'stripe_not_found' then
      -- La cuenta de Stripe ya no la conoce y su plazo pasó: nadie puede pagarla.
      update public.payment_orders set status = 'expired', last_error = null where id = v.id and status = 'pending' and expires_at < now();
      return 'not_found';
    end if;
    -- Falla general (sin conexión, llave rechazada, Stripe saturado): no gasta un intento.
    if v_hint in ('stripe_unavailable', 'stripe_not_ready') then
      update public.payment_orders set checks = v.checks - 1, next_check_at = now() + interval '10 minutes' where id = v.id;
      return 'stop';
    end if;
    -- Falla de esta orden: gasta el intento, queda a la vista y se sigue con las demás.
    update public.payment_orders set last_error = coalesce(last_error, 'No se pudo consultar a Stripe.') where id = v.id;
    return 'failed';
  end;
  return 'ok';
end;
$$;

create or replace procedure app.reconcile_payments(p_limit integer default 10)
language plpgsql
as $$
declare v_id uuid; v_result text;
begin
  if app.stripe_key() is null then return; end if;
  for i in 1..p_limit loop
    v_id := null;
    select id into v_id from public.payment_orders where next_check_at <= pg_catalog.now()
      order by next_check_at limit 1 for update skip locked;
    exit when v_id is null;
    v_result := app.reconcile_order(v_id);
    commit;
    exit when v_result = 'stop';
  end loop;
  -- Sin nada que revisar no se sabe si Stripe contesta: se conserva lo último que se supo.
  if v_result = 'stop' then
    update app.payment_runs set failing_since = coalesce(failing_since, pg_catalog.now());
  elsif v_result is not null then
    update app.payment_runs set failing_since = null, last_ok = pg_catalog.now();
  end if;
end;
$$;

-- #15 Los pagos sin orden no se purgan; del historial de pg_cron solo se borra lo nuestro.
select cron.schedule('silkka-limpieza', '17 9 * * *', $job$
  delete from cron.job_run_details where start_time < now() - interval '7 days' and jobid in (select jobid from cron.job where jobname like 'silkka-%');
  delete from app.stripe_events where received_at < now() - interval '180 days' and result <> 'unknown_paid';
$job$);

create or replace function public.admin_payment_monitor() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_last timestamptz; v_active boolean; r app.payment_runs; v_problem text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  select max(d.end_time) into v_last from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where j.jobname = 'silkka-pagos' and d.status = 'succeeded';
  select coalesce(bool_or(active), false) into v_active from cron.job where jobname = 'silkka-pagos';
  select * into r from app.payment_runs;
  v_problem := case
    when app.billing_mode() = 'stripe_test' and app.stripe_key() is null then 'key'
    when not v_active or v_last is null or v_last < now() - interval '15 minutes' then 'stopped'
    when r.failing_since < now() - interval '15 minutes' then 'stripe'
    when exists (select from public.payment_orders where next_check_at < now() - interval '1 hour') then 'late' end;
  return jsonb_build_object('last_run', v_last, 'last_stripe', r.last_ok, 'ok', v_problem is null, 'problem', v_problem);
end;
$$;

-- ── #16 Durante una renovación valen la contraseña nueva y la anterior ───────────────────────
create or replace function app.stripe_worker_ok() returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when count(t.token) = 0 then not app.security_enforced()
    else coalesce(bool_or(extensions.digest(h.sent, 'sha256') = extensions.digest(t.token, 'sha256')), false) end
  from (select left(nullif(current_setting('request.headers', true), '')::json ->> 'x-silkka-worker', 200) as sent) h
    left join lateral (select nullif(decrypted_secret, '') as token from vault.decrypted_secrets
      where name in ('stripe_worker_token', 'stripe_worker_token_anterior')) t on true
$$;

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
  v_intent text;
begin
  -- #6 Descartes baratos primero: tamaño en bytes y fecha (Stripe firma «t.payload»; hasta 5 min).
  v_t := case when octet_length(p_signature) <= 2000 then substring(p_signature from '(?:^|,)t=([0-9]{1,12})(?:,|$)') end;
  if p_payload is null or octet_length(p_payload) > 262144 or v_t is null
     or abs(extract(epoch from now()) - v_t::bigint) > 300 then
    raise exception 'Firma no válida.' using errcode = '42501', hint = 'bad_signature';
  end if;
  -- Solo entra lo que reenvía nuestro Worker: quien llame directo a la BD no pasa de aquí.
  if not app.stripe_worker_ok() then
    raise exception 'Origen no válido.' using errcode = '42501', hint = 'bad_origin';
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

  -- Reembolsos: el aviso solo adelanta la revisión. El importe siempre se le pregunta a Stripe, fuera
  -- del webhook, para responderle rápido y no depender del orden de los avisos.
  if v_type in ('charge.refunded', 'refund.created', 'refund.updated', 'refund.failed') then
    v_intent := substring(e -> 'data' -> 'object' ->> 'payment_intent' from '^pi_[A-Za-z0-9_]{1,200}$');
    update public.payment_orders set next_check_at = now(), checks = 0 where stripe_payment_intent = v_intent returning id into v_order;
    update app.stripe_events set order_id = v_order, result = case when v_order is null then 'unknown_refund' else 'refund_queued' end
    where id = v_event.id;
    return jsonb_build_object('ok', true);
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
      -- #13 Es definitivo: esa sesión ya no se puede pagar. Se libera la compra.
      update public.payment_orders set status = 'expired', last_error = 'Stripe reportó que el pago no se completó.' where id = v.id;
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

-- ── Compras ─────────────────────────────────────────────────────────────────────────────────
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
  if v_free then return jsonb_build_object('status', 'free'); end if;
  if v_amount is null or v_amount < 1000 then
    raise exception 'Importe no válido para pagar con tarjeta.' using errcode = '22023';
  end if;

  -- #3 Antes de abrir otro pago se resuelve el que ya exista para el mismo destino.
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
      begin
        v_state := app.close_checkout(v_prev.id, 'system');
      exception when sqlstate 'P0001' then
        get stacked diagnostics v_msg = message_text;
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
    -- `checked` en falso: esta vez no se le pudo preguntar a Stripe, así que no se afirma nada del pago.
    if v.checked_at > now() - interval '3 seconds' or (v.status = 'pending' and v.stripe_session_id is null) then
      return jsonb_build_object('status', 'pending', 'kind', v.kind, 'checked', false);
    end if;
    update public.payment_orders set checked_at = now() where id = v.id;
    begin
      if v.status = 'pending' then
        s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
        perform app.order_from_session(v.id, s, 'return');
        select * into v from public.payment_orders where id = v.id;
      end if;
    exception when sqlstate 'P0001' then
      update public.payment_orders set last_error = 'No se pudo consultar a Stripe.' where id = v.id and last_error is null;
      return jsonb_build_object('status', 'pending', 'kind', v.kind, 'checked', false);
    end;
    -- #1 Nada se entrega sin comprobar que no se haya reembolsado. Si no se puede, el pago queda por aplicar.
    if v.status = 'paid' then
      begin
        perform app.sync_refund(v.id, 'return');
      exception when sqlstate 'P0001' then
        update public.payment_orders set last_error = 'No se pudo consultar a Stripe.' where id = v.id and last_error is null;
        return jsonb_build_object('status', 'pending', 'kind', v.kind, 'checked', false);
      end;
    end if;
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
  -- Una compra entregada sigue entregada aunque tenga un reembolso, salvo que Silkka la haya retirado.
  return jsonb_build_object('status', case when v.delivery_decision = 'removed' or (v.status <> 'applied' and v.refund_status is not null)
      then 'void' else v.status end, 'kind', v.kind,
    'result', case when v.status = 'applied' and v.delivery_decision is distinct from 'removed' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;

-- ── Superadmin ──────────────────────────────────────────────────────────────────────────────
drop function public.admin_payment_orders(text, integer, timestamptz, uuid);
create function public.admin_payment_orders(p_status text default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, paid_cents bigint, refund_status text, refunded_cents bigint,
               refunded_at timestamptz, payment_ref text, overdue boolean, can_check boolean,
               buyer_deleted boolean, needs_decision boolean, remove_block text, delivery_decision text, decision_note text, decided_at timestamptz,
               refund_open integer, settled_at timestamptz, settled_note text)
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
      o.refund_open, o.settled_at, o.settled_note
    from public.payment_orders o
    cross join lateral (select o.status = 'pending' and coalesce(o.expires_at < now() - interval '10 minutes', true) as overdue,
      app.needs_decision(o) as decide) x
    left join public.organizations org on org.id = o.organization_id
    left join auth.users u on u.id = o.user_id
    where (p_status is null or o.status = p_status
       or (p_status = 'attention' and (o.status = 'paid' or (o.refund_status = 'pending' and o.status <> 'applied') or x.decide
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

-- #15 También los que llegaron sin un identificador de orden.
create or replace function public.admin_unmatched_payments() returns table (event_id text, session_id text, order_id uuid, received_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  return query select e.id, e.session_id, e.order_id, e.received_at from app.stripe_events e
    where e.result = 'unknown_paid' and e.received_at > now() - interval '90 days'
    order by e.received_at desc limit 20;
end;
$$;

-- #4 #17 Cualquier cobro se puede volver a revisar, y un intento fallido también cuenta para el intervalo.
create or replace function public.admin_check_payment_order(p_order uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_msg text;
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
  begin
    if v.status <> 'pending' and v.stripe_payment_intent is not null then
      perform app.sync_refund(v.id, 'admin');
    elsif v.stripe_session_id is not null then
      perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'admin');
    end if;
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_msg = message_text;
    return jsonb_build_object('status', v.status, 'refund', v.refund_status, 'error', left(v_msg, 300));
  end;
  select * into v from public.payment_orders where id = v.id;
  return jsonb_build_object('status', v.status, 'refund', v.refund_status);
end;
$$;
