-- T-11c · Pendientes de pagos antes de cobros reales (todo sigue en modo de prueba).
--
-- 1. Reembolsos: Stripe avisa (`charge.refunded`, `refund.*`) y la orden se revisa sola.
-- 2. Reembolso de algo ya entregado: queda registrado y el superadmin decide si se retira lo comprado
--    (solo si no se ha usado) o se deja como está. Nunca se retira nada en automático.
-- 3. Revisión automática (pg_cron, dentro de la misma BD y sin costo) de pagos atorados y reembolsos.
-- 4. El webhook solo acepta lo que reenvía nuestro Worker (`stripe_worker_token` en el Vault).
-- 5. Las órdenes se conservan aunque se borre la cuenta de quien pagó.

-- ── Datos ───────────────────────────────────────────────────────────────────────────────
-- 5. Sin la persona, la orden conserva importe, fecha, organización y referencia de Stripe.
alter table public.payment_orders drop constraint payment_orders_user_id_fkey;
alter table public.payment_orders alter column user_id drop not null;
alter table public.payment_orders add constraint payment_orders_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.payment_orders
  add column next_check_at timestamptz,
  add column checks integer not null default 0,
  add column delivery_decision text check (delivery_decision in ('removed', 'kept')),
  add column decision_note text check (char_length(decision_note) between 3 and 300),
  add column decided_at timestamptz,
  add column decided_by uuid references auth.users (id) on delete set null,
  add column decided_cents bigint check (decided_cents >= 0);
create index payment_orders_next_check on public.payment_orders (next_check_at) where next_check_at is not null;
create index payment_orders_applied_refund on public.payment_orders (created_at desc) where status = 'applied' and refunded_cents > 0;
create unique index payment_orders_payment_intent on public.payment_orders (stripe_payment_intent) where stripe_payment_intent is not null;

-- ── 3. Cuándo toca revisar cada orden ───────────────────────────────────────────────────
-- null = no hace falta. Los intervalos crecen y hay un tope: después queda en «Requieren atención».
create function app.payment_next_check(v public.payment_orders) returns timestamptz
language sql stable set search_path = ''
as $$
  select now() + case
    when v.status = 'pending' and v.checks < 12 then
      coalesce((array['10 minutes', '25 minutes', '1 hour', '3 hours', '6 hours'])[v.checks + 1], '1 day')::interval
    -- Una compra entregada solo se revisa cuando Stripe avisa, y mientras un reembolso siga en proceso.
    when v.status = 'applied' and v.refund_status is null and v.checks between 1 and 2 then interval '1 hour'
    when v.status = 'applied' and (v.refund_status is distinct from 'pending' or v.refunded_cents > 0) then null
    when (v.status = 'paid' or v.refund_status = 'pending') and v.checks < 30 then
      case when v.checks = 0 and v.refund_status = 'pending' then interval '1 hour' else interval '1 day' end
  end
$$;
revoke all on function app.payment_next_check(public.payment_orders) from public, anon, authenticated, service_role;

create function app.payment_schedule() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.status, new.refund_status, new.refunded_cents) is distinct from (old.status, old.refund_status, old.refunded_cents) then
    new.checks := 0;
    new.next_check_at := app.payment_next_check(new);
  end if;
  return new;
end;
$$;
revoke all on function app.payment_schedule() from public, anon, authenticated, service_role;
create trigger payment_orders_schedule before insert or update of status, refund_status, refunded_cents on public.payment_orders
  for each row execute function app.payment_schedule();
update public.payment_orders o set next_check_at = app.payment_next_check(o);

