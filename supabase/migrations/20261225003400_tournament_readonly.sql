-- El último día es inclusivo en la zona de la organización. Se puede preparar
-- el calendario antes del inicio. El cierre administrativo sigue disponible al vencer.
create function app.require_tournament_write(p_org uuid,p_competition uuid,p_category uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare expired boolean;
begin
  select c.ends_on < (now() at time zone o.timezone)::date into expired
    from public.competitions c join public.organizations o on o.id=c.organization_id
    where c.organization_id=p_org and c.id=p_competition for share of c;
  if expired or exists (select from public.tournament_letters l where l.organization_id=p_org
    and l.competition_id=p_competition and (l.category_id is null or l.category_id=p_category)) then
    raise exception 'Licencia vencida o deshabilitada. Solo puedes consultar el historial.'
      using errcode='23514', hint='tournament_readonly';
  end if;
end;
$$;

create function app.guard_tournament_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='competitions' then
    if tg_op='DELETE' then
      perform app.require_tournament_write(old.organization_id,old.id);
      return old;
    end if;
    if new.finished_at is not distinct from old.finished_at then
      perform app.require_tournament_write(old.organization_id,old.id);
    elsif exists (select from public.tournament_letters where organization_id=old.organization_id
      and competition_id=old.id and category_id is null) then
      raise exception 'Torneo deshabilitado por Silkka.' using errcode='23514',hint='tournament_readonly';
    end if;
  elsif tg_table_name='tournament_categories' then
    perform app.require_tournament_write(new.organization_id,new.competition_id,new.id);
  else
    perform app.require_tournament_write(new.organization_id,new.competition_id,new.category_id);
  end if;
  return new;
end;
$$;
create trigger tournament_write before update or delete on public.competitions
  for each row execute function app.guard_tournament_write();
create trigger category_write before insert or update of paid_at,price_cents on public.tournament_categories
  for each row execute function app.guard_tournament_write();
create trigger category_team_write before insert or update on public.tournament_category_teams
  for each row execute function app.guard_tournament_write();
create trigger category_player_write before insert or update on public.tournament_category_players
  for each row execute function app.guard_tournament_write();

-- D-14 modela los partidos por torneo. Si un club participa en dos categorías,
-- puede seguir jugando por la que conserva licencia.
create function app.match_category_disabled(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.tournament_category_teams t
    left join public.tournament_letters l on l.organization_id=t.organization_id and l.competition_id=t.competition_id and l.category_id=t.category_id
    where t.organization_id=(m).organization_id and t.competition_id=(m).competition_id
      and t.team_id in ((m).home_team_id,(m).away_team_id)
    group by t.team_id having bool_and(l.id is not null))
$$;
revoke all on function app.match_category_disabled(public.matches) from public,anon,authenticated,service_role;

create function app.check_match_term(m public.matches) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_tournament_write(m.organization_id,m.competition_id);
  if app.match_category_disabled(m) then
    raise exception 'La categoría está deshabilitada por Silkka.' using errcode='23514',hint='tournament_readonly';
  end if;
end;
$$;

create function app.guard_match_term() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype;
begin
  if tg_table_name='matches' then
    if tg_op<>'INSERT' then perform app.check_match_term(old::public.matches); end if;
    if tg_op='INSERT' or (tg_op='UPDATE' and (old.competition_id,old.home_team_id,old.away_team_id)
        is distinct from (new.competition_id,new.home_team_id,new.away_team_id)) then
      perform app.check_match_term(new::public.matches);
    end if;
    if tg_op<>'DELETE' then
      if new.scheduled_at is not null and (tg_op='INSERT' or new.scheduled_at is distinct from old.scheduled_at
          or new.competition_id is distinct from old.competition_id) and exists (
        select from public.competitions c join public.organizations o on o.id=c.organization_id
        where c.organization_id=new.organization_id and c.id=new.competition_id
          and (new.scheduled_at at time zone o.timezone)::date not between c.starts_on and c.ends_on) then
        raise exception 'Programa el partido dentro de las fechas del torneo.' using errcode='23514';
      end if;
    end if;
  else
    for m in select * from public.matches where (organization_id, id) in
      ((old.organization_id,old.match_id),(new.organization_id,new.match_id))
    loop
      perform app.check_match_term(m);
    end loop;
  end if;
  return coalesce(new,old);
end;
$$;
create trigger match_access_term before insert or update or delete on public.matches
  for each row execute function app.guard_match_term();
create trigger event_term before insert or update or delete on public.match_events
  for each row execute function app.guard_match_term();
create trigger checkin_term before insert or update or delete on public.match_checkins
  for each row execute function app.guard_match_term();

create or replace function app.require_licensed_teams() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.subscriptions where organization_id=new.organization_id and plan_id='silkka_pro')
    then return new; end if;
  if tg_table_name='matches' then
    if (select count(distinct t.team_id) from public.tournament_category_teams t
      where t.organization_id=new.organization_id and t.competition_id=new.competition_id
        and t.team_id in (new.home_team_id,new.away_team_id))<>2 then
      raise exception 'Inscribe ambos equipos en categorías con licencia de este torneo.' using errcode='23514',hint='category_unpaid';
    end if;
  elsif not exists (select 1 from public.players p
    join public.tournament_category_teams t on t.organization_id=p.organization_id and t.team_id=p.team_id
    join public.competitions c on c.organization_id=t.organization_id and c.id=t.competition_id
    join public.organizations o on o.id=c.organization_id
    where p.organization_id=new.organization_id and p.id=new.player_id and c.status='active' and c.finished_at is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and not exists (select from public.tournament_letters l where l.organization_id=t.organization_id
        and l.competition_id=t.competition_id and (l.category_id is null or l.category_id=t.category_id))
    for share of c) then
    raise exception 'El equipo necesita una categoría con licencia vigente.' using errcode='23514',hint='category_unpaid';
  end if;
  return new;
