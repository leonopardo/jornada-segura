# Jornada Segura — Diseño técnico

> Estado: **BORRADOR PARA REVISIÓN**. Complementa `requirements.md`; las referencias `RF-x` y `RNF-x` apuntan a ese documento.
> Contratos de la API verificados contra `https://docs.pey.mx/openapi.json` (versión `2026-10-20`).

---

## 1. Arquitectura general

```
 Navegador (supervisor, celular o laptop)
   │  polling 1.5 s (ETag / 304)
   ▼
 Next.js 15 App Router (runtime Node.js, un solo proceso)
   ├─ middleware.ts ......... sesión, CSP con nonce, cabeceras de seguridad, verificación de Origin
   ├─ app/(pantallas) ....... Server Components + Client Components para interacción y polling
   ├─ app/api/* ............. Route Handlers (zod en la entrada, errores genéricos)
   └─ src/lib
        ├─ pey.ts ........... ÚNICO punto de salida hacia api.pey.mx (server-only)
        ├─ payments/ ........ cobros, liquidación (settle) y conciliación
        ├─ webhooks/ ........ verificación Standard Webhooks y despacho por tipo
        ├─ compliance.ts .... analizador de cumplimiento
        ├─ crypto.ts ........ AES-256-GCM y HMAC para PII
        └─ db.ts ............ Prisma Client → SQLite (archivo en volumen persistente)
   ▲
   │  POST /api/webhooks/pey (firmado)
 Pey (api.pey.mx) ◀── la app de banco del pagador escanea el QR o acepta el push
```

**Decisiones clave**

| Tema | Decisión | Motivo |
|---|---|---|
| Framework | Next.js 15 (App Router), TypeScript `strict`, Tailwind | Pedido en el brief; la versión 15 trae `after()` estable para tareas posteriores a la respuesta. |
| Mutaciones | Route Handlers REST (no Server Actions) | Contratos explícitos y fáciles de probar, y el webhook necesita un endpoint de todos modos. |
| Enums en BD | `String` + uniones de TypeScript validadas con zod | Es portable en SQLite con cualquier versión de Prisma y la validación ocurre en un solo lugar. |
| Dinero | `Int` en centavos | Evita errores de punto flotante. La conversión a decimal solo ocurre en `pey.ts`. |
| Tiempo real | Polling de 1.5 s con ETag | Funciona igual en cualquier hosting y detrás de proxies (ver §9). |
| IA en el analizador | Reglas deterministas | Es explicable para el supervisor, no manda PII a terceros y no agrega claves ni costos. |

---

## 2. Estructura de carpetas

```
Proyecto/
├─ README.md · requirements.md · design.md
├─ .env.example                # solo marcadores, nunca valores reales
├─ .gitignore                  # .env*, *.db*, storage/, .next/, logs
├─ .gitleaks.toml              # reglas extra: PEY_API_KEY, whsec_, CLABE de 18 dígitos
├─ .github/workflows/ci.yml    # lint, typecheck, test, gitleaks
├─ .husky/pre-commit           # gitleaks protect --staged
├─ prisma/
│  ├─ schema.prisma
│  └─ migrations/
├─ scripts/
│  ├─ hash-password.ts         # genera SUPERVISOR_PASSWORD_HASH (scrypt)
│  └─ gen-secrets.ts           # genera SESSION_SECRET y DATA_ENCRYPTION_KEY
├─ storage/evidence/           # fotos de evidencia (fuera de public/, ignorado por git)
└─ src/
   ├─ middleware.ts
   ├─ app/
   │  ├─ layout.tsx            # navegación + <SimulatorBar/> condicional
   │  ├─ page.tsx              # Dashboard (/)
   │  ├─ login/page.tsx
   │  ├─ trabajadores/page.tsx
   │  ├─ jornadas/page.tsx
   │  ├─ contabilidad/page.tsx
   │  ├─ recibo/[jornadaId]/page.tsx
   │  └─ api/…                 # ver §5
   ├─ components/
   │  ├─ kpi-cards.tsx  demo-scenario-button.tsx  value-prop.tsx
   │  ├─ worker-form.tsx  worker-table.tsx  bank-status-badge.tsx
   │  ├─ jornada-board.tsx  new-jornada-form.tsx  checkout-dialog.tsx
   │  ├─ compliance-panel.tsx  approve-dialog.tsx
   │  ├─ liquidar-modal.tsx  codi-qr.tsx  push-form.tsx  countdown.tsx
   │  ├─ receipt-view.tsx  accounting-table.tsx  simulator-bar.tsx
   │  └─ hooks/use-polling.ts
   ├─ lib/
   │  ├─ env.ts                # zod sobre process.env, server-only, fail-fast
   │  ├─ db.ts                 # singleton de PrismaClient
   │  ├─ pey.ts                # cliente de Pey (ver §6)
   │  ├─ crypto.ts             # encrypt / decrypt / hmac / randomToken
   │  ├─ auth.ts               # sesión JWT (jose), scrypt verify
   │  ├─ rate-limit.ts         # token bucket en memoria
   │  ├─ logger.ts             # logger con redacción
   │  ├─ http.ts               # apiError(), requireSession(), assertSameOrigin()
   │  ├─ money.ts              # centavos ↔ MXN, formato es-MX
   │  ├─ time.ts               # utilidades de America/Mexico_City
   │  ├─ clabe.ts              # validación con dígito verificador + catálogo de bancos
   │  ├─ sequence.ts           # folios y numRef atómicos
   │  ├─ jornada-state.ts      # máquina de estados
   │  ├─ compliance.ts         # analizador (RF-6)
   │  ├─ evidence.ts           # validación por magic bytes, limpieza de EXIF y guardado
   │  ├─ payments/
   │  │  ├─ create-request.ts  # orquesta QR o push (intent-first)
   │  │  ├─ settle.ts          # processPaymentEvent(): compartido por webhook y simulador
   │  │  └─ reconcile.ts       # verifica contra GET /transaction/{id}
   │  ├─ webhooks/
   │  │  ├─ verify.ts          # Standard Webhooks
   │  │  └─ handlers.ts        # despacho por `type`
   │  ├─ accounting/csv.ts     # póliza con escape anti-fórmulas
   │  ├─ demo/templates.ts     # plantillas de escenario
   │  └─ validation/schemas.ts # zod compartido cliente/servidor
   └─ tests/                   # Vitest
```