-- ── 1 y 2. Reembolsos según Stripe, también de compras ya entregadas ────────────────────
-- Una orden pagada con cualquier reembolso ya no se aplica. Una aplicada no cambia de estado.
create or replace function app.sync_refund(p_order uuid, p_via text) returns text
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
  if coalesce(v.stripe_payment_intent, '') !~ '^pi_[A-Za-z0-9_]+$' then return v.refund_status; end if;
  b := app.stripe_request('GET', '/v1/refunds?limit=100&payment_intent=' || v.stripe_payment_intent);
  if jsonb_typeof(b -> 'data') is distinct from 'array' then
    raise exception 'Stripe respondió algo inesperado.' using errcode = 'P0001', hint = 'stripe_error';
  end if;
  select coalesce(sum((r ->> 'amount')::numeric) filter (where r ->> 'status' = 'succeeded'), 0)::bigint,
    count(*) filter (where r ->> 'status' in ('succeeded', 'pending', 'requires_action'))
  into v_sum, v_open
  from jsonb_array_elements(b -> 'data') r
  where r ->> 'payment_intent' = v.stripe_payment_intent and jsonb_typeof(r -> 'amount') = 'number';
  if v_open = 0 and v.refund_status is null then return null; end if;

  v_state := case
    when v_sum > 0 and v_sum >= coalesce(v.paid_cents, v.amount_cents) then 'done'
    when v_open > 0 or v.status <> 'applied' then 'pending' end;
  update public.payment_orders set refund_status = v_state, refunded_cents = v_sum,
    refunded_at = case when v_state = 'done' then coalesce(refunded_at, now()) end,
    -- Un reembolso puede fallar días después de darse por hecho: el dinero vuelve a la cuenta de Stripe.
    last_error = case when v_sum < coalesce(v.refunded_cents, 0) then 'Stripe reportó que un reembolso no se completó. Revísalo en su panel.' end,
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

-- Falta decidir qué hacer con lo entregado: hay dinero devuelto que el superadmin no ha visto, o se
-- retiró la compra y después el reembolso no se completó.
create function app.needs_decision(v public.payment_orders) returns boolean
language sql immutable set search_path = ''
as $$
  select v.status = 'applied' and case v.delivery_decision
    when 'removed' then coalesce(v.refunded_cents, 0) < v.decided_cents
    else coalesce(v.refunded_cents, 0) > coalesce(v.decided_cents, 0) end
$$;
revoke all on function app.needs_decision(public.payment_orders) from public, anon, authenticated, service_role;

-- Por qué NO se puede retirar lo comprado; null = se puede. Regla: solo un reembolso completo de algo sin usar.
-- Las licencias de una orden son las que nacieron en la misma transacción que la aplicó.
create function app.delivery_block(v public.payment_orders) returns text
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
    return (select 'Ya se usaron credenciales de este paquete: quedan ' || greatest(v_free, 0) || ' de ' || quantity || ' sin asignar.'
      from public.credential_purchases where id = v.result_id and v_free < quantity);
  elsif v.kind = 'extra_competition' then
    return case when not exists (select from public.competition_extras where id = v.result_id and organization_id = v.organization_id
      and status = 'paid' and used_at is null) then 'El torneo extra ya se usó.' end;
  end if;

  select count(*) into v_licenses from public.category_licenses l
    where l.organization_id = v.organization_id and l.purchased_at = v.applied_at and l.voided_at is null;
  if v_licenses = 0 or v_licenses <> (case when v.kind = 'finish_signup' then (v.params ->> 'p_quantity')::integer - 1 else 1 end) then
    return 'La licencia ya no está activa.';
  end if;
  if exists (select from public.category_licenses l where l.organization_id = v.organization_id and l.purchased_at = v.applied_at
      and l.voided_at is null and l.redeemed_at is not null) then
    return 'Ya se canjeó un código para regalar de esta compra.';
  end if;
  if exists (select from public.category_licenses l
      join public.competitions c on c.organization_id = l.organization_id and c.id = l.competition_id
      join public.organizations o on o.id = l.organization_id
      where l.organization_id = v.organization_id and l.purchased_at = v.applied_at and l.voided_at is null
        and (c.finished_at is not null or c.ends_on < (now() at time zone o.timezone)::date
          or exists (select from public.tournament_category_teams t where t.organization_id = l.organization_id and t.category_id = l.category_id)
          or exists (select from public.matches m where m.organization_id = l.organization_id and m.category_id = l.category_id)
          or exists (select from public.tournament_letters x where x.organization_id = l.organization_id
            and x.competition_id = l.competition_id and (x.category_id is null or x.category_id = l.category_id)))) then
    return 'La categoría ya tiene equipos o partidos, o su torneo ya terminó.';
  end if;
  if v.kind = 'start_license' and (
      exists (select from public.category_licenses l where l.organization_id = v.organization_id and l.purchased_at <> v.applied_at
        and (l.voided_at is null or l.redeemed_at is not null))
      or exists (select from public.tournament_categories k where k.organization_id = v.organization_id and k.paid_at is not null
        and not exists (select from public.category_licenses l where l.organization_id = k.organization_id and l.category_id = k.id
          and l.purchased_at = v.applied_at and l.voided_at is null))) then
    return 'Es la licencia inicial y la organización tiene otras categorías activas.';
  end if;
  return null;
