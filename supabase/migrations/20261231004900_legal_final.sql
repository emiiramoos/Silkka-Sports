-- Versiones definitivas de los documentos legales (decisión del propietario, 2026-12-17:
-- «quita todo lo de revisión, deja las cosas como que son para salir»).
-- Se publica una versión nueva de cada documento a partir de la vigente de 4600, con los datos de
-- SUBLIMADOS SILKKA S. DE R.L. DE C.V., sin la leyenda de borrador y marcada como aprobada.
-- Las versiones anteriores no se tocan (son inmutables). No hay teléfono de atención por ahora:
-- se retira el marcador y quedan el domicilio y el correo de soporte como medios de reclamación.
-- Las compras siguen simuladas: esos textos se conservan tal cual.

create function pg_temp.final_text(p_body text) returns text
language sql immutable as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(
    regexp_replace(p_body, '^Borrador pendiente de revisión legal\s*', ''),
    ', [POR DEFINIR: teléfono de atención] y ', ' y en '),
    ' o [POR DEFINIR: teléfono de atención]', ''),
    '[POR DEFINIR: domicilio]', 'Autopista Nuevo Xcan s/n, Comunidad Nuevo Xcan, entre Autopista Federal y Nuevo Xcan, C.P. 77380, Nuevo Xcan, municipio de Lázaro Cárdenas, Quintana Roo'),
    '[POR DEFINIR: RFC]', 'SSI2007179Q5'),
    '[POR DEFINIR: proceso con contador]. ', ''),
    '[POR DEFINIR: ciudad]', 'Quintana Roo que correspondan al domicilio de Silkka'),
    'Domicilio Autopista', 'Domicilio: Autopista'),
    '  ', ' ')
$$;

insert into public.legal_documents (kind, version, title, body, status, legal_review_pending, published_at)
select d.kind, d.version + 1, d.title, pg_temp.final_text(d.body), 'approved', false, now()
from (
  select distinct on (kind) * from public.legal_documents
  where published_at <= now() order by kind, version desc
) d;

insert into public.wellness_documents (kind, version, title, body, status, legal_review_pending, published_at)
select d.kind, d.version + 1, d.title, pg_temp.final_text(d.body), 'approved', false, now()
from (
  select distinct on (kind) * from public.wellness_documents
  where published_at <= now() order by kind, version desc
) d;

do $$
begin
  if exists (select 1 from public.legal_documents where not legal_review_pending
               and (body like '%POR DEFINIR%' or body like 'Borrador pendiente%'))
     or exists (select 1 from public.wellness_documents where not legal_review_pending
               and (body like '%POR DEFINIR%' or body like 'Borrador pendiente%')) then
    raise exception 'Quedó un marcador o una leyenda de borrador en un documento definitivo';
  end if;
end;
$$;