---

## 3. Modelo de datos (Prisma + SQLite)

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

/// Contadores atómicos para folios (JS-000123) y numRef (1-7 dígitos).
model Sequence {
  name  String @id // "folio" | "numRef"
  value Int    @default(0)
}

model Worker {
  id                   String    @id @default(cuid())
  fullName             String
  role                 String    // puesto: "Mesero", "Albañil", ...
  // --- PII cifrada (AES-256-GCM, formato "v1:<iv>:<tag>:<ct>" en base64url) ---
  phoneEnc             String
  phoneLast4           String
  clabeEnc             String
  clabeLast4           String
  clabeHash            String    @unique // HMAC-SHA256(clabe): detecta duplicados sin descifrar
  bankCode             String    // primeros 3 dígitos de la CLABE
  bankName             String
  // --- Pey ---
  peyBankAccountId     String?   @unique
  bankAccountStatus    String    @default("NOT_REGISTERED") // ACTIVE | PENDING_BANXICO | ERROR | NOT_REGISTERED
  bankAccountError     String?
  bankAccountCheckedAt DateTime?
  isDemo               Boolean   @default(false)
  createdAt            DateTime  @default(now())
  updatedAt            DateTime  @updatedAt
  jornadas             Jornada[]

  @@index([bankAccountStatus])
}

model Jornada {
  id                   String    @id @default(cuid())
  folio                String    @unique // "JS-000123"
  workerId             String
  worker               Worker    @relation(fields: [workerId], references: [id], onDelete: Restrict)
  sector               String    // EVENTOS | OBRA | LOGISTICA | SEGURIDAD
  site                 String    // lugar o evento
  description          String    // "Banquete boda 300 pax"
  payType              String    // JORNADA | TURNO | DESTAJO
  rateCents            Int       // por jornada, por hora o por unidad
  unitLabel            String?   // destajo: "cajas", "m²"
  unitsTarget          Int?
  unitsDone            Int?
  scheduledStart       DateTime
  scheduledEnd         DateTime
  checkInAt            DateTime
  checkOutAt           DateTime?
  closingNote          String?
  evidenceFile         String?   // nombre aleatorio dentro de storage/evidence
  evidenceMime         String?
  // --- Analizador (RF-6) ---
  complianceScore      Int?
  complianceLevel      String?   // CUMPLE | REVISAR | NO_CUMPLE
  complianceFindings   String?   // JSON: [{code, severity, message}]
  suggestedAmountCents Int?
  // --- Aprobación ---
  approvedAmountCents  Int?      // monto congelado que se cobra
  adjustmentReason     String?
  approvalNote         String?
  approvedAt           DateTime?
  // --- Estado ---
  status               String    @default("EN_CURSO") // EN_CURSO | EVIDENCIA_SUBIDA | LISTO_PARA_PAGAR | PAGADO | CANCELADA
  paidAt               DateTime?
  receiptToken         String    @unique // 128 bits aleatorios, base64url
  isDemo               Boolean   @default(false)
  createdAt            DateTime  @default(now())
  updatedAt            DateTime  @updatedAt
  paymentRequests      PaymentRequest[]
  payments             Payment[]

  @@index([status])
  @@index([paidAt])
  @@index([updatedAt])
}

/// Un mensaje de cobro CoDi creado en Pey (QR o push).
model PaymentRequest {
  id                String    @id @default(cuid())
  jornadaId         String
  jornada           Jornada   @relation(fields: [jornadaId], references: [id], onDelete: Restrict)
  method            String    // QR | PUSH
  source            String    // PEY | SIMULATOR (solo modo offline, ver §10)
  numRef            String    // ^[0-9]{1,7}$
  amountCents       Int
  concept           String    // ≤ 40 caracteres
  destination       String    // WORKER_ACCOUNT | CONCENTRADORA
  bankAccountIdSent String?   // solo si el trabajador estaba ACTIVE
  payerPhoneLast4   String?   // push: nunca se guarda el número completo
  codiQrId          String?   @unique // QR: `id` (IDC de Banxico) devuelto por /codi/qr
  qrString          String?   // payload para renderizar; se borra al pagar o expirar
  peyTransactionId  String?   @unique // push: `transactionId` devuelto por /codi/pn
  codiId            String?   // push: folio CoDi de 20 dígitos
  status            String    @default("CREATING") // CREATING | PENDING | PAID | EXPIRED | FAILED
  errorCode         String?   // clase de PeyError, sin mensajes crudos
  expiresAt         DateTime
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  payments          Payment[]

  @@index([jornadaId, status])
  @@index([numRef, amountCents])
}

/// Una liquidación confirmada. `transactionId` único = idempotencia de negocio.
model Payment {
  id                   String          @id @default(cuid())
  transactionId        String          @unique
  eventType            String          // codi.qr.payment_received | codi.pn.payment_received
  source               String          // PEY | SIMULATOR
  jornadaId            String?
  jornada              Jornada?        @relation(fields: [jornadaId], references: [id])
  paymentRequestId     String?
  paymentRequest       PaymentRequest? @relation(fields: [paymentRequestId], references: [id])
  amountCents          Int
  expectedAmountCents  Int?
  concept              String
  numRef               String
  codiQrId             String?
  bankAccountId        String?         // a qué cuenta Pey dice que llegó el pago
  trackingKey          String?         // clave de rastreo SPEI/CoDi (metadata.trackingKey)
  payerClabeLast4      String?         // de metadata.clabe; NUNCA la CLABE completa
  datePaid             DateTime
  reconciliationStatus String          // ver §8.3
  verifiedAt           DateTime?
  feeCents             Int?            // amountBreakdown.fee + applicationFee según Pey
  createdAt            DateTime        @default(now())

  @@index([reconciliationStatus])
  @@index([datePaid])
}

/// Idempotencia de transporte: cada `webhook-id` de Standard Webhooks se procesa una vez.
model WebhookEvent {
  id              String    @id @default(cuid())
  webhookId       String    @unique
  eventType       String
  outcome         String    // PROCESSED | DUPLICATE_TX | IGNORED | UNMATCHED
  payloadRedacted String    // JSON sin CLABE ni teléfono completos
  receivedAt      DateTime  @default(now())
}