end;
$$;
revoke all on function app.delivery_block(public.payment_orders) from public, anon, authenticated, service_role;

-- Deshace la entrega. Quien llama ya bloqueó la orden y comprobó `delivery_block`.
create function app.remove_delivery(v public.payment_orders) returns void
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
    from public.category_licenses l where l.organization_id = v.organization_id and l.purchased_at = v.applied_at and l.voided_at is null
      and k.organization_id = l.organization_id and k.id = l.category_id;
  update public.category_licenses set voided_at = now()
    where organization_id = v.organization_id and purchased_at = v.applied_at and voided_at is null;
  if v.kind = 'start_license' then
    -- La organización regresa a «creada, sin pagar»: su dueño puede volver a comprar desde el alta.
    delete from public.category_licenses where organization_id = v.organization_id;
    delete from app.organizer_signup where organization_id = v.organization_id;
    update public.subscriptions set status = 'incomplete' where organization_id = v.organization_id;
  end if;
end;
$$;
revoke all on function app.remove_delivery(public.payment_orders) from public, anon, authenticated, service_role;

-- El superadmin decide. Pide el código por correo y el importe reembolsado que vio.
create function public.admin_resolve_refund(p_order uuid, p_action text, p_note text, p_refunded bigint) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.payment_orders; v_note text := btrim(p_note); v_block text; v_decision text;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  if app.step_up_required() and app.step_up_verified_until() is null then
    raise exception 'Confirma el cambio con el código que te enviamos por correo.' using errcode = '42501', hint = 'verificacion_requerida';
  end if;
  if p_action is null or p_action not in ('remove', 'keep') then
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
  if p_action = 'remove' then
    if v.organization_id is not null then
      -- Los mismos candados que toman la compra y el uso de cada cosa.
      perform pg_advisory_xact_lock(hashtextextended(case v.kind when 'credentials' then 'credentials:' when 'extra_competition' then 'plan:'
        else 'credit:' end || v.organization_id, 0));
      perform 1 from public.competition_extras where id = v.result_id for update;
      perform 1 from public.category_licenses where organization_id = v.organization_id and purchased_at = v.applied_at order by id for update;
      perform 1 from public.tournament_categories where organization_id = v.organization_id and id in (
        select category_id from public.category_licenses where organization_id = v.organization_id and purchased_at = v.applied_at) order by id for update;
    end if;
    v_block := app.delivery_block(v);
    if v_block is not null then raise exception '%', v_block using errcode = 'P0001', hint = 'delivery_in_use'; end if;
    perform app.remove_delivery(v);
  end if;
  v_decision := case when p_action = 'remove' or v.delivery_decision = 'removed' then 'removed' else 'kept' end;
  update public.payment_orders set delivery_decision = v_decision, decision_note = v_note, decided_at = now(), decided_by = auth.uid(),
    decided_cents = coalesce(refunded_cents, 0)
  where id = v.id;
  perform app.payment_audit(v, case when p_action = 'remove' then 'payment.delivery_removed' else 'payment.delivery_kept' end, 'admin',
    jsonb_build_object('refunded_cents', v.refunded_cents));
  return v_decision;
