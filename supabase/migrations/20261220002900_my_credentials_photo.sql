-- D-12e: la credencial digital del jugador muestra nombre completo y foto.
-- Solo agrega columnas al resultado; la foto sigue protegida por las políticas de Storage
-- (app.can_view_player_photo permite al propio atleta verla).
drop function public.my_credentials();

create function public.my_credentials()
returns table (player_id uuid, organization_name text, team_name text, display_name text, jersey_number smallint,
               credential_token text, valid_until timestamptz, full_name text, photo_path text)
language sql stable security definer set search_path = ''
as $$
  select p.id, o.name, t.name, coalesce(p.sport_name, p.first_name || ' ' || p.last_name), p.jersey_number,
         p.credential_token, app.credential_valid_until(p.id), p.first_name || ' ' || p.last_name, p.photo_path
  from public.athletes a
  join public.players p on p.athlete_id = a.id and p.status = 'active'
  join public.organizations o on o.id = p.organization_id
  left join public.teams t on t.organization_id = p.organization_id and t.id = p.team_id
  where a.user_id = auth.uid() and auth.uid() is not null
$$;
revoke all on function public.my_credentials() from public, anon;
grant execute on function public.my_credentials() to authenticated;
