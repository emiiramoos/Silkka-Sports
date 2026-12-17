-- L-2026-12. Publicación de borradores para pruebas. No se reescriben textos ni recibos.
alter table public.legal_documents
  drop constraint legal_documents_kind_check,
  add constraint legal_documents_kind_check check (kind in (
    'privacy_notice', 'terms_organizer', 'terms_user',
    'privacy_short', 'security_policy', 'minors_image', 'local_storage', 'payments'
  ));

-- La publicación se reserva a migraciones, incluso para quien administra la plataforma.
drop policy legal_superadmin_manage on public.legal_documents;
revoke insert, update, delete on public.legal_documents from authenticated;

-- La misma lista explícita rige la consulta y la RPC de aceptación. El alta de un
-- futuro dueño exige los términos antes de que exista su primera membresía.
create or replace function app.pending_legal(p_organizer boolean) returns setof public.legal_documents
language sql stable security definer set search_path = ''
as $$
  select current_doc.*
  from (
    select distinct on (d.kind) d.*
    from public.legal_documents d
    where d.published_at <= now()
      and d.kind in ('privacy_notice', 'terms_user', 'terms_organizer')
      and (d.kind <> 'terms_organizer' or p_organizer or exists (
        select 1 from public.memberships m where m.user_id = auth.uid() and m.role = 'owner'
      ))
    order by d.kind, d.version desc
  ) current_doc
  where auth.uid() is not null and not exists (
    select 1 from public.legal_acceptances a
    where a.user_id = auth.uid() and a.document_id = current_doc.id
  )
$$;

-- El permiso para verificar identidad en cancha nunca habilita la foto pública de menores.
-- app.is_minor incluye la edad desconocida. Se conservan columnas, permisos y alcance de 0400.
create or replace view public.public_players with (security_barrier = true) as
select p.id, p.organization_id, p.team_id,
  case when app.is_minor(p.birthdate)
       then left(p.first_name, 1) || '. ' || left(p.last_name, 1) || '.'
       else coalesce(p.sport_name, p.first_name || ' ' || left(p.last_name, 1) || '.')
  end as display_name,
  p.jersey_number, p.position,
  case when a.public_profile and not app.is_minor(p.birthdate) then p.photo_path end as photo_path
from public.players p
join public.athletes a on a.id = p.athlete_id
join public.teams t on t.id = p.team_id
where p.status = 'active' and app.league_is_public(t.league_id);