model AuditLog {
  id         String   @id @default(cuid())
  action     String   // WORKER_CREATED | JORNADA_APPROVED | AMOUNT_ADJUSTED | PAYMENT_REQUESTED | PAYMENT_SETTLED | DEMO_CLEARED ...
  entityType String
  entityId   String
  actor      String   // "supervisor" | "pey-webhook" | "simulator" | "system"
  details    String?  // JSON redactado
  createdAt  DateTime @default(now())

  @@index([entityType, entityId])
}
```

**Notas**
- SQLite solo permite `autoincrement()` en la llave primaria, así que los folios y los `numRef` salen de `Sequence`, actualizada con `UPDATE ... RETURNING` dentro de una transacción. SQLite serializa las escrituras, lo que garantiza unicidad.
- `numRef = (seq % 9_999_999) + 1`, siempre de 1 a 7 dígitos. Cada `PaymentRequest` recibe uno nuevo.
- Se usa `onDelete: Restrict` para que nunca se borre un trabajador o una jornada con historial de pagos.
- `PRAGMA journal_mode=WAL` y `busy_timeout=5000` al iniciar, para tolerar polling y webhooks concurrentes.

---

## 4. Máquina de estados de la jornada

`src/lib/jornada-state.ts` concentra las transiciones. Todas las rutas la usan y aplican el cambio con un `updateMany({ where: { id, status: <estadoEsperado> } })`. Si `count === 0`, se responde `409 Conflict`. Así se evitan carreras entre dos pestañas o entre el webhook y una cancelación.

| Desde | Acción | Hacia | Guardas |
|---|---|---|---|
| — | `create` | `EN_CURSO` | Trabajador existe; tarifa > 0; horario válido. |
| `EN_CURSO` | `checkout` | `EVIDENCIA_SUBIDA` | Nota ≥ 15 caracteres; unidades en destajo; foto opcional válida. Ejecuta el analizador. |
| `EVIDENCIA_SUBIDA` | `approve` | `LISTO_PARA_PAGAR` | Monto final > 0 y ≤ `MAX_JORNADA_AMOUNT_MXN`; si cambia el sugerido, pide motivo; si el nivel es `NO_CUMPLE`, pide justificación. |
| `EVIDENCIA_SUBIDA` | `reject` | `EN_CURSO` | Pide motivo (por ejemplo, evidencia insuficiente). |
| `LISTO_PARA_PAGAR` | `settle` (solo webhook o simulador) | `PAGADO` | Pago con monto igual al congelado. |
| `EN_CURSO`, `EVIDENCIA_SUBIDA`, `LISTO_PARA_PAGAR` | `cancel` | `CANCELADA` | Sin cobro `PENDING` vigente; si lo hay, primero debe expirar. |

`PAGADO` y `CANCELADA` son estados terminales.

---

## 5. Endpoints de API

Todas las rutas usan `runtime = "nodejs"` y `dynamic = "force-dynamic"`. Las rutas con 🔒 requieren sesión. Las mutaciones validan además el header `Origin`. Las respuestas de error tienen siempre la forma `{ error: { code, message } }`, con mensajes en español y sin detalles internos.

### 5.1 Autenticación
| Método | Ruta | Body / Query | Respuesta |
|---|---|---|---|
| POST | `/api/auth/login` | `{ password }` | 204 + cookie `js_session`; 401; 429 |
| POST | `/api/auth/logout` 🔒 | — | 204 |

### 5.2 Dashboard
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/api/dashboard/kpis` 🔒 | `{ totalPaidTodayCents, feesPaidCents: 0, jornadasPagadasHoy, pendientesValidacion, enCurso, eficienciaContable, version }` + `ETag` |

### 5.3 Trabajadores
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| GET | `/api/workers` 🔒 | — | `WorkerDTO[]` (solo campos enmascarados) |
| POST | `/api/workers` 🔒 | `{ fullName, role, phone, clabe }` | 201 `WorkerDTO`; 409 si la CLABE está duplicada; 422 si falla la validación |
| POST | `/api/workers/:id/refresh-bank-account` 🔒 | — | `WorkerDTO` (consulta `GET /bank-account/{id}`) |

`WorkerDTO = { id, fullName, role, phoneMasked, clabeMasked, bankName, bankAccountStatus, bankAccountError?, isDemo }`

### 5.4 Jornadas
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| GET | `/api/jornadas?status=&view=board` 🔒 | — | Lista ligera + `ETag` (304 si no hay cambios) |
| POST | `/api/jornadas` 🔒 | `{ workerId, sector, site, description, payType, rate, unitLabel?, unitsTarget?, scheduledStart, scheduledEnd, checkInAt? }` | 201 |
| GET | `/api/jornadas/:id` 🔒 | — | Detalle con cumplimiento, cobros y pagos |
| GET | `/api/jornadas/:id/status` 🔒 | — | `{ status, paidAt, transactionId?, activeRequest?: { id, method, status, expiresAt } }` (para el modal) |
| POST | `/api/jornadas/:id/checkout` 🔒 | `multipart/form-data`: `checkOutAt, closingNote, unitsDone?, evidence?` | 200 + resultado del analizador |
| POST | `/api/jornadas/:id/approve` 🔒 | `{ amount?, adjustmentReason?, approvalNote? }` | 200; 409; 422 |
| POST | `/api/jornadas/:id/reject` 🔒 | `{ reason }` | 200 |
| POST | `/api/jornadas/:id/cancel` 🔒 | `{ reason }` | 200; 409 |
| GET | `/api/evidence/:jornadaId` 🔒 | — | Imagen (`nosniff`, `Cache-Control: private, no-store`) |

### 5.5 Cobros CoDi
| Método | Ruta | Body | Respuesta |
|---|---|---|---|
| POST | `/api/jornadas/:id/payment-requests` 🔒 | `{ method: "QR" }` o `{ method: "PUSH", payerPhone?: string }` | 201 `{ id, method, destination, amountCents, concept, expiresAt, qrString? , codiId? }`; 200 si reutiliza un cobro vigente; 409 si el estado no es `LISTO_PARA_PAGAR`; 502 o 503 con mensaje amigable si falla Pey |

