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
| Starter (id `organizador`) | $699 | 1 | 20 | 400 |
| Pro (id `profesional`) | $1,299 | 3 | 60 | 1,200 |
| Elite (id `empresarial`) | $2,099 | 10 | 200 | 4,000 |
| Player Plus (membresía individual, activación simulada) | $299 | — | — | — |

**Cambio de precios (propietario, 2026-12-04, migración 0700):** de $2,499/$4,499/$6,999 a $599/$1,099/$1,799, y luego a **$699 / $1,299 / $2,099** (Starter +$100; Pro y Elite subidos en la misma proporción, ×1.167, redondeados a terminación 99). Player Plus pasa de $49 a $149 y luego a **$299** (propietario, 2026-12-04).

### Clientes necesarios con los precios vigentes
Calculado con las fórmulas de `packages/shared/src/billing.ts`. Clientes = ⌈ gasto fijo / (precio × (1 − %comisión − 30%)) ⌉.
**IVA incluido (decisión del propietario, 2026-12-04, P-03 resuelta):** el ingreso de Silkka es precio / 1.16 y la comisión del procesador se calcula sobre el total cobrado. Clientes = ⌈ gasto fijo / (neto × 0.70 − %comisión × precio) ⌉.
| Todos en… (ingreso neto) | Base (operación $7,500 + amortización $3,750; comisión 5%) | Con colchón ×1.30 (operación $9,750 + amortización $4,875; comisión 6.5%) |
|---|---:|---:|
| Starter $699 ($602.59) | 30 | 39 |
| Pro $1,299 ($1,119.83) | 16 | 21 |
| Elite $2,099 ($1,809.48) | 10 | 13 |
| *(referencia anterior, precio + IVA)* | *25 / 14 / 9* | *33 / 18 / 11* |

**Lectura:** se necesitan unas 3 veces más organizaciones que con los precios originales. Las tablas siguientes de esta sección (escenario de $5,999 promedio) quedan como **histórico** de los precios anteriores.
**Player Plus ($299 con IVA, $257.76 neto):** la comisión estimada de Stripe (3.6% + $3 MXN, más IVA sobre la comisión) es ≈ 5.4% en un cobro de $299, apenas arriba de la reserva del 5%; cobrarlo anual la baja a ≈ 4.3%.

Prueba gratis de 14 días y periodo de gracia de 7 días, ambos configurables por plan.

> **P-03 resuelta (propietario, 2026-12-04): los precios incluyen IVA.** Ingreso neto: Starter $602.59, Pro $1,119.83, Elite $1,809.48 y Player Plus $257.76. Las tablas históricas de abajo asumían precio + IVA.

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

⚠️ Limitaciones: el costo operativo se asumió fijo, pero la infraestructura crece con los clientes (ver PROVIDERS.md); no incluye ISR, cancelaciones (churn) ni costo de adquisición. ChatGPT revisó este análisis (revisión 001, M14): las fórmulas y la tabla son correctas con precio + IVA; ver §Sensibilidad al IVA.

## Sensibilidad al IVA y a las comisiones (revisión 001 de ChatGPT, M14)
Se modelan por separado cinco conceptos: precio sin IVA (ingreso de Silkka), total cobrado (con IVA), comisión del procesador (calculada sobre el **total cobrado**), IVA sobre la comisión y el cargo de Stripe Billing.

Comisión estimada por cobro = (3.6% × total cobrado + $3) × 1.16. Con el promedio de $5,999:

| Concepto | Precio **+ IVA** | Precio **con IVA incluido** |
|---|---:|---:|
| Precio sin IVA (ingreso de Silkka) | $5,999.00 | $5,171.55 |
| Total cobrado al cliente | $6,958.84 | $5,999.00 |
| Comisión + IVA sobre la comisión | ≈ $294.08 | ≈ $254.00 |
| Comisión como % del ingreso sin IVA | ≈ 4.90% | ≈ 4.91% |
| Reserva restante tras la comisión, antes de Billing | ≈ 0.098 pp | ≈ 0.089 pp |
| Clientes para margen ≥ 30% amortizando $90k en 24 meses (**reserva del 5%, antes de Billing**) | **3** (32.49%) | **4** (40.62%; con 3: 22.49%) |
| Mismo cálculo con solo la comisión estimada (sin reserva), 3 clientes | 32.59% | 22.58% |

Lectura:
- Todos los márgenes de este documento usan la **reserva del 5%** y aún no incluyen el cargo de Billing (aclaración de la revisión 002).
- Con precio + IVA, la tabla anterior se sostiene (confirmado por la revisión: 3 clientes → $5,847.15 al mes y margen de 32.49%; recuperación simple de 9.38 meses con 3 clientes y 23.09 con 2).
- Con IVA incluido se necesitan **4** clientes promedio para superar el 30% tras amortizar.
- En ambos casos la comisión consume ≈ 4.9% de la reserva de 5%: **queda casi sin espacio para el cargo de Stripe Billing**, que aún no se ha verificado ni sumado (tarifa por confirmar en stripe.com/mx/pricing antes de T-11). Si Billing se cobra aparte, la reserva debe subir o el precio absorberlo.
- El IVA trasladado no es ingreso: se entera al SAT. Su tratamiento fiscal exacto (y el ISR) requiere un contador.

## Venta del desarrollo a un tercero (referencia)
Costo $90,000 → precio $135,000 → beneficio $45,000 → margen 33.33% sobre el precio ✅ (≥ 30%). No es el modelo principal.

## Beneficios Silkka y Silkka Store

