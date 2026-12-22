-- L5 · Portal público más rápido (hallazgo de la prueba de carga). Las vistas preguntaban «¿es pública?» por cada
-- partido, evento o jugador; ahora lo preguntan una vez por torneo o liga. Mismas columnas, filas, permisos y barrera.
do $$
declare
  v record;
  v_old text;
  v_new text;
begin
  for v in select * from (values
    ('public_matches', 'app.competition_is_public(competition_id)', 'competition_id in (select c.id from public.competitions c where app.competition_is_public(c.id))'),
    ('public_match_events', 'app.competition_is_public(m.competition_id)', 'm.competition_id in (select c.id from public.competitions c where app.competition_is_public(c.id))'),
    ('public_category_results', 'app.competition_is_public(m.competition_id)', 'm.competition_id in (select c.id from public.competitions c where app.competition_is_public(c.id))'),
    ('public_players', 'app.league_is_public(t.league_id)', 't.league_id in (select l.id from public.leagues l where app.league_is_public(l.id))')
  ) as x (name, rule, faster) loop
    v_old := pg_catalog.pg_get_viewdef(format('public.%I', v.name)::regclass);
    v_new := replace(v_old, v.rule, v.faster);
    if (length(v_old) - length(replace(v_old, v.rule, ''))) / length(v.rule) <> 1 then
      raise exception 'La vista % no tiene la regla esperada', v.name;
    end if;
    execute format('create or replace view public.%I with (security_barrier = true) as %s', v.name, v_new);
  end loop;
end;
$$;
