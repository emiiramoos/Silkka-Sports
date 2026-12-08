-- Un partido programado solo se inicia a partir de su hora calendarizada.
--
-- * Nadie (árbitro, organizador ni administrador delegado) puede pasar un partido
--   de 'scheduled' a 'in_progress' antes de matches.scheduled_at.
-- * Un partido sin fecha y hora no se puede iniciar: primero se programa.
-- * El inicio no es automático: lo marca el árbitro. Si lo marcó sin señal, la hora
--   de inicio de su reloj tampoco puede ser anterior a la programada (1 minuto de
--   tolerancia por el reloj del teléfono).
-- * El registro de jugadores (QR o manual) sí se puede hacer antes de la hora.

create or replace function app.guard_match_kickoff() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_timezone text;
  v_start timestamptz;
begin
  if not (old.status = 'scheduled' and new.status = 'in_progress') then
    return new;
  end if;
  if new.scheduled_at is null then
    raise exception 'Ponle fecha y hora al partido antes de iniciarlo'
      using errcode = 'P0001', hint = 'match_not_scheduled';
  end if;
  select o.timezone into v_timezone from public.organizations o where o.id = new.organization_id;
  if now() < new.scheduled_at then
    raise exception 'Todavía no es la hora del partido. Podrás iniciarlo a partir del % a las %',
      to_char(new.scheduled_at at time zone coalesce(v_timezone, 'America/Mexico_City'), 'DD/MM/YYYY'),
      to_char(new.scheduled_at at time zone coalesce(v_timezone, 'America/Mexico_City'), 'HH24:MI')
      using errcode = 'P0001', hint = 'match_too_early';
  end if;
  if new.clock ? 'first_start' then
    begin
      v_start := (new.clock ->> 'first_start')::timestamptz;
    exception when others then
      v_start := null;
    end;
    if v_start is not null and v_start < new.scheduled_at - interval '1 minute' then
      raise exception 'El reloj marca un inicio antes de la hora del partido (%)',
        to_char(new.scheduled_at at time zone coalesce(v_timezone, 'America/Mexico_City'), 'HH24:MI')
        using errcode = 'P0001', hint = 'match_too_early';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app.guard_match_kickoff() from public, anon, authenticated;

create trigger matches_guard_kickoff before update of status on public.matches
  for each row execute function app.guard_match_kickoff();