**Estrategia (propietario, 2026-12-04):** Starter **no** tiene Beneficios Silkka; su tarjeta anuncia que se activan desde Pro (venta cruzada hacia el plan "Más popular"). Pro: **10%** en producción y personalización (uniformes, staff, confección, bordados, sublimados) y productos de línea Silkka. Elite: **15%** en todo lo anterior más proyectos especiales, gran volumen, uniformes empresariales y de eventos, pedidos colectivos y productos de aliados (todo especial se cotiza). Player Plus: **5%** solo para uso personal (personalización, bordado, sublimado y línea Silkka); sin producción de equipos ni especiales. El descuento mayor sustituye al menor, no se acumulan, y todo pedido respeta el margen bruto mínimo del 30%. Las categorías y porcentajes viven en la BD (`benefit_programs`, `benefit_program_categories`) y los edita el superadmin.

Silkka Store calcula en la BD el precio unitario final en centavos, con redondeo al centavo, y el ahorro por pedido. El descuento requiere suscripción activa o de prueba dentro de su vigencia, programa vigente, categoría asignada, producto elegible y cantidades mínimas cumplidas. Los proyectos especiales se cotizan. La sección Convenios solo se publica cuando hay convenios activos, públicos y vigentes.

Para productos con costo directo, la BD compara el margen bruto sobre el precio unitario final con `store.min_gross_margin_pct` (30% inicial). Si queda por debajo, la tienda indica «Sujeto a revisión comercial». La solicitud conserva las condiciones de precio al momento de enviarla, y el superadmin debe registrar un motivo para aprobar la excepción. Un producto sin costo directo registrado se puede cotizar sin comparación de margen.

### Player Plus · fase 1

El precio mensual de referencia es $299 MXN. La activación de 30 días y el descuento personal del 5% se simulan según el programa y el catálogo vigentes. El plan semanal usa reglas deterministas y contenido local. Validación profesional, revisión legal y fotos profesionales pueden generar costos sujetos a aprobación previa del propietario.

## Vigente: torneos por plan y credenciales por torneo (2026-12-09)
- Ligas ilimitadas. Torneos al mismo tiempo: Starter 1, Pro 3, Elite 10. El torneo terminado libera su lugar.
- Torneo extra: $300 MXN con IVA incluido, pago único por torneo.
- Credenciales incluidas por torneo: Starter 40, Pro 120 y Elite 300 por cada torneo en curso o jugado en 12 meses. Las demás, en paquetes a $35 con IVA.
- Los números viven en `plans` (`max_active_competitions`, `extra_competition_price_cents`, `included_credentials`).

## Propuesta: credenciales de jugador con cobro (2026-12-07) — ⏳ pendiente de aprobación del propietario
**Motivo (propietario):** "Con el plan caro ya puedes hacer muchísimo. Un solo cliente puede hacer muchísimos torneos y ganar mucho con nuestra infraestructura." Hoy Elite cobra $2,099 por hasta 4,000 jugadores, unos $0.52 por jugador al mes. El cobro debe crecer con el tamaño real del cliente sin ser abusivo.

**Propuesta de Claude:**
- La suscripción sigue igual. **Cada plan incluye pocas credenciales:** Starter 40, Pro 120 y Elite 300.
- Cada credencial adicional cuesta **$35 MXN con IVA** ($30.17 neto) y es **por jugador, vigente 12 meses** en todos los torneos de esa organización.
- Lo que no se cobra:
  - reimprimirla, revocarla o pasar al jugador a otro equipo de la misma organización;
  - entrenadores, árbitros y aficionados.
- **No se cobran de una en una:** la comisión fija de Stripe se comería el 16% de una credencial suelta. Se venden en paquetes (25, 50, 100 o 250) o se suman a la siguiente mensualidad. Con un paquete de 50, la comisión baja a ≈5%.
- **Opcional, para no espantar a los clientes grandes:** a partir de 1,000 credenciales al año, $29 cada una.
- Sin credencial activa no hay registro al partido (ADR-0015), ni con QR ni a mano. Así no queda un hueco para evitar el cobro.
- **Por qué es justo:**
  - Equivale a ≈ $2.92 por jugador al mes.
  - El organizador puede trasladarlo a la cuota del jugador; muchas ligas ya cobran credencial.
  - A cambio recibe identidad con foto, control de suspensiones y estadísticas por jugador.

**Ingreso neto estimado (supuesto: 18 jugadores por equipo; por validar con ligas reales):**
| Caso | Jugadores | Credenciales pagadas al año | Suscripción neta/mes | Credenciales neto/mes | Total neto/mes | Múltiplo |
|---|---:|---:|---:|---:|---:|---:|
| Starter, 1 liga de 16 equipos | 288 | 248 | $603 | $624 | $1,226 | ×2.0 |
| Pro, ~600 jugadores | 600 | 480 | $1,120 | $1,207 | $2,327 | ×2.1 |
| Elite, ~1,500 jugadores | 1,500 | 1,200 | $1,809 | $3,017 | $4,827 | ×2.7 |
| Elite al tope (sin descuento) | 4,000 | 3,700 | $1,809 | $9,303 | $11,113 | ×6.1 |

**Alternativa descartada:** cobrar por equipo y torneo (p. ej. $99). Ligaría el ingreso al número de torneos y no al de personas, y no se apoya en el QR.

**Sin cambios en los límites de equipos:** el cobro por credencial ya escala con el tamaño, y recortar equipos empujaría a los clientes a irse. Al aprobarse, los números viven en `plans` (`included_credentials`, `credential_price_cents`), no en el código.
