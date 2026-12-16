import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { BankAccountStatus, Destination } from "@/lib/domain";

// ÚNICO módulo que habla con la API de Pey (design.md §6).
// - URL base constante: la API Key no puede redirigirse a otro host por configuración.
// - Sin reintentos automáticos en POST (un POST repetido = cobro duplicado).
// - Nunca se registran headers ni cuerpos; solo método, ruta, status y duración.

// ───────────────────────── 1. Configuración ─────────────────────────
export const PEY_BASE_URL = "https://api.pey.mx";
const TIMEOUT_MS = 10_000;
export const CODI_EXPIRATION_SEC = 600; // Pey exige ≥ 360
export const CONCEPT_MAX = 40;
export const MAX_PEY_AMOUNT_CENTS = 1_000_000 * 100;

// ───────────────────────── 2. Errores tipados ─────────────────────────
export type PeyErrorKind =
  | "NOT_CONFIGURED"
  | "BAD_REQUEST"
  | "RATE_LIMITED"
  | "UNAVAILABLE"
  | "SERVER"
  | "NOT_FOUND"
  | "TIMEOUT"
  | "NETWORK"
  | "INVALID_RESPONSE";

const USER_MESSAGES: Record<PeyErrorKind, string> = {
  NOT_CONFIGURED: "La integración con Pey no está configurada (falta PEY_API_KEY en el servidor).",
  BAD_REQUEST: "Pey rechazó la solicitud. Verifica el monto, el teléfono o la cuenta y vuelve a intentar.",
  RATE_LIMITED: "Se alcanzó el límite de solicitudes de Pey. Espera un momento y vuelve a intentar.",
  UNAVAILABLE: "El servicio CoDi de Pey está en mantenimiento. Intenta de nuevo en unos minutos.",
  SERVER: "Pey tuvo un error interno. Intenta de nuevo en unos minutos.",
  NOT_FOUND: "Pey no encontró el recurso solicitado.",
  TIMEOUT: "Pey tardó demasiado en responder. Revisa antes de reintentar: el cobro pudo haberse creado.",
  NETWORK: "No fue posible conectar con Pey. Revisa la conexión e intenta de nuevo.",
  INVALID_RESPONSE: "Pey devolvió una respuesta inesperada.",
};

export class PeyError extends Error {
  constructor(
    public readonly kind: PeyErrorKind,
    public readonly httpStatus?: number,
  ) {
    super(`PeyError:${kind}`);
    this.name = "PeyError";
  }
  get userMessage(): string {
    return USER_MESSAGES[this.kind];
  }
}

// ───────────────────────── 3. Esquemas de respuesta ─────────────────────────
const PeyCodiStatus = z.enum(["PENDING", "PROCESSING", "ACTIVE", "ERROR"]);
const BankAccountCreated = z.object({ id: z.string().min(1), codiStatus: PeyCodiStatus });
const BankAccount = z.object({
  id: z.string().min(1),
  codiStatus: PeyCodiStatus,
  errorMessage: z.string().optional(),
});
const CodiQrCreated = z.object({ id: z.string().min(1), qrString: z.string().min(1) });
const CodiPushCreated = z.object({ transactionId: z.string().min(1), codiId: z.string().optional() });
const Transaction = z.object({
  id: z.string(),
  status: z.enum(["PENDING", "PAID"]),
  amount: z.number(),
  amountBreakdown: z
    .object({ base: z.number().optional(), tip: z.number().optional(), fee: z.number().optional() })
    .optional(),
  applicationFee: z.number().optional().nullable(),
  paymentMethod: z.string().optional(),
  payableType: z.string().optional(),
  payableId: z.string().optional(),
  datePaid: z.number().optional(),
});
export type PeyTransaction = z.infer<typeof Transaction>;

// ───────────────────────── 4. Transporte HTTP ─────────────────────────
type FetchLike = (input: string, init: RequestInit) => Promise<Response>;
let fetchImpl: FetchLike = (input, init) => fetch(input, init);

/** Solo para pruebas. */
export function __setPeyFetch(f: FetchLike | null) {
  fetchImpl = f ?? ((input, init) => fetch(input, init));
}

function kindFromStatus(status: number): PeyErrorKind {
  if (status === 400 || status === 422) return "BAD_REQUEST";
  if (status === 401 || status === 403) return "NOT_CONFIGURED";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status === 503) return "UNAVAILABLE";
  return "SERVER";
}

