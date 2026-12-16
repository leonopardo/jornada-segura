# Jornada Segura — Requerimientos

> Estado: **BORRADOR PARA REVISIÓN**. No se escribe código hasta su aprobación.
> Fuentes: brief del equipo, Reglas del Hackatón México 2026 (secciones 6, 8, 10 y 11), documentación y OpenAPI de Pey (`https://docs.pey.mx/openapi.json`, versión `2026-10-20`).

---

## 1. Contexto y propuesta de valor

Jornada Segura es una plataforma web B2B para **liquidar al instante, por jornada, turno o destajo verificado**, a trabajadores eventuales (eventos/banquetes, obra/mantenimiento, logística, guardias de seguridad), usando cobros CoDi® generados con la API de Pey. El dinero va directo a la CLABE del trabajador, sin comisiones y sin efectivo.

**Qué NO es:** no compite con la nómina quincenal. Sustituye el **pago diario en efectivo** que hoy se hace al terminar el día o el evento.

| Actor | Valor |
|---|---|
| Trabajador eventual | Recibe su jornal íntegro al instante (0% comisión) en su CLABE y construye historial bancario formal. |
| Supervisor / patrón | Valida el cumplimiento con evidencia **antes** de pagar, deja de cargar efectivo y descarga en un clic una póliza contable conciliada con los `transactionId` reales de CoDi. |
| Contador | Recibe un CSV auditable donde cada renglón trae su referencia bancaria. Ya no tiene que cuadrar sobres de efectivo. |

Esta propuesta de valor debe verse en el dashboard, en la pantalla de login y en el README.

### 1.1 Cómo se mueve el dinero (restricción de la API de Pey)

Pey **no tiene API de dispersión ni de SPEI saliente**. Lo que ofrece son **mensajes de cobro CoDi** (QR y notificación push). Por eso "liquidar una jornada" se modela así:

1. Jornada Segura genera un **cobro CoDi cuyo beneficiario es la cuenta del trabajador** (`bankAccountId` registrado en Pey).
2. **Quien paga es la empresa**: el supervisor o la tesorería aprueba el cobro desde la app de su banco, ya sea escaneando el QR o aceptando la notificación push.
3. Pey envía el webhook `codi.qr.payment_received` o `codi.pn.payment_received` y la jornada pasa a `PAGADO`.

Esto separa funciones de forma natural: el supervisor valida en sitio y quien controla la cuenta de la empresa autoriza el pago en su banco.

---

## 2. Glosario

| Término | Definición |
|---|---|
| Jornada | Unidad de trabajo pagable. Puede ser de tres tipos: `JORNADA` (tarifa fija por día), `TURNO` (horas × tarifa por hora) o `DESTAJO` (unidades × tarifa por unidad). |
| Cobro CoDi | Solicitud de pago creada en Pey (`/codi/qr` o `/codi/pn`). En el sistema se llama *PaymentRequest*. |
| Liquidación | Pago confirmado por webhook de Pey, identificado por su `transactionId`. En el sistema se llama *Payment*. |
| Cuenta concentradora | Cuenta CoDi vinculada a la API Key de Pey. Recibe el pago cuando no se envía `bankAccountId`. |
| `PENDING_BANXICO` | Estado local de la CLABE de un trabajador mientras Banxico la valida (hasta 5 días hábiles) o cuando se está en modo demo. |
| Folio | Consecutivo legible de la jornada, por ejemplo `JS-000123`. |
| `numRef` | Referencia numérica de 1 a 7 dígitos que exige Pey en cada cobro. |

---

## 3. Alcance

### 3.1 Dentro del alcance (MVP del hackatón)
- Una sola empresa (single-tenant) con acceso protegido para el supervisor.
- Alta de trabajadores con registro de su CLABE en Pey (`POST /bank-account`) y consulta de su estado (`GET /bank-account/{id}`).
- Ciclo de vida de la jornada con evidencia y analizador automático de cumplimiento.
- Liquidación por QR CoDi y por notificación push CoDi.
- Webhook firmado con Standard Webhooks e idempotencia estricta.
- Recibo digital del trabajador.
- Conciliación contable y exportación de póliza en CSV.
- Escenarios demo y simulador local de webhook.

