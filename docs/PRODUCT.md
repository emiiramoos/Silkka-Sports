# Producto

## Visión
Silkka Sports es la plataforma con la que cualquier organizador de fútbol opera su liga como un negocio profesional: autoservicio, por suscripción y sin implementación.

## Usuarios
Superadmin de Silkka · Propietario de la organización · Administrador de liga · Coordinador · Árbitro · Entrenador/Delegado · Jugador · Aficionado. Permisos en `PERMISSIONS.md`.

## Flujo de autoservicio
Conocer → Precios → Crear cuenta → Elegir plan → (Suscripción: hoy simulada) → Crear organización → Identidad → Primera liga → Reglamento → Equipos → Invitar staff y árbitros → Operar.

## MVP (definición)
| Módulo | Incluye | Estado |
|---|---|---|
| Multi-tenant y roles | Organizaciones, membresías, RLS, auditoría | ✅ BD + pruebas |
| Planes y suscripciones | Planes configurables, prueba, gracia, suspensión en solo lectura, límites | ✅ BD · UI de lectura · cobro simulado |
| Registro y onboarding | Registro, creación de org en prueba | ✅ |
| Administración deportiva | Ligas, temporadas, competiciones, sedes, equipos, jugadores, árbitros | ✅ BD · ⏳ UI CRUD |
| Motor de competiciones | Calendario, tabla, desempates, liguilla, estadísticas | ✅ Lógica · ⏳ UI para generar calendario |
| Panel arbitral | Partidos asignados, captura offline, acta, aprobación | ✅ Básico |
| Portal público | Tabla, calendario, resultados, goleadores, equipos, comunicados, patrocinadores | ✅ |
| Credenciales QR | Token opaco y verificación | ✅ BD · ⏳ escáner UI |
| Finanzas del organizador | Registro de ingresos, gastos y adeudos | ✅ BD + resumen · ⏳ CRUD |
| Superadmin | Métricas, clientes, planes, auditoría | ✅ Lectura · ⏳ edición de planes |
| PWA | Instalable, caché del shell, offline del árbitro | ✅ Base |

## Capacidad inicial de diseño
3 ligas · 60 equipos · 1,080 jugadores · 30 árbitros · ~130 partidos al mes · 5,000–10,000 visitantes al mes. El seed reproduce exactamente este volumen. Crecimiento objetivo: 10 → 1,000+ ligas sin rediseño del modelo. **La capacidad no se garantiza hasta ejecutar pruebas de carga.**

## Fuera del MVP
Stripe Connect y pagos de terceros, publicidad, apps nativas y otros deportes (Fase 8).