async function peyRequest<T>(method: "GET" | "POST", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  const apiKey = env.PEY_API_KEY;
  if (!apiKey) throw new PeyError("NOT_CONFIGURED");
  const logPath = path.replace(/\/[0-9A-Za-z]{10,}$/, "/:id");
  const started = Date.now();
  let res: Response;
  try {
    res = await fetchImpl(`${PEY_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const err = e as Error;
    const kind: PeyErrorKind = err.name === "TimeoutError" || err.name === "AbortError" ? "TIMEOUT" : "NETWORK";
    logger.warn("pey.request.failed", { method, path: logPath, kind, ms: Date.now() - started });
    throw new PeyError(kind);
  }

  const ms = Date.now() - started;
  if (!res.ok) {
    let peyMessage: string | undefined;
    try {
      const j = (await res.json()) as { message?: unknown; error?: unknown };
      const m = j?.message ?? j?.error;
      if (typeof m === "string") peyMessage = m.slice(0, 200);
    } catch {
      /* cuerpo no JSON */
    }
    logger.warn("pey.request.error", { method, path: logPath, status: res.status, ms, peyMessage });
    throw new PeyError(kindFromStatus(res.status), res.status);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PeyError("INVALID_RESPONSE", res.status);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    logger.error("pey.response.invalid", { method, path: logPath, status: res.status });
    throw new PeyError("INVALID_RESPONSE", res.status);
  }
  logger.info("pey.request.ok", { method, path: logPath, status: res.status, ms });
  return parsed.data;
}

// ───────────────────────── 5. Utilidades puras ─────────────────────────
/** 1 → 0.01 · 123456 → 1234.56 */
export function toPeyAmount(cents: number): number {
  if (!Number.isInteger(cents) || cents < 0) throw new Error("Monto inválido");
  return Number((cents / 100).toFixed(2));
}

/** 0.01 → 1 · 1234.56 → 123456 */
export function fromPeyAmount(mxn: number): number {
  return Math.round(mxn * 100);
}

/** Concepto visible para el pagador: ASCII, ≤ 40 caracteres y SIN nombre del trabajador. */
export function buildConcept(folio: string, role: string): string {
  const clean = `${folio} ${role}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 #.\-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, CONCEPT_MAX).trim();
}

export function assertNumRef(numRef: string) {
  if (!/^[0-9]{1,7}$/.test(numRef)) throw new Error("numRef inválido (1 a 7 dígitos)");
}

export function resolveDestination(w: { bankAccountStatus: string; peyBankAccountId: string | null }): {
  bankAccountId?: string;
  destination: Destination;
} {
  if (w.bankAccountStatus === "ACTIVE" && w.peyBankAccountId) {
    return { bankAccountId: w.peyBankAccountId, destination: "WORKER_ACCOUNT" };
  }
  // Fallback: sin bankAccountId → cuenta CoDi vinculada a la API Key (concentradora).
  return { destination: "CONCENTRADORA" };
}

export function mapCodiStatus(s: z.infer<typeof PeyCodiStatus>): BankAccountStatus {
  if (s === "ACTIVE") return "ACTIVE";
  if (s === "ERROR") return "ERROR";
  return "PENDING_BANXICO";
}

function validateCharge(amountCents: number, concept: string, numRef: string) {
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > MAX_PEY_AMOUNT_CENTS) {
    throw new Error("Monto fuera de rango para CoDi");
  }
  if (concept.length === 0 || concept.length > CONCEPT_MAX) throw new Error("Concepto inválido");
  assertNumRef(numRef);
}

// ───────────────────────── 6. Servicios ─────────────────────────
export interface RegisterBankAccountResult {
  bankAccountStatus: BankAccountStatus;
  peyBankAccountId?: string;
  errorMessage?: string;
  outcome: "REGISTERED" | "SKIPPED_DEMO" | "FAILED";
  errorKind?: PeyErrorKind;
}

export async function registerBankAccount(input: {
  workerRef: string;
  name: string;
  clabe: string;
  isDemo: boolean;
}): Promise<RegisterBankAccountResult> {
  if (input.isDemo || env.PEY_MODE === "demo") {
    return { bankAccountStatus: "PENDING_BANXICO", outcome: "SKIPPED_DEMO" };
  }
  try {
    const res = await peyRequest("POST", "/bank-account", BankAccountCreated, {
      alias: `js-w-${input.workerRef}`.slice(0, 255),
      name: input.name.slice(0, 255),
      clabe: input.clabe,
      entity: "PERSON",
    });
    return { bankAccountStatus: mapCodiStatus(res.codiStatus), peyBankAccountId: res.id, outcome: "REGISTERED" };
  } catch (e) {
    if (e instanceof PeyError) {
      return { bankAccountStatus: "NOT_REGISTERED", outcome: "FAILED", errorKind: e.kind, errorMessage: e.userMessage };
    }
    throw e;
  }
}

export async function getBankAccountStatus(
  peyBankAccountId: string,
): Promise<{ bankAccountStatus: BankAccountStatus; errorMessage?: string }> {
  const res = await peyRequest("GET", `/bank-account/${encodeURIComponent(peyBankAccountId)}`, BankAccount);
  return {
    bankAccountStatus: mapCodiStatus(res.codiStatus),
    errorMessage: res.errorMessage?.slice(0, 300),
  };
}

export async function createCodiQr(input: {
  amountCents: number;
  concept: string;
  numRef: string;
  bankAccountId?: string;
}): Promise<{ codiQrId: string; qrString: string }> {
  validateCharge(input.amountCents, input.concept, input.numRef);
  const res = await peyRequest("POST", "/codi/qr", CodiQrCreated, {
    amount: toPeyAmount(input.amountCents),
    concept: input.concept,
    expiration: CODI_EXPIRATION_SEC,
    numRef: input.numRef,
    ...(input.bankAccountId ? { bankAccountId: input.bankAccountId } : {}),
  });
  return { codiQrId: res.id, qrString: res.qrString };
}

export async function createCodiPush(input: {
  amountCents: number;
  phoneNumber: string;
  concept: string;
  numRef: string;
  bankAccountId?: string;
}): Promise<{ transactionId: string; codiId?: string }> {
  validateCharge(input.amountCents, input.concept, input.numRef);
  if (!/^[0-9]{10}$/.test(input.phoneNumber)) throw new Error("Teléfono del pagador inválido");
  const res = await peyRequest("POST", "/codi/pn", CodiPushCreated, {
    amount: toPeyAmount(input.amountCents),
    phoneNumber: input.phoneNumber,
    concept: input.concept,
    expiration: CODI_EXPIRATION_SEC,
    numRef: input.numRef,
    ...(input.bankAccountId ? { bankAccountId: input.bankAccountId } : {}),
  });
  return { transactionId: res.transactionId, codiId: res.codiId };
}

export async function getTransaction(transactionId: string): Promise<PeyTransaction> {
  return peyRequest("GET", `/transaction/${encodeURIComponent(transactionId)}`, Transaction);
}
