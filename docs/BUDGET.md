# Presupuesto

Importes en MXN. **Ningún monto de este documento es una autorización de gasto.**

## Presupuesto general
| Concepto | Importe | Tipo |
|---|---:|---|
| Capital disponible recomendado | $30,000 | Efectivo |
| Valor estimado del trabajo de desarrollo | $60,000 | Trabajo propio (no es desembolso) |
| Costo económico total | $90,000 | Efectivo + trabajo propio |
| Valor comercial de referencia | $135,000 | Referencia, no ingreso |
| Beneficio sobre una eventual venta | $45,000 | Margen de 33.33% sobre el precio |

## Lanzamiento ($30,000 máximo de referencia)
| Concepto | Máximo | Gastado | Cuándo |
|---|---:|---:|---|
| Infraestructura (3 meses) | $8,400 | $0 | Piloto (Fase 7) |
| Documentación legal y privacidad | $6,000 | $0 | Antes del piloto |
| Revisión externa de seguridad | $5,000 | $0 | Fase 7 |
| Material comercial y publicidad | $3,000 | $0 | Lanzamiento |
| Contingencias | $7,600 | $0 | — |
| **Total** | **$30,000** | **$0** | |

## Operación mensual ($7,500)
| Concepto | Presupuesto | Tipo |
|---|---:|---|
| Infraestructura | $2,800 | Efectivo (estimado real: $719–$1,183; ver PROVIDERS.md) |
| Atención y soporte | $1,800 | Trabajo propio / efectivo |
| Mantenimiento | $1,800 | Trabajo propio |
| Publicidad y ventas | $600 | Efectivo |
| Administración y contabilidad | $500 | Efectivo |
| Reserva de comisiones | 5% del ingreso | Reserva |

## Gasto real a la fecha
| Fecha | Concepto | Monto | Aprobado por |
|---|---|---:|---|
| 2026-12-03 | — | **$0** | — |

Herramientas usadas sin costo: GitHub, GitHub Actions, Supabase CLI y Docker local, Node/pnpm, Playwright y las suscripciones existentes de Claude y ChatGPT.

## Escenario con colchón del 30% (propietario, 2026-12-04)
Todo costo (servicios, suscripciones y trabajo) se presupuesta **×1.30**: imprevistos y pago del trabajo propio.

| Concepto | Base | ×1.30 |
|---|---:|---:|
| Desarrollo (trabajo propio) | $60,000 | $78,000 |
| Lanzamiento (efectivo) | $30,000 | $39,000 |
| **Costo total del proyecto** | **$90,000** | **$117,000** |
| Operación mensual | $7,500 | $9,750 |
| Infraestructura real estimada al mes (dentro de la operación) | $719–$1,183 | $935–$1,538 |
| Reserva de comisiones | 5% del ingreso | 6.5% del ingreso |

Con precio promedio de $5,999 + IVA, amortizando $117,000 en 24 meses ($4,875 al mes) y gasto fijo de $14,625 al mes: **4 clientes → margen de 32.55%** ✅; 3 clientes → 12.2% ❌. Por plan, para un margen ≥ 30%: Organizador 10, Profesional 6, Empresarial 4.
Nota: un recargo de 30% sobre el costo equivale a un margen de 23.1% sobre el precio; el objetivo de 30% de margen exige precio = costo / 0.70 (+42.9% sobre el costo).

## Política de inversión (propietario, 2026-12-04)
El propietario **sí** invertirá. El orden es: primero todo lo que se pueda hacer bien sin costo. Cuando un servicio de pago sea necesario para que el producto funcione bien (calidad, seguridad, respaldo de datos, salida a producción), Claude debe pedirlo **en el momento en que hace falta**, sin esperar ni buscar rodeos que comprometan la calidad. Cada solicitud sigue el formato siguiente y se registra aquí.

## Solicitud de gasto (formato obligatorio)
1. Proveedor. 2. Servicio. 3. Precio oficial (con enlace y fecha). 4. Precio presupuestado en MXN. 5. Motivo. 6. Alternativas gratuitas. 7. Consecuencias de aplazar. 8. Momento en que será realmente necesario. → Aprobación del propietario y registro en la tabla "Gasto real".