end;
$$;
revoke all on function public.admin_resolve_refund(uuid, text, text, bigint) from public, anon, service_role;
grant execute on function public.admin_resolve_refund(uuid, text, text, bigint) to authenticated;

-- ── 3. Revisión automática ──────────────────────────────────────────────────────────────
-- Revisa una orden. 'stop' = Stripe no responde o rechaza la llave: no tiene caso seguir con las demás.
create function app.reconcile_order(p_order uuid) returns text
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
  exception when sqlstate 'P0001' then
    get stacked diagnostics v_hint = pg_exception_hint;
    if v_hint = 'stripe_not_found' then
      -- La cuenta de Stripe ya no la conoce y su plazo pasó: nadie puede pagarla.
      update public.payment_orders set status = 'expired', last_error = null where id = v.id and status = 'pending' and expires_at < now();
      return 'not_found';
    end if;
    -- Falla de conexión: no gasta un intento.
    update public.payment_orders set checks = v.checks - 1, next_check_at = now() + interval '10 minutes' where id = v.id;
    return 'stop';
  end;
  return 'ok';
end;
$$;
revoke all on function app.reconcile_order(uuid) from public, anon, authenticated, service_role;

-- Procedimiento (no función) para confirmar orden por orden: así no retiene filas mientras espera a Stripe.
create procedure app.reconcile_payments(p_limit integer default 10)
language plpgsql
as $$
declare v_id uuid; v_result text;
begin
  if app.stripe_key() is null then return; end if;
  for i in 1..p_limit loop
    select id into v_id from public.payment_orders where next_check_at <= pg_catalog.now()
      order by next_check_at limit 1 for update skip locked;
    exit when v_id is null;
    v_result := app.reconcile_order(v_id);
    commit;
    exit when v_result = 'stop';
  end loop;
end;
$$;
revoke all on procedure app.reconcile_payments(integer) from public, anon, authenticated, service_role;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('silkka-pagos', '*/2 * * * *', 'call app.reconcile_payments()');
-- Diario: historial de ejecuciones (7 días) y avisos de Stripe ya procesados (180 días; Stripe reintenta 3).
select cron.schedule('silkka-limpieza', '17 9 * * *', $job$
  delete from cron.job_run_details where start_time < now() - interval '7 days';
  delete from app.stripe_events where received_at < now() - interval '180 days';
$job$);

-- Para avisar en Pagos si la revisión automática se detiene.
create function public.admin_payment_monitor() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_last timestamptz;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo el superadmin.' using errcode = '42501';
  end if;
  select max(d.end_time) into v_last from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where j.jobname = 'silkka-pagos' and d.status = 'succeeded';
  return jsonb_build_object('last_run', v_last,
    'ok', coalesce(v_last > now() - interval '15 minutes', false)
      and not exists (select from public.payment_orders where next_check_at < now() - interval '1 hour'));
end;
$$;
revoke all on function public.admin_payment_monitor() from public, anon, service_role;
grant execute on function public.admin_payment_monitor() to authenticated;

-- ── 4. Solo nuestro Worker entrega avisos ───────────────────────────────────────────────
-- El Worker manda `x-silkka-worker`; se compara por hash con el Vault. En el sitio alojado
-- (`security_enforced`) es obligatorio. La firma de Stripe se sigue exigiendo siempre.
create function app.stripe_worker_ok() returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when t.token is null then not app.security_enforced()
    else coalesce(extensions.digest(h.sent, 'sha256') = extensions.digest(t.token, 'sha256'), false) end
  from (select (select nullif(decrypted_secret, '') from vault.decrypted_secrets where name = 'stripe_worker_token') as token) t,
    (select left(nullif(current_setting('request.headers', true), '')::json ->> 'x-silkka-worker', 200) as sent) h
