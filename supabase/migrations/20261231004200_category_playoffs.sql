-- T-45. La posición de un cruce es única dentro de su categoría. NULL conserva
-- la misma garantía en contratos anteriores sin categorías.
alter table public.tournament_categories
  add column playoff_seeds uuid[] check (cardinality(playoff_seeds) between 2 and 32),
  add column champion_team_id uuid,
  add column finished_at timestamptz,
  add constraint category_champion_fk foreign key (organization_id, champion_team_id)
    references public.teams (organization_id, id);

drop index public.matches_playoff_slot_uq;
create unique index matches_playoff_slot_uq
  on public.matches (competition_id, category_id, playoff_round, playoff_slot) nulls not distinct
  where playoff_round is not null;

-- Migrar solo si todo el cuadro pertenece a una categoría, incluidos los
-- sembrados con pase directo. No reasignar partidos ni tocar versiones de actas.
-- Si hay cruces mixtos o ambiguos, sigue vigente el cuadro histórico del torneo.
update public.tournament_categories t
   set playoff_seeds=c.playoff_seeds, champion_team_id=c.champion_team_id, finished_at=c.finished_at
  from public.competitions c
 where c.organization_id=t.organization_id and c.id=t.competition_id and c.playoff_seeds is not null
   and (select count(*) from public.tournament_category_teams e
         where e.organization_id=t.organization_id and e.competition_id=t.competition_id
           and e.category_id=t.id and e.team_id=any(c.playoff_seeds))=cardinality(c.playoff_seeds)
   and exists (select from public.matches m where m.competition_id=c.id and m.playoff_round is not null)
   and not exists (select from public.matches m where m.competition_id=c.id and m.playoff_round is not null
                   and m.category_id is distinct from t.id);

-- Bajo el bloqueo del ALTER incluir históricos vencidos, conservando las fechas
-- reales de inicio y cierre. No reabrir un torneo que ya se había dado por terminado.
alter table public.competitions disable trigger tournament_write;
update public.competitions c
   set playoff_seeds=null, champion_team_id=null
 where c.playoff_seeds is not null and exists (
   select from public.tournament_categories t join public.tournament_categories other
     on other.competition_id=t.competition_id and other.id<>t.id
   where t.competition_id=c.id and t.playoff_seeds is not null);
alter table public.competitions enable trigger tournament_write;

-- Al agregar la segunda categoría durante la liguilla deja de aplicar el
-- espejo de compatibilidad. La siembra original ya vive en la primera.
create function app.clear_single_playoff_mirror() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from public.tournament_categories t where t.competition_id=new.competition_id
             and t.id<>new.id and t.playoff_seeds is not null) then
    perform set_config('silkka.playoff_rpc','on',true);
    update public.competitions set playoff_seeds=null, playoff_started_at=null
      where organization_id=new.organization_id and id=new.competition_id
        and playoff_seeds is not null and finished_at is null;
    perform set_config('silkka.playoff_rpc','off',true);
  end if;
  return new;
end;
$$;
create trigger category_clear_playoff_mirror after insert on public.tournament_categories
  for each row execute function app.clear_single_playoff_mirror();

