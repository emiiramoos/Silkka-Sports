# Experiencia completa por tipo de cuenta — Revisión de punta a punta

**Fecha:** 2026-12-04 · **Por:** Claude (líder técnico) · **Pendiente:** revisión independiente de ChatGPT (UX) y del propietario, usuario por usuario.
**Alcance:** lanzamiento **solo futbol** (decisión del propietario, 2026-12-04; ~1 año antes de otros deportes, ver ADR-0013).
**Método:** inventario real del código (rutas, pantallas, RPC y políticas) contra el recorrido ideal de cada persona. Nada aquí es supuesto: cada ❌ se verificó en el código.

Leyenda: ✅ listo y probado · 🟡 parcial (BD lista o UI de solo lectura) · ❌ no existe

---

## 1. Principio: una persona, una cuenta

- Cada persona tiene **una sola cuenta** (un correo) y **roles** por organización: puede ser árbitro en la liga A, jugador en la liga B y dueño de la liga C con el mismo usuario. Así ya funciona la BD (`memberships`, `referees.user_id`, `athletes.user_id`).
- **Player Plus** no es otra cuenta: es una membresía que se agrega a la cuenta de un jugador adulto.
- Las **cuentas de Silkka** (superadmin, soporte y mantenimiento) son cuentas normales con permiso de plataforma (`platform_admins`), separadas de los clientes y con auditoría de cada intervención.
- Consecuencia de diseño: al entrar, la app debe **llevar a cada quien a lo suyo** (el árbitro a sus partidos, el jugador a su perfil, el dueño a su panel) y ofrecer un **selector de rol u organización** cuando tenga varios.

## 2. Mapa de cuentas

| Cuenta | Cómo nace | Quién la crea | Al entrar debería ver | Hoy |
|---|---|---|---|---|
| Visitante / aficionado | Sin cuenta | — | Directorio de ligas y portal público | ✅ |
| Dueño (owner) | Registro + plan + crear organización | Él mismo | Panel de su organización con siguiente paso | 🟡 panel de solo lectura |
| Administrador de liga | Invitación del dueño | Dueño | Panel de su liga | 🟡 invitación y equipo de trabajo de su liga. Operación deportiva pendiente (T-16) |
| Coordinador | Invitación | Dueño o admin. | Partidos por aprobar, calendario | 🟡 invitación disponible. Operación deportiva pendiente. |
| Finanzas | Invitación | Dueño | Ingresos, adeudos, cotizaciones | 🟡 invitación y destino al panel disponibles. |
| Árbitro | Invitación + alta en `referees` | Dueño o admin. | Sus partidos asignados | 🟡 invitación y captura offline disponibles. Asignación desde panel pendiente. |
| Entrenador / delegado | Invitación ligada a su equipo | Dueño o admin. | Su equipo: plantilla, calendario, sanciones | 🟡 invitación por equipo disponible. Herramientas pendientes. |
| Jugador | Lo da de alta el equipo; él **reclama** su perfil | Staff + él | Su perfil, partidos, credencial QR, estadísticas | 🟡 reclamo de perfil adulto disponible. Mi perfil pendiente. |
| Jugador Player Plus | Jugador adulto que activa la membresía | Él mismo | Su plan semanal | ✅ (simulado) |
| Superadmin Silkka | Alta manual en `platform_admins` | Propietario | Métricas, clientes, planes, tienda, Player Plus | 🟡 lectura y tienda; edición de planes ❌ |
| Soporte Silkka | Propuesto | Superadmin | Tickets y vista de cliente sin datos sensibles | ❌ (tabla `support_tickets` sin UI) |
| Mantenimiento / operación | Propuesto | Superadmin | Estado del sistema, modo mantenimiento, respaldos | ❌ |

## 3. Procesos de cuenta comunes a todos

