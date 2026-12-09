-- Resumen de un partido terminado (propietario, 2026-12-09): marcador, goles
-- con minuto, tarjetas, jugadores registrados por equipo, árbitro y notas.
-- Lo ven el personal con permiso deportivo o de resultados, el árbitro
-- asignado, el entrenador de cualquiera de los dos equipos y el superadmin.
-- El público usa el portal, que solo lee las vistas públicas.

create function public.match_report(p_match uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_report jsonb;
begin
  select * into v_match from public.matches where id = p_match;
  if not found or not (
    app.is_platform_admin()
    or app.is_org_staff(v_match.organization_id)
    or app.can(v_match.organization_id, 'results.manage')
    or app.can(v_match.organization_id, 'sports.manage')
    or app.is_assigned_referee(p_match)
    or app.is_team_coach(v_match.organization_id, v_match.home_team_id)
    or app.is_team_coach(v_match.organization_id, v_match.away_team_id)
  ) then
    raise exception 'Partido no encontrado' using errcode = 'P0002', hint = 'match_not_found';
  end if;

  select jsonb_build_object(
    'id', v_match.id,
    'status', v_match.status,
    'round', v_match.round,
    'playoff_round', v_match.playoff_round,
    'stage', v_match.stage,
    'scheduled_at', v_match.scheduled_at,
    'submitted_at', v_match.submitted_at,
    'approved_at', v_match.approved_at,
    'home_score', v_match.home_score,
    'away_score', v_match.away_score,
    'shootout_home', v_match.shootout_home,
    'shootout_away', v_match.shootout_away,
    'is_administrative_result', v_match.is_administrative_result,
    'result_note', v_match.result_note,
    'field_number', v_match.field_number,
    'timezone', o.timezone,
    'competition', c.name,
    'league', l.name,
    'venue', v.name,
    'referee', r.display_name,
    'home', jsonb_build_object('id', ht.id, 'name', ht.name),
    'away', jsonb_build_object('id', at.id, 'name', at.name),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', e.id, 'type', e.type, 'minute', e.minute, 'team_id', e.team_id,
          'player', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
          'number', p.jersey_number,
          'related_player', nullif(trim(concat_ws(' ', rp.first_name, rp.last_name)), ''))
        order by e.minute nulls last, e.created_at)
      from public.match_events e
      left join public.players p on p.id = e.player_id
      left join public.players rp on rp.id = e.related_player_id
      where e.match_id = v_match.id and not e.voided
        and e.type in ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card')
    ), '[]'::jsonb),
    'lineups', coalesce((
      select jsonb_agg(jsonb_build_object(
          'team_id', k.team_id,
          'player', trim(concat_ws(' ', p.first_name, p.last_name)),
          'number', p.jersey_number,
          'method', k.method,
          'review', k.review_status)
        order by k.team_id, p.jersey_number nulls last, p.last_name)
      from public.match_checkins k
      join public.players p on p.id = k.player_id
      where k.match_id = v_match.id and k.review_status <> 'rejected'
    ), '[]'::jsonb)
  ) into v_report
  from public.competitions c
  join public.seasons s on s.id = c.season_id
  join public.leagues l on l.id = s.league_id
  join public.organizations o on o.id = v_match.organization_id
  join public.teams ht on ht.id = v_match.home_team_id
  join public.teams at on at.id = v_match.away_team_id
  left join public.venues v on v.id = v_match.venue_id
  left join public.referees r on r.id = v_match.referee_id
  where c.id = v_match.competition_id;

  return v_report;
end
$$;

revoke all on function public.match_report(uuid) from public, anon;
grant execute on function public.match_report(uuid) to authenticated;

comment on function public.match_report(uuid) is
  'Resumen de un partido para personal, árbitro asignado, entrenadores de los dos equipos y superadmin.';