### 3.2 Fuera del alcance
- CFDI de nómina, retenciones de ISR o cuotas IMSS. El sistema **no sustituye** obligaciones fiscales ni laborales; la UI y el README lo aclaran.
- Multiempresa, múltiples roles o permisos finos.
- App móvil nativa.
- Dispersión masiva por SPEI (Pey no la ofrece).
- Links de pago y tarjetas (Pey los soporta, pero no aportan al caso).

---

## 4. Requerimientos funcionales

Formato EARS: *CUANDO / SI / MIENTRAS … EL SISTEMA DEBERÁ …*

### RF-1 Acceso del supervisor
**Historia:** Como supervisor quiero entrar con una credencial para que nadie ajeno pueda crear cobros reales ni ver datos de mi cuadrilla.

1. EL SISTEMA DEBERÁ proteger todas las pantallas y APIs, excepto `/login`, `/recibo/[jornadaId]` (con token) y `/api/webhooks/pey`.
2. CUANDO el supervisor envíe una contraseña válida, EL SISTEMA DEBERÁ emitir una cookie de sesión firmada (`HttpOnly`, `Secure` en producción, `SameSite=Lax`) con expiración de 8 h.
3. SI se reciben más de 5 intentos fallidos por IP en 15 min, EL SISTEMA DEBERÁ bloquear esa IP 15 min.
4. EL SISTEMA DEBERÁ rechazar peticiones que cambien estado (POST/PATCH/DELETE) cuyo header `Origin` no coincida con el host de la app (protección CSRF).
5. La credencial de demo para el jurado se entrega en las instrucciones de prueba (regla 10.1.2) y **nunca** se escribe en el repositorio.

### RF-2 Dashboard del supervisor (`/`)
**Historia:** Como patrón quiero ver en vivo cuánto pagué hoy y qué falta validar.

1. EL SISTEMA DEBERÁ mostrar cuatro KPIs, calculados en zona horaria `America/Mexico_City`:
   - **Total dispersado hoy**: suma de liquidaciones reales (no simuladas) del día, con la leyenda fija **"$0.00 en comisiones"**.
   - **Jornadas liquidadas hoy**: número de jornadas que pasaron a `PAGADO` hoy.
   - **Pendientes de validación**: jornadas en `EVIDENCIA_SUBIDA`, con un subtotal de `EN_CURSO`.
   - **Eficiencia contable**: porcentaje de liquidaciones con conciliación `CONCILIADO` sobre el total de liquidaciones.
2. EL SISTEMA DEBERÁ refrescar los KPIs por polling cada 1.5 s mientras la pestaña esté visible, y pausar el polling cuando no lo esté.
3. EL SISTEMA DEBERÁ mostrar un botón destacado **"Cargar Escenario Demo"** con tres plantillas: Banquetes/Eventos, Obra/Mantenimiento y Logística (ver RF-9).
4. EL SISTEMA DEBERÁ mostrar la propuesta de valor (sección 1) en un bloque compacto.

### RF-3 Gestión de cuadrilla (`/trabajadores`)
**Historia:** Como supervisor quiero dar de alta a un trabajador en segundos para pagarle hoy mismo.

1. EL SISTEMA DEBERÁ ofrecer un formulario de alta rápida con nombre completo, puesto/rol, teléfono (10 dígitos) y CLABE (18 dígitos).
2. EL SISTEMA DEBERÁ validar en el cliente y en el servidor:
   - teléfono: `^[0-9]{10}$`;
   - CLABE: `^[0-9]{18}$` **con dígito verificador válido** (algoritmo de pesos 3-7-1 de la CLABE);
   - nombre: de 3 a 120 caracteres;
   - puesto: de 2 a 60 caracteres.
