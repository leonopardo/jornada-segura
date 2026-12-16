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

## Instalación local

Requisitos: Node.js 20.18 o superior (Arch/CachyOS: `sudo pacman -S nodejs npm`).

```bash
npm install            # si tu sistema tiene libvips global y sharp falla: SHARP_IGNORE_GLOBAL_LIBVIPS=1 npm install
npm run setup          # crea .env (permisos 600) con secretos aleatorios y te muestra la contraseña del supervisor
# edita .env y agrega PEY_API_KEY, PEY_WEBHOOK_SECRET y DEFAULT_PAYER_PHONE
npx prisma migrate deploy
npm run dev            # http://localhost:3000
```

Otros comandos:

| Comando | Para qué sirve |
|---|---|
| `npm run hash-password` | Cambia la contraseña del supervisor (la pide sin mostrarla en pantalla). |
| `npm run check` | Typecheck, pruebas y escaneo de secretos. |
| `npm run hooks:install` | Activa el hook de pre-commit. Requiere `git init`. |

### Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí | `file:../data/jornada-segura.db` en local, `file:/data/jornada-segura.db` en Railway. |
| `EVIDENCE_DIR` | Sí | Carpeta privada de fotos (`./data/evidence` en local, `/data/evidence` en Railway). |
| `PEY_API_KEY` | Sí | API Key de `portal.pey.mx` → Desarrollador. |
| `PEY_WEBHOOK_SECRET` | En producción | `whsec_…`. Sin este valor, en producción **todos** los webhooks se rechazan. |
| `PEY_MODE` | No | `live` (por defecto) o `demo` (no registra CLABEs en Pey). |
| `DEFAULT_PAYER_PHONE` | Recomendada | Celular (10 dígitos) del pagador con CoDi activo, usado en los push. |
| `SESSION_SECRET`, `DATA_ENCRYPTION_KEY`, `SUPERVISOR_PASSWORD_HASH` | Sí | Se generan con `npm run setup`. |
| `MAX_JORNADA_AMOUNT_MXN` | No | Tope por jornada (`20000` por defecto). |
| `ACCOUNT_EXPENSE`, `ACCOUNT_BANK`, `ACCOUNT_CLEARING` | No | Cuentas de la póliza: `601.01.01`, `102.01.01` y `107.05.01`. |
| `ENABLE_DEMO_SIMULATOR` + `NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR` | No | Simulador local de webhook (desactivado en producción). |

---

## Prueba real de $0.01 MXN en producción

1. Configura el webhook en `portal.pey.mx` → Desarrollador → engrane de tu API Key → URL `https://jornada-segura-production.up.railway.app/api/webhooks/pey`. Copia el secreto a `PEY_WEBHOOK_SECRET`.
   - En local, expón el puerto con `cloudflared tunnel --url http://localhost:3000` y registra esa URL.
2. Entra al Dashboard → **Cargar Escenario Demo** → elige una plantilla.
3. En **Jornadas**, la tarjeta "Prueba Real CoDi" de **$0.01** ya está en *Listo para pagar*. Presiona **Liquidar Jornada con CoDi**.
4. **QR**: escanéalo con tu app bancaria (CoDi). **Push**: captura tu celular con CoDi y acepta la solicitud.
5. Sin recargar, la tarjeta pasa a **Pagado**, con el `transactionId` real. Abre **Ver recibo digital**.
6. En **Contabilidad**, la fila pasa a *Conciliado* después de la verificación con `GET /transaction/{id}`. Descarga la póliza CSV.

> Los trabajadores demo usan CLABEs ficticias y nunca se registran en Pey, así que sus cobros llegan a la cuenta concentradora de la API Key. Los pagos de prueba a cuentas concentradoras no son reembolsables, por lo que las pruebas en vivo deben hacerse únicamente con montos de `$0.01 MXN`.

---

## Despliegue en Railway

1. Crea un servicio desde el repositorio. Railway usa el `Dockerfile` configurado en `railway.json`.
2. Agrega un **volumen** montado en `/data`.
3. Configura las variables de entorno de la tabla anterior. `DATABASE_URL` y `EVIDENCE_DIR` ya vienen con sus valores por defecto en la imagen.
4. El contenedor ejecuta `prisma migrate deploy` al arrancar y corre como el usuario sin privilegios `node`. El healthcheck es `GET /api/health`.
5. Registra `https://jornada-segura-production.up.railway.app/api/webhooks/pey` en el portal de Pey.

El `Dockerfile` fija `NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR=false` y `ENABLE_DEMO_SIMULATOR=false`. Usa una sola réplica, ya que SQLite y el rate limit viven en un único proceso.

---

## Seguridad y prevención de filtraciones

- **Secretos:** solo existen en variables de entorno del servidor (`server-only`); la aplicación bloquea el arranque si alguna variable `NEXT_PUBLIC_*` expone valores sensibles.
- **Repositorio:** `.gitignore` excluye `.env*`, bases de datos y evidencias; escaneo automático de secretos (`npm run scan:secrets`) y gitleaks en pre-commit y CI.
- **Datos personales (PII):** CLABE y teléfono cifrados con AES-256-GCM; HMAC para detectar CLABEs duplicadas; las APIs y el CSV solo muestran los últimos 4 dígitos; el payload del webhook se almacena sin la CLABE del pagador y el concepto CoDi omite el nombre del trabajador.
- **Webhook:** firma verificada con Standard Webhooks sobre el cuerpo crudo, tolerancia de 5 min, rechazo en producción si falta `PEY_WEBHOOK_SECRET`, e idempotencia por `webhook-id` y `transactionId` (detectando `PAGO_EXCEDENTE` y `MONTO_DISCREPANTE`).
- **Dinero:** montos calculados y fijados en centavos desde el servidor, sin reintentos automáticos de `POST` a Pey y reutilizando cobros vigentes para evitar cargos duplicados.
- **Web:** CSP con nonce, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS, cookies `HttpOnly`/`Secure`/`SameSite=Lax`, validación de `Origin` (CSRF), rate limit y contraseñas con `scrypt`.
- **Evidencias:** validación por *magic bytes*, re-codificación con `sharp` (eliminando EXIF y GPS), nombres aleatorios y almacenamiento privado fuera de `public/`.

---

## Pruebas

`npm test` ejecuta 64 pruebas unitarias y de integración sobre:

- Validación del dígito verificador de CLABE.
- Cliente de Pey (`bankAccountId` solo en cuentas activas, montos de 1 centavo, mapeo de errores, sin reintentos).
- Verificación de firma de webhooks.
- Liquidación e idempotencia sobre SQLite real (duplicados, excedentes, discrepancias y push por `numRef`).
- Analizador de cumplimiento de jornada.
- Exportación CSV (prevención de inyección de fórmulas y partida doble).
- Redacción de logs y validación del token HMAC-SHA256 del enlace público de evidencia.

---

## Alcance y aviso

Jornada Segura emite comprobantes de liquidación de jornada. **No sustituye** el CFDI de nómina ni las obligaciones fiscales o de seguridad social (ISR, IMSS) del patrón. El catálogo de cuentas de la póliza es una referencia contable que debe validar el contador.

---

## Dependencias y licencias

Todo el código de este repositorio fue desarrollado durante el hackatón utilizando dependencias de código abierto: Next.js, React, Tailwind CSS, `qrcode`, `zod`, `jose`, `standardwebhooks`, Vitest y TypeScript (MIT); Prisma y `sharp` (Apache-2.0). CoDi® es marca registrada de Banco de México.
