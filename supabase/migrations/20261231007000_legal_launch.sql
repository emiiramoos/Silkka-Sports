-- L3 · Textos legales listos para el lanzamiento (pedido del propietario, 2026-12-22).
-- Una versión nueva de pagos, los dos contratos y el aviso de privacidad, con dos correcciones de hechos:
--  1) ya no dicen que «hoy todo es simulado»: el texto sirve igual para ligas invitadas sin costo y para cobros con tarjeta;
--  2) el aviso de privacidad nombra a Resend, que ya envía los correos, y a Stripe.
-- El dominio no cambia. Las versiones anteriores no se tocan. Al ser nuevas, se vuelve a pedir la aceptación.

create function pg_temp.fix(p_body text, p_from text, p_to text) returns text
language plpgsql as $$
begin
  if position(p_from in p_body) = 0 then raise exception 'No se encontró el texto legal: %', p_from; end if;
  return replace(p_body, p_from, p_to);
end;
$$;

create function pg_temp.launch_text(p_kind text, p_body text) returns text
language plpgsql as $$
declare b text := p_body;
begin
  if p_kind = 'payments' then
    b := pg_temp.fix(b, 'Hoy todas las compras son simuladas. No pedimos dinero ni datos de tarjeta para probar la plataforma.',
      'Solo hay un cargo cuando confirmas un pago. Las licencias que Silkka activa sin costo no generan cargos ni requieren tarjeta.');
    b := pg_temp.fix(b, 'Cuando se habiliten cobros reales, antes de confirmar verás', 'Antes de confirmar un pago verás');
    b := pg_temp.fix(b, 'Se prevé que Stripe procese el pago.', 'Stripe procesa los pagos con tarjeta cuando están habilitados.');
    b := pg_temp.fix(b, 'En Player Plus puedes elegir «Cancelar membresía simulada» para terminarla de inmediato. La simulación no produce cargos bancarios ni devoluciones monetarias.',
      'Puedes terminar Player Plus de inmediato desde tu cuenta. Una membresía activada sin costo no produce cargos bancarios ni devoluciones monetarias.');
    b := pg_temp.fix(b, 'Antes de cualquier cobro automático recurrente real destacaremos', 'Antes de cualquier cobro automático recurrente destacaremos');
  elsif p_kind = 'terms_organizer' then
    b := pg_temp.fix(b, 'Hoy todas las operaciones son simuladas.', 'Si Silkka la activa sin costo, no genera cargos.');
    b := pg_temp.fix(b, 'Hoy las compras son simuladas. No hay cargo real ni dinero que devolver por ellas. Para compras reales, antes de confirmar',
      'Las licencias que Silkka activa sin costo no generan cargos ni dinero que devolver. En las compras con cobro, antes de confirmar');
    b := pg_temp.fix(b, 'Se prevé procesar con Stripe, sin que Silkka guarde', 'Los pagos con tarjeta se procesan con Stripe, sin que Silkka guarde');
  elsif p_kind = 'terms_user' then
    b := pg_temp.fix(b, 'Hoy los pagos son simulados.', 'Solo hay un cargo cuando confirmas un pago.');
    b := pg_temp.fix(b, 'Actualmente las operaciones son simuladas y no generan cargos. Player Plus simulado dura 30 días y puedes terminarlo de inmediato con «Cancelar membresía simulada». Para futuras compras reales de pases o membresías se mostrará',
      'Lo que Silkka activa sin costo no genera cargos. Cada periodo de Player Plus dura 30 días y puedes terminarlo de inmediato desde tu cuenta. En las compras con cobro de pases o membresías se mostrará');
    b := pg_temp.fix(b, 'Se prevé usar Stripe para procesar pagos.', 'Los pagos con tarjeta se procesan con Stripe.');
  elsif p_kind = 'privacy_notice' then
    b := pg_temp.fix(b, 'Hoy las operaciones son simuladas. Al habilitar pagos reales trataremos', 'Cuando pagas con tarjeta tratamos');
    b := pg_temp.fix(b, 'Para pagos reales se prevé Stripe, con presencia en México y Estados Unidos. Antes de activarlo informaremos qué entidad interviene, en qué países y para qué fines actúa por cuenta propia.',
      'Stripe, pagos con tarjeta cuando están habilitados. México y Estados Unidos. También trata datos por cuenta propia para prevenir fraude y cumplir sus obligaciones legales.');
    b := pg_temp.fix(b, 'El proveedor adicional de correo transaccional aún no se elige. Identificaremos nombre, países y funciones antes de habilitarlo.',
      'Resend, envío de confirmaciones, códigos y avisos por correo. Estados Unidos.');
  end if;
  return b;
end;
$$;

insert into public.legal_documents (kind, version, title, body, status, legal_review_pending, published_at)
select d.kind, d.version + 1, d.title, pg_temp.launch_text(d.kind, d.body), 'approved', false, now()
from (select distinct on (kind) * from public.legal_documents where published_at <= now() order by kind, version desc) d
where d.kind in ('payments', 'terms_organizer', 'terms_user', 'privacy_notice');

do $$
begin
  if exists (select from public.legal_documents d where d.version = (select max(version) from public.legal_documents where kind = d.kind)
      and d.body ~* 'simulad|se prevé|aún no se elige') then
    raise exception 'Quedó un texto anterior en un documento legal';
  end if;
end;
$$;
