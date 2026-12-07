-- Solo entorno de PRUEBAS: deja el partido demo de credenciales (Academia Cumbres,
-- Atlético Centro vs Unión Fuentes) listo para volver a registrar jugadores por QR.
-- Lo programa en 20 h: el registro abre 1 día antes y el árbitro ve fotos hasta 1 día después.
begin;
delete from public.match_events where match_id = '2cdcf401-ee49-4f04-ba80-da4dcd278895';
delete from public.match_checkins where match_id = '2cdcf401-ee49-4f04-ba80-da4dcd278895';
update public.matches
   set status = 'scheduled', home_score = null, away_score = null, submitted_at = null, approved_at = null,
       scheduled_at = now() + interval '20 hours'
 where id = '2cdcf401-ee49-4f04-ba80-da4dcd278895';
commit;
