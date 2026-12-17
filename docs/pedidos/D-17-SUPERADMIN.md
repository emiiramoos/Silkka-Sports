# D-17 · Panel de superadministración (pedido del propietario, 2026-12-17)

Primera vez que el propietario recorre `/admin` con la cuenta de superadmin. Resumen fiel de lo que pidió:

## Lo que está bien y se conserva
- Negocio con KPIs: MRR, ARR, organizaciones, suspendidas, ligas, equipos, jugadores, tickets abiertos.
- Costos directos, margen bruto mínimo, solicitudes de cotización, convenios (útiles sobre todo para administradores).
- Registro nuevo de productos (descripción, categoría, unidad, precio).

## Cambios pedidos
1. **Cada cosa en su lugar, nada general.** Secciones separadas en lugar de una sola página larga.
2. **Mensajes de contacto por tipo**: un apartado por tipo de consulta (queja, privacidad, soporte, etc.) para saber de qué es cada cosa.
3. **Orden del mensaje**: primero tipo de consulta, fecha y hora; luego nombre y correo; luego el mensaje, en bloques separados.
4. **Responder desde el panel**: escribir ahí y que la respuesta le llegue por correo a la persona. Decisión: **envío directo con Resend** (gratis hasta 3,000/mes; requiere cuenta y dominio del propietario).
5. **Marcar como atendido** con palomita verde. No quiere un pipeline aparte.
6. **Tickets abiertos** debe contar los mensajes sin atender.
7. **Clientes**: entrar a cada organización (Liga del Valle, Liga Simulada del Norte, Silkka, …) **sin editar** y ver ligas, torneos, categorías activas, etc.
8. **Planes editables** de verdad (hoy solo se ven).
9. **Programas**: ya no existen Pro ni Elite. Dejar Silkka Pro, Player Plus y los próximos (Coach Pro).
10. Los cambios del panel **actualizan la página**.
11. **Doble verificación antes de guardar** cambios que tocan la página: «¿Estás seguro?» + **código por correo** (decisión del propietario).
12. «Asignación de categorías» y otras partes **desactualizadas**: actualizar o aclarar.
13. **Productos**: poder editar los que ya existen.
14. **Buzón para administradores de liga**: desde superadmin mandar recordatorios o avisos (fin de plan, cobro, malas prácticas) al buzón del administrador de la organización.
15. Superadmins son el propietario y el equipo de Silkka.
16. **Tienda**: se verá al final; hoy es puro texto y quiere imágenes. Fuera de este bloque.

## Plan técnico (Claude)
- D-17a secciones + mensajes (categorías nuevas en el formulario, estados `new/answered/archived`, historial de respuestas).
- D-17b vista de cliente por RPC de solo lectura para superadmin.
- D-17c planes y programas editables; desactivar Pro/Elite sin borrar historial; Coach Pro «próximamente».
- ✅ D-17d verificación (5400): RPC que genera un código de 6 dígitos (solo hash en BD, 10 min, 5 intentos) y lo envía con Resend; las escrituras de planes/programas/productos/costos/margen/convenios exigen una verificación vigente (BD, no frontend). Se activa cuando exista la llave de Resend en Vault, igual que el captcha.
- D-17e tabla de avisos por organización con RLS y pruebas de aislamiento.
- D-17f Resend desde la BD (extensión `http`, llave en Vault `resend_api_key` que pega el propietario en el panel de Supabase; nunca en el chat ni en el repo). También servirá como SMTP de Supabase Auth para que lleguen las confirmaciones de cuenta.
- GPT sin cupo hasta las 7:14 PM del 17-dic: Claude implementa; revisión de GPT cuando vuelva.