| Proceso | Qué debe pasar | Hoy | Nota |
|---|---|---|---|
| Registro | Nombre, correo, contraseña; elegir **para qué** viene (organizar, me invitaron, soy jugador) | 🟡 | REQUEST-006 implementado. Falta verificar en navegador. |
| Confirmar correo | Correo de confirmación y pantalla "revisa tu correo" | 🟡 | Implementado con reenvío. Mailpit pendiente de prueba. |
| Iniciar sesión | Correo y contraseña; destino según rol | 🟡 | `/inicio` resuelve por rol o muestra una elección. |
| Olvidé mi contraseña | Correo de recuperación y pantalla para nueva contraseña | 🟡 | Implementado. Mailpit pendiente de prueba. |
| Invitaciones | Enlace de un solo uso con expiración, rol y alcance (liga o equipo); aceptar con cuenta nueva o existente | 🟡 | Enlace copiable y WhatsApp implementados. Correo transaccional pendiente. |
| Reclamar perfil de jugador | El jugador vincula su cuenta a su ficha (código o invitación) | 🟡 | Vinculación por invitación para perfiles adultos implementada. Tutor pendiente. |
| Selector de organización y rol | Cambiar de liga u organización sin salir | 🟡 | Selector disponible en Inicio si hay varias opciones. |
| Mi cuenta | Nombre, correo, contraseña e historial de aceptación | 🟡 | Mi cuenta implementada. Derechos ARCO y exportación pendientes.
| Cerrar sesión | En este y en todos los dispositivos | 🟡 | Cierre local desde la navegación y global desde Mi cuenta. |
| Aviso de privacidad y términos | Visibles en registro y pie, con aceptación versionada | 🟡 | Borradores públicos v1. Falta revisión legal y prueba E2E. |
| Menores en plantillas | Consentimiento del tutor, datos mínimos, iniciales sin foto en público | 🟡 | La regla pública existe (nota 7 de PERMISSIONS); falta el flujo del consentimiento |
| Borrar cuenta y derechos de acceso, rectificación, cancelación y oposición | Solicitud desde "Mi cuenta"; exportar mis datos | ❌ | |
| Notificaciones | Correo (y después push) para invitación, partido asignado, resultado aprobado, sanción | ❌ | El correo transaccional tiene costo a partir de cierto volumen: se pedirá con formato de BUDGET |

## 4. Recorrido por usuario

### 4.1 Dueño de la organización (organizador)
| Etapa | Hoy | Falta |
|---|---|---|
| Conoce la landing, precios y beneficios | ✅ | Prueba social real (sin inventar) cuando exista el piloto |
| Se registra, elige plan y crea la organización | ✅ | Starter con 30 días de prueba; Pro y Elite con pago (simulado) |
| Identidad: logo, colores, ciudad, zona horaria | ❌ | Storage de logos (T-09) y `organizations.timezone` (REQUEST-005) |
| Arma su primera liga (liga → temporada → competición → sedes → equipos → calendario) | ❌ | **REQUEST-005, armador de ligas** |
| Invita a su staff y árbitros | 🟡 | Enlace para copiar o compartir por WhatsApp. Correo transaccional pendiente (T-08). |
| Da de alta jugadores (uno por uno o lista) | ❌ | T-02, con límite del plan visible |
| Opera la jornada: aprueba resultados, reprograma, suspende | ❌ | T-04 y UI de aprobación |
| Sanciones (manuales y por acumulación de tarjetas) | 🟡 | BD; T-05 y UI |
| Comunicados y patrocinadores | 🟡 | BD y portal; falta UI de gestión |
| Finanzas: inscripciones, cuotas, adeudos y gastos | 🟡 | Resumen; falta captura (CRUD) y recordatorios |
| Silkka Store y beneficios de su plan | ✅ | |
| Suscripción: ver plan, cambiar, pagar, cancelar | 🟡 | Simulado; Stripe en modo prueba después |
| Fin de temporada: liguilla, campeón, archivar, nueva temporada copiando equipos | ❌ | Liguilla en motor; falta flujo |
| Exportar sus datos | ❌ | Prometido en el aviso de suspensión: hay que cumplirlo |

### 4.2 Administrador de liga y coordinador
| Etapa | Hoy | Falta |
|---|---|---|
| Recibe invitación y entra | 🟡 | Enlace implementado. |
| Ve solo su liga (si es acotado) | ❌ | T-16 (hoy falla cerrado: seguro, pero no puede trabajar) |
| Calendario, aprobación de resultados, sanciones y comunicados | ❌ | UI |
| El coordinador **no** crea ligas | ✅ | BD |

