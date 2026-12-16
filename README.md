# Jornada Segura

**Liquidación instantánea por jornada, turno o destajo verificado, directo a la cuenta bancaria del trabajador eventual, con CoDi® y la API de Pey.** Sin comisiones, sin efectivo y con conciliación contable automática.

> Proyecto desarrollado para el Hackatón México 2026 (CoDi + API de Pey).  
> **Demo en producción:** https://jornada-segura-production.up.railway.app

---

## Propuesta de valor

Jornada Segura **no compite con la nómina quincenal**. Sustituye el **pago diario en efectivo** de trabajos eventuales y por evento (banquetes, obra y mantenimiento, logística, guardias), donde hoy se paga al terminar el día.

| Para | Qué gana |
|---|---|
| **Trabajador** | Recibe su jornal íntegro al instante (0% comisión) en su CLABE y construye historial bancario formal. |
| **Patrón / supervisor** | Valida el cumplimiento de la jornada con evidencia **antes** de pagar, deja de cargar efectivo y descarga en un clic una póliza contable conciliada con los `transactionId` reales de CoDi. |
| **Contador** | Recibe un CSV en partida doble donde cada renglón trae su referencia bancaria. |

---

## Cómo usa la API de Pey

| Endpoint de Pey | Uso en Jornada Segura |
|---|---|
| `POST /bank-account` | Al dar de alta a un trabajador, se registra su CLABE (`entity: PERSON`). Mientras Banxico la valida (hasta 5 días hábiles), queda `PENDING_BANXICO`. |
| `GET /bank-account/{id}` | Botón "Actualizar estado" en la cuadrilla. |
| `POST /codi/qr` | "Liquidar Jornada con CoDi" → QR. Se envía `{ amount, concept, expiration: 600, numRef }`, más `bankAccountId` **solo** si la cuenta del trabajador está `ACTIVE`. El QR se dibuja con la librería `qrcode` a partir de `qrString`. |
| `POST /codi/pn` | Notificación push al **celular del pagador** (supervisor o tesorería), que acepta el cobro en su app bancaria. |
| Webhook `codi.qr.payment_received` / `codi.pn.payment_received` | `POST /api/webhooks/pey`: verifica la firma con Standard Webhooks, aplica idempotencia por `webhook-id` y por `transactionId`, y cambia la jornada a `PAGADO` sin recargar la pantalla. |
| Webhook `bank.account.updated` | Activa automáticamente la CLABE del trabajador cuando Banxico la aprueba. |
| `GET /transaction/{id}` | Conciliación: confirma `status: PAID`, el monto y las comisiones contra Pey. El KPI "$0.00 en comisiones" sale de esos datos. |

**Cómo se mueve el dinero.** Pey ofrece mensajes de cobro CoDi, no transferencias de salida. Cada liquidación es un cobro cuyo **beneficiario es la cuenta del trabajador** y cuyo **pagador es la empresa**, que lo autoriza desde su app bancaria. Si la CLABE del trabajador aún no está activa, el cobro se crea sin `bankAccountId` y cae en la cuenta concentradora de la API Key. La UI, el recibo y la póliza lo marcan siempre; en la póliza ese pago va a la cuenta puente `107.05.01`, no a gasto.

---

## Flujo

1. **Cuadrilla** (`/trabajadores`): alta con nombre, puesto, teléfono y CLABE (con validación del dígito verificador).
2. **Jornadas** (`/jornadas`): `EN_CURSO` → registrar salida, nota y foto → `EVIDENCIA_SUBIDA`. Un analizador automático evalúa horas, retardo, destajo contra meta, evidencia y palabras de incidente, y sugiere el monto → el supervisor aprueba → `LISTO_PARA_PAGAR`.
3. **Liquidar Jornada con CoDi**: un modal con QR o push. Cuando llega el webhook, la jornada pasa a `PAGADO` y se habilita el recibo.
   - **Desde el celular del trabajador:** en una tarjeta *En curso*, "Enviar enlace al trabajador" copia un enlace firmado (`/evidencia/[id]?t=…`) y abre WhatsApp. El trabajador escribe su nota, toma o elige su foto y envía, sin cuenta ni contraseña. El enlace solo sirve para esa jornada, vence en 24 h y deja de funcionar al registrarse la salida.
4. **Recibo** (`/recibo/[jornadaId]?t=…`): folio, monto, `transactionId`, clave de rastreo y destino. Se abre con un token de 128 bits y se comparte por WhatsApp.
5. **Contabilidad** (`/contabilidad`): tabla auditable, verificación contra Pey y **Exportar Póliza Contable (CSV)**.

---

## Stack

Next.js 15 (App Router) · TypeScript strict · Tailwind CSS · Prisma + SQLite · `qrcode` · `standardwebhooks` · `jose` · `sharp` · Zod · Vitest. La UI se actualiza con polling cada 1.5 s usando ETag/304, y el polling se pausa cuando la pestaña no está visible.

---

## Alcance y aviso

Jornada Segura emite comprobantes de liquidación de jornada. **No sustituye** el CFDI de nómina ni las obligaciones fiscales o de seguridad social (ISR, IMSS) del patrón. El catálogo de cuentas de la póliza es una referencia contable que debe validar el contador.

---

## Dependencias y licencias

Todo el código de este repositorio fue desarrollado durante el hackatón utilizando dependencias de código abierto: Next.js, React, Tailwind CSS, `qrcode`, `zod`, `jose`, `standardwebhooks`, Vitest y TypeScript (MIT); Prisma y `sharp` (Apache-2.0). CoDi® es marca registrada de Banco de México.