3. SI la CLABE ya existe en otro trabajador, EL SISTEMA DEBERÁ rechazar el alta sin revelar a qué trabajador pertenece.
4. CUANDO el alta sea válida, EL SISTEMA DEBERÁ llamar a `registerBankAccount` (RF-4) y guardar el trabajador con el estado resultante.
5. EL SISTEMA DEBERÁ listar la cuadrilla con la CLABE enmascarada (`•••• •••• •••• ••1234`), el banco (derivado de los primeros 3 dígitos), el teléfono enmascarado y una insignia de estado de cuenta: `ACTIVA`, `EN VALIDACIÓN BANXICO`, `ERROR` o `NO REGISTRADA`.
6. EL SISTEMA DEBERÁ ofrecer un botón **"Actualizar estado"** por trabajador, que consulta `GET /bank-account/{id}`.
7. EL SISTEMA NUNCA DEBERÁ mostrar ni devolver por API la CLABE o el teléfono completos después del alta.

### RF-4 Servicio `registerBankAccount` (`src/lib/pey.ts`)
1. EL SISTEMA DEBERÁ llamar a `POST https://api.pey.mx/bank-account` con `{ alias, name, clabe, entity: "PERSON" }`. El `alias` no contiene datos personales (`js-w-<id corto>`).
2. EL SISTEMA DEBERÁ mapear la respuesta de Pey a un estado local:

   | `codiStatus` de Pey | `bankAccountStatus` local |
   |---|---|
   | `ACTIVE` | `ACTIVE` |
   | `PENDING`, `PROCESSING` | `PENDING_BANXICO` |
   | `ERROR` | `ERROR` (se guarda `errorMessage`) |
   | Error HTTP o de red | `NOT_REGISTERED` (se puede reintentar) |
   | Modo demo (`PEY_MODE=demo`) o trabajador demo | `PENDING_BANXICO` sin llamar a Pey |

3. MIENTRAS el estado local no sea `ACTIVE`, EL SISTEMA DEBERÁ crear los cobros **sin** `bankAccountId`, con lo que caen en la cuenta concentradora de la API Key (fallback). Así se pueden hacer pruebas reales de $0.01 MXN de inmediato.
4. CUANDO llegue el webhook `bank.account.updated` con `codiStatus: ACTIVE`, EL SISTEMA DEBERÁ marcar al trabajador como `ACTIVE` sin intervención manual.
5. EL SISTEMA DEBERÁ informar el fallback con transparencia: en el modal de cobro, en el recibo y en la póliza se indica si el destino fue la **CLABE del trabajador** o la **cuenta concentradora**.

### RF-5 Ciclo de vida de la jornada (`/jornadas`)
**Historia:** Como supervisor quiero pagar solo lo que verifiqué.

Estados y transiciones permitidas (cualquier otra se rechaza con 409):

```
EN_CURSO ──(registrar salida + evidencia)──▶ EVIDENCIA_SUBIDA ──(aprobar)──▶ LISTO_PARA_PAGAR ──(webhook)──▶ PAGADO
    │                                              │                              │
    └──────────────(cancelar)──────────────────────┴──────────(cancelar)──────────┴──▶ CANCELADA
```

1. EL SISTEMA DEBERÁ permitir crear una jornada con: trabajador, sector, lugar/evento, tipo de pago (`JORNADA`/`TURNO`/`DESTAJO`), tarifa, horario programado y, en destajo, unidad (por ejemplo "cajas" o "m²") y unidades meta. La jornada nace en `EN_CURSO` con hora de entrada.
2. CUANDO se registre la salida, EL SISTEMA DEBERÁ pedir: hora de salida, nota de cierre (mínimo 15 caracteres), unidades realizadas (en destajo) y opcionalmente **una foto de evidencia** (JPEG/PNG/WebP de 3 MB como máximo). La jornada pasa a `EVIDENCIA_SUBIDA`.
3. CUANDO la jornada pase a `EVIDENCIA_SUBIDA`, EL SISTEMA DEBERÁ ejecutar el **analizador automático de cumplimiento** (RF-6) y guardar su resultado.
4. CUANDO el supervisor apruebe, EL SISTEMA DEBERÁ **congelar el monto** calculado en el servidor (el monto nunca se acepta desde el cliente sin recalcular). Si el supervisor lo ajusta, debe dar un motivo y el ajuste queda en la bitácora. La jornada pasa a `LISTO_PARA_PAGAR`.
5. SI el analizador da `NO_CUMPLE`, EL SISTEMA DEBERÁ exigir una justificación escrita para aprobar.
6. SI el monto supera `MAX_JORNADA_AMOUNT_MXN` (por defecto $20,000), EL SISTEMA DEBERÁ rechazar la aprobación.
7. Una jornada `PAGADO` es inmutable.

