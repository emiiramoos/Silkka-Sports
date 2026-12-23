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

## Solicitud de gasto: Higgsfield (2026-12-07) — ⏳ pendiente de aprobación
1. **Proveedor:** Higgsfield.
2. **Servicio:** suscripción para generar video, fotos y 3D del sitio y de la app.
3. **Precio oficial**, consultado en la herramienta de precios de Higgsfield el 2026-12-07, en USD:
   - **Plus:** $49 al mes, o $25 al mes pagando el año ($300 de una vez). Incluye 1,000 créditos al mes.
   - **Ultra:** $129 al mes ($99 el primer mes), o $45 al mes pagando el año ($540). Incluye 3,000 créditos al mes.
4. **Presupuestado en MXN**, a un tipo de cambio aproximado de $19 que hay que confirmar al pagar:
   - Plus mensual: ≈ $930 al mes, o **≈ $1,210 con el colchón ×1.30**.
   - Plus anual: ≈ $5,700 de una vez.
5. **Motivo:** recursos visuales profesionales y sin marcas de terceros. El propietario lo pidió.
6. **Alternativas gratuitas:** composiciones HTML, CSS y SVG (lo que hay hoy) y la foto propia.
7. **Consecuencias de aplazar:** el sitio sigue sin fotos ni video propios de alta calidad.
8. **Cuándo hace falta:** en el bloque de recursos visuales, después del armado de la liga y del QR.
- **Recomendación de Claude:** Plus mensual solo durante los 1–2 meses de producción, y luego cancelar. Si después se quiere contenido continuo para redes, conviene sumarlo como costo fijo mensual. Con el colchón, la operación pasaría de $9,750 a ≈ $10,960.

## Presupuesto de arranque para contratar (propietario, 2026-12-08) — ⏳ pendiente de aprobación
Documento para presentar: "Presupuesto de arranque — Silkka Sports" (Claude Docs, privado del propietario). Tipo de cambio presupuestario $20.00, IVA 16% sobre servicios en dólares y colchón de 30% explícito en cada concepto.

| Concepto | Costo real estimado | Con colchón 30% |
|---|---:|---:|
| Suscripciones mensuales (Claude Max 5x, Higgsfield Plus, Sentry Team, Supabase Pro, Resend Pro, Figma Professional, ChatGPT Plus, Google Workspace Starter, Cloudflare Workers Paid) | $6,392.99 al mes | $8,310.89 al mes |
| Pagos únicos y anuales (Facturama API + 1,000 folios, dominios .mx y .com) | $3,472.40 | $4,514.12 |
| **Primer mes** | **$9,865.39** | **$12,825.01** |

Decisión de correo: primero Resend gratis (3,000 al mes, 100 al día) si basta. El plan Pro sí está presupuestado. Las plantillas en español del sitio de pruebas requieren SMTP propio, que Resend da, y un dominio verificado.

## Compras mínimas para lanzar la beta (2026-12-11) — ⏳ pendiente de aprobación
Ya comprado por el propietario: dominio, Google Workspace y la suscripción de Claude. Tipo de cambio presupuestario $20.00 e IVA 16% sobre servicios en dólares. Precios consultados el 2026-12-11.