El monto **no** viaja en el body: el servidor usa `approvedAmountCents`. Si se omite `payerPhone`, se usa `DEFAULT_PAYER_PHONE`.

### 5.6 Webhook de Pey (público)
| Método | Ruta | Headers | Respuesta |
|---|---|---|---|
| POST | `/api/webhooks/pey` | `webhook-id`, `webhook-timestamp`, `webhook-signature` | 200 `{ ok: true }` (también si es duplicado o ignorado); 400; 401; 500 |

Está excluido del middleware de sesión y de la verificación de `Origin`. Limita el body a 64 KB.

### 5.7 Contabilidad
| Método | Ruta | Query | Respuesta |
|---|---|---|---|
| GET | `/api/accounting/payments` 🔒 | `from, to, status` | `PaymentRowDTO[]` |
| POST | `/api/accounting/payments/:id/verify` 🔒 | — | Reintenta la conciliación contra Pey |
| GET | `/api/accounting/export` 🔒 | `from, to` | `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="poliza-jornada-segura-YYYYMMDD.csv"` |

### 5.8 Demo y simulador
| Método | Ruta | Guardas | Body |
|---|---|---|---|
| POST | `/api/demo/load` 🔒 | — | `{ template: "EVENTOS" \| "OBRA" \| "LOGISTICA" }` |
| POST | `/api/demo/clear` 🔒 | — | — |
| GET | `/api/simulator/pending` 🔒 | `ENABLE_DEMO_SIMULATOR=true` (servidor), si no 404 | — |
| POST | `/api/simulator/pay` 🔒 | igual | `{ paymentRequestId, amountOverride? }` (el override permite probar `MONTO_DISCREPANTE`) |

### 5.9 Páginas
| Ruta | Acceso | Render |
|---|---|---|
| `/login` | Pública | Formulario y propuesta de valor |
| `/` | 🔒 | Dashboard |
| `/trabajadores` | 🔒 | Cuadrilla |
| `/jornadas` | 🔒 | Tablero por estado + modal de liquidación |
| `/contabilidad` | 🔒 | Tabla y exportación |
| `/recibo/[jornadaId]?t=<token>` | Token | Server Component que compara el token en tiempo constante; `noindex`; `Referrer-Policy: no-referrer` |
| `/evidencia/[jornadaId]?t=<token>` | Token HMAC | Cierre de jornada desde el celular del trabajador (ver §5.10) |

### 5.10 Enlace de evidencia del trabajador

- **Token:** `"<exp base36>.<HMAC-SHA256 base64url>"` sobre `v1|evidence|<jornadaId>|<exp>`, con una llave derivada de `SESSION_SECRET` por HKDF (distinta de la que firma la sesión). No se guarda en BD. Vence a las 24 h y, en la práctica, sirve una sola vez: solo se acepta mientras la jornada está `EN_CURSO`.
- `POST /api/jornadas/:id/evidence-link` 🔒: emite `{ url, whatsappUrl, expiresAt }` y registra `EVIDENCE_LINK_ISSUED` en la bitácora.
- `POST /api/public/jornadas/:id/evidencia?t=` (sin sesión): orden de validación token → rate limit (60/10 min por IP, 8/10 min por jornada) → estado `EN_CURSO` → cuerpo con tope de bytes aunque llegue sin `Content-Length` → zod → `saveEvidence` (mismo sanitizador) → `checkoutJornada(..., "worker-link")`. La hora de salida la fija el servidor. La respuesta no incluye el resultado del analizador.

---

## 6. Arquitectura de `src/lib/pey.ts`

Es el **único** módulo que conoce la URL, la API Key y los formatos de Pey. Importa `server-only`, así que un import accidental desde un Client Component rompe el build. Está organizado en capas dentro del mismo archivo, con secciones delimitadas. Si crece más de ~400 líneas, se divide en `src/lib/pey/{http,schemas,errors}.ts` y `pey.ts` queda como fachada.