insert into public.legal_documents(kind, version, title, body, published_at, legal_review_pending) values
('privacy_notice', 4, 'Aviso de privacidad integral', $doc$Borrador pendiente de revisión legal

## En corto

- SUBLIMADOS SILKKA S. DE R.L. DE C.V. opera Silkka Sports y responde por tu cuenta, compras, soporte, seguridad y Player Plus.
- La organización que administra tu liga responde por la inscripción y la actividad deportiva. Tratamos esa información por sus instrucciones.
- Solo usamos CURP de jugadores para evitar duplicados. La foto de cancha permite una comparación visual.
- En el portal, los menores aparecen con iniciales y sin foto. Pide a tu liga su propio aviso antes de inscribirte.
- Algunos proveedores procesan datos fuera de México. No vendemos tus datos ni usamos rastreadores publicitarios.
- Puedes consultar, corregir, cancelar o limitar el uso de tus datos en privacidad@silkkasports.com.mx.
- Leer y aceptar este aviso no autoriza publicidad, cobros automáticos ni el uso de datos sensibles.

## 1. Quién atiende tus datos

SUBLIMADOS SILKKA S. DE R.L. DE C.V., nombre comercial Silkka Sports, con domicilio en [POR DEFINIR: domicilio] y RFC [POR DEFINIR: RFC], opera silkkasports.com. Nuestro contacto para datos personales es privacidad@silkkasports.com.mx. Este aviso cubre visitantes, personas interesadas y personas con cuenta, incluidos propietarios, personal, árbitros, entrenadores, jugadores y representantes.

Una organización puede administrar varias ligas. Si te invita, captura tu ficha o recibe tu solicitud mediante un enlace, esa organización determina los fines deportivos y es responsable de esos datos. Silkka actúa como encargado al alojarlos y procesarlos para ella. Pídele su aviso, identidad y contacto antes de proporcionar datos. Para corregir una ficha, retirar una foto o cuestionar una publicación, acude a la organización. Si necesitas localizarla, indica la liga y el equipo a nuestro contacto de privacidad. Te ayudaremos a canalizar la petición.

## 2. Datos y fines primarios de Silkka

Recibimos datos que nos das, datos de invitaciones y de tu relación con la organización, así como registros del uso del servicio. Cada función usa solo las categorías que le corresponden.

- Cuenta y acceso. Nombre, correo, confirmación, identificador, autenticación protegida, teléfono y foto de perfil opcionales, roles, invitaciones y versiones aceptadas con sus fechas. Sirven para identificarte, recuperar el acceso, asignar permisos y acreditar tus decisiones.
- Contratación. Nombre y teléfono del organizador, organización y avance del alta, licencias, plan, importes, referencias, estado e historial de operaciones. Sirven para prestar el servicio y atender aclaraciones. Al creador de una liga no le pedimos CURP por crearla.
- Pases. Registramos emisión, estado, intentos y canje, cuenta y correo confirmado para prevenir abuso, reservar Coach Pro y avisar cuando esté disponible. Quien entrega un código puede conocer su estado, sin recibir por ello el correo del beneficiario.
- Atención. Nombre, contacto, tipo de consulta, mensajes, datos del proyecto, pedidos de cotización y comunicaciones para contestar, cotizar, ayudar y documentar aclaraciones. Evita enviar identificaciones, información médica o datos de otras personas en texto libre.
- Seguridad. Identificadores, fechas, acciones, cambios y bitácoras de auditoría. Los proveedores pueden registrar IP, navegador, dispositivo y solicitudes técnicas para operar el sitio, detectar errores, fraude o accesos indebidos y atender incidentes. Para limitar envíos abusivos del formulario de contacto podemos usar una huella de la dirección IP y la hora del intento.
- Pagos y comprobantes. Hoy las operaciones son simuladas. Al habilitar pagos reales trataremos referencias y estados del procesador, importes y, para facturar, nombre o razón social, RFC, régimen, código postal fiscal, uso del comprobante y medio de entrega que correspondan. No almacenamos el número completo ni el código de seguridad de tarjetas.
- Player Plus. Para personas adultas, vinculamos membresía, edad o elegibilidad, posición y calendario con el plan de bienestar. Registramos versión y fecha de aceptación. Las respuestas al cuestionario se procesan en tu dispositivo. El tipo y la fecha de tu declaración de aptitud o de autorización médica pueden revelar salud y los tratamos como datos sensibles. No pedimos expedientes ni emitimos diagnósticos.

## 3. Inscripción, identidad deportiva e imagen

La organización puede tratar nombre, apellidos, apodo, nacimiento, contacto, equipo, número, posición, foto, estado y motivo de resolución de solicitudes, datos del tutor y constancia de autorización. También administra credenciales, asistencias por QR o manuales, actas, goles, estadísticas, tarjetas y sanciones. Sus ligas incluyen modalidad, rama, ciudad, días, sedes, redes, escudos y datos de torneos. El personal autorizado consulta lo que requiere su función, incluso en plantillas descargadas para arbitrar sin conexión.

La inscripción por enlace requiere cuenta confirmada, mayoría de edad, foto y autorización específica para usar la CURP. Se procesa la clave completa para validar su estructura, obtener la fecha de nacimiento y calcular una huella criptográfica. Para el cotejo se guardan la huella, una versión parcialmente oculta y fechas de registro o autorización, sin guardar la clave completa en la ficha ni consultar a RENAPO. La huella sigue siendo un dato personal. Personal autorizado ve la versión oculta.

Para reconocer al mismo jugador entre ligas y vincular su cuenta sin duplicados, Silkka responde por las decisiones que toma sobre esa identificación común. Esto no abre a una liga los expedientes privados de otra. Si prefieres no autorizar el cotejo por enlace, consulta con el organizador las opciones de alta directa. Puedes pedir revisión de una coincidencia errónea.

La foto de la credencial sirve para comparar a simple vista a la persona en cancha. No hacemos reconocimiento facial automatizado. El organizador decide si abre el portal y debe contar con los permisos correspondientes. Puede mostrar en internet ligas, sedes, equipos, tablas, resultados, plantillas, nombres deportivos, números, posiciones y estadísticas. Cualquier visitante podría copiar lo publicado. No se publica la CURP. Los menores o personas sin edad acreditada aparecen con iniciales y sin foto. La organización debe obtener previamente la autorización de quien ejerza patria potestad o tutela y atender el interés superior del menor. Consulta https://silkkasports.com/legal/menores.

## 4. Cuándo pedimos autorización

Los usos indispensables para cumplir la relación contigo, ejercer derechos derivados de ella o atender una obligación legal se realizan al amparo de la excepción aplicable. Para otros usos ordinarios que requieran consentimiento, podrá ser tácito si, tras conocer el aviso, no manifiestas oposición y la ley lo permite. Para la identificación por CURP pedimos autorización específica al jugador o la exigimos a través de su organizador.

Para datos financieros o patrimoniales solicitaremos consentimiento expreso salvo excepción legal. Para la declaración sensible de Player Plus requerimos consentimiento expreso y por escrito mediante firma o mecanismo de autenticación válido, separado de la aceptación general. Sin esa autorización no deberá activarse esa función. Rechazar una función opcional no impide usar las demás.

## 5. Fines secundarios y límites

Hoy no usamos tus datos para campañas promocionales ni encuestas comerciales. Si las ofrecemos, pediremos tu autorización opcional antes de enviarlas. Puedes negarte desde ahora o en cualquier momento escribiendo a privacidad@silkkasports.com.mx con el medio de contacto y el uso que deseas excluir. Registraremos la preferencia y te confirmaremos su atención. Seguirás recibiendo los mensajes indispensables de cuenta, seguridad y servicio. No comercializamos listas de contactos.

## 6. Proveedores y comunicación de datos

### Remisiones por instrucciones

El acceso estrictamente necesario de un encargado o subencargado que opera bajo instrucciones, incluso en otro país, es una remisión. Por sí misma no exige consentimiento ni aviso como transferencia. Por transparencia identificamos a los proveedores y el alcance previsto.

- Supabase, base de datos, autenticación y archivos. El proyecto está alojado en Estados Unidos, región us-east-2.
- Cloudflare, alojamiento web, protección y distribución del sitio. Estados Unidos y red mundial.
- Google Workspace, correo de atención y comunicaciones. Estados Unidos y procesamiento en su infraestructura internacional.
- Para pagos reales se prevé Stripe, con presencia en México y Estados Unidos. Antes de activarlo informaremos qué entidad interviene, en qué países y para qué fines actúa por cuenta propia.
- El proveedor adicional de correo transaccional aún no se elige. Identificaremos nombre, países y funciones antes de habilitarlo.

Exigimos instrucciones delimitadas, seguridad, confidencialidad y restricciones de uso y subcontratación según la función. Un proveedor que determine sus propios fines se evaluará como responsable independiente para esos usos.

### Transferencias a otros responsables

Cuando sea indispensable para la relación solicitada, podemos comunicar a la organización elegida datos de identificación de cuenta, rol y vinculación. Podemos comunicar información necesaria a autoridades competentes por mandato válido, para cumplir la ley o para defender un derecho en juicio. Solo prescindimos de autorización si se cumple una excepción legal. Informaremos al receptor del aviso y de las finalidades y exigiremos las obligaciones correspondientes. No compartimos información de consumidores con proveedores ajenos a la operación sin autorización expresa o requerimiento de autoridad competente.

No prevemos otras transferencias sujetas a consentimiento. Si se proponen, identificaremos antes al destinatario, país, datos y motivo y podrás elegir por separado «Acepto la transferencia» o «No acepto la transferencia». En ausencia de aceptación no realizaremos esa transferencia opcional.

## 7. Conservación y protección

Conservamos los datos de operación durante la relación y el tiempo necesario para cada fin. Limitamos los sensibles al mínimo indispensable. Cuando cesa la necesidad, suprimimos o bloqueamos el acceso ordinario y conservamos únicamente lo exigido por ley o para responsabilidades durante el plazo aplicable. Después eliminamos de forma segura o disociamos de manera irreversible. Los datos de incumplimiento contractual se eliminan al transcurrir 72 meses desde el incumplimiento. No se extiende ese plazo a todos los datos.

Los documentos mercantiles que acrediten contratos y compromisos se conservan cuando corresponda por al menos diez años. Los fiscales siguen sus propios plazos. Las copias de respaldo siguen su ciclo de rotación, con acceso restringido. Para datos deportivos rigen las instrucciones lícitas de la organización y el proceso de devolución al cierre.

Usamos conexiones cifradas, permisos por función, separación por organización y auditoría. Si una vulneración afecta significativamente tus derechos patrimoniales o morales, como responsable te avisaremos de inmediato. Consulta https://silkkasports.com/legal/seguridad.

## 8. Tus derechos ARCO y cómo ejercerlos

Puedes acceder a tus datos y conocer su tratamiento, rectificarlos, solicitar su cancelación u oponerte a un uso por causa legítima, incluso a determinados tratamientos automatizados con efectos significativos. Puedes ejercer cada derecho por separado, personalmente o mediante representante.

- Escribe a privacidad@silkkasports.com.mx con tu nombre, domicilio o medio para notificaciones, derecho que ejerces y petición. Salvo para acceso, describe con precisión los datos. Si puedes, añade referencias para localizarlos. Para rectificar, explica el cambio y aporta sustento.
- Te indicaremos cómo acreditar de manera segura tu identidad y, si corresponde, la identidad y facultades de quien te representa. No envíes contraseñas ni documentos completos por correo abierto. Si falta información te pediremos lo necesario conforme al procedimiento aplicable.
- Comunicaremos la decisión por el mismo medio en un máximo de 20 días hábiles desde la recepción de la solicitud. Si procede, la haremos efectiva dentro de los 15 días hábiles siguientes a la comunicación. Cada plazo puede ampliarse una vez por otro igual si las circunstancias lo justifican. Te informaremos los motivos.
- Previa acreditación, daremos acceso por consulta o copia electrónica segura. El ejercicio es gratuito salvo costos permitidos de reproducción, copias o envío. Si aportas el medio necesario, la entrega será gratuita. Para solicitudes reiteradas en menos de doce meses rige el límite legal de tres UMA, salvo cambios sustanciales que motiven la consulta.
- Explicaremos cualquier negativa total o parcial y atenderemos la parte procedente. La cancelación puede requerir bloqueo por el plazo de prescripción o estar limitada por obligaciones legales, derechos de terceros o contratos vigentes. Te avisaremos al cancelar y comunicaremos la rectificación o cancelación a los terceros que aún traten esos datos cuando corresponda.

Si discrepas de la respuesta puedes solicitar protección ante la Secretaría Anticorrupción y Buen Gobierno (SABG) dentro de los 15 días hábiles siguientes a su comunicación. Ante falta de respuesta puedes hacerlo a partir del vencimiento del plazo. Conserva comprobante de tu solicitud y la respuesta, si la hubo.

## 9. Revocar o limitar

Por el mismo correo y con la acreditación anterior puedes revocar tu consentimiento en cualquier momento o pedir limitar el uso o divulgación. Señala qué permiso retiras o qué límite solicitas. Te confirmaremos por ese medio el alcance y la fecha de aplicación o la causa que impida hacerlo. La revocación opera hacia el futuro. Puede impedir una función que dependa de ese dato y no suprime deberes legales de conservación.

## 10. Navegador y cambios al aviso

Usamos almacenamiento funcional para sesión, preferencias, enlaces, borradores y operación sin conexión. No usamos cookies de rastreo ni analítica de terceros. Puedes borrar los datos del sitio en tu navegador después de sincronizar lo pendiente. Detalles en https://silkkasports.com/legal/almacenamiento.

Publicaremos cada versión y su fecha en https://silkkasports.com/legal/privacidad. Informaremos los cambios por la plataforma o el correo registrado antes de aplicarlos y pediremos revisar la nueva versión al entrar. Para fines distintos recabaremos de nuevo el consentimiento que corresponda antes de iniciar el uso.$doc$, now(), true),

('privacy_short', 1, 'Aviso de privacidad simplificado', $doc$Borrador pendiente de revisión legal

## En corto

- SUBLIMADOS SILKKA S. DE R.L. DE C.V. opera Silkka Sports. Domicilio [POR DEFINIR: domicilio].
- Usamos nombre, correo, acceso, contacto, rol y registros técnicos para crear y proteger la cuenta, atenderte y operar el servicio.
- La organización indicada en tu enlace es responsable de la inscripción deportiva. Pide su aviso antes de enviar tus datos.
- Para evitar duplicados entre ligas pedimos permiso para cotejar la CURP del jugador. La foto sirve para verificar identidad en cancha.
- Para limitar usos o rechazar promociones escribe a privacidad@silkkasports.com.mx.

## Antes de continuar

Según la función tratamos además perfil, operaciones y datos fiscales para prestar lo contratado y cumplir obligaciones legales. La liga recibe nombre, nacimiento, contacto, foto, equipo, apodo, número, posición y CURP parcialmente oculta. Procesamos su expediente por encargo. El enlace es para mayores de 18 años. Para menores, el organizador requiere autorización del tutor.

Los usos necesarios para cumplir la relación o la ley se sujetan a las excepciones aplicables. Pedimos autorización específica para CURP, expresa para datos patrimoniales o financieros salvo excepción y expresa por escrito para la declaración sensible de salud de Player Plus, que solo se usa para habilitar esa función. Las promociones serían opcionales con permiso separado.

Consulta el aviso integral en https://silkkasports.com/legal/privacidad para conocer los proveedores, derechos ARCO y medios para revocar o limitar.$doc$, now(), true),

('terms_organizer', 2, 'Términos para organizadores', $doc$Borrador pendiente de revisión legal

## En corto

- Tu organización puede gestionar varias ligas. Tú diriges sus actividades y Silkka proporciona el software.
- Cada categoría se licencia con un pago único por torneo. Hoy todas las operaciones son simuladas.
- Antes de confirmar verás el total en MXN, la vigencia y los límites. No autorizas cargos recurrentes al aceptar estos términos.
- Respondes por tus permisos, el aviso de tu organización y las autorizaciones de jugadores y tutores.
- Tratamos tus expedientes deportivos conforme a las instrucciones y garantías de la sección 6.
- Si dejamos de ofrecer el servicio, avisaremos al menos 60 días naturales antes y respetaremos lo contratado en curso hasta su fin.
- Podrás pedir una copia de los datos durante el servicio y por 30 días naturales después de que termine.

## 1. Las partes y la licencia

SUBLIMADOS SILKKA S. DE R.L. DE C.V. (Silkka Sports), RFC [POR DEFINIR: RFC], domicilio [POR DEFINIR: domicilio], ofrece en silkkasports.com acceso a software para ligas de fútbol. Para aclaraciones y reclamaciones usa soporte@silkkasports.com.mx o [POR DEFINIR: teléfono de atención]. Para propuestas comerciales escribe a ventas@silkkasports.com.mx.

Contrata la persona física o moral que administra la organización. Quien acepta debe ser mayor de edad, tener capacidad y, si representa a otra persona, facultades suficientes para obligarla, contratar y dar instrucciones sobre sus datos. Mantén actualizados tus contactos, verifica a quienes invites, asigna permisos mínimos y retira los que ya no correspondan. No compartas contraseñas ni uses cuentas colectivas.

Al recibir tu aceptación electrónica y cumplirse las condiciones de activación, te otorgamos acceso limitado, no exclusivo y no transferible para operar tus propias ligas mediante las cuentas autorizadas, por el alcance y vigencia contratados. No se vende el programa ni se concede derecho a revenderlo. Un rol de personal, árbitro o entrenador por sí solo no confiere representación contractual.

## 2. Organización deportiva

Tu organización establece reglamentos, sedes, calendarios, medidas de seguridad, seguros, autorizaciones, aptitud de participantes, arbitraje, disciplina y resolución de controversias. Verifica el calendario generado, las asistencias, los cálculos y las actas antes de hacerlos definitivos. Prevé un procedimiento alternativo en cancha si falta conexión o equipo.

Silkka no organiza ni arbitra encuentros, certifica participantes, decide resultados o sanciones, administra sedes ni custodia dinero de las ligas. Las cuotas, multas, premios, reembolsos a equipos y comprobantes de tu actividad son tu responsabilidad. Lesiones, conducta de terceros y disputas deportivas corresponden a quien las cause o deba atenderlas. Esto no libera a Silkka de hechos propios que le sean imputables.

## 3. Alcance, vigencias y precio

Una organización puede tener varias ligas y cada liga varios torneos. La licencia de una categoría corresponde a esa categoría del torneo indicado, con pago único. El alta incluye la primera categoría según la oferta. Agregar otras requiere confirmar su total. Cuando haya descuento por volumen, el alta contará la primera para determinar el tramo y aplicará el descuento a las adicionales en los términos mostrados.

La licencia cubre el torneo durante las fechas convenidas. El máximo ordinario actual es de ocho meses, configurable para nuevas contrataciones. Guardar fechas mayores no autoriza una extensión. Revisaremos la situación y te informaremos cómo aclararla. Una deshabilitación por exceso requiere revisión, acta interna y comunicación a la administración. Respetaremos la duración previamente acordada y cualquier ampliación confirmada por escrito.

La oferta identifica equipos admitidos, credenciales incluidas, vigencia y, en su caso, torneos extra y pases. Los adicionales no se activan por silencio. Un pase de Coach Pro se canjea una vez. Hoy su canje reserva el derecho para cuando esté disponible. No equivale a la entrega de una función aún no habilitada. Conserva los códigos en privado. Los beneficios promocionales se rigen por lo ofrecido al contratar.

## 4. Pagos, cancelaciones y devoluciones

Hoy las compras son simuladas. No hay cargo real ni dinero que devolver por ellas. Para compras reales, antes de confirmar podrás revisar y corregir producto, cantidad, fechas, medio de pago, restricciones y precio total en MXN. Recibirás constancia de la operación. Se prevé procesar con Stripe, sin que Silkka guarde la tarjeta completa. Solicita tu CFDI en facturacion@silkkasports.com.mx con la referencia de compra. [POR DEFINIR: proceso con contador]. Esto no limita nuestras obligaciones fiscales.

Si se ofrecen cobros automáticos, antes de contratarlos destacaremos que son recurrentes, periodicidad, monto y fecha de cargo. Requerirán tu consentimiento expreso e informado por separado. Avisaremos de cada renovación automática con al menos cinco días naturales de anticipación. Podrás cancelar inmediatamente y sin penalización en un clic desde tu cuenta, sin trámites adicionales. Se detendrán los cargos futuros y recibirás confirmación. Si tienes dificultades, escribe a soporte@silkkasports.com.mx.

Puedes dar por terminado el servicio. El simple desuso o retiro voluntario no genera por sí mismo devolución de una licencia ya puesta a disposición conforme a lo pactado. Respetamos revocación, restitución, bonificaciones y demás remedios legales, en particular por cobros indebidos, incumplimiento o servicio deficiente imputable a Silkka. Para ventas a distancia sujetas al artículo 56 de la Ley Federal de Protección al Consumidor, rige la revocación durante cinco días hábiles y su excepción para servicios a prestarse a diez días hábiles o menos de la orden. La sección 9 regula el cese decidido por Silkka. Consulta procedimiento y ejemplos en https://silkkasports.com/legal/pagos.

## 5. Uso y contenidos

Usa el servicio conforme a la ley y al alcance contratado. Queda prohibido suplantar, acosar, falsificar actas o consentimientos, vulnerar controles, extraer expedientes sin permiso, introducir software dañino, divulgar credenciales, interferir con otras organizaciones o usar sus datos con fines comerciales ajenos. Responde por la gestión diligente de tus permisos y avisa de inmediato de accesos indebidos.

Silkka y sus licenciantes conservan los derechos que les correspondan sobre el programa, diseño, documentación y signos distintivos. No copies, redistribuyas ni explotes esos elementos sin permiso, salvo usos permitidos por ley. Se respetan derechos de terceros y licencias de componentes.

Conservas los derechos que tengas sobre escudos, fotografías, textos y demás materiales. Garantizas que puedes usarlos y que obtuviste permisos de autor, imagen y privacidad para cada destino. Durante el servicio nos autorizas, sin regalías adicionales y de forma no exclusiva, a alojar, reproducir, ajustar tamaño o formato y mostrar esos materiales al público o personal que habilites, por internet y mediante proveedores necesarios, incluso fuera de México. Al cierre solo subsisten los usos necesarios para devolución, bloqueo y conservación legal. No se autoriza publicidad propia con la imagen de participantes. Atenderemos reportes de infracción en soporte@silkkasports.com.mx y podremos retirar preventivamente material cuestionado.

## 6. Encargo de tratamiento de datos deportivos

### Objeto e instrucciones

La organización es responsable de los datos de jugadores, tutores, árbitros, personal y equipos que captura, importa, invita o recibe por enlace para sus ligas. Encarga a Silkka, durante la prestación y el cierre, registrar, ordenar, alojar, cotejar, consultar, corregir, respaldar, devolver y suprimir datos de identidad, contacto, edad, representación, imagen, inscripción, asistencia, credenciales, actas, resultados y disciplina. Solo difundiremos en el portal lo que habilites lícitamente, con los límites de protección de menores.

Son instrucciones documentadas estos términos, tu configuración, las acciones autorizadas y las solicitudes verificables de tus representantes. Rechazaremos o pausaremos instrucciones ilícitas y te avisaremos cuando sea posible. No venderemos, explotaremos para otros fines ni transferiremos esos expedientes por iniciativa propia. Si una autoridad exige información, verificaremos su competencia, limitaremos la entrega y te informaremos salvo prohibición legal.

Para cuentas, seguridad propia, contratación, soporte, Player Plus y decisiones propias de identificación común entre ligas, Silkka asume las obligaciones de responsable descritas en https://silkkasports.com/legal/privacidad.

### Garantías de la organización

- Proporciona tu aviso antes de recabar datos, también al compartir un enlace. Identifica a tu organización, sus contactos, usos, destinatarios, publicaciones y canales de derechos. El aviso de Silkka no sustituye al tuyo.
- Documenta la base legal y las autorizaciones para la captura, cotejo de CURP, vinculación entre ligas, uso de imagen y publicación que correspondan. Mantén los datos correctos, mínimos y vigentes. No cargues expedientes médicos, identificaciones completas ni datos innecesarios en actas o notas.
- Para menores acredita la representación y conserva autorización previa, específica y verificable de quien ejerce patria potestad o tutela. Escucha al menor según su madurez. Separa usos internos de difusión. Ni el permiso ni un perfil abierto habilitan foto pública o nombre completo del menor.
- Controla descargas, dispositivos, personal y copias impresas. Obliga a las personas autorizadas a guardar confidencialidad. Comunica de inmediato revocaciones, incidentes e instrucciones de corrección, bloqueo o supresión. Atiende a titulares y autoridades y aporta evidencia de cumplimiento cuando sea necesaria.

### Compromisos de Silkka y subencargo

Limitaremos el acceso a quienes lo necesiten y mantendremos medidas administrativas, técnicas y físicas proporcionales al riesgo, incluida la separación por organización. El deber de confidencialidad subsiste tras terminar la relación. No adquirimos derechos sobre los datos. Te asistiremos para localizar y atender solicitudes de derechos, revisar incidentes y acreditar el cumplimiento con información razonable que no exponga a terceros ni comprometa la seguridad.

Autorizas el subencargo necesario a Supabase para alojamiento, autenticación y archivos en Estados Unidos, Cloudflare para entrega y protección del sitio desde Estados Unidos y su red global, y Google Workspace para comunicaciones desde Estados Unidos e infraestructura internacional. Limitaremos cada acceso al fin contratado y exigiremos por escrito garantías equivalentes de seguridad, confidencialidad, devolución y supresión. Seguimos respondiendo por nuestras obligaciones. Antes de incorporar otro subencargado con acceso a expedientes te informaremos de su función y ubicación y recabaremos tu autorización documentada. Sin ella no le enviaremos esos datos.

Si conocemos una vulneración de tus datos te avisaremos de inmediato por los contactos registrados, con hechos conocidos, alcance, medidas y recomendaciones, y actualizaremos la información. Como responsable debes evaluar y notificar de inmediato a los afectados si hay impacto significativo en sus derechos patrimoniales o morales. Te apoyaremos sin sustituir tu deber. Las instrucciones finales y el borrado se rigen por la sección 10.

## 7. Disponibilidad y suspensión

Aplicaremos nuestros mejores esfuerzos para mantener disponible el servicio, corregir fallas y avisar mantenimientos previsibles. Puede haber interrupciones por mantenimiento urgente, conectividad o fallas. No ofrecemos disponibilidad continua ni recuperación de todo cambio no sincronizado. Los respaldos dependen del plan y alcance del proveedor. Conserva copias propias actualizadas, con acceso restringido y plazos de eliminación.

Podremos limitar la función afectada por impago exigible, abuso, infracción grave, orden legal o riesgo de seguridad. Comunicaremos motivo, alcance y forma de aclarar o subsanar antes de restringir, con oportunidad razonable de corregir. Si el riesgo exige actuar de inmediato, avisaremos tan pronto sea seguro y legalmente posible. Restableceremos el acceso cuando se resuelva la causa. La suspensión ordinaria por pago conserva consulta y exportación y no borra datos. Podremos terminar por incumplimiento grave no subsanado tras aviso o por imposibilidad legal. Reclama o aclara en soporte@silkkasports.com.mx.

## 8. Responsabilidad y fuerza mayor

Cada parte responde por los daños que le sean atribuibles. En una relación empresarial y solo cuando sea lícito pactarlo, la responsabilidad acumulada de Silkka por incumplimientos ordinarios se limita a daños directos e inmediatos acreditados y al mayor entre lo pagado por la licencia afectada y el total pagado a Silkka por la organización en los doce meses anteriores al hecho. Si ambas cantidades son cero, rige la ley sin ese tope. Dentro de ese mismo ámbito se excluyen pérdidas indirectas o expectativas de negocio no acreditadas.

En relaciones empresariales, la organización indemnizará a Silkka por daños directos y gastos de defensa necesarios, razonables y comprobados por reclamaciones de terceros derivadas de su operación deportiva, datos o contenido sin autorización o instrucciones ilícitas, solo en la proporción imputable a la organización. Daremos aviso oportuno y oportunidad de participar en la defensa. Solo se exigirán cantidades determinadas por resolución firme o convenio que la organización apruebe por escrito.

Ni el tope ni la indemnización limitan derechos de consumidores, trasladan responsabilidades propias de Silkka o alcanzan dolo, culpa grave, daños personales, deberes legales de protección de datos, devoluciones exigibles ni responsabilidades que la ley impida limitar. No se restringe la reparación que corresponda a terceros.

Ante caso fortuito o fuerza mayor, quien lo invoque deberá acreditar el impedimento ajeno, avisar, mitigar los efectos y reanudar el cumplimiento cuanto antes. Solo se excusa lo inevitable mientras dure el impedimento y en la medida permitida por ley. No cubre hechos causados o agravados por la parte, riesgos asumidos ni falta de rentabilidad. Subsisten los remedios legales por prestaciones no entregadas.

## 9. Continuidad si dejamos de ofrecer el servicio

Podemos decidir dejar de ofrecer toda la plataforma o una parte por motivos de negocio, incluida la falta de rentabilidad. Te avisaremos por correo y en la plataforma con al menos 60 días naturales de anticipación al cierre. Identificaremos servicios afectados, fechas, saldos y cómo recuperar tus datos.

- Desde el aviso dejaremos de vender nuevas licencias, torneos, categorías y adicionales del servicio afectado. No habrá renovaciones ni nuevos cargos recurrentes por él.
- Terminaremos los torneos en curso ya pagados y respetaremos las licencias y periodos pagados en curso hasta su fin contratado, aunque sea posterior a los 60 días. Mantendremos las funciones necesarias para concluirlos. El aviso no acorta ni amplía esos plazos.
- Revisaremos lo pagado pendiente de entrega, incluidas credenciales no asignadas, torneos extra sin iniciar y pases sin canjear o sin prestación. Devolveremos a quien pagó el importe efectivo atribuible a lo que ya no se pueda usar, considerando descuentos y sin duplicar devoluciones. Solo aplicaremos una compensación en lugar de dinero si la ley lo permite y la aceptas expresamente. Se conservan los beneficios y remedios exigibles por ley.
- No se abrirán ciclos nuevos al terminar los vigentes. La exportación seguirá disponible conforme a la sección siguiente.

## 10. Fin de la relación y entrega de datos

Durante el servicio y por 30 días naturales desde su terminación efectiva o desde el fin de la última vigencia respetada, lo que ocurra después, tu representante puede solicitar a privacidad@silkkasports.com.mx una exportación de los datos de tu organización. Verificaremos facultades y alcance y acordaremos entrega segura en formato de uso común, sin exponer datos de terceros. Una solicitud oportuna se atenderá aunque la entrega sea posterior. La consulta para cierre no permite operar torneos nuevos.

Al terminar esa ventana y completar solicitudes pendientes, devolveremos o suprimiremos de forma segura los datos por encargo, también en subencargados, salvo instrucción lícita de borrado anterior u obligación legal de conservación. Los datos sujetos a bloqueo quedarán restringidos hasta que expire el motivo. Las copias en respaldos protegidos se eliminarán en su ciclo de rotación y se reaplicarán las bajas si hay restauración. Puedes solicitar constancia. La cuenta personal y los comprobantes de Silkka siguen su propio régimen. Esta ventana no acorta derechos ARCO.

## 11. Comunicaciones, cambios y controversias

Usaremos el correo registrado y el panel para confirmaciones y avisos. Conservaremos la versión, cuenta y fecha de aceptación electrónica. Guarda copia del texto y los comprobantes. Puedes reportar errores por escrito. Los mensajes de datos pueden acreditar el acuerdo conforme a la legislación mexicana.

Anunciaremos cambios contractuales con al menos 30 días naturales antes de su entrada en vigor y solicitaremos nueva aceptación. No alteraremos unilateralmente lo pagado ni aplicaremos cambios retroactivos. Si no aceptas, podrás concluir lo vigente en las condiciones pactadas, sin contratar nuevos periodos, y solicitar asistencia y exportación por correo. Se aplicarán las disposiciones obligatorias desde su vigencia.

Rige la legislación federal mexicana y, en lo conducente, la legislación supletoria aplicable. Las partes empresariales se someten, cuando proceda legalmente, a los tribunales competentes de [POR DEFINIR: ciudad]. Si actúas como consumidor se preservan tus derechos irrenunciables, la competencia de PROFECO y los tribunales que te correspondan por ley. La invalidez de una cláusula no afecta las demás que puedan subsistir.$doc$, now(), true),

('terms_user', 2, 'Términos de uso', $doc$Borrador pendiente de revisión legal

## En corto

- Tu cuenta es personal. Usa solo los permisos que te asignen y protege tus códigos y dispositivos.
- La organización de tu liga decide inscripciones, reglas, resultados, sanciones y aclaraciones deportivas.
- Para menores se requiere intervención del tutor. El enlace de inscripción y Player Plus son para adultos.
- Solo sube contenido autorizado. La foto de cancha no da permiso para hacer publicidad.
- Hoy los pagos son simulados. Una futura renovación automática requerirá tu permiso y aviso previo.
- Si Silkka deja de ofrecer el servicio, se respetarán los periodos pagados en curso y se detendrán los cobros futuros.

## 1. Tu cuenta y tus funciones

SUBLIMADOS SILKKA S. DE R.L. DE C.V., nombre comercial Silkka Sports, opera silkkasports.com desde [POR DEFINIR: domicilio]. Para ayuda o reclamaciones usa soporte@silkkasports.com.mx o [POR DEFINIR: teléfono de atención]. Para datos personales escribe a privacidad@silkkasports.com.mx.

Estos términos aplican a personal de liga, árbitros, entrenadores, jugadores y tutores. Al aceptar por medios electrónicos recibes permiso personal, limitado y no transferible para usar la plataforma según tus funciones. Puedes tener distintos roles en varias organizaciones. Aceptar una invitación no te permite contratar en representación de la organización sin facultades. Si contratas por ella, consulta https://silkkasports.com/legal/terminos.

Usa datos correctos, correo bajo tu control y una contraseña única. No prestes tu cuenta ni publiques enlaces de invitación, QR, pases o plantillas privadas. Avisa si pierdes el dispositivo o sospechas suplantación. Sincroniza las capturas pendientes y protege o elimina las copias locales cuando dejen de ser necesarias.

## 2. Participación y actas

La organización administra el torneo, sus cuotas, sedes, seguridad, aptitud para jugar, arbitraje, disciplina y premios. Silkka proporciona herramientas de registro y cálculo. No dirige partidos ni custodia fondos de las ligas. Presenta inconformidades deportivas al organizador dentro de sus plazos y reporta fallas técnicas a soporte.

- Personal y entrenadores deben usar fichas, fotos y listas solo para la función asignada, respetar la confidencialidad y corregir errores por canales autorizados.
- Árbitros deben verificar participantes, registrar asistencias e incidentes fielmente, sincronizar y revisar el acta antes de enviarla. La disponibilidad de datos sin conexión depende de la descarga previa.
- Jugadores deben usar su propia credencial y comunicar errores. El envío de la solicitud no asegura un lugar. La aprobación corresponde al organizador.

Un acta electrónica tiene el valor interno que le den las reglas de la liga y su proceso de revisión. El registro en Silkka no certifica que los hechos ocurrieron ni sustituye decisiones de autoridades. No manipules resultados ni omitas deliberadamente incidencias.

## 3. Trato, contenidos e imagen

No permitimos acoso, discriminación, amenazas, suplantación, fraude, distribución de datos ajenos sin autorización, acceso indebido, extracción automatizada sin permiso ni acciones que dañen el servicio. No incluyas información médica ni documentos personales en notas de partido.

Conservas tus derechos sobre lo que aportas. Solo comparte fotos, escudos y textos si tienes autorización de quienes tienen derechos sobre el contenido y la imagen. Permites a Silkka alojar, reproducir, adaptar formato y mostrar esos materiales sin exclusividad ni regalías adicionales, mediante proveedores necesarios y durante el servicio, solo para las funciones y audiencias autorizadas. La conservación posterior se limita a entrega, bloqueo y obligaciones legales. Este permiso no incluye publicidad con tu imagen.

El programa, diseño, textos y signos de Silkka o sus licenciantes conservan su protección. No puedes venderlos, copiarlos ni presentarte como representante de Silkka sin autorización, salvo usos legalmente permitidos. Para reportar contenido indebido indica dónde aparece y el motivo, sin reenviar datos de terceros.

## 4. Privacidad y menores

Consulta https://silkkasports.com/legal/privacidad y solicita el aviso de tu organización. Ella responde por la inscripción y la publicación deportiva. Silkka responde por la cuenta y sus propios servicios. La inscripción en línea para adultos requiere autorización para cotejar la CURP entre ligas y foto para verificar identidad en cancha. Los datos deportivos habilitados en el portal son accesibles en internet.

Si eres menor de 18 años, pide a tu madre, padre o tutor legal que gestione tu participación directamente con la organización. No uses el enlace de autoinscripción, no reclames una ficha de menor ni contrates por tu cuenta. Quien ejerza la representación debe autorizar los usos y puede pedir su retiro. En público se usan iniciales y se omite la foto de menores o personas sin edad acreditada. Consulta https://silkkasports.com/legal/menores.

## 5. Player Plus y pases

Player Plus es para mayores de 18 años elegibles. Usa posición y calendario para orientar contenido general de actividad y bienestar. No diagnostica, trata enfermedades, acredita aptitud ni sustituye atención profesional. El cuestionario y el contenido de prueba están pendientes de revisión profesional. No inicies una actividad contra indicación médica. Si sientes dolor o malestar, detente y busca atención.

La declaración de aptitud o de contar con autorización médica requiere una decisión expresa y separada sobre datos sensibles. No envíes estudios clínicos. Puedes negarte y conservar las demás funciones. Aplican además los términos específicos que se presentan antes de activar el módulo, sin renuncia a tus derechos.

Un pase se sujeta a la vigencia y requisitos informados al adquirirlo. Conserva el código en privado y usa tu correo confirmado. Los códigos de Coach Pro se canjean una sola vez y actualmente reservan acceso para cuando se habilite el servicio. Reporta de inmediato un canje no reconocido.

## 6. Compras y derechos de consumidor

Actualmente las operaciones son simuladas y no generan cargos. Player Plus simulado dura 30 días y puedes terminarlo de inmediato con «Cancelar membresía simulada». Para futuras compras reales de pases o membresías se mostrará antes de confirmar el precio total en MXN, alcance, plazo, requisitos y medio de pago. Podrás revisar el pedido y recibirás comprobante. Se prevé usar Stripe para procesar pagos. Para CFDI escribe a facturacion@silkkasports.com.mx.

Si hay cobros automáticos recurrentes se destacarán periodicidad, importe y fecha antes de contratar. Solo procederán con autorización expresa e informada por separado. Avisaremos cada renovación automática por lo menos cinco días naturales antes. Podrás cancelar el servicio, membresía o suscripción de inmediato, en un clic desde la cuenta y sin penalización. Recibirás confirmación y no habrá cargos posteriores. Soporte podrá asistirte si pierdes acceso.

Cancelar detiene cargos futuros. El desuso por sí solo no devuelve lo ya prestado. Conservas la revocación de ventas a distancia cuando proceda, el reintegro de cobros indebidos y los remedios, bonificaciones e indemnizaciones previstos por ley. Para el plazo de cinco días hábiles, su excepción en servicios próximos, reclamaciones y devoluciones consulta https://silkkasports.com/legal/pagos. No necesitas renunciar a acciones legales ni aceptar crédito de la tienda.

## 7. Suspensión, continuidad y salida

La organización puede retirar permisos conforme a sus reglas. Silkka puede restringir proporcionalmente accesos por incumplimiento grave, impago exigible, riesgo o mandato legal. Explicaremos la causa y cómo aclarar o corregir antes de actuar, salvo urgencia o impedimento legal. En ese caso avisaremos tan pronto sea posible. Podremos cerrar el acceso por infracciones graves sin corregir y lo restableceremos cuando se resuelva la causa de una suspensión. Puedes dejar de usar el servicio y solicitar el cierre de tu cuenta. La conservación legal y los registros gestionados por la liga tienen reglas propias.

Si por razones de negocio, incluida falta de rentabilidad, dejamos de ofrecer el servicio o una parte, avisaremos al menos 60 días naturales antes por correo y plataforma. Desde el aviso cesarán ventas de nuevas licencias, torneos, categorías y adicionales afectados, renovaciones y cargos recurrentes. Respetaremos torneos, licencias y periodos pagados en curso hasta el fin pactado aunque sea posterior. Quien pagó recibirá el importe atribuible a lo prepagado que no se pueda utilizar o una compensación permitida que acepte expresamente. La organización tendrá 30 días naturales desde el fin efectivo de la última prestación para pedir la exportación antes del borrado seguro, con las reservas legales. Tus derechos sobre datos personales no vencen con esa ventana.

## 8. Alcance, cambios y reclamaciones

Aplicamos nuestros mejores esfuerzos para mantener el servicio, con posibles interrupciones por mantenimiento o conectividad. Cada parte responde por hechos propios y daños atribuibles conforme a la ley. El uso del software no convierte a Silkka en responsable de decisiones deportivas, lesiones, sedes, conducta de terceros o cobros independientes de la liga. Respondemos por nuestras propias acciones u omisiones. Nada excluye dolo, culpa grave, responsabilidad legal ni derechos irrenunciables de consumidores.

Guardamos la cuenta, fecha y versión de la aceptación electrónica. Avisaremos cambios por correo o plataforma al menos 30 días naturales antes de aplicarlos y pediremos nueva aceptación. No alteraremos unilateralmente tus compras vigentes. Si no aceptas, podrás concluir lo contratado bajo lo acordado, solicitar ayuda por correo y no renovar. Prevalece la ley obligatoria desde su vigencia.

Rige la legislación federal mexicana y la supletoria que corresponda. Puedes acudir a PROFECO y a los tribunales competentes conforme a la ley. Los canales internos de ayuda no son requisito para hacerlo.$doc$, now(), true),

('payments', 1, 'Pagos, reembolsos y cancelaciones', $doc$Borrador pendiente de revisión legal

## En corto

- Hoy todas las compras son simuladas. No pedimos dinero ni datos de tarjeta para probar la plataforma.
- Cada categoría de torneo lleva un pago único. Confirma siempre el precio total en MXN.
- Una compra o la aceptación de términos no activan por sí solas cargos recurrentes.
- Si ofrecemos renovación automática, avisaremos al menos cinco días naturales antes. Podrás cancelar de inmediato y sin penalización.
- Si detectas un error, escribe a soporte@silkkasports.com.mx con la referencia. No envíes datos de tarjeta.
- Las cuotas y multas de la liga se aclaran directamente con su organización.

## 1. Antes de comprar

SUBLIMADOS SILKKA S. DE R.L. DE C.V. opera Silkka Sports en silkkasports.com. Atención de reclamaciones en [POR DEFINIR: domicilio], [POR DEFINIR: teléfono de atención] y soporte@silkkasports.com.mx. Esta guía resume los términos de la operación. No altera las condiciones aceptadas ni reduce derechos legales.

Cuando se habiliten cobros reales, antes de confirmar verás características, disponibilidad, cantidades, plazo, restricciones, descuentos, forma de entrega o activación, medio de pago y total en MXN. Podrás corregir o abandonar la operación antes de enviarla y recibirás constancia al confirmarse. Usaremos conexión cifrada y acceso restringido. Se prevé que Stripe procese el pago. No conservaremos la tarjeta completa ni su código de seguridad.

Una categoría cubre el torneo contratado. Revisa qué credenciales, cupos y beneficios incluye. Distingue los adicionales con precio propio de los obsequios. Un pase canjeado para una función futura reserva ese derecho. El canje por sí solo no acredita que el servicio ya se prestó. Si pagas directamente a la liga, ella recibe y administra esos fondos.

## 2. Cancelación y renovación

En Player Plus puedes elegir «Cancelar membresía simulada» para terminarla de inmediato. La simulación no produce cargos bancarios ni devoluciones monetarias.

Antes de cualquier cobro automático recurrente real destacaremos de forma accesible la recurrencia, periodicidad, monto y fecha de cobro. Requerirá tu autorización expresa e informada en una acción separada. La renovación automática se notificará por el correo registrado al menos cinco días naturales antes, con datos del siguiente cargo y acceso a la cancelación.

Podrás cancelar el servicio, suscripción o membresía de inmediato, sin penalización, en un clic desde tu cuenta. No tendrás que justificarte ni llamar. Confirmaremos la baja y detendremos futuros cargos. Si no puedes entrar, solicita asistencia en soporte@silkkasports.com.mx. Borrar los datos del navegador o dejar de usar la app no comunica una cancelación.

## 3. Cuándo procede una devolución

- Revocación. Si tu operación está sujeta al artículo 56 de la Ley Federal de Protección al Consumidor, puedes revocar sin responsabilidad durante los cinco días hábiles desde la entrega del bien o firma del contrato, lo último que ocurra. Notifica por medio fehaciente, por ejemplo con aviso del que conserves acuse. Se deja sin efecto la operación y se reintegra el precio pagado. Para servicios, ese supuesto no aplica si la fecha de prestación cae a diez días hábiles o menos de la orden de compra. Esto no afecta los demás remedios.
- Cobro duplicado o superior al acordado. Revisaremos la referencia y devolveremos el exceso que corresponda dentro de los cinco días hábiles siguientes a la reclamación del consumidor, sin perjuicio de intereses y otros derechos legales. Reporta cargos no reconocidos también a tu institución financiera.
- Servicio no prestado o deficiente por causa imputable al proveedor. Procederán los remedios legales y, cuando se actualicen los supuestos de los artículos 92 Bis y 92 Ter de esa ley, una bonificación o compensación de al menos 20 % del precio pagado, sin afectar las indemnizaciones procedentes.
- Cambio de planes del cliente. El desuso, un torneo que la liga decida abandonar o una credencial utilizada no generan por sí solos devolución si se cumplió lo ofrecido. Se respetan beneficios pactados y derechos irrenunciables.
- Cese decidido por Silkka. Se respetará lo pagado en curso hasta su fin y se devolverá a quien pagó lo efectivamente atribuible a prestaciones que ya no pueda utilizar, por ejemplo credenciales no asignadas, torneos extra sin iniciar y pases pendientes. Consideraremos descuentos y consumos acreditados. Un obsequio sin precio propio no genera un segundo reembolso. No impondremos saldo en vez de dinero. Una alternativa requiere aceptación expresa y que la ley la permita.

## 4. Cómo reclamar y facturar

Escribe a soporte@silkkasports.com.mx con referencia, fecha, importe, medio de contacto y motivo. Si no tienes folio, danos los datos mínimos para ubicar la operación. No envíes contraseñas, códigos de seguridad ni fotografías de tarjetas. Confirmaremos recepción, revisaremos el caso y comunicaremos la decisión y, si procede, importe, fecha y referencia de devolución. Usaremos el medio original salvo alternativa legalmente procedente y acordada. El reflejo bancario depende de la institución, sin ampliar nuestros plazos legales.

Para solicitar CFDI por una operación real, contacta a facturacion@silkkasports.com.mx con la referencia. Te indicaremos cómo proporcionar los datos fiscales necesarios. [POR DEFINIR: proceso con contador]. Se respetan las obligaciones fiscales aunque no se solicite la factura.

Consulta https://silkkasports.com/legal/terminos o https://silkkasports.com/legal/terminos-usuarios. Si eres consumidor puedes acudir directamente a PROFECO o a los tribunales competentes.$doc$, now(), true),

('security_policy', 1, 'Política de seguridad', $doc$Borrador pendiente de revisión legal

## En corto

- Protegemos cuentas, archivos, credenciales, partidos y registros de actividad.
- Usamos conexiones cifradas y limitamos el acceso según la organización y la función.
- Protege tu cuenta y los equipos donde guardas plantillas o actas sin conexión.
- Si detectas un problema, detente y escribe a seguridad@silkkasports.com.mx sin enviar información ajena.
- Si una vulneración de datos bajo nuestra responsabilidad afecta significativamente tus derechos, te avisaremos de inmediato.

## 1. Cómo protegemos la información

SUBLIMADOS SILKKA S. DE R.L. DE C.V. opera Silkka Sports. Aplicamos medidas administrativas, físicas y técnicas acordes con el riesgo y la naturaleza de la información. La protección también depende de los proveedores, del organizador y de las personas con acceso autorizado.

- El sitio alojado utiliza HTTPS para cifrar el tránsito y HSTS para indicar al navegador que conserve conexiones seguras.
- Las políticas de acceso por fila en la base de datos separan organizaciones. Los permisos por rol y función restringen el acceso y los cambios. La plataforma tiene accesos específicos de administración. Los secretos privilegiados se mantienen fuera del navegador.
- Separamos archivos privados de contenidos públicos. Una bitácora registra operaciones relevantes para revisar cambios e investigar incidentes. Limitamos el acceso a lo necesario y exigimos confidencialidad incluso al terminar la relación.
- El alcance y disponibilidad de respaldos dependen del proveedor y del plan activo. Los archivos y la base de datos pueden tener coberturas distintas. Una captura pendiente en tu equipo puede no estar incluida. No se garantiza recuperación íntegra ni disponibilidad ininterrumpida.

## 2. Qué puedes hacer

Usa contraseña única, protege el correo de recuperación, actualiza el dispositivo y activa su bloqueo. No compartas cuentas, códigos de acceso, QR, contraseñas o enlaces privados. Verifica el dominio antes de entrar. Cierra sesión al terminar, especialmente en equipos compartidos. Si pierdes acceso, protege también tu correo, cambia la contraseña desde un equipo confiable y avisa a soporte@silkkasports.com.mx.

Quien administre una organización debe revisar permisos, retirar accesos al salir alguien, proteger respaldos y limitar publicaciones. Quien arbitre debe sincronizar antes de borrar información local. No dejes plantillas, fotos ni credenciales en dispositivos de terceros.

## 3. Reportes de buena fe

Si adviertes una vulnerabilidad al usar tu cuenta, detente. Escribe en privado a seguridad@silkkasports.com.mx con fecha aproximada, función afectada, qué observaste y cómo contactarte. Usa ejemplos ficticios y capturas sin identificadores ni enlaces privados. Si viste información ajena por accidente, no la abras de nuevo, copies, modifiques o compartas. Informa del alcance aparente sin adjuntarla.

Recibimos reportes de buena fe. Este canal no autoriza pruebas sobre terceros, acceso sin permiso, interrupciones, engaños ni extracción de datos. Evita publicar detalles que pongan a alguien en riesgo mientras se corrige el problema. No ofrecemos recompensas monetarias. Revisaremos el reporte y podremos pedirte aclaraciones por un medio seguro.

## 4. Respuesta y aviso

Al conocer un incidente procuramos contenerlo, preservar evidencias con acceso limitado, evaluar datos y personas afectadas, corregir la causa y revisar las medidas. Si somos responsables y confirmamos una vulneración que afecte significativamente derechos patrimoniales o morales, avisaremos de inmediato a las personas afectadas por el medio de contacto disponible, sin esperar el cierre de la investigación.

Comunicaremos qué ocurrió, qué datos se comprometieron, qué medidas tomamos, qué puedes hacer para protegerte y dónde obtener más información. Actualizaremos el aviso si surgen hechos relevantes. Si actuamos como encargado avisaremos de inmediato a la organización responsable y la asistiremos para que cumpla su deber de notificación. Atenderemos los requerimientos de autoridad que procedan. Consulta https://silkkasports.com/legal/privacidad.$doc$, now(), true),

('minors_image', 1, 'Menores de edad y uso de imagen', $doc$Borrador pendiente de revisión legal

## En corto

- La seguridad, dignidad e interés superior de niñas, niños y adolescentes guían estas reglas.
- La organización debe informar y obtener autorización verificable de quien ejerza patria potestad o tutela antes de registrar al menor.
- En el portal mostramos iniciales y omitimos la foto del menor, incluso si tiene permiso para usar una credencial.
- La foto de cancha es para verificar identidad. Publicidad y difusión requieren permisos distintos.
- La inscripción por enlace y Player Plus quedan reservados a mayores de 18 años.
- Puedes pedir corrección, retiro o ayuda a tu organización y a privacidad@silkkasports.com.mx.

## 1. Antes del registro

Si tienes menos de 18 años, pide ayuda a quien te representa. Si algo te incomoda o ves una imagen tuya que no debería estar ahí, puedes avisarnos sin enviar la foto. Dinos en qué liga o página ocurrió. Escucharemos tu petición y priorizaremos tu protección.

La organización administra la ficha deportiva. Debe proporcionar su propio aviso en lenguaje comprensible, comprobar la representación y explicar al menor y a su representante qué datos necesita, por qué, quién podrá verlos y cómo retirar el permiso. Debe escuchar la opinión del menor de acuerdo con su edad y madurez y evitar cualquier uso que lo ponga en riesgo.

La organización documentará la autorización previa de quien ejerce patria potestad o tutela con fecha, versión, alcance, identidad y facultades, así como posteriores cambios o retiros. Debe obtenerla por separado para los usos que correspondan, entre ellos identificación mediante CURP, fotografía para credencial y difusión. Registrar un nombre y una fecha en el sistema no sustituye la evidencia. No subas documentos familiares a campos libres.

## 2. Identidad y visibilidad

Las altas de menores se gestionan con la organización. No se permite reclamar por invitación perfiles de menores o con edad sin confirmar, usar el enlace de autoinscripción para ellos ni activar Player Plus a su nombre. El tutor no puede eludir esos límites.

Una credencial puede requerir foto para verificación visual por personal autorizado, incluidos árbitros de partidos asignados. Los controles sin conexión pueden mantener una copia en el dispositivo. El organizador debe protegerla y retirarla cuando ya no sea necesaria. La autorización de uso interno no permite publicar ni comercializar la foto.

El portal limita a iniciales el nombre de menores y personas sin edad acreditada y no muestra su foto, aun con perfil público. Equipo, número, posición y estadísticas pueden permitir reconocerlos por contexto. La organización debe evaluar el riesgo antes de publicar y mantener privada la información si la exposición puede causar daño. No uses escudos, apodos, notas ni fotos de grupo para eludir esa protección.

## 3. Fotografías y otros usos

Para cualquier edad, quien aporte imágenes debe contar con permisos de las personas retratadas y derechos suficientes del fotógrafo o titular. Una autorización para credencial no ampara campañas, venta de imágenes, redes sociales ni fotografías profesionales de partidos. Esos usos deben evaluarse y autorizarse específicamente antes de realizarse. El permiso del tutor no habilita usos contrarios a los derechos del menor.

## 4. Cómo pedir el retiro

Contacta a la organización o escribe a privacidad@silkkasports.com.mx indicando liga, equipo, ubicación de la imagen y acción solicitada. No adjuntes identificaciones ni fotos por correo abierto. Si hace falta, te indicaremos cómo acreditar identidad y representación. En situaciones de riesgo solicita resguardo urgente para que podamos valorar medidas inmediatas mientras se verifica el caso.

Puedes pedir acceso, rectificación, cancelación, oposición, limitación o revocación. La organización instruirá el retiro de los usos a su cargo y Silkka atenderá los propios, restringiendo la difusión y gestionando las copias bajo su control. Se informará de las obligaciones de conservación que impidan borrar de inmediato. La revocación tiene efectos hacia el futuro. No podemos asegurar la eliminación de copias independientes de terceros, pero ayudaremos a identificar dónde pedir el retiro. Para los plazos y el procedimiento de Silkka consulta https://silkkasports.com/legal/privacidad.$doc$, now(), true),

('local_storage', 1, 'Almacenamiento local y cookies', $doc$Borrador pendiente de revisión legal

## En corto

- Usamos almacenamiento del navegador para entrar, retomar trámites y trabajar sin señal.
- El dispositivo puede conservar borradores, credenciales y datos de arbitraje.
- Hoy no usamos cookies de rastreo, publicidad personalizada ni analítica de terceros.
- Sincroniza antes de borrar datos del sitio. Podrías perder capturas pendientes.
- Si incorporamos analítica opcional, te pediremos permiso antes de activarla y podrás rechazarla.

## 1. Qué se guarda

Silkka Sports, operada por SUBLIMADOS SILKKA S. DE R.L. DE C.V., utiliza tecnologías de sesión y almacenamiento local para que funcionen las tareas que solicitas. Una cookie puede enviarse al sitio con una petición. El almacenamiento local permanece en el navegador y la aplicación lo consulta para recuperar información. Los proveedores pueden utilizar mecanismos técnicos esenciales para seguridad y entrega del sitio.

- Acceso y continuidad. Sesión de autenticación, selección de plan, estado de revisión de documentos y, al registrarte, correo, tipo de alta y fecha de las casillas marcadas. El recordatorio de aceptación se considera hasta por 14 días y solo para las versiones que ya estaban publicadas.
- Enlaces. Para continuar después de confirmar correo podemos recordar el código de invitación por menos de siete días y el de inscripción por menos de 30 días. Esto no amplía su vigencia real ni restablece un enlace revocado.
- Preferencias y borradores. Guardamos opciones de navegación y avance de formularios, como la configuración de una liga. Parte del avance también puede guardarse en el servidor.
- Uso sin conexión. Según tu rol, el equipo puede guardar credenciales y códigos, plantillas, nombres, números, fotos descargadas y sus referencias, controles de asistencia, reloj, eventos, correcciones y operaciones pendientes de sincronizar. Protege el equipo como protegerías una lista de participantes.

## 2. Duración y control

Los datos de sesión de la pestaña suelen desaparecer al cerrarla. Otros pueden permanecer hasta que el servicio los reemplace, los retire o borres los datos del sitio. Que un enlace caduque no implica que el navegador elimine de inmediato su copia. Cerrar sesión puede dejar borradores y datos de trabajo sin conexión en el dispositivo.

Antes de limpiar el navegador, comprueba con conexión que se hayan enviado los registros. Cierra sesión y busca en la configuración de privacidad del navegador los datos de sitios, selecciona el dominio de Silkka y elimínalos. Repite en cada dispositivo que hayas usado. Bloquearlos puede impedir entrar o continuar sin señal. Borrar una copia local no cancela una membresía, elimina la cuenta ni borra los registros conservados en el servidor.

## 3. Cambios y consultas

Actualmente el uso es funcional, sin seguimiento publicitario ni medición de terceros. Si añadimos analítica opcional, informaremos antes de su finalidad, proveedor, datos y duración. Solo se activará si aceptas y podrás rechazarla o retirar el permiso sin perder funciones esenciales. Para consultas escribe a privacidad@silkkasports.com.mx o revisa https://silkkasports.com/legal/privacidad.$doc$, now(), true);