### RF-6 Analizador automático de cumplimiento
Es determinista y basado en reglas, sin servicios de IA externos (ver justificación en design.md §7).

1. EL SISTEMA DEBERÁ evaluar:
   - horas trabajadas contra programadas (≥ 90% cumple, de 75% a 90% revisar, < 75% no cumple);
   - retardo de entrada mayor a 15 min (revisar);
   - jornada mayor a 12 h (revisar: posible error de captura);
   - en destajo, unidades realizadas contra meta (mismos umbrales);
   - calidad de la evidencia: nota suficiente y foto presente;
   - palabras de incidente en la nota (accidente, lesión, daño, faltante, robo, pelea, ebrio): revisar.
2. EL SISTEMA DEBERÁ producir un puntaje de 0 a 100, un nivel (`CUMPLE`, `REVISAR` o `NO_CUMPLE`), una lista de hallazgos legibles y el **monto sugerido** según el tipo de pago.
3. EL SISTEMA DEBERÁ mostrar el resultado como semáforo con sus hallazgos antes de que se apruebe.

### RF-7 Liquidación con CoDi
**Historia:** Como patrón quiero pagar la jornada en segundos, desde mi banco, sin efectivo.

1. MIENTRAS la jornada esté en `LISTO_PARA_PAGAR`, EL SISTEMA DEBERÁ mostrar el botón **"Liquidar Jornada con CoDi"**, que abre un modal con dos pestañas: **QR CoDi** y **Notificación Push**.
2. **QR**: EL SISTEMA DEBERÁ llamar a `POST https://api.pey.mx/codi/qr` con:
   - headers `Authorization: Bearer ${PEY_API_KEY}` y `Content-Type: application/json`;
   - body `{ amount, concept, expiration: 600, numRef }`, más `bankAccountId` **solo** si el trabajador está `ACTIVE`.
   - Después renderiza el `qrString` devuelto con la librería `qrcode` y muestra una cuenta regresiva de 10 min.
3. **Push**: EL SISTEMA DEBERÁ llamar a `POST https://api.pey.mx/codi/pn` con `{ amount, phoneNumber, concept, expiration: 600, numRef }`, más `bankAccountId` en las mismas condiciones. **`phoneNumber` es el teléfono del PAGADOR** (supervisor o tesorería con CoDi activo en su banco), no el del trabajador. El modal lo propone a partir de `DEFAULT_PAYER_PHONE` (enmascarado) y permite capturar otro.
4. Restricciones de Pey que se validan antes de llamar a la API:
   - `concept` de 40 caracteres como máximo;
   - `numRef` con formato `^[0-9]{1,7}$`;
   - `amount` > 0 y ≤ 1,000,000;
   - `expiration` ≥ 360 s.
5. SI ya existe un cobro vigente (no expirado y no pagado) para la jornada con el mismo método, EL SISTEMA DEBERÁ reutilizarlo en lugar de crear otro (esto evita cobros dobles por doble clic y ahorra cuota de la API).
6. MIENTRAS el modal esté abierto, EL SISTEMA DEBERÁ consultar el estado cada 1.5 s. CUANDO la jornada pase a `PAGADO`, el modal deberá mostrar la confirmación con `transactionId` y un acceso al recibo, **sin recargar la página**.
7. SI Pey responde 400, 429, 500 o 503, o se agota el tiempo, EL SISTEMA DEBERÁ mostrar un mensaje claro en español sin exponer detalles internos, y permitir reintentar.
8. CUANDO expire el cobro sin pago, EL SISTEMA DEBERÁ marcarlo `EXPIRADO` y ofrecer "Generar nuevo cobro".