```ts
import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

// ───────────────────────── 1. Configuración ─────────────────────────
// La URL base es CONSTANTE: no se puede redirigir la API Key a otro host
// mediante variables de entorno (previene exfiltración y SSRF).
const PEY_BASE_URL = "https://api.pey.mx";
const TIMEOUT_MS = 10_000;
export const CODI_EXPIRATION_SEC = 600;          // ≥ 360 exigido por Pey
const CONCEPT_MAX = 40;

// ───────────────────────── 2. Errores tipados ─────────────────────────
export type PeyErrorKind =
  | "NOT_CONFIGURED" | "BAD_REQUEST" | "RATE_LIMITED" | "UNAVAILABLE"
  | "SERVER" | "NOT_FOUND" | "TIMEOUT" | "NETWORK" | "INVALID_RESPONSE";

export class PeyError extends Error {
  constructor(public kind: PeyErrorKind, public httpStatus?: number) { super(kind); }
  get userMessage(): string { /* mensaje en español por kind, sin detalles */ }
}

// ───────────────────────── 3. Esquemas de respuesta (zod) ─────────────────────────
const BankAccountCreated = z.object({ id: z.string(), codiStatus: z.enum(["PENDING","PROCESSING","ACTIVE","ERROR"]) });
const BankAccount        = BankAccountCreated.extend({ errorMessage: z.string().optional() }).passthrough();
const CodiQrCreated      = z.object({ id: z.string().min(1), qrString: z.string().min(1) });
const CodiPushCreated    = z.object({ transactionId: z.string().min(1), codiId: z.string().optional() });
const Transaction        = z.object({
  id: z.string(), status: z.enum(["PENDING","PAID"]), amount: z.number(),
  amountBreakdown: z.object({ base: z.number(), tip: z.number(), fee: z.number() }).partial().optional(),
  applicationFee: z.number().optional(), paymentMethod: z.string().optional(),
  payableType: z.string().optional(), payableId: z.string().optional(), datePaid: z.number().optional(),
});

// ───────────────────────── 4. Transporte HTTP ─────────────────────────
async function peyRequest<T>(method: "GET" | "POST", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  if (!env.PEY_API_KEY) throw new PeyError("NOT_CONFIGURED");
  // fetch con AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "error"
  // headers: Authorization: Bearer <key>, Content-Type y Accept: application/json
  // SIN reintentos automáticos (un POST repetido = cobro duplicado).
  // Mapeo de status: 400→BAD_REQUEST, 404→NOT_FOUND, 429→RATE_LIMITED, 503→UNAVAILABLE, 5xx→SERVER
  // Log: solo { method, path (con ids redactados), status, ms }. Nunca headers ni body.
  // La respuesta se valida con schema.safeParse; si falla → INVALID_RESPONSE.
}

// ───────────────────────── 5. Utilidades puras (exportadas y probadas) ─────────────────────────
export function toPeyAmount(cents: number): number   // 1 → 0.01, 123456 → 1234.56
export function fromPeyAmount(mxn: number): number   // Math.round(mxn * 100)
export function buildConcept(folio: string, role: string): string
//   "JS-000123 Mesero" → ASCII normalizado, ≤ 40 caracteres, SIN nombre del trabajador
export function assertNumRef(numRef: string): void   // /^[0-9]{1,7}$/

export function resolveDestination(w: { bankAccountStatus: string; peyBankAccountId: string | null }):
  { bankAccountId?: string; destination: "WORKER_ACCOUNT" | "CONCENTRADORA" }
//   Envía bankAccountId SOLO si status === "ACTIVE" y existe el id. En cualquier otro caso → CONCENTRADORA.

// ───────────────────────── 6. Servicios ─────────────────────────
export async function registerBankAccount(input: {
  workerRef: string;        // id corto → alias "js-w-<ref>", sin PII
  name: string; clabe: string; isDemo: boolean;
}): Promise<{
  bankAccountStatus: "ACTIVE" | "PENDING_BANXICO" | "ERROR" | "NOT_REGISTERED";
  peyBankAccountId?: string; errorMessage?: string;
  outcome: "REGISTERED" | "SKIPPED_DEMO" | "FAILED";
}>
//  - isDemo || env.PEY_MODE === "demo" → { PENDING_BANXICO, SKIPPED_DEMO } sin llamada a Pey
//  - POST /bank-account { alias, name, clabe, entity: "PERSON" }
//  - mapeo: ACTIVE→ACTIVE · PENDING|PROCESSING→PENDING_BANXICO · ERROR→ERROR
//  - PeyError → { NOT_REGISTERED, FAILED } (el alta del trabajador NO falla; se puede reintentar)

export async function getBankAccountStatus(peyBankAccountId: string): Promise<{ bankAccountStatus; errorMessage? }>
//  GET /bank-account/{id}, con el mismo mapeo

export async function createCodiQr(input: {
  amountCents: number; concept: string; numRef: string; bankAccountId?: string;
}): Promise<{ codiQrId: string; qrString: string }>
//  POST /codi/qr { amount, concept, expiration: 600, numRef, ...(bankAccountId && { bankAccountId }) }
//  generateImage: false → el QR se renderiza en el cliente con `qrcode` (respuesta más rápida)

export async function createCodiPush(input: {
  amountCents: number; phoneNumber: string; concept: string; numRef: string; bankAccountId?: string;
}): Promise<{ transactionId: string; codiId?: string }>
//  POST /codi/pn { amount, phoneNumber, concept, expiration: 600, numRef, ...(bankAccountId && { bankAccountId }) }

export async function getTransaction(transactionId: string): Promise<z.infer<typeof Transaction>>
//  GET /transaction/{id}: usado por la conciliación (§8.3)
```

**Pruebas de `pey.ts`:** se inyecta un `fetch` simulado para comprobar:
- que `bankAccountId` aparece solo con `ACTIVE`;
- la conversión de montos (incluido 1 centavo → `0.01`);
- el truncado de `concept`;
- el mapeo de cada código HTTP a `PeyErrorKind`;
- que nunca hay reintento en un POST.

---

## 7. Analizador de cumplimiento (`compliance.ts`)

Es una función pura: `analyze(jornada, checkout) → { score, level, findings[], suggestedAmountCents }`.

| Regla | Condición | Severidad | Penalización |
|---|---|---|---|
| Horas | real / programado < 75% | ALTA | −40 |
|  | de 75% a 90% | MEDIA | −15 |
| Retardo | entrada > programada + 15 min | MEDIA | −10 |
| Jornada excesiva | > 12 h | MEDIA | −10 (posible error de captura) |
| Destajo | unidades / meta, mismos umbrales que horas | ALTA / MEDIA | −40 / −15 |
| Evidencia | sin foto | BAJA | −10 |
|  | nota < 30 caracteres | BAJA | −5 |
| Incidentes | la nota contiene palabras de la lista (accidente, lesión, daño, faltante, robo, pelea, ebrio) | ALTA | −30 |

- Nivel: `score ≥ 80` → `CUMPLE`; de 50 a 79 → `REVISAR`; menor de 50 → `NO_CUMPLE`. Cualquier hallazgo ALTA limita el nivel a `REVISAR` como máximo.
- Monto sugerido:
  - `JORNADA`: tarifa completa;
  - `TURNO`: `round(horas_reales × tarifa)`, tope de 12 h;
  - `DESTAJO`: `unidades × tarifa`.

  Nunca es negativo.
- El analizador **sugiere y no decide**: el supervisor aprueba, y si se desvía del resultado su justificación queda en la bitácora.

---

## 8. Flujos de pago

### 8.1 Crear un cobro (`payments/create-request.ts`), en modo intent-first

```
1. requireSession + assertSameOrigin + rateLimit("payreq", 10/min)
2. Cargar la jornada con su trabajador. Exigir status === LISTO_PARA_PAGAR y approvedAmountCents > 0.
3. Si existe un PaymentRequest con el mismo método, status PENDING y expiresAt > ahora + 30 s → devolverlo (200).
4. Marcar como EXPIRED los PENDING vencidos de esa jornada.
5. Transacción: numRef = nextSequence("numRef"); crear PaymentRequest(status: CREATING, destination, expiresAt = ahora + 600 s).
6. Llamar a Pey (fuera de la transacción):
     QR   → createCodiQr(...)   → guardar codiQrId y qrString, status PENDING
     PUSH → createCodiPush(...) → guardar peyTransactionId, codiId y payerPhoneLast4, status PENDING
7. Si hay PeyError:
     - TIMEOUT o NETWORK en PUSH → dejar PENDING sin peyTransactionId: el push pudo salir y el webhook
       se empatará por numRef + amount.
     - Cualquier otro error → status FAILED, errorCode = kind. Responder 502/503 con userMessage.
8. AuditLog PAYMENT_REQUESTED (sin teléfono ni CLABE).
```

