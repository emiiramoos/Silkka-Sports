-- T-04: reprogramar partidos con historial y detección de choques.
-- Suspender, cancelar, aprobar, corregir y anular ya existen como RPC
-- (set_match_status, approve_match_result, correct_match_result, void_match_result).

create table public.match_schedule_changes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  match_id         uuid not null,
  previous_at      timestamptz,
  new_at           timestamptz,
  previous_venue   uuid,
  new_venue        uuid,
  previous_field   smallint,
  new_field        smallint,
  previous_status  public.match_status not null,
  reason           text not null check (char_length(reason) between 3 and 300),
  changed_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  foreign key (organization_id, match_id) references public.matches (organization_id, id) on delete cascade
);
create index match_schedule_changes_match_idx on public.match_schedule_changes (match_id, created_at desc);
alter table public.match_schedule_changes enable row level security;
alter table public.match_schedule_changes force row level security;
create policy match_schedule_changes_staff_select on public.match_schedule_changes for select to authenticated
  using (app.is_org_staff(organization_id) or app.can(organization_id, 'results.manage') or app.can(organization_id, 'sports.manage'));
revoke all on public.match_schedule_changes from anon;
grant select on public.match_schedule_changes to authenticated;
create trigger match_schedule_changes_immutable_org before update on public.match_schedule_changes
  for each row execute function app.immutable_tenant();
create trigger match_schedule_changes_audit after insert or update or delete on public.match_schedule_changes
  for each row execute function app.audit_trigger();

create function public.reschedule_match(p_match uuid, p_scheduled_at timestamptz, p_venue uuid, p_field smallint, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_duration integer;
  v_conflict record;
  v_fields integer;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Escribe el motivo del cambio (3 a 300 caracteres)' using errcode = '22023';
  end if;
  if p_scheduled_at is null then
    raise exception 'Elige la nueva fecha y hora' using errcode = '22023';
  end if;
  v_match := app.lock_match_for(p_match, false);
  if v_match.status not in ('scheduled', 'suspended', 'cancelled') then
    raise exception 'Solo se reprograma un partido programado, suspendido o cancelado' using errcode = 'P0001', hint = 'match_not_reschedulable';
  end if;
  if p_scheduled_at < now() - interval '1 day' or p_scheduled_at > now() + interval '2 years' then
    raise exception 'La fecha debe ser a partir de hoy y dentro de dos años' using errcode = '22023';
  end if;
  if p_venue is not null then
    select fields_count into v_fields from public.venues where id = p_venue and organization_id = v_match.organization_id;
    if not found then
      raise exception 'La sede no pertenece a la organización' using errcode = '22023';
    end if;
    if p_field is not null and (p_field < 1 or p_field > v_fields) then
      raise exception 'Esa sede tiene % cancha(s)', v_fields using errcode = '22023';
    end if;
  elsif p_field is not null then
    raise exception 'Elige la sede para indicar la cancha' using errcode = '22023';
  end if;

  perform app.lock_schedule(v_match.organization_id);
  v_duration := coalesce(v_match.duration_minutes, 90);

  -- Choques: un equipo con otro partido a la misma hora, o la misma cancha ocupada.
  select m.id, m.scheduled_at, ht.name as home, at.name as away,
         (v_match.home_team_id in (m.home_team_id, m.away_team_id) or v_match.away_team_id in (m.home_team_id, m.away_team_id)) as team_clash
    into v_conflict
    from public.matches m
    join public.teams ht on ht.id = m.home_team_id
    join public.teams at on at.id = m.away_team_id
   where m.organization_id = v_match.organization_id and m.id <> v_match.id
     and m.status not in ('cancelled', 'suspended') and m.scheduled_at is not null
     and tstzrange(m.scheduled_at, m.scheduled_at + make_interval(mins => coalesce(m.duration_minutes, 90)))
         && tstzrange(p_scheduled_at, p_scheduled_at + make_interval(mins => v_duration))
     and ((v_match.home_team_id in (m.home_team_id, m.away_team_id) or v_match.away_team_id in (m.home_team_id, m.away_team_id))
          or (p_venue is not null and p_field is not null and m.venue_id = p_venue and m.field_number = p_field))
   order by m.scheduled_at
   limit 1;
  if found then
    raise exception '%: % vs %', case when v_conflict.team_clash then 'Un equipo ya juega a esa hora' else 'La cancha está ocupada a esa hora' end,
      v_conflict.home, v_conflict.away using errcode = 'P0001', hint = 'schedule_conflict';
  end if;

  insert into public.match_schedule_changes (organization_id, match_id, previous_at, new_at, previous_venue, new_venue,
                                             previous_field, new_field, previous_status, reason, changed_by)
  values (v_match.organization_id, v_match.id, v_match.scheduled_at, p_scheduled_at, v_match.venue_id, p_venue,
          v_match.field_number, p_field, v_match.status, btrim(p_reason), auth.uid());

  perform set_config('silkka.result_rpc', 'on', true);
  update public.matches
     set scheduled_at = p_scheduled_at, venue_id = p_venue, field_number = p_field,
         duration_minutes = case when p_field is not null then v_duration else duration_minutes end,
         status = 'scheduled', home_score = null, away_score = null, submitted_at = null,
         approved_at = null, approved_by = null, is_administrative_result = false,
         result_note = btrim(p_reason)
   where id = p_match;
  perform set_config('silkka.result_rpc', 'off', true);
end;
$$;
revoke all on function public.reschedule_match(uuid, timestamptz, uuid, smallint, text) from public, anon, authenticated, service_role;
grant execute on function public.reschedule_match(uuid, timestamptz, uuid, smallint, text) to authenticated;
