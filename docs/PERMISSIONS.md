# Matriz de permisos

Autoridad: políticas RLS y RPC en la BD. Espejo para UI: `packages/shared/src/permissions.ts`. Pruebas: `supabase/tests/tenant-isolation.test.ts`.

Leyenda: ✅ permitido · 👁 solo lectura · ⛔ denegado · 🔸 con alcance (ver nota)

| Recurso / acción | Superadmin | Propietario | Admin. liga | Coordinador | Árbitro | Entrenador | Jugador | Visitante |
|---|---|---|---|---|---|---|---|---|
| Ver organización (privado) | 👁 | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | ⛔ |
| Editar identidad visual | ✅¹ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Gestionar miembros | ⛔ | ✅ | 🔸² | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Ver suscripción y facturación | 👁 | 👁 | 👁 | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Cambiar plan o estado de suscripción | ✅¹ | vía checkout³ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Crear liga | ⛔ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Editar liga | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Eliminar liga | ⛔ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Temporadas, equipos, sedes, árbitros, calendario | 👁 | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Datos privados de jugadores | 👁 | ✅ | ✅ | ✅ | ⛔⁴ | 🔸⁵ | 🔸⁶ | ⛔ |
| Perfil público de jugador | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁⁷ |
| Registrar eventos de partido | ⛔ | ✅ | ✅ | ✅ | 🔸⁸ | ⛔ | ⛔ | ⛔ |
| Capturar resultado | ⛔ | ✅ | ✅ | ✅ | 🔸⁸ | ⛔ | ⛔ | ⛔ |
| Aprobar resultado | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Validar credencial QR | ⛔ | ✅ | ✅ | ✅ | 🔸⁹ | ⛔ | ⛔ | ⛔ |
| Finanzas (ver y gestionar) | 👁 | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Patrocinadores (gestión) | ⛔ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Comunicados (publicar) | ⛔ | ✅ | ✅ | ✅ | ⛔ | ⛔ | ⛔ | ⛔ |
| Auditoría de la organización | 👁 | 👁 | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |
| Portal público (tabla, calendario, resultados) | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 |
| Métricas de plataforma, planes, configuración global | ✅ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ | ⛔ |

Notas:
1. Las intervenciones del superadmin sobre clientes se hacen por RPC con motivo obligatorio y quedan auditadas (`actor_is_platform_admin = true`). El superadmin **no** tiene escritura directa sobre datos deportivos de clientes.
2. El administrador de liga no puede crear ni eliminar propietarios. Tampoco se puede eliminar al último propietario (trigger).
3. El cambio de plan por el cliente se hará vía Stripe Checkout/Portal (webhook → backend con service role). Hoy está simulado.
4. El árbitro no lee la tabla `players`: valida con `verify_credential()` y ve plantillas mediante la vista pública (pendiente: RPC de plantilla para ligas privadas).
5. Solo su equipo (`memberships.team_id`).
6. Solo su propio registro, cuando reclama su perfil (`athletes.user_id`).
7. Los menores sin consentimiento del tutor aparecen solo con iniciales y sin foto.
8. Solo en partidos asignados y mientras estén `scheduled` o `in_progress`. Una vez enviado (`submitted`), solo el staff recaptura o corrige. Nadie escribe el resultado directamente: todo pasa por RPC.
9. Solo credenciales de jugadores de la misma organización.

10. **Roles acotados (desde la migración 0400):** una membresía de administrador de liga, coordinador o árbitro con `league_id`, o de entrenador o jugador con `team_id`, **no** concede permisos de toda la organización; hoy falla cerrado, incluso para la **lectura** interna (partidos, eventos, sanciones, historial e incluso la organización; migración 0500). Los permisos propios de su liga se implementarán en T-16. El propietario nunca se acota.
11. Los importes de patrocinio solo los ven finanzas (propietario y administrador de liga), mediante `sponsor_contracts`.
12. El propietario edita solo nombre, logo, colores, contacto y ciudad de su organización (grant por columna). `created_by` y `status` no son editables.

Una persona puede acumular roles. Los permisos se suman por organización y nunca se trasladan entre organizaciones.

## Beneficios Silkka y Silkka Store

| Acción | Público | Owner, administrador o finanzas de la organización | Superadmin |
|---|---|---|---|
| Leer catálogo y programas disponibles | Sí | Sí | Sí |
| Consultar precio y ahorro | Precio público | Beneficio según membresía y elegibilidad | Según membresía |
| Crear solicitud por RPC | — | Si la organización admite escritura | Según membresía |
| Leer solicitud | — | De su propia organización, con columnas públicas para el cliente | Completa |
| Editar catálogo, costos, programas, margen o convenios | — | — | Sí |
| Aprobar excepción de una cotización | — | — | Con motivo obligatorio |

El rol administrativo usa `league_admin` con alcance de organización. `finance` se agrega con alcance de organización para solicitudes de tienda. La captura de solicitudes y la lectura de expedientes excluyen los roles deportivos. Los costos, el margen configurado, las notas internas de convenios y el indicador de margen de cada expediente usan políticas, permisos por columna y proyecciones de acceso restringido.

## Player Plus

| Operación | Jugador | Staff de liga | Superadmin |
|---|---|---|---|
| Leer los términos vigentes | Con sesión | Con sesión | Sí, además de otras versiones |
| Leer o insertar un consentimiento | Solo el propio | — | — |
| Leer o escribir la declaración de aptitud | Solo la propia | — | — |
| Ver membresías | Solo la propia | — | Sí, para soporte |
| Activar o cancelar | RPC de la propia cuenta | — | RPC de la propia cuenta si es elegible |
| Leer contenido y calendario personal | Membresía vigente, elegibilidad, aptitud y aceptación vigente | — | Administración del contenido |
| Administrar contenido y términos | — | — | Sí |

Los permisos personales aplican también a quien sea jugador y tenga otro rol. El staff y el superadmin carecen de acceso a declaraciones y consentimientos ajenos. Las mutaciones de membresías están reservadas a las RPC.