### 8.2 Procesar un pago (`payments/settle.ts`), compartido por el webhook y el simulador

```
processPaymentEvent(evt: NormalizedPayment, source: "PEY" | "SIMULATOR", webhookId?: string)

TRANSACCIÓN (prisma.$transaction, serializada por SQLite):
 a. Si hay webhookId: insertar WebhookEvent(webhookId).
      Si hay violación de unicidad (P2002) → return { outcome: "DUPLICATE_DELIVERY" }   // reintento de Pey
 b. Si ya existe un Payment con ese transactionId → return { outcome: "DUPLICATE_TX" }  // idempotencia estricta
 c. Empatar el cobro:
      QR   → PaymentRequest.codiQrId == evt.codiQrId
      PUSH → PaymentRequest.peyTransactionId == evt.transactionId
             o, en su defecto, numRef == evt.numRef AND amountCents == evt.amountCents AND method = PUSH AND status = PENDING
 d. Clasificar:
      sin cobro                             → SIN_COBRO
      cobro ya PAID o jornada ya PAGADO     → PAGO_EXCEDENTE   (un QR de Pey admite varios pagos)
      amountCents != cobro.amountCents      → MONTO_DISCREPANTE
      otro caso                             → PENDIENTE_VERIFICACION (o SIMULADO si source = SIMULATOR)
 e. Insertar Payment (transactionId @unique protege además contra carreras).
 f. Solo en el caso válido:
      PaymentRequest.status = PAID; qrString = null
      Jornada: updateMany({ where: { id, status: "LISTO_PARA_PAGAR" }, data: { status: "PAGADO", paidAt } })
      Los demás PaymentRequest PENDING de la jornada → EXPIRED
 g. AuditLog PAYMENT_SETTLED
FIN DE LA TRANSACCIÓN

Después de responder, con after(): si source = PEY y el caso es válido → reconcile(payment.id)
```

### 8.3 Conciliación (`payments/reconcile.ts`)
Llama a `getTransaction(transactionId)` y compara contra el registro local:

| Comprobación en la respuesta de Pey | Resultado si falla |
|---|---|
| `status === "PAID"` | `ERROR_VERIFICACION` |
| `fromPeyAmount(amount)` igual al monto local | `MONTO_DISCREPANTE` |
| `paymentMethod === "CODI"` | `ERROR_VERIFICACION` |

- Si las tres pasan: `CONCILIADO` y `verifiedAt = ahora`. Además se guarda `feeCents = fee + applicationFee`. Así el KPI "$0.00 en comisiones" se respalda con datos de Pey y no con una suposición.
- Si Pey no responde: queda `PENDIENTE_VERIFICACION` y se puede reintentar desde `/contabilidad`.

**Eficiencia contable** = `CONCILIADO / (pagos reales, excluidos los simulados)`. Las excepciones (`PAGO_EXCEDENTE`, `MONTO_DISCREPANTE`, `SIN_COBRO`) restan.

### 8.4 Webhook (`app/api/webhooks/pey/route.ts`)
```
1. raw = await req.text()  (≤ 64 KB). NO usar req.json() antes de verificar la firma.
2. verifyStandardWebhook(raw, headers, env.PEY_WEBHOOK_SECRET)
     - usa el paquete oficial `standardwebhooks` (HMAC-SHA256 sobre "id.timestamp.body"; secreto whsec_ en base64; tolerancia 5 min)
     - sin secreto: en producción → 401 (fail-closed); en desarrollo → se acepta con un warning
3. JSON.parse + zod discriminado por `type`:
     codi.qr.payment_received → normalizar → processPaymentEvent
     codi.pn.payment_received → normalizar → processPaymentEvent
     bank.account.updated     → Worker por peyBankAccountId → bankAccountStatus = ACTIVE
     otro                     → WebhookEvent(outcome: IGNORED)
4. Redactar el payload (metadata.clabe → últimos 4; sin externalMetadata) antes de guardarlo.
5. 200 { ok: true } · 400 payload inválido · 401 firma · 500 error de BD (para que Pey reintente)
```

---

## 9. Tiempo real: polling en lugar de SSE

- `use-polling.ts` hace un `fetch` cada 1500 ms con `If-None-Match`. Se pausa con `visibilitychange` y aplica backoff a 5 s si hay errores.
- Los endpoints calculan `ETag = hash(max(updatedAt), count)` con una consulta indexada barata. Si no hay cambios, responden 304 sin body.
- Pantallas que hacen polling: KPIs del dashboard, tablero de jornadas, modal de liquidación (`/status`), barra del simulador y tabla de contabilidad.
- Se descartó SSE por ahora porque algunos proxies y plataformas *serverless* cortan o bufferizan las conexiones largas. Polling de 1.5 s cumple el requisito de "sin recargar" en cualquier hosting. Migrar a SSE después solo cambia el hook.

---

## 10. Modo demo y simulador

| Variable | Efecto |
|---|---|
| `PEY_MODE=live` (por defecto) | Registro real de CLABEs en Pey. |
| `PEY_MODE=demo` | `registerBankAccount` no llama a Pey y todos quedan en `PENDING_BANXICO` → cobros a la concentradora. **Los cobros CoDi siguen siendo reales.** |
| `NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR=true` | Muestra `<SimulatorBar/>`. |
| `ENABLE_DEMO_SIMULATOR=true` | Habilita `/api/simulator/*`. Sin esta variable, la barra no puede hacer nada (el servidor responde 404). |

Hay un caso extra para desarrollo sin API Key: si `PEY_API_KEY` no existe **y** el simulador está habilitado, la creación de cobros produce un `PaymentRequest` con `source = SIMULATOR` y un QR de muestra con la marca "SIMULADO". Así se puede probar la UI de punta a punta sin credenciales. Esos pagos no cuentan en KPIs reales ni en la póliza.

