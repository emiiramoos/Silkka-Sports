-- D-17b · Clientes por dentro (solo lectura para el superadmin).
-- Una sola función devuelve la foto de una organización: suscripción, equipo de
-- trabajo, ligas, torneos y categorías con conteos. No entrega nombres ni datos
-- de jugadores (solo cantidades). Cada consulta queda en la bitácora.

create or replace function public.admin_org_overview(p_org uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not app.is_platform_admin() then
    raise exception 'Solo superadministradores' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'Organización no encontrada' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'organization', (
      select jsonb_build_object(
        'id', o.id, 'name', o.name, 'slug', o.slug, 'city', o.city, 'status', o.status,
        'contact_email', o.contact_email, 'contact_phone', o.contact_phone,
        'timezone', o.timezone, 'created_at', o.created_at)
      from public.organizations o where o.id = p_org),
    'subscription', (
      select jsonb_build_object(
        'plan_id', s.plan_id, 'plan_name', p.name, 'status', s.status,
        'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
        'grace_ends_at', s.grace_ends_at, 'cancel_at_period_end', s.cancel_at_period_end)
      from public.subscriptions s
      left join public.plans p on p.id = s.plan_id
      where s.organization_id = p_org),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'role', m.role, 'name', pr.display_name, 'email', u.email,
        'league', l.name, 'since', m.created_at) order by m.role, m.created_at)
      from public.memberships m
      left join public.profiles pr on pr.id = m.user_id
      left join auth.users u on u.id = m.user_id
      left join public.leagues l on l.id = m.league_id
      where m.organization_id = p_org
        and m.role in ('owner', 'league_admin', 'coordinator', 'finance')), '[]'::jsonb),
    'totals', jsonb_build_object(
      'leagues', (select count(*) from public.leagues l where l.organization_id = p_org),
      'teams', (select count(*) from public.teams t where t.organization_id = p_org and t.status = 'active'),
      'players', (select count(*) from public.players pl where pl.organization_id = p_org and pl.status::text = 'active'),
      'tournaments', (select count(*) from public.competitions c where c.organization_id = p_org),
      'categories', (select count(*) from public.tournament_categories tc where tc.organization_id = p_org),
      'active_categories', (select count(*) from public.tournament_categories tc
                             where tc.organization_id = p_org and tc.paid_at is not null and tc.finished_at is null)),
    'leagues', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'status', l.status, 'is_public', l.is_public,
        'modality', l.modality, 'gender', l.gender, 'city', l.city,
        'teams', (select count(*) from public.teams t where t.league_id = l.id and t.status = 'active'),
        'players', (select count(*) from public.players pl join public.teams t on t.id = pl.team_id
                     where t.league_id = l.id and pl.status::text = 'active'),
        'tournaments', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'name', c.name, 'status', c.status, 'format', c.format,
            'season', se.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on, 'finished_at', c.finished_at,
            'categories', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', tc.id, 'name', tc.name, 'paid_at', tc.paid_at, 'finished_at', tc.finished_at,
                'price_cents', tc.price_cents,
                'licensed', exists (select 1 from public.category_licenses cl
                                     where cl.category_id = tc.id and cl.voided_at is null),
                'teams', (select count(*) from public.tournament_category_teams ct where ct.category_id = tc.id),
                'players', (select count(*) from public.players pl
                             join public.tournament_category_teams ct on ct.team_id = pl.team_id
                             where ct.category_id = tc.id and pl.status = 'active'),
                'matches', (select count(*) from public.matches ma where ma.category_id = tc.id and ma.status <> 'cancelled'),
                'played', (select count(*) from public.matches ma where ma.category_id = tc.id and ma.status in ('approved', 'forfeit')))
                order by tc.created_at)
              from public.tournament_categories tc where tc.competition_id = c.id), '[]'::jsonb))
            order by c.created_at desc)
          from public.competitions c
          join public.seasons se on se.id = c.season_id
          where se.league_id = l.id), '[]'::jsonb))
        order by l.created_at)
      from public.leagues l where l.organization_id = p_org), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action, 'entity', a.entity,
                                          'by_platform', a.actor_is_platform_admin) order by a.created_at desc)
      from (select * from public.audit_log a
             where a.organization_id = p_org and a.action <> 'admin_view_organization'
             order by a.created_at desc limit 10) a), '[]'::jsonb)
  ) into result;

  insert into public.audit_log (organization_id, actor_id, actor_is_platform_admin, action, entity, entity_id, data)
  values (p_org, auth.uid(), true, 'admin_view_organization', 'organizations', p_org::text, '{}'::jsonb);

  return result;
end;
$$;

revoke all on function public.admin_org_overview(uuid) from public, anon;
grant execute on function public.admin_org_overview(uuid) to authenticated;