### RF-8 Webhook de Pey (`POST /api/webhooks/pey`)
1. EL SISTEMA DEBERÁ verificar la firma con **Standard Webhooks** (headers `webhook-id`, `webhook-timestamp` y `webhook-signature`) usando `PEY_WEBHOOK_SECRET` sobre el **cuerpo crudo**, con tolerancia de ±5 min.
2. SI `NODE_ENV=production` y `PEY_WEBHOOK_SECRET` no está configurado, EL SISTEMA DEBERÁ **rechazar todos los webhooks** (fail-closed) y registrar un error de configuración. Solo en desarrollo se aceptan webhooks sin firmar, con una advertencia en el log.
3. EL SISTEMA DEBERÁ procesar estos eventos:
   - `codi.qr.payment_received`: se empata por `codiQrId`;
   - `codi.pn.payment_received`: se empata por `transactionId` devuelto al crear el push y, como respaldo, por `numRef` + `amount`;
   - `bank.account.updated`: actualiza el estado de la cuenta del trabajador.
   - Cualquier otro tipo se registra como `IGNORADO` y responde 200.
4. **Idempotencia estricta** en dos niveles:
   - el `webhook-id` se registra una sola vez;
   - el `transactionId` es **único** en las liquidaciones.
   Un reintento de Pey responde 200 sin efectos secundarios.
5. Como un QR de Pey **puede pagarse más de una vez antes de expirar**, SI llega un segundo pago (con distinto `transactionId`) a un cobro ya pagado, EL SISTEMA DEBERÁ registrarlo como `PAGO_EXCEDENTE`, no tocar la jornada y mostrarlo como excepción en contabilidad.
6. SI el monto recibido difiere del esperado, EL SISTEMA DEBERÁ registrar la liquidación como `MONTO_DISCREPANTE` y dejar la jornada en `LISTO_PARA_PAGAR` con alerta para revisión manual.
7. SI el pago no corresponde a ningún cobro conocido, EL SISTEMA DEBERÁ registrarlo como `SIN_COBRO` para auditoría.
8. Códigos de respuesta:
   - 401: firma inválida;
   - 400: payload malformado;
   - 200: procesado, duplicado o ignorado;
   - 500: error transitorio de base de datos, para que Pey reintente.
9. EL SISTEMA DEBERÁ guardar el payload **redactado**: de la CLABE del pagador (`metadata.clabe`) solo los últimos 4 dígitos.

### RF-9 Escenarios demo
1. CUANDO se presione "Cargar Escenario Demo" y se elija una plantilla, EL SISTEMA DEBERÁ crear trabajadores y jornadas realistas marcados `isDemo = true`:
   - **Banquetes/Eventos**: meseros, capitán de meseros, garrotero, lavaloza; jornada fija por evento.
   - **Obra/Mantenimiento**: albañil, ayudante general, electricista; jornada fija y destajo por m².
   - **Logística**: cargadores por destajo (cajas) y chofer por turno.
   - **Guardias**: guardia de seguridad por turno de 12 h (se agrega a cualquier plantilla).
2. Cada plantilla DEBERÁ incluir una **jornada de prueba de $0.01 MXN** ya en `LISTO_PARA_PAGAR`, para probar de inmediato en producción real con Pey.
3. Las jornadas demo deberán cubrir todos los estados (`EN_CURSO`, `EVIDENCIA_SUBIDA`, `LISTO_PARA_PAGAR`) para mostrar el flujo completo.
4. Los trabajadores demo usan CLABEs ficticias con dígito verificador válido, **nunca se registran en Pey** y quedan en `PENDING_BANXICO`, por lo que sus cobros van a la cuenta concentradora.
5. EL SISTEMA DEBERÁ ofrecer "Limpiar demo", que borra **solo** registros `isDemo` que no tengan liquidaciones reales.

### RF-10 Recibo digital del trabajador (`/recibo/[jornadaId]`)
1. CUANDO la jornada esté `PAGADO`, EL SISTEMA DEBERÁ habilitar el recibo con:
   - folio y fecha/hora del pago (CDMX);
   - nombre y puesto del trabajador;
   - concepto, tipo de pago y detalle (horas o unidades);
   - monto con la leyenda "Comisión: $0.00";
   - `transactionId` CoDi, clave de rastreo (si Pey la envía) y `codiQrId`;
   - destino: "CLABE ••1234 (Banco)" o "Cuenta concentradora de la empresa".