**Plantillas demo** (`demo/templates.ts`). Cada una crea de 4 a 6 trabajadores con CLABE ficticia válida (`isDemo`), jornadas en `EN_CURSO`, `EVIDENCIA_SUBIDA` (con analizador en `CUMPLE` y otra en `REVISAR`) y `LISTO_PARA_PAGAR`, y **una jornada "Prueba real CoDi" de $0.01** lista para liquidar.

| Plantilla | Trabajadores y tarifas de ejemplo |
|---|---|
| Banquetes/Eventos | Mesero $650/evento, capitán $900, garrotero $550, lavaloza $500, guardia de acceso turno 12 h $70/h |
| Obra/Mantenimiento | Albañil $750/día, ayudante $450/día, electricista destajo $35/m² de cableado |
| Logística | Cargador destajo $2.50/caja (meta 400), chofer de reparto turno $85/h, guardia nocturno 12 h |

---

## 11. Póliza contable CSV (`accounting/csv.ts`)

Es una póliza de **egresos** con partida doble: dos renglones por liquidación conciliada o pendiente de verificación. Excluye pagos simulados y excepciones (estas van en una sección aparte al final del archivo, marcadas como `EXCEPCION`).

```
Poliza,Fecha,Folio,Renglon,Cuenta,NombreCuenta,Concepto,Cargo,Abono,TransactionIdCoDi,ClaveRastreo,Trabajador,CLABE,Destino,EstatusConciliacion
E-20261215-001,2026-12-15 18:42:10,JS-000123,1,601.01.01,Mano de obra eventual,"JS-000123 Mesero",650.00,0.00,01M3QR8H0RH0XBCKYYD242YXNV,0192191042,Juan Pérez,••••5713,CLABE_TRABAJADOR,CONCILIADO
E-20261215-001,2026-12-15 18:42:10,JS-000123,2,102.01.01,Bancos,"JS-000123 Mesero",0.00,650.00,01M3QR8H0RH0XBCKYYD242YXNV,0192191042,Juan Pérez,••••5713,CLABE_TRABAJADOR,CONCILIADO
```

- Los números de cuenta salen de `ACCOUNT_EXPENSE`, `ACCOUNT_BANK` y `ACCOUNT_CLEARING`, con valores por defecto editables por el contador.
- Si el destino fue `CONCENTRADORA`, el cargo va a la **cuenta puente** `ACCOUNT_CLEARING` ("Jornales por dispersar") y no a gasto. El dinero no llegó al trabajador, así que contabilizarlo como gasto sería incorrecto.
- Seguridad del CSV:
  - BOM UTF-8 y comillas RFC 4180;
  - cualquier celda que empiece con `= + - @ \t \r` se prefija con `'`;
  - la CLABE va enmascarada;
  - nombre de archivo fijo, sin entrada del usuario.

---

## 12. Seguridad y prevención de filtraciones

### 12.1 Modelo de amenazas resumido
| Amenaza | Mitigación |
|---|---|
| API Key en el repo o en el bundle | `.gitignore`, `.env.example` sin valores, gitleaks en pre-commit y CI, `server-only` en `env.ts`, `pey.ts` y `crypto.ts`; `env.ts` aborta si algún `NEXT_PUBLIC_*` parece secreto. |
| API Key enviada a otro host | URL base constante en `pey.ts`; `redirect: "error"` en `fetch`. |
| Webhook falsificado que marca jornadas como pagadas | Firma Standard Webhooks obligatoria en producción (fail-closed), tolerancia de timestamp y verificación posterior con `GET /transaction/{id}`. |
| Reintentos o reproducción de webhooks | `webhook-id` único + `transactionId` único + transición condicional de estado. |
| Doble cobro por doble clic | Se reutiliza el cobro vigente; sin reintentos automáticos de POST. |
| Manipulación del monto desde el cliente | El monto se calcula y congela en el servidor; el endpoint de cobro no acepta `amount`. |
| Filtración de PII (CLABE, teléfono) | AES-256-GCM en reposo; DTOs solo con datos enmascarados; logger con redacción; payloads de webhook redactados; `concept` sin nombre del trabajador. |
| Fuerza bruta en el login | scrypt, rate limit de 5 intentos cada 15 min por IP, comparación en tiempo constante. |
| CSRF | Cookie `SameSite=Lax` + verificación de `Origin` en mutaciones. |
| XSS | React escapa por defecto; CSP con nonce; nada de `dangerouslySetInnerHTML`; el QR se renderiza como `<canvas>` o data URL. |
| Clickjacking | `X-Frame-Options: DENY` y `frame-ancestors 'none'`. |
| Fuga del token del recibo | `Referrer-Policy: no-referrer`, `noindex`, token de 128 bits comparado con `timingSafeEqual`. |
| Archivo malicioso en la evidencia | Límite de 3 MB, magic bytes, re-codificación con `sharp` (elimina EXIF/GPS y cualquier payload), nombre aleatorio, fuera de `public/`. |
| Inyección de fórmulas en CSV | Escape de celdas (§11). |
| Inyección SQL | Solo la API tipada de Prisma, sin `$queryRawUnsafe`. |
| Simulador encendido en producción | Requiere una variable de servidor + sesión; banner rojo visible; la guía de despliegue lo deja apagado. |
| Sobrecarga de la API de Pey (regla 8.3) | Rate limit por ruta; polling solo contra nuestra BD, nunca contra Pey. |

### 12.2 Variables de entorno (`.env.example`)
```bash
# --- Base de datos ---
DATABASE_URL="file:./data/jornada-segura.db"

# --- Pey (NUNCA usar NEXT_PUBLIC_ en estas variables) ---
PEY_API_KEY=""                    # portal.pey.mx → Desarrollador
PEY_WEBHOOK_SECRET=""             # whsec_... (portal → engrane de la API Key)
PEY_MODE="live"                   # live | demo
DEFAULT_PAYER_PHONE=""            # 10 dígitos: celular del pagador con CoDi activo

# --- Seguridad de la app ---
SESSION_SECRET=""                 # ≥ 32 bytes aleatorios (npm run gen:secrets)
DATA_ENCRYPTION_KEY=""            # 32 bytes en base64 (AES-256-GCM)
SUPERVISOR_PASSWORD_HASH=""       # npm run hash-password

# --- Reglas de negocio ---
MAX_JORNADA_AMOUNT_MXN="20000"
ACCOUNT_EXPENSE="601.01.01"
ACCOUNT_BANK="102.01.01"
ACCOUNT_CLEARING="107.05.01"

# --- Demo ---
ENABLE_DEMO_SIMULATOR="false"
NEXT_PUBLIC_ENABLE_DEMO_SIMULATOR="false"
```