| Concepto | ¿Cuándo? | Precio oficial | MXN con IVA |
|---|---|---|---:|
| Cloudflare Workers (sitio y app) | Ya | Gratis | $0 |
| Supabase Free (pruebas cerradas) | Ya | Gratis | $0 |
| Resend Free (correos, 3,000 al mes, 100 al día) | Ya | Gratis | $0 |
| Stripe en México | Al cobrar | Sin mensualidad; 3.6% + $3 MXN + IVA por cobro | Por transacción |
| **Supabase Pro** (respaldos diarios, sin pausa por inactividad) | **Sí o sí antes del primer cliente real** | $25 USD al mes ([supabase.com/pricing](https://supabase.com/pricing)) | **≈ $580 al mes** |
| **Higgsfield Plus mensual** (fotos y loops del sitio) | Para el mes de producción visual | $49 USD al mes; anual $29 al mes con promoción que termina el 2026-12-13 (herramienta de precios de Higgsfield) | **≈ $1,137** un mes |
| Resend Pro | Cuando haya más de 100 correos al día | $20 USD al mes ([resend.com/pricing](https://resend.com/pricing)) | ≈ $464 al mes |
| Facturama (CFDI) | Cuando se facture a clientes | Pendiente de cotizar | — |

- **Plan Starter de Higgsfield:** no aparece en la lista de planes de la herramienta (solo Plus y Ultra).
- **2026-12-23: el propietario decidió contratar Supabase Pro** para el sitio definitivo. Lo contrata él, en una organización nueva: el plan se cobra por organización y un segundo proyecto en la misma suma unos $10 USD al mes. El sitio de pruebas se queda en la organización gratuita. El límite de gasto (spend cap) se deja encendido.
- **Recomendación de Claude:** comprar solo Supabase Pro, al pasar a clientes reales, y Higgsfield Plus por un mes para producir el material del sitio. Todo lo demás arranca gratis.

## Lista "sí o sí" (propietario, 2026-12-14)
Revisión de qué compra es obligatoria. Tipo de cambio $20.00 e IVA 16%; precios de la sección anterior (2026-12-11), sin cambios.

| Momento | Concepto | MXN con IVA | Con colchón 30% |
|---|---|---:|---:|
| Hoy (desarrollo y pruebas) | Nada: todo corre gratis | $0 | $0 |
| Antes del primer cliente real | **Supabase Pro** (respaldos diarios, sin pausa) | ≈ $580 al mes | ≈ $754 al mes |
| Antes del primer cliente real | Dominio `silkkasports.com`, solo si no está comprado (Cloudflare Registrar ≈ US$10.44 al año, por verificar) | ≈ $245 al año | ≈ $320 al año |
| Al cobrar | Stripe: sin mensualidad, comisión por cobro | Por transacción | — |

- **Obligatorio pero sin costo:** cuenta de Stripe (RFC, cuenta bancaria y verificación), alta en el SAT para facturar (con pocos clientes, el portal gratuito del SAT basta y Facturama puede esperar), y verificar el dominio de correo en Resend Free para los correos de acceso.
- **Recomendable, no obligatorio:** revisión legal del aviso de privacidad (hay datos de menores; presupuestado $6,000) y Higgsfield Plus por un mes (≈ $1,137).
- **No hace falta comprar:** Cloudflare Workers Paid, Resend Pro, Sentry Team, Facturama ni Turnstile; el plan gratuito alcanza para la beta.

## Solicitud de gasto: validación de CURP contra RENAPO (2026-12-14) — ⏳ pendiente de aprobación
El propietario pidió el CURP "sí o sí" (2026-12-14). La fase 1 (CURP obligatorio en la inscripción, revisión de formato y dígito verificador, uno por persona en toda la plataforma y guardado solo como huella cifrada) cuesta $0. Esta solicitud es para la fase 2: confirmar con RENAPO que el CURP existe y es de esa persona.
1. **Proveedor:** a elegir entre Tlaloc y Didit (otras opciones: OrigoID, Moffin, JAAK).
2. **Servicio:** API de validación de CURP contra RENAPO, una consulta por persona al inscribirse (no por partido).
3. **Precio oficial** (resultados de búsqueda del 2026-12-14; las páginas de los proveedores no se pudieron abrir desde este entorno, **verificar antes de pagar**):
   - Tlaloc: ≈ $0.25 MXN por consulta con IVA, prepago por SPEI, sin mensualidad ni mínimo ([tlaloc.sh](https://www.tlaloc.sh/en/services/curp.html)).
   - Didit: US$0.20 por consulta con resultado; desde el 2026-11-01 el plan gratis da US$10 de crédito al mes (≈ 50 consultas), sin tarjeta ([didit.me/pricing](https://didit.me/pricing), [cambio de precios](https://didit.me/blog/new-pricing-november-2026/)).
4. **Presupuestado en MXN:** con Tlaloc, 1,000 jugadores nuevos ≈ $250; con colchón ≈ $325. Con Didit, las primeras ≈ 50 al mes gratis y luego ≈ $4.64 con IVA cada una.
5. **Motivo:** que nadie se inscriba con un CURP inventado o ajeno para brincarse una expulsión.
6. **Alternativas gratuitas:** la revisión de formato y dígito verificador de la fase 1 (frena CURP inventados al aventón, no los ajenos) y la foto revisada por el árbitro.
7. **Consecuencias de aplazar:** un CURP válido en formato pero de otra persona pasa la revisión gratuita.
8. **Cuándo hace falta:** al abrir la inscripción en línea a ligas reales. Para pruebas, el plan gratis de Didit alcanza.
- **Recomendación de Claude:** empezar con el crédito gratis de Didit en pruebas y, con ligas reales, Tlaloc por precio (≈ 18 veces más barato), previa verificación de su página y términos.
