-- Player Plus se anuncia como «Próximamente» (pedido del propietario, 2026-12-22).
-- La pantalla ya lo mostraba según esta marca, pero la función aún dejaba activarlo: la barrera va en la BD.
-- Para abrirlo: superadmin → Beneficios y tienda → Editar Player Plus → quitar «Próximamente».

CREATE OR REPLACE FUNCTION public.activate_player_plus()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_athlete uuid;
  v_price bigint;
  v_id uuid;
begin
  if not app.player_plus_eligible(v_user) then
    raise exception using errcode = '42501', message = 'Player Plus está disponible para mayores de 18 años';
  end if;
  select a.id into strict v_athlete from public.athletes a where a.user_id = v_user;
  perform pg_advisory_xact_lock(hashtextextended('player_plus:' || v_user::text, 0));

  if not exists (select 1 from public.wellness_consents c
    where c.user_id = v_user and c.document_id = app.current_wellness_document()) then
    raise exception using errcode = '42501', message = 'Acepta los términos de responsabilidad vigentes';
  end if;
  if not exists (select 1 from public.wellness_readiness r where r.user_id = v_user) then
    raise exception using errcode = '42501', message = 'Registra tu declaración de aptitud';
  end if;
  if (select s.value from public.platform_settings s where s.key = 'billing.mode')
      is distinct from '"simulated"'::jsonb then
    raise exception using errcode = '42501', message = 'La activación simulada no está disponible';
  end if;
  select b.membership_price_cents into v_price from public.benefit_programs b
    where b.id = 'player_plus' and b.is_active and not b.coming_soon
      and (b.valid_from is null or b.valid_from <= current_date)
      and (b.valid_until is null or b.valid_until >= current_date);
  if v_price is null then
    raise exception using errcode = '42501', message = 'Player Plus no está disponible';
  end if;

  select id into v_id from public.player_plus_memberships where user_id = v_user;
  if app.has_player_plus() then return v_id; end if;

  insert into public.player_plus_memberships (user_id, athlete_id, price_cents, current_period_end)
  values (v_user, v_athlete, v_price, now() + interval '30 days')
  on conflict (user_id) do update
    set athlete_id = excluded.athlete_id, status = 'active', price_cents = excluded.price_cents,
        started_at = excluded.started_at, current_period_end = excluded.current_period_end, cancelled_at = null
  returning id into v_id;
  return v_id;
end
$function$;

revoke all on function public.activate_player_plus() from public, anon;
grant execute on function public.activate_player_plus() to authenticated;

update public.benefit_programs set coming_soon = true where id = 'player_plus';
