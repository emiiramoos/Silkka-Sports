# Proveedores

Tarifas consultadas el **2026-12-03**. La mayoría proviene de agregadores que citan las páginas oficiales. **Se debe verificar en la página oficial antes de contratar.** Tipo de cambio presupuestario conservador: **$23.20 MXN por USD** (el implícito en el presupuesto aprobado).

| Servicio | Proveedor | Gratis hoy (desarrollo) | Pago cuando se necesite | Necesario en | Estado |
|---|---|---|---|---|---|
| Repositorio + CI | GitHub | Repositorio y Actions (en repos públicos, minutos ilimitados) | $0 | — | ✅ En uso |
| BD, Auth, API, Storage | Supabase | **CLI local en Docker** (sin límites) / Free cloud (se pausa por inactividad: no apto para producción) | Pro: **US$25/mes por organización**, incluye US$10 de cómputo; egreso de 250 GB y luego US$0.09/GB; disco de 8 GB y luego US$0.125/GB | Piloto (Fase 7) | ✅ Local |
| Hosting frontend | Cloudflare Pages | Plan gratuito | $0 | Staging | Pendiente |
| Funciones edge, cron | Cloudflare Workers | Plan gratuito | Paid: mínimo **US$5/mes** | Webhooks de Stripe (Fase 4) | Pendiente |
| Respaldos externos | Cloudflare R2 | 10 GB-mes gratis | US$0.015/GB-mes | Producción | Pendiente |
| Correo transaccional | Resend | Plan gratuito (volumen limitado) / **Mailpit local** (incluido en Supabase CLI) | Pro: ~US$20/mes por 50k correos | Piloto | ✅ Mailpit local |
| Monitoreo | Sentry | Developer gratis (5k errores/mes, 1 usuario) | Team: ~US$26/mes | Probablemente gratis en el piloto | Pendiente |
| Suscripciones | Stripe Billing | **Modo test gratis** | Sin mensualidad; comisión por cobro (MX ~3.6% + $3 + IVA, por verificar) más el cargo de Billing sobre el volumen recurrente (por verificar) | Fase 4 (modo test) / lanzamiento (live) | Simulado |
| Pagos de organizadores | Stripe Connect | Modo test | Por verificar | Fase 8 (requiere revisión legal) | No iniciado |
| Dominio | Cloudflare Registrar | — | Precio de costo (.com ≈ US$10–11/año, por verificar) | Antes del piloto | No comprar sin aprobación |
| Pruebas de carga | k6 (open source) | Gratis | — | Fase 7 | Pendiente |

## Estimación mensual al lanzar el piloto (3 ligas), conservadora
| Concepto | USD | MXN | Presupuesto aprobado |
|---|---:|---:|---:|
| Supabase Pro (producción) | 25 | 580 | 580 |
| Supabase pruebas | 0 (CLI local + rama gratis) | 0 | 232 |
| Cloudflare Workers Paid | 5 (solo si el plan gratuito no basta) | 116 | 116 |
| R2 | ≈0 (< 10 GB) | 0 | 250 |
| Dominio prorrateado | ≈1 | 23 | 50 |
| Resend | 0 (free) → 20 | 0–464 | 464 |
| Sentry | 0 (Developer) | 0 | 200 |
| APIs de IA | 0 | 0 | 500 |
| **Total estimado** | | **$719–$1,183** | **$2,800** |

Conclusión: el presupuesto técnico de $2,800 alcanza con holgura para el piloto. **Nada de esto se contrata sin una solicitud aprobada** (BUDGET.md).

## Condiciones de uso comercial (pendiente de verificar antes del lanzamiento)
- Supabase Free no tiene SLA y pausa proyectos inactivos: producción en Pro.
- Cloudflare Pages Free permite uso comercial (por confirmar en los términos vigentes).
- Stripe MX: requisitos de verificación (KYC), contracargos y facturación CFDI. Stripe no emite CFDI por nosotros, así que se necesita un PAC o servicio de facturación: **decisión pendiente** (BACKLOG B-07).