$$;
revoke all on function app.stripe_worker_ok() from public, anon, authenticated, service_role;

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

-- ── 5. Compras: una orden sin persona sigue contando ─────────────────────────────────────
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
    if v.checked_at > now() - interval '3 seconds' or (v.status = 'pending' and v.stripe_session_id is null) then
      return jsonb_build_object('status', 'pending', 'kind', v.kind);
    end if;
    update public.payment_orders set checked_at = now() where id = v.id;
    begin
      if v.status = 'pending' then
        s := app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id);
        -- Un pago que nadie avisó y se retoma más tarde pudo reembolsarse mientras tanto.
        if app.order_from_session(v.id, s, 'return') = 'paid' and v.created_at < now() - interval '15 minutes' then
          perform app.sync_refund(v.id, 'return');
        end if;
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
  -- Una compra entregada sigue entregada aunque tenga un reembolso, salvo que Silkka la haya retirado.
  return jsonb_build_object('status', case when v.delivery_decision = 'removed' or (v.status <> 'applied' and v.refund_status is not null)
      then 'void' else v.status end, 'kind', v.kind,
    'result', case when v.status = 'applied' and v.delivery_decision is distinct from 'removed' then jsonb_build_object('id', v.result_id, 'org', v.organization_id) end);
end;
$$;

-- ── Superadmin ──────────────────────────────────────────────────────────────────────────
drop function public.admin_payment_orders(text, integer, timestamptz, uuid);
create function public.admin_payment_orders(p_status text default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, kind text, status text, amount_cents bigint, organization_id uuid, organization_name text,
               buyer_email text, created_at timestamptz, paid_at timestamptz, applied_at timestamptz, voided_at timestamptz,
               paid_via text, last_error text, void_reason text, paid_cents bigint, refund_status text, refunded_cents bigint,
               refunded_at timestamptz, payment_ref text, overdue boolean, can_check boolean,
               buyer_deleted boolean, needs_decision boolean, remove_block text, delivery_decision text, decision_note text, decided_at timestamptz)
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
      case when o.status in ('paid', 'applied') or o.refund_status = 'pending' then o.stripe_payment_intent is not null
           when o.status in ('pending', 'void') and o.refund_status is null then o.stripe_session_id is not null
           else false end,
      o.user_id is null, x.decide,
      case when x.decide then app.delivery_block(o) end,
      o.delivery_decision, o.decision_note, o.decided_at
    from public.payment_orders o
    cross join lateral (select o.status = 'pending' and coalesce(o.expires_at < now() - interval '10 minutes', true) as overdue,
      app.needs_decision(o) as decide) x
    left join public.organizations org on org.id = o.organization_id
    left join auth.users u on u.id = o.user_id
    where (p_status is null or o.status = p_status
       or (p_status = 'attention' and (o.status = 'paid' or (o.refund_status = 'pending' and o.status <> 'applied') or x.decide
           or (o.status = 'pending' and (o.last_error is not null or x.overdue)))))
      and (p_before is null or (o.created_at, o.id) < (p_before, coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by o.created_at desc, o.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke all on function public.admin_payment_orders(text, integer, timestamptz, uuid) from public, anon, service_role;
grant execute on function public.admin_payment_orders(text, integer, timestamptz, uuid) to authenticated;

create or replace function public.admin_check_payment_order(p_order uuid) returns jsonb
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
  if v.status in ('paid', 'applied') or v.refund_status = 'pending' then
    perform app.sync_refund(v.id, 'admin');
  elsif v.status in ('pending', 'void') and v.refund_status is null and v.stripe_session_id is not null then
    perform app.order_from_session(v.id, app.stripe_request('GET', '/v1/checkout/sessions/' || v.stripe_session_id), 'admin');
  end if;
  select * into v from public.payment_orders where id = v.id;
  return jsonb_build_object('status', v.status, 'refund', v.refund_status);
end;
$$;