En **Equipo de trabajo**, el propietario ve los lugares del plan con los administradores activos y las invitaciones pendientes. Al invitar elige Control total, Operación deportiva, Finanzas o Personalizado. Cada interruptor personalizado toma su nombre y descripción del catálogo. El propietario puede editar los permisos de un administrador con confirmación. El administrador consulta **Tus permisos** y el panel habilita las acciones que la BD autoriza. Un perfil de Finanzas puede consultar el libro, pero la edición de equipos requiere agregar Operación deportiva. Las invitaciones de propietario se remiten a soporte hasta implementar el flujo de transferencia verificada.

### 4.3 Árbitro
| Etapa | Hoy | Falta |
|---|---|---|
| Invitación, cuenta y alta como árbitro de la organización | 🟡 | Implementado. Falta probar alta y confirmación en Mailpit. |
| Ve sus partidos asignados (hoy, próximos) | ✅ | Aviso cuando le asignan uno |
| Antes del partido: plantillas con foto y número, validación de credencial QR | 🟡 | T-06 (plantilla en ligas privadas) y T-07 (escáner) |
| Captura en vivo sin conexión: goles, tarjetas, cambios, incidencias | ✅ | Probado en E2E con resincronización sin duplicados |
| Firma del acta y envío | 🟡 | Envía a `submitted`; falta la firma de capitanes o delegados |
| Correcciones después de enviar | ✅ | Solo el staff (regla de BD) |
| Su historial y sus pagos de arbitraje | ❌ | `referee_fee` existe en finanzas; falta vista |

### 4.4 Entrenador / delegado
| Etapa | Hoy | Falta |
|---|---|---|
| Invitación ligada a su equipo | 🟡 | Enlace implementado. Herramientas del equipo pendientes (T-16). |
| Plantilla: alta de jugadores (con límite), números, fotos y documentos | ❌ | |
| Calendario, resultados y sanciones de su equipo | ❌ | |
| Pagos pendientes del equipo (inscripción, arbitraje) | ❌ | |
| Firma del acta al terminar el partido | ❌ | |

### 4.5 Jugador (y Player Plus)
| Etapa | Hoy | Falta |
|---|---|---|
| Recibe invitación y reclama su perfil | 🟡 | Disponible para adultos. Falta prueba integrada. |
| Mi perfil: equipo, número, estadísticas, tarjetas, suspensiones | ❌ | |
| Credencial digital QR | 🟡 | BD; falta mostrarla |
| Calendario de su equipo | 🟡 | Solo dentro de Player Plus |
| Player Plus: requisitos, aptitud, términos, activación y plan semanal | ✅ | Simulado. Ajustes de UX: aviso fijo más compacto en celular y textos sin jerga ("Día de partido" en vez de "MD") |
| Cancelar Player Plus | ✅ | RPC; falta el botón visible y la confirmación |
| Fotos profesionales | ❌ | Próximamente (C-06) |

### 4.6 Aficionado (sin cuenta)
| Etapa | Hoy | Falta |
|---|---|---|
| Encuentra la liga (directorio o enlace compartido) | ✅ | |
| Tabla, calendario, resultados, goleadores, equipos, comunicados | ✅ | |
| Compartir un resultado o la tabla (imagen para WhatsApp e Instagram) | ❌ | Gran motor de crecimiento gratuito |
| Seguir a un equipo | ❌ | Fase posterior |

### 4.7 Equipo Silkka (superadmin, soporte y mantenimiento)
| Etapa | Hoy | Falta |
|---|---|---|
| Métricas de negocio, clientes y auditoría | ✅ | |
| Planes editables desde la BD | 🟡 | Edición en UI |
| Beneficios, tienda, cotizaciones y excepciones de margen | ✅ | |
| Player Plus: contenido con revisión profesional, términos y membresías | ✅ | |
| Intervenir a un cliente (suspender, extender prueba) con motivo auditado | 🟡 | RPC; falta UI |
| Soporte: tickets y vista del cliente sin datos sensibles | ❌ | Propuesta: rol `support` de plataforma con permisos menores que superadmin |
| Mantenimiento: modo mantenimiento con aviso, estado de servicios, respaldos y restauración probada | ❌ | Monitoreo y respaldos de producción pueden tener costo (formato BUDGET) |
| Gestión de cuentas de plataforma (dar y quitar acceso) | ❌ | Hoy es alta manual en la BD |

