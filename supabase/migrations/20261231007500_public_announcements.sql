-- Lista de seguridad del propietario (2026-12-23): devolver solo lo necesario.
-- El visitante lee los comunicados publicados, pero no el identificador de quien los escribió.
revoke select on public.announcements from anon;
grant select (id, organization_id, league_id, title, body, published_at) on public.announcements to anon;