2. El recibo será accesible sin sesión **solo** con un token aleatorio de 128 bits en la URL (`/recibo/[jornadaId]?t=...`), para que el supervisor pueda compartirlo con el trabajador (botón "Enviar por WhatsApp" con enlace `wa.me`).
3. La página tendrá `noindex` y será imprimible o guardable en PDF desde el navegador.
4. Los pagos simulados mostrarán una marca de agua **"SIMULADO — SIN VALIDEZ"**.

### RF-11 Conciliación contable (`/contabilidad`)
1. EL SISTEMA DEBERÁ mostrar una tabla auditable de liquidaciones con: folio, trabajador, CLABE enmascarada, concepto, monto, `transactionId` CoDi, fecha/hora, destino, origen (`PEY` o `SIMULADO`) y estatus de conciliación.
2. EL SISTEMA DEBERÁ permitir filtrar por rango de fechas y por estatus, y destacar las excepciones (`PAGO_EXCEDENTE`, `MONTO_DISCREPANTE`, `SIN_COBRO`).
3. CUANDO se presione **"Exportar Póliza Contable (CSV)"**, EL SISTEMA DEBERÁ descargar una póliza de egresos con partida doble (cargo a gasto y abono a bancos) por cada liquidación real, con estas características:
   - codificación UTF-8 con BOM, para que Excel la abra bien;
   - fechas en CDMX;
   - montos con 2 decimales;
   - **protección contra inyección de fórmulas** (las celdas que empiezan con `= + - @ \t \r` se prefijan con `'`);
   - CLABE enmascarada.
4. Los pagos simulados **no** se incluyen en la póliza.

### RF-12 Simulador de webhook (pruebas locales)
1. MIENTRAS `NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR=true`, EL SISTEMA DEBERÁ mostrar una barra discreta inferior con la lista de cobros pendientes y el botón "Simular pago recibido".
2. El endpoint del simulador DEBERÁ estar habilitado **solo** si además la variable **de servidor** `ENABLE_DEMO_SIMULATOR=true`. La variable `NEXT_PUBLIC_*` solo controla la UI y no basta para habilitarlo. Además requiere sesión.
3. El simulador DEBERÁ usar exactamente la misma lógica de procesamiento que el webhook real, pero las liquidaciones quedan con `source = SIMULATOR` y se distinguen visualmente.
4. La guía de despliegue DEBERÁ indicar que el simulador va **apagado** en la demo pública, porque la regla 6.2 del hackatón no acepta integraciones simuladas.

### RF-13 README y entrega
1. El README DEBERÁ incluir: propuesta de valor, arquitectura, cómo usa la API de Pey (requisito 10.1.1), instalación, variables de entorno, guía de prueba real de $0.01 MXN, configuración del webhook en `portal.pey.mx`, declaración de componentes de terceros (regla 9) y aviso de alcance fiscal y laboral.

---

## 5. Requerimientos no funcionales

### RNF-1 Seguridad y prevención de filtraciones (prioridad alta)
1. **Secretos fuera del código y del cliente** (regla 8.6):
   - `PEY_API_KEY`, `PEY_WEBHOOK_SECRET`, `SESSION_SECRET`, `DATA_ENCRYPTION_KEY` y `SUPERVISOR_PASSWORD_HASH` solo existen en variables de entorno del servidor;
   - los módulos que las leen importan `server-only`;
   - la app no arranca si alguna variable `NEXT_PUBLIC_*` contiene `KEY`, `SECRET`, `TOKEN` o `PASSWORD`.
2. **Repositorio limpio**:
   - `.gitignore` excluye `.env*` (excepto `.env.example`), bases SQLite, carpeta de evidencias, logs y `.next`;
   - `.env.example` solo trae marcadores;
   - escaneo de secretos con **gitleaks** en un hook de pre-commit y en CI (GitHub Actions).
