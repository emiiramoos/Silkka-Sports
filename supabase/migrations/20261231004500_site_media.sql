-- T-49 · Medios del sitio (tutoriales en video y sus pósters).
-- Bucket PÚBLICO de solo lectura: no guarda datos de clientes ni de ninguna organización.
-- No hay políticas de escritura en storage.objects para este bucket, así que ni anon ni
-- authenticated pueden subir, cambiar ni borrar; solo el script de despliegue (fuera del
-- frontend) publica los archivos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 26214400, array['video/mp4', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
