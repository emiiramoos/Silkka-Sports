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
8. Solo en partidos asignados y mientras estén `scheduled` o `in_progress`.
9. Solo credenciales de jugadores de la misma organización.

Una persona puede acumular roles. Los permisos se suman por organización y nunca se trasladan entre organizaciones.
