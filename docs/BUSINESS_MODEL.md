# Modelo de negocio

## Resumen
- **Cliente:** organización (persona, empresa, academia, administrador de canchas). Una organización administra una o varias ligas según su plan.
- **Ingreso de Silkka:** suscripción mensual recurrente. **Sin cobro de implementación.**
- **Usuarios gratuitos:** jugadores, entrenadores, árbitros autorizados y aficionados.
- **Ingresos del cliente** (herramientas que le damos): inscripciones, cuotas por jugador, equipo o partido, arbitrajes, patrocinios, publicidad y torneos. Fase 1: registro de pagos externos. Fase 8: Stripe Connect (con comisión propia del 2%, pendiente de revisión legal y fiscal). **Silkka no custodia fondos.**
- **Propiedad intelectual:** el código no se entrega a los clientes. ⚠️ El repositorio es público hoy (ADR-0009).

## Planes (provisionales y editables en la tabla `plans`)
| Plan | Precio/mes | Ligas activas | Equipos | Jugadores |
|---|---:|---:|---:|---:|
| Organizador | $2,499 | 1 | 20 | 400 |
| Profesional | $4,499 | 3 | 60 | 1,200 |
| Empresarial | $6,999 | 10 | 200 | 4,000 |

Prueba gratis de 14 días y periodo de gracia de 7 días, ambos configurables por plan.

> **Decisión pendiente del propietario:** ¿los precios incluyen IVA (16%)? Si se publican "+IVA", el ingreso neto es el precio de lista. Si lo incluyen, el ingreso neto por plan es precio / 1.16 (Organizador → $2,154). Los cálculos siguientes asumen **precio + IVA**.

## Supuestos financieros (fuente: presupuesto aprobado)
- Costo operativo mensual: **$7,500** (incluye trabajo propio de soporte y mantenimiento; ver BUDGET.md).
- Reserva para comisiones de procesamiento: **5% del ingreso**. Estimación de Stripe MX: 3.6% + $3 MXN + IVA sobre la comisión, que da ≈ 4.2–4.3% en tickets de $2,499–$6,999. La reserva de 5% es suficiente (tarifa por verificar en stripe.com/mx/pricing).
- Inversión a recuperar: **$90,000** (costo económico: $30,000 de efectivo + $60,000 de trabajo propio).
- Margen sobre **precio de venta** = (ingreso − comisiones − costos) / ingreso. Objetivo ≥ 30%.

Las fórmulas están implementadas y probadas en `packages/shared/src/billing.ts`:
- Precio mínimo = costo / (1 − margen − %comisión). Sin comisión: costo / 0.70.
- Clientes para el margen objetivo = ⌈ costo fijo / (precio × (1 − %comisión − margen)) ⌉.

## Clientes necesarios (cálculo con supuestos fijos)
| Escenario | Punto de equilibrio | Margen ≥30% (sin amortizar) | Margen ≥30% amortizando $90k en 24 meses |
|---|---:|---:|---:|
| Todos Organizador ($2,499) | 4 | 5 | 7 |
| Todos Profesional ($4,499) | 2 | 3 | 4 |
| Todos Empresarial ($6,999) | 2 | 2 | 3 |
| **Promedio $5,999** | 2 | 2 | **3** |

Comprobación del escenario promedio de $5,999 con 3 clientes:
ingreso $17,997 − comisiones $900 − operación $7,500 − amortización $3,750 = **$5,847 → margen 32.5%** ✅.
Con 2 clientes el margen antes de amortizar es 32.5%, pero amortizando baja a 1.2% ❌.

**Lectura:** con ~3 clientes a $5,999 promedio se recupera el desarrollo en 24 meses con un margen > 30%. Si la mezcla real se inclina al plan Organizador, se necesitan ~7.

⚠️ Limitaciones: el costo operativo se asumió fijo, pero la infraestructura crece con los clientes (ver PROVIDERS.md); no incluye ISR, cancelaciones (churn) ni costo de adquisición. ChatGPT debe revisar este análisis de forma independiente (BACKLOG F-01).

## Venta del desarrollo a un tercero (referencia)
Costo $90,000 → precio $135,000 → beneficio $45,000 → margen 33.33% sobre el precio ✅ (≥ 30%). No es el modelo principal.
