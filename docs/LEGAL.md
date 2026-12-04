# Frente legal — Términos, privacidad y tratamiento de datos

**Fecha:** 2026-12-04 · **Por:** Claude · **Indicación del propietario:** "que estemos blindados de verdad; iremos parte por parte".

> **Importante:** Claude y ChatGPT redactan **borradores** y construyen la parte técnica (aceptación versionada, consentimientos y derechos de los titulares). **Ningún borrador es asesoría legal.** Antes del piloto con datos reales, un abogado mexicano especialista en protección de datos y comercio electrónico debe revisarlos y aprobarlos. Esa revisión es un **gasto** que se pedirá con el formato de `BUDGET.md` y requiere la aprobación del propietario. Todo texto se marca "Borrador pendiente de revisión legal" hasta entonces.

## 1. Quién es responsable de qué datos (base de todo)

| Datos | Responsable | Papel de Silkka |
|---|---|---|
| Cuenta de quien contrata (dueño, staff), facturación, uso de la plataforma | Silkka | Responsable |
| Jugadores, árbitros y equipos que el organizador da de alta en su liga | **El organizador** | **Encargado** (trata los datos por cuenta del organizador, según el contrato de encargo) |
| Player Plus (membresía, consentimiento y declaración de aptitud) | Silkka | Responsable |
| Portal público (tabla, resultados, plantillas) | El organizador decide qué es público | Encargado; aplica las reglas de menores |

Esta división define qué aviso de privacidad aplica, quién contesta las solicitudes de acceso, rectificación, cancelación y oposición, y quién responde ante una queja.

## 2. Documentos y piezas, en orden

| # | Pieza | Para quién | Estado |
|---|---|---|---|
| L-01 | **Aviso de privacidad integral y simplificado** de Silkka | Todos | 🟡 Borrador v1 publicado en desarrollo. Falta revisión legal y datos de la persona moral. |
| L-02 | **Términos y condiciones para organizadores** (contrato de suscripción B2B: planes, pagos, prueba, suspensión, límites, disponibilidad, respaldos, limitación de responsabilidad, Silkka no organiza partidos ni custodia fondos, terminación y exportación de datos, ley y tribunales aplicables) | Dueños | 🟡 Borrador v1 publicado en desarrollo. Falta revisión legal y jurisdicción. |
| L-03 | **Contrato de encargo de tratamiento** (el organizador instruye; Silkka trata sus datos solo para el servicio, con seguridad, confidencialidad, subencargados, aviso de vulneraciones y devolución o borrado al terminar) | Dueños | ❌ |
| L-04 | **Términos de uso para usuarios** (staff, árbitros, entrenadores y jugadores: uso correcto, cuentas personales, contenido que suben, conducta, actas) | Usuarios invitados | 🟡 Borrador v1 publicado en desarrollo. Falta revisión legal. |
| L-05 | **Menores de edad**: consentimiento del tutor por versión y revocable, datos mínimos, iniciales y sin foto en público, sin Player Plus | Organizadores y tutores | 🟡 Regla pública aplicada en BD; falta el flujo |
| L-06 | **Términos de Player Plus** (responsabilidad, contenido informativo, sin diagnóstico; datos de aptitud mínimos) + **condiciones de consumidor** (precio final, renovación, cancelación sencilla, reembolsos) | Jugadores adultos | 🟡 Borrador v1 de responsabilidad en BD |
| L-07 | **Derechos de los titulares**: solicitud desde "Mi cuenta", plazos, exportar mis datos, borrar cuenta; bitácora de solicitudes | Todos | ❌ |
| L-08 | **Uso de imagen** (fotos de jugadores y, próximamente, fotos profesionales de partidos; doble cuidado con menores) | Jugadores, tutores y organizadores | ❌ |
| L-09 | **Seguridad y vulneraciones**: procedimiento de respuesta, aviso a afectados, registro de incidentes, retención y borrado | Interno | 🟡 Controles técnicos existentes (RLS, auditoría y redacción); falta el procedimiento escrito |
| L-10 | **Cookies y analítica**: hoy solo hay almacenamiento esencial (sesión y borradores); si se agrega analítica, aviso y opción de rechazar | Todos | ✅ Sin rastreo de terceros hoy |
| L-11 | **Fiscal**: precios con IVA incluido (decidido); facturación electrónica (CFDI) de suscripciones y de Player Plus | Propietario y contador | 🟡 Falta definir la facturación con su contador |

## 3. Parte técnica (la construimos nosotros, sin costo)

1. Implementado en 1000. Tabla genérica de documentos legales versionados (generaliza `wellness_documents`), con aceptaciones por usuario y versión, inmutables y auditables.
2. Implementado. El registro pide conformidad y la cuenta confirmada registra recibos al entrar. La invitación y la creación de organizaciones verifican las versiones requeridas en la BD. Una versión nueva vuelve a pedir aceptación.
3. Implementado. Enlaces permanentes en el pie de página, en el registro y en Mi cuenta. Los textos publicados se sirven desde la BD.
4. Consentimiento del tutor (L-05) ligado a la ficha del menor.
5. "Mi cuenta": exportar datos, solicitar corrección o borrado, revocar consentimientos (L-07).
6. Exportación de datos de la organización (prometida en el aviso de suspensión).

## 4. Orden de trabajo

1. **L-01 + L-02 + L-04** (borradores) y la **parte técnica 1–3**. Van junto con el bloque A de cuentas, porque el registro y las invitaciones deben pedir la aceptación.
2. **L-03** (encargo) y **L-05** (menores), antes de que un organizador real capture jugadores.
3. **L-06** (Player Plus de consumidor) antes de cobrar Player Plus.
4. **L-07, L-08 y L-09**.
5. **Revisión de abogado (gasto a aprobar)** de todo el paquete antes del piloto.

## 5. Datos del propietario

- ✅ **Silkka la opera una persona moral** (respuesta del propietario, 2026-12-04). Faltan: razón social, RFC, domicilio, representante y correo de contacto para privacidad. Los borradores llevan esos espacios marcados como `[POR DEFINIR]`.
- ✅ **Los precios incluyen IVA** (2026-12-04). La landing dice "con IVA incluido"; las condiciones de Player Plus deben mostrar el precio total final.
- ❓ Ciudad y estado para la jurisdicción de los términos.