3. **Datos personales cifrados en reposo**: la CLABE y el teléfono se guardan cifrados con AES-256-GCM. Se guardan aparte solo los últimos 4 dígitos para mostrar y un HMAC para detectar duplicados.
4. **Logs sin datos sensibles**: un logger central redacta `authorization`, `clabe`, `phoneNumber`, `phone`, `secret`, `password`, `token` y cualquier secuencia de 10 o 18 dígitos. Nunca se registran cuerpos completos de peticiones hacia o desde Pey.
5. **Validación en cada frontera** con `zod`: formularios, APIs internas, respuestas de Pey y payloads de webhook.
6. **Errores genéricos al cliente**: sin stack traces ni mensajes crudos de Pey. Los detalles van solo al log del servidor, redactados.
7. **Cabeceras de seguridad**: CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (evita filtrar el token del recibo), `Permissions-Policy` y HSTS en producción. Además `poweredByHeader: false`.
8. **Rate limiting** en memoria por IP:
   - login: 5 cada 15 min;
   - creación de cobros: 10 por min;
   - alta de trabajadores: 20 por min.
   Esto respeta los límites de la API de Pey (regla 8.3: prohibido generar carga artificial).
9. **Evidencias**:
   - se validan por *magic bytes*, no por extensión;
   - se guardan fuera de `public/` con nombre aleatorio;
   - se sirven solo con sesión y con `Content-Disposition: inline` y `nosniff`.
10. Bitácora de auditoría para alta de trabajador, aprobación, ajuste de monto, creación de cobro, liquidación y limpieza de demo.
11. Sin pruebas de seguridad contra la API de Pey (regla 8.7).

### RNF-2 Integridad financiera
1. Montos en **centavos enteros** (`Int`) en base de datos. La conversión a MXN decimal ocurre solo en la frontera con Pey.
2. El monto se calcula y se congela en el servidor. El cliente nunca lo dicta.
3. Se crea primero el registro del cobro y después se llama a Pey (*intent-first*). Así, si un push sale pero la respuesta de Pey se pierde por timeout, el webhook todavía se puede empatar por `numRef` + `amount`.
4. Sin reintentos automáticos de los `POST` a Pey (evita cobros duplicados). El reintento es explícito, del usuario.

### RNF-3 Tiempo real
Polling ligero cada 1.5 s contra endpoints de estado mínimos, pausado con `document.visibilityState`. Se eligió polling en lugar de SSE por compatibilidad con cualquier hosting (ver design.md §9).

### RNF-4 Usabilidad
UI en español de México, responsiva (el supervisor la usa en celular en sitio), con montos en formato `$1,234.56 MXN`, estados con color e ícono, y el QR legible a pantalla completa.

### RNF-5 Operación
- Producción real en `https://api.pey.mx` (regla 6.3).
- La URL pública HTTPS debe estar configurada como webhook en `portal.pey.mx` (un webhook por API Key).
- SQLite requiere hosting con disco persistente.

### RNF-6 Calidad
Pruebas unitarias con Vitest para:
- validador de CLABE;
- verificación de firma;
- procesador de webhooks (idempotencia, excedente, discrepancia);
- analizador de cumplimiento;
- generador de CSV (escape de fórmulas);
- cliente de Pey (con `fetch` simulado).

---

## 6. Criterios de aceptación de la demo (video ≤ 3 min, regla 10.1.3)
1. Cargar el escenario "Banquetes/Eventos".
2. Ver una jornada pasar de `EN_CURSO` a `EVIDENCIA_SUBIDA` con el analizador en verde, y aprobarla.
3. Liquidar la jornada de $0.01 con QR CoDi real, pagándola desde una app bancaria.
4. Ver la jornada cambiar a `PAGADO` sola, con el `transactionId` real.
5. Abrir el recibo del trabajador.
6. Ir a `/contabilidad`, ver la fila conciliada y descargar el CSV.
7. Repetir con notificación push al teléfono del pagador.

## 7. Supuestos y decisiones pendientes de confirmar
Ver la sección "Preguntas abiertas" al final de `design.md`.