## 5. Hallazgos críticos (en orden)

1. **Invitaciones y reclamo de perfil adulto implementados** en REQUEST-006. Falta verificar el recorrido completo.
2. **El panel del organizador es de solo lectura.** La BD permite crear y operar todo, pero no hay pantallas: el organizador no puede armar ni operar su liga (REQUEST-005 + T-02/T-04).
3. **Confirmación y recuperación implementadas** en la UI. Falta verificar con Mailpit.
4. **Destino según rol implementado.** Sin rol, Inicio pregunta la intención.
5. **Aviso de privacidad y términos** publicados como borradores v1, con recibos versionados. Consentimiento de tutores y revisión legal pendientes.
6. **Roles acotados a liga o equipo (T-16)** fallan cerrado: es seguro, pero esas cuentas no pueden trabajar todavía.
7. **Equipo Silkka sin herramientas de soporte ni mantenimiento.**

## 6. Plan propuesto (solo futbol, sin prisa, un usuario a la vez)

Cada bloque cierra con: pruebas de BD y E2E del recorrido completo de ese usuario, capturas en celular y escritorio, revisión de ChatGPT (UX) y **sesión de revisión con el propietario** antes de pasar al siguiente.

| Bloque | Usuario en foco | Contenido |
|---|---|---|
| A — Acceso y cuentas | Todos | Registro con intención, confirmación de correo, recuperación de contraseña, destino por rol, selector de organización y rol, "Mi cuenta", **invitaciones** (T-08), **reclamar perfil de jugador**, cerrar todas las sesiones |
| B — Organizador arma su liga | Dueño y admin. | Armador de ligas (REQUEST-005), identidad (logo, zona horaria), equipos y jugadores con importación (T-02), invitar staff y árbitros, permisos acotados (T-16) |
| C — Día de partido | Árbitro, coordinador y entrenador | Asignación de árbitros, plantillas y QR (T-06, T-07), acta con firma, aprobación, reprogramación (T-04) y sanciones automáticas (T-05) |
| D — Jugador y aficionado | Jugador y aficionado | Mi perfil, credencial, estadísticas, ajustes de Player Plus y compartir resultados |
| E — Dinero del organizador | Dueño y finanzas | Inscripciones, cuotas, adeudos, recordatorios y reportes (sin custodiar fondos) |
| F — Equipo Silkka | Superadmin, soporte y mantenimiento | Roles de plataforma, tickets, intervención auditada, modo mantenimiento, respaldos y monitoreo |
| G — Legal y lanzamiento | Todos | Aviso de privacidad, términos, consentimiento de tutores, exportar y borrar datos; revisión legal y de seguridad externas (gastos a aprobar) |

**Orden recomendado:** A → B → C → D → E → F, con G en paralelo en cuanto el propietario apruebe la revisión legal. A va primero porque cada bloque siguiente necesita que las personas puedan entrar con su rol.

## Credenciales y registro al partido · REQUEST-012

- **Organizador.** El panel enlaza a Credenciales y Registros por revisar. Credenciales agrupa jugadores por equipo, muestra el saldo y avisa de los vencimientos de los próximos 30 días. Los permisos determinan quién puede activar, renovar, imprimir y comprar paquetes simulados. La bandeja muestra la causa y la hora del registro, con aprobación o rechazo y un campo para la nota.
- **Jugador.** Mi credencial presenta su QR vigente, con selector cuando tiene varias fichas. Después de la primera consulta con señal, la cuenta puede abrir la copia local mediante la app ya cargada. El navegador puede imprimir o guardar como PDF la credencial desde el panel.
- **Árbitro.** Descarga la plantilla al abrir el partido con señal. Escanea con la cámara trasera o busca por nombre o número a jugadores con credencial vigente. El respaldo manual y los registros con suspensión quedan para revisión. Si el partido exige registro, el acta solo ofrece a quienes están registrados, incluso con un registro por sincronizar. El servidor valida los registros antes de recibir los eventos de la cola. Se muestra el motivo de los rechazos.