`env.ts` valida todo con zod al arrancar. En producción, la falta de `SESSION_SECRET`, `DATA_ENCRYPTION_KEY`, `SUPERVISOR_PASSWORD_HASH` o `PEY_WEBHOOK_SECRET` detiene el arranque con un mensaje claro que nombra la variable pero no muestra su valor.

### 12.3 Logger con redacción
- Usa `pino` con `redact` para las rutas `*.authorization`, `*.clabe`, `*.phone*`, `*.password`, `*.secret`, `*.token` y `headers.*`.
- Además hay un serializador que reemplaza `\b\d{18}\b` por `[CLABE]` y `\b\d{10}\b` por `[TEL]` en cualquier string.
- Nunca se registran `req.body` ni respuestas de Pey completas.

---

## 13. UI (resumen)

- **Layout**: barra superior con navegación (Dashboard, Cuadrilla, Jornadas, Contabilidad) y la insignia "Producción Pey"; en el simulador, la insignia dice "Simulador activo" en rojo.
- **Dashboard**:
  - 4 tarjetas KPI;
  - bloque "Por qué Jornada Segura" con 3 columnas (Trabajador, Patrón, Contador);
  - CTA "Cargar Escenario Demo" con selector de plantilla;
  - feed de "Últimas liquidaciones".
- **Jornadas**: tablero kanban de 4 columnas por estado; tarjetas con trabajador, monto y semáforo de cumplimiento; botón contextual por estado.
- **Modal de liquidación**:
  - pestañas QR y Push;
  - destino visible con su leyenda: "✅ CLABE del trabajador ••5713" o "⚠️ Cuenta concentradora (CLABE en validación Banxico)";
  - QR grande con cuenta regresiva;
  - al recibir el pago, animación de check + `transactionId` + botón "Ver recibo".
- **Recibo**: tarjeta imprimible, botón "Compartir por WhatsApp" (`wa.me` con el número del trabajador descifrado solo en el servidor al generar el link) y "Guardar PDF" (`window.print`).

---

## 14. Pruebas

| Suite | Casos clave |
|---|---|
| `clabe.test.ts` | Dígito verificador válido e inválido; catálogo de bancos. |
| `pey.test.ts` | Body exacto de QR y push; `bankAccountId` solo con `ACTIVE`; montos de 1 centavo; mapeo de errores; sin reintentos. |
| `webhook-verify.test.ts` | Firma válida, inválida, timestamp vencido, sin secreto en producción. |
| `settle.test.ts` | Pago normal → `PAGADO`; mismo `webhook-id` dos veces; mismo `transactionId` con distinto `webhook-id`; segundo pago del QR → `PAGO_EXCEDENTE`; monto distinto; push empatado por `numRef`. |
| `compliance.test.ts` | Umbrales y cálculo de monto para los 3 tipos de pago. |
| `csv.test.ts` | Escape de fórmulas, BOM, partida doble cuadrada (Σcargo = Σabono). |
| `jornada-state.test.ts` | Transiciones válidas e inválidas → 409. |

Además hay una prueba manual de humo en producción: la jornada de $0.01 por QR y por push, con el webhook real (documentada en el README).

---

## 15. Despliegue

- Hace falta una URL HTTPS pública para el webhook (regla 10.1.2: demo pública) y un **disco persistente** para SQLite. Opciones: Railway con volumen, Fly.io con volumen, o un VPS con Docker y Caddy. Vercel no sirve con SQLite en disco.
- Para recibir webhooks reales en desarrollo local, se usa un túnel (`cloudflared tunnel` o `ngrok`) y esa URL se registra en `portal.pey.mx`. Una API Key admite un solo webhook.
- Al migrar en producción se ejecuta `prisma migrate deploy` y se hace un respaldo del `.db` antes de cada migración.

---

## 16. Preguntas abiertas (necesito tu confirmación)

1. **¿A quién llega el push?** La API `/codi/pn` envía la solicitud al **pagador** (`phoneNumber` = "teléfono del pagador", según el OpenAPI). En el brief, el teléfono del trabajador aparece "para notificaciones push", pero si lo usamos así, el trabajador recibiría una solicitud **para pagar**. Propongo que el push vaya al celular del supervisor o tesorería (`DEFAULT_PAYER_PHONE` o el que se capture en el modal) y que el teléfono del trabajador se use para compartirle el recibo por WhatsApp. ¿De acuerdo?
2. **Sentido del fallback.** Si la CLABE del trabajador está en `PENDING_BANXICO`, el dinero cae en la cuenta concentradora de la API Key, **no** en la del trabajador. Lo marco con claridad en el modal, el recibo y la póliza (cuenta puente). ¿Te parece bien o prefieres bloquear el pago a trabajadores no activos, salvo en jornadas de prueba de $0.01?
3. **Hosting de la demo pública**: ¿Railway, Fly.io o un VPS propio? Esto define el Dockerfile y la ruta del volumen.
4. **Acceso**: ¿basta una sola contraseña de supervisor (que se compartiría con el jurado en las instrucciones de prueba) o quieres además un rol de solo lectura para el contador?
5. **Evidencia fotográfica**: propongo eliminar EXIF (incluido GPS) por privacidad. ¿O quieres conservar la ubicación como prueba de asistencia? En ese caso se guardaría cifrada.
6. **Catálogo de cuentas** de la póliza: ¿usamos los valores por defecto (código agrupador del SAT aproximado) o tienes los números de cuenta de tu contador?
7. **Entorno local**: en esta máquina `node` no está en el PATH. Necesitaré Node.js 20 LTS o superior (o que me indiques si usas `nvm`/`fnm`) antes de generar el proyecto.
8. **Modo offline sin API Key** (§10): ¿lo incluimos o el equipo ya tiene la API Key lista y lo omitimos para reducir alcance?