end;
$$;
revoke all on function app.require_tournament_write(uuid,uuid,uuid),app.guard_tournament_write(),
  app.check_match_term(public.matches),app.guard_match_term(),app.fixed_tournament_dates(),app.protect_tournament_record()
  from public,anon,authenticated,service_role;

-- La API de Partidos solo necesita saber qué filas no permiten cambios.
create function public.readonly_matches(p_org uuid) returns table(match_id uuid)
language sql stable security definer set search_path = '' as $$
  select m.id from public.matches m
    join public.competitions c on c.organization_id=m.organization_id and c.id=m.competition_id
    join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and (app.can(p_org,'sports.manage') or app.can(p_org,'results.manage'))
      and (c.ends_on < (now() at time zone o.timezone)::date or exists (
        select from public.tournament_letters l where l.organization_id=p_org and l.competition_id=c.id and l.category_id is null)
        or app.match_category_disabled(m))
$$;
revoke all on function public.readonly_matches(uuid) from public,anon;
grant execute on function public.readonly_matches(uuid) to authenticated;

create or replace function app.can_access_cover(p_name text, p_write boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.competitions c join public.organizations o on o.id=c.organization_id
    where c.id = app.photo_path_id(p_name, 2)
      and p_name = c.organization_id::text || '/' || c.id::text || '/cover'
      and app.can_as_admin(c.organization_id, 'sports.manage')
      and (not p_write or (app.org_is_writable(c.organization_id) and c.status = 'active' and c.finished_at is null
        and c.ends_on >= (now() at time zone o.timezone)::date and not exists (
          select from public.tournament_letters l where l.organization_id=c.organization_id
            and l.competition_id=c.id and l.category_id is null))))
$$;

-- Cerrar no reescribe los partidos que ya pasaron a solo lectura.
create or replace function public.finish_competition(p_competition uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_comp public.competitions%rowtype;
  v_cancelled integer := 0;
  v_expired boolean;
begin
  select * into v_comp from public.competitions where id = p_competition;
  if not found or not app.can(v_comp.organization_id, 'sports.manage') then
    raise exception 'Torneo no encontrado o sin autorización' using errcode = '42501';
  end if;
  if not app.org_is_writable(v_comp.organization_id) then
    raise exception 'Suscripción en solo lectura' using errcode = 'P0001', hint = 'subscription_not_writable';
  end if;
  select * into v_comp from public.competitions where id = p_competition for update;
  if v_comp.finished_at is not null then
    return 0;
  end if;
  select v_comp.ends_on < (now() at time zone o.timezone)::date into v_expired
    from public.organizations o where o.id=v_comp.organization_id;
  if not v_expired then
    if exists (select from public.matches m where m.competition_id=p_competition
      and m.status in ('in_progress','submitted') and not app.match_category_disabled(m)) then
      raise exception 'Hay partidos en juego o actas por revisar en este torneo. Termínalos antes de cerrarlo'
        using errcode='P0001', hint='competition_pending_matches';
    end if;
    perform set_config('silkka.result_rpc', 'on', true);
    update public.matches m set status='cancelled'
      where m.competition_id=p_competition and m.status in ('scheduled','suspended')
        and not app.match_category_disabled(m);
    get diagnostics v_cancelled = row_count;
    perform set_config('silkka.result_rpc', 'off', true);
  end if;
  perform set_config('silkka.playoff_rpc', 'on', true);
  update public.competitions set finished_at = now() where id = p_competition;
  perform set_config('silkka.playoff_rpc', 'off', true);
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, data)
  values (v_comp.organization_id, auth.uid(), 'competition.finish', 'competitions', p_competition,
          jsonb_build_object('cancelled_matches', v_cancelled));
  return v_cancelled;
end;
$$;