-- El organizador ya pasó por lock_competition_for_playoff (permiso deportivo,
-- organización escribible y bloqueo del torneo, igual que las altas de categorías).
create function app.resolve_playoff_category(p_org uuid, p_competition uuid, p_category uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ids uuid[];
  paid timestamptz;
begin
  if p_category is null then
    select array_agg(t.id) into ids from public.tournament_categories t
      where t.organization_id=p_org and t.competition_id=p_competition;
    if cardinality(ids)>1 then
      raise exception 'Elige una categoría para la liguilla.' using errcode='P0001', hint='category_required';
    end if;
    p_category := ids[1];
  end if;
  if p_category is not null then
    select t.paid_at into paid from public.tournament_categories t
      where t.organization_id=p_org and t.competition_id=p_competition and t.id=p_category for update;
    if not found then
      raise exception 'Categoría no disponible en este torneo.' using errcode='42501';
    end if;
    if paid is null then
      raise exception 'Primero activa la licencia de la categoría.' using errcode='23514', hint='category_unpaid';
    end if;
  end if;
  perform app.require_tournament_write(p_org,p_competition,p_category);
  return p_category;
end;
$$;

-- Evitar sobrecargas ambiguas en PostgREST al añadir el argumento opcional.
drop function public.start_playoffs(uuid,uuid[]);
drop function public.cancel_playoffs(uuid);
drop function app.playoff_advance(uuid);
drop function app.playoff_slot_winner(uuid,integer,integer);

-- El motor recibe las mismas semillas para todos los cruces, incluidos descansos.
-- Categoría nula dentro del motor identifica un cuadro global anterior a T-45.
create function app.playoff_slot_winner(p_competition uuid, p_round integer, p_slot integer,
  p_seeds uuid[], p_category uuid default null) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_order integer[];
  v_home uuid;
  v_away uuid;
begin
  if p_round=1 then
    v_order := app.seed_order(app.playoff_size(cardinality(p_seeds)));
    v_home := p_seeds[v_order[2*p_slot-1]];
    v_away := p_seeds[v_order[2*p_slot]];
    if v_home is null or v_away is null then return coalesce(v_home,v_away); end if;
  end if;
  return (select app.match_winner(m) from public.matches m
           where m.competition_id=p_competition and (p_category is null or m.category_id=p_category)
             and m.playoff_round=p_round and m.playoff_slot=p_slot);
end;
$$;

create function app.playoff_advance(p_competition uuid, p_category uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_comp public.competitions%rowtype;
  v_seeds uuid[];
  v_size integer;
  v_rounds integer;
  v_order integer[];
  v_home uuid;
  v_away uuid;
  v_created integer := 0;
  v_champion uuid;
  v_duration integer;
begin
  select * into v_comp from public.competitions where id=p_competition;
  -- Cuando se omite la categoría, solo un cuadro anterior sin dueño
  -- inequívoco puede avanzar con semillas globales.
  if p_category is null and (v_comp.playoff_seeds is null or exists (
      select from public.tournament_categories where competition_id=p_competition and playoff_seeds is not null)) then
    p_category := app.resolve_playoff_category(v_comp.organization_id,p_competition,null);
  end if;
  if p_category is null then
    v_seeds := v_comp.playoff_seeds;
  else
    select playoff_seeds into v_seeds from public.tournament_categories
      where organization_id=v_comp.organization_id and competition_id=p_competition and id=p_category
        and paid_at is not null for no key update;
    if not found then
      raise exception 'Se requiere una categoría con licencia.' using errcode='23514', hint='category_unpaid';
    end if;
  end if;
  if v_seeds is null then return 0; end if;
  perform app.require_tournament_write(v_comp.organization_id,p_competition,p_category);
  v_size := app.playoff_size(cardinality(v_seeds));
  v_rounds := round(log(2,v_size::numeric))::integer;
  v_order := app.seed_order(v_size);
  v_duration := nullif(v_comp.rules->>'match_duration_minutes','')::integer;

  perform set_config('silkka.playoff_rpc','on',true);
  for r in 1 .. v_rounds loop
    for s in 1 .. (v_size / (2 ^ r)::integer) loop
      continue when exists (select from public.matches m where m.competition_id=p_competition
        and (p_category is null or m.category_id=p_category) and m.playoff_round=r and m.playoff_slot=s);
      if r=1 then
        v_home := v_seeds[v_order[2*s-1]];
        v_away := v_seeds[v_order[2*s]];
      else
        v_home := app.playoff_slot_winner(p_competition,r-1,2*s-1,v_seeds,p_category);
        v_away := app.playoff_slot_winner(p_competition,r-1,2*s,v_seeds,p_category);
      end if;
      continue when v_home is null or v_away is null;
      insert into public.matches (organization_id,competition_id,category_id,round,stage,home_team_id,away_team_id,
                                  status,playoff_round,playoff_slot,duration_minutes)
      values (v_comp.organization_id,p_competition,p_category,r,'playoff',v_home,v_away,'scheduled',r,s,v_duration);
      v_created := v_created+1;
    end loop;
  end loop;

  v_champion := app.playoff_slot_winner(p_competition,v_rounds,1,v_seeds,p_category);
  update public.tournament_categories
     set champion_team_id=v_champion,
         finished_at=case when v_champion is not null then coalesce(finished_at,now()) end
   where competition_id=p_competition and id=p_category and champion_team_id is distinct from v_champion;
  -- Solo tienen semillas globales los contratos antiguos y la categoría única.
  update public.competitions
     set champion_team_id=v_champion,
         finished_at=case when v_champion is not null then coalesce(finished_at,now()) end
   where id=p_competition and playoff_seeds is not null and champion_team_id is distinct from v_champion;
  perform set_config('silkka.playoff_rpc','off',true);
  return v_created;
end;
$$;

create or replace function app.matches_playoff_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_next public.matches%rowtype;
  v_category uuid;
begin
  if new.playoff_round is null or app.match_winner(new) is not distinct from app.match_winner(old) then
    return new;
  end if;
  -- Serializar resultados simultáneos del mismo cuadro antes de leer al rival.
  select t.id into v_category from public.tournament_categories t
    where t.competition_id=new.competition_id and t.id=new.category_id and t.playoff_seeds is not null
    for no key update;
  if v_category is null and not exists (select from public.competitions c where c.id=new.competition_id
    and c.playoff_seeds is not null) then return new; end if;
  select * into v_next from public.matches
   where competition_id=new.competition_id and (v_category is null or category_id=v_category)
     and playoff_round=new.playoff_round+1 and playoff_slot=(new.playoff_slot+1)/2 for update;
  if found then
    if v_next.status<>'scheduled' or exists (select from public.match_events e where e.match_id=v_next.id)
       or exists (select from public.match_checkins k where k.match_id=v_next.id) then
      raise exception 'La siguiente ronda de la liguilla ya se jugó: corrige primero ese partido'
        using errcode='P0001', hint='playoff_next_played';
    end if;
    perform set_config('silkka.playoff_rpc','on',true);
    delete from public.matches where id=v_next.id;
    perform set_config('silkka.playoff_rpc','off',true);
  end if;
  perform app.playoff_advance(new.competition_id,v_category);
  return new;
end;
$$;

create function public.start_playoffs(p_competition uuid, p_seeds uuid[], p_category uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_comp public.competitions%rowtype;
  v_pending integer;
  v_valid integer;
  v_single boolean;
begin
  v_comp := app.lock_competition_for_playoff(p_competition);
  p_category := app.resolve_playoff_category(v_comp.organization_id,p_competition,p_category);
  if v_comp.format='knockout' then
    raise exception 'Este torneo ya es de eliminación directa' using errcode='P0001', hint='already_knockout';
  end if;
  if v_comp.playoff_seeds is not null or exists (select from public.tournament_categories t
      where t.id=p_category and t.playoff_seeds is not null) then
    raise exception 'La liguilla ya está armada' using errcode='P0001', hint='playoff_started';
  end if;
  if v_comp.status<>'active' or v_comp.finished_at is not null then
    raise exception 'El torneo ya terminó o está archivado.' using errcode='P0001', hint='competition_closed';
  end if;
  if p_seeds is null or cardinality(p_seeds) not between 2 and 32 or array_ndims(p_seeds)<>1
     or array_lower(p_seeds,1)<>1 or cardinality(p_seeds)<>(select count(distinct s) from unnest(p_seeds) s) then
    raise exception 'Elige de 2 a 32 equipos distintos para la liguilla' using errcode='22023';
  end if;
  -- Con una sola categoría, incluir también la fase regular histórica sin
  -- clasificar. La inscripción vigente sigue siendo obligatoria para cada semilla.
  v_single := not exists (select from public.tournament_categories
                           where competition_id=p_competition and id<>p_category);
  select count(*) into v_pending from public.matches
   where competition_id=p_competition and (v_single or category_id=p_category)
     and playoff_round is null and status in ('scheduled','in_progress','submitted','suspended');
  if v_pending>0 then
    raise exception 'Faltan % partido(s) de la fase regular por jugar, aprobar o cancelar', v_pending
      using errcode='P0001', hint='regular_pending';
  end if;
  perform 1 from public.teams t join public.seasons s on s.league_id=t.league_id and s.id=v_comp.season_id
   where t.id=any(p_seeds) and t.organization_id=v_comp.organization_id and t.status='active'
     and (p_category is null or exists (select from public.tournament_category_teams e
       where e.organization_id=t.organization_id and e.competition_id=p_competition
         and e.category_id=p_category and e.team_id=t.id))
     and exists (select from public.matches m where m.competition_id=p_competition
       and (v_single or m.category_id=p_category) and m.playoff_round is null
       and t.id in (m.home_team_id,m.away_team_id))
   order by t.id for share of t;
  get diagnostics v_valid = row_count;
  if v_valid<>cardinality(p_seeds) then
    raise exception 'Elige equipos activos que jugaron la fase regular y estén inscritos en esta categoría.'
      using errcode='22023';
  end if;

  update public.tournament_categories set playoff_seeds=p_seeds where id=p_category and competition_id=p_competition;
  if v_single then
    perform set_config('silkka.playoff_rpc','on',true);
    update public.competitions set playoff_seeds=p_seeds, playoff_started_at=now() where id=p_competition;
    perform set_config('silkka.playoff_rpc','off',true);
  end if;
  return app.playoff_advance(p_competition,p_category);
end;
$$;

create function public.cancel_playoffs(p_competition uuid, p_category uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_comp public.competitions%rowtype;
begin
  v_comp := app.lock_competition_for_playoff(p_competition);
  p_category := app.resolve_playoff_category(v_comp.organization_id,p_competition,p_category);
  if not exists (select from public.tournament_categories where id=p_category and playoff_seeds is not null) then
    if v_comp.playoff_seeds is null or exists (select from public.tournament_categories
         where competition_id=p_competition and id<>p_category) then
      raise exception 'No hay liguilla armada para esta categoría.' using errcode='P0001';
    end if;
    -- Cuadro previo sin categoría o con una sola y partidos históricos sin clasificar.
    p_category := null;
  end if;
  perform 1 from public.matches m where m.competition_id=p_competition and m.playoff_round is not null
    and (p_category is null or m.category_id=p_category) order by m.id for update;
  if exists (select from public.matches m where m.competition_id=p_competition and m.playoff_round is not null
      and (p_category is null or m.category_id=p_category)
      and (m.status<>'scheduled' or exists (select from public.match_events e where e.match_id=m.id)
           or exists (select from public.match_checkins k where k.match_id=m.id))) then
    raise exception 'La liguilla ya empezó: ya no se puede deshacer' using errcode='P0001', hint='playoff_in_play';
  end if;
  if v_comp.status<>'active' or v_comp.finished_at is not null then
    raise exception 'El torneo ya terminó o está archivado.' using errcode='P0001', hint='competition_closed';
  end if;
  perform set_config('silkka.playoff_rpc','on',true);
  delete from public.matches where competition_id=p_competition and playoff_round is not null
    and (p_category is null or category_id=p_category);
  update public.tournament_categories set playoff_seeds=null, champion_team_id=null, finished_at=null
    where competition_id=p_competition and id=p_category;
  update public.competitions set playoff_seeds=null, playoff_started_at=null, champion_team_id=null
    where id=p_competition and playoff_seeds is not null;
  perform set_config('silkka.playoff_rpc','off',true);
end;
$$;

-- Ni una regeneración de calendario ni una edición directa pueden eliminar
-- cruces programados o cambiar sus participantes al margen del motor.
create function app.guard_playoff_fixture() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('silkka.playoff_rpc',true)='on' or not app.is_app_user() then
    return coalesce(new,old);
  end if;
  if tg_op<>'INSERT' and old.playoff_round is not null and (tg_op='DELETE' or
       (old.competition_id,old.home_team_id,old.away_team_id) is distinct from
       (new.competition_id,new.home_team_id,new.away_team_id)) then
    raise exception 'Usa Deshacer liguilla para eliminar los cruces.' using errcode='P0001', hint='playoff_started';
  end if;
  -- Aunque todos los cruces estén suspendidos o cancelados y save_schedule
  -- no borre ninguno, tampoco se puede reiniciar la fase regular por detrás.
  if tg_op<>'DELETE' and new.playoff_round is null and
     (tg_op='INSERT' or (new.competition_id,new.category_id) is distinct from (old.competition_id,old.category_id))
     and app.can(new.organization_id,'sports.manage') and exists (
       select from public.tournament_categories t where t.organization_id=new.organization_id
       and t.competition_id=new.competition_id and t.id=new.category_id and t.playoff_seeds is not null
     ) then
    raise exception 'Esta categoría ya tiene liguilla.' using errcode='P0001', hint='playoff_started';
  end if;
  return coalesce(new,old);
end;
$$;
create trigger matches_guard_playoff_fixture before insert or delete or update of competition_id,category_id,home_team_id,away_team_id
  on public.matches for each row execute function app.guard_playoff_fixture();

revoke all on function app.clear_single_playoff_mirror(), app.resolve_playoff_category(uuid,uuid,uuid),
  app.playoff_slot_winner(uuid,integer,integer,uuid[],uuid), app.playoff_advance(uuid,uuid),
  app.matches_playoff_progress(), app.guard_playoff_fixture(),
  public.start_playoffs(uuid,uuid[],uuid), public.cancel_playoffs(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.start_playoffs(uuid,uuid[],uuid), public.cancel_playoffs(uuid,uuid) to authenticated;

create or replace function public.league_can_regenerate(p_competition uuid,p_category uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.competitions c join public.organizations o on o.id=c.organization_id
    cross join lateral (
      select array_agg(t.id) ids from public.tournament_categories t
      where t.organization_id=c.organization_id and t.competition_id=c.id
    ) cats
    where c.id=p_competition and c.status='active' and c.finished_at is null and c.playoff_seeds is null
      and c.ends_on >= (now() at time zone o.timezone)::date
      and app.can_as_admin(c.organization_id,'sports.manage') and app.org_is_writable(c.organization_id)
      and (p_category is not null or coalesce(cardinality(cats.ids),0)<=1)
      and (p_category is null and cats.ids is null or exists (
        select from public.tournament_categories t where t.organization_id=c.organization_id
          and t.competition_id=c.id and t.id=coalesce(p_category,cats.ids[1]) and t.paid_at is not null and t.playoff_seeds is null))
      and not exists (select from public.tournament_letters l where l.organization_id=c.organization_id
        and l.competition_id=c.id and (l.category_id is null or l.category_id=coalesce(p_category,cats.ids[1])))
      and not exists (
        select from public.matches m where m.organization_id=c.organization_id and m.competition_id=c.id
          and m.category_id is not distinct from coalesce(p_category,cats.ids[1])
          and (m.status in ('in_progress','submitted','approved','forfeit')
            or exists (select from public.match_events e where e.match_id=m.id))
      )
  )
$$;

-- Resultados y Deporte consultan el mismo estado deportivo sin exponer importes.
drop function public.competition_directory(uuid);
create function public.competition_directory(p_org uuid)
returns table(competition_id uuid,competition_name text,active boolean,category_id uuid,category_name text,team_ids uuid[],
  playoff_seeds uuid[],champion_team_id uuid,finished_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id,c.name,c.status='active' and c.finished_at is null and c.champion_team_id is null
    and c.ends_on >= (now() at time zone o.timezone)::date and not exists (
      select from public.tournament_letters l where l.organization_id=c.organization_id and l.competition_id=c.id and l.category_id is null),
    t.id,t.name,case when app.can(p_org,'sports.manage') then array(
      select e.team_id from public.tournament_category_teams e where e.organization_id=c.organization_id
      and e.competition_id=c.id and e.category_id=t.id order by e.team_id) else '{}'::uuid[] end,
    t.playoff_seeds,t.champion_team_id,t.finished_at
  from public.competitions c join public.organizations o on o.id=c.organization_id
  left join public.tournament_categories t on t.organization_id=c.organization_id and t.competition_id=c.id
  where c.organization_id=p_org and (app.can(p_org,'sports.manage') or app.can(p_org,'results.manage'))
  order by c.created_at desc,c.id,t.created_at,t.id
$$;

revoke all on function public.competition_directory(uuid) from public,anon,authenticated,service_role;
grant execute on function public.competition_directory(uuid) to authenticated;

-- Solo categorías con partidos públicos. Mantener intacta la proyección de
-- public_matches (incluidos el enmascaramiento de marcadores y los penales).
create view public.public_category_results with (security_barrier=true) as
select m.competition_id, t.id as category_id, t.name as category_name,
       t.playoff_seeds, t.champion_team_id, array_agg(m.id order by m.id) as match_ids
  from public.matches m join public.tournament_categories t
    on t.organization_id=m.organization_id and t.competition_id=m.competition_id and t.id=m.category_id
 where app.competition_is_public(m.competition_id)
 group by m.competition_id,t.id;
revoke all on public.public_category_results from public,anon,authenticated,service_role;
grant select on public.public_category_results to anon,authenticated,service_role;
