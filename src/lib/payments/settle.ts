import "server-only";
import { prisma, type Tx } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { PaymentSource, ReconciliationStatus } from "@/lib/domain";
import { redact } from "@/lib/logger";

// Procesamiento de un pago confirmado. Compartido por el webhook real y el simulador.
// design.md §8.2 — idempotencia estricta por webhook-id y por transactionId.

export interface NormalizedPayment {
  eventType: "codi.qr.payment_received" | "codi.pn.payment_received";
  transactionId: string;
  amountCents: number;
  concept: string;
  numRef: string;
  codiQrId?: string;
  bankAccountId?: string;
  trackingKey?: string;
  payerClabeLast4?: string;
  datePaid: Date;
}

export type SettleOutcome =
  | { outcome: "DUPLICATE_DELIVERY" }
  | { outcome: "DUPLICATE_TX"; paymentId: string }
  | { outcome: "SETTLED"; paymentId: string; jornadaId: string; status: ReconciliationStatus }
  | { outcome: "EXCEPTION"; paymentId: string; status: ReconciliationStatus };

const MATCHABLE_STATUSES = ["PENDING", "CREATING", "EXPIRED", "FAILED"];

async function findRequest(tx: Tx, evt: NormalizedPayment) {
  if (evt.eventType === "codi.qr.payment_received") {
    if (!evt.codiQrId) return null;
    return tx.paymentRequest.findUnique({ where: { codiQrId: evt.codiQrId }, include: { jornada: true } });
  }
  const byTx = await tx.paymentRequest.findUnique({ where: { peyTransactionId: evt.transactionId }, include: { jornada: true } });
  if (byTx) return byTx;
  // Respaldo: push cuya respuesta se perdió (timeout) → numRef + monto
  return tx.paymentRequest.findFirst({
    where: { method: "PUSH", numRef: evt.numRef, amountCents: evt.amountCents, status: { in: MATCHABLE_STATUSES } },
    orderBy: { createdAt: "desc" },
    include: { jornada: true },
  });
}

export async function processPaymentEvent(
  evt: NormalizedPayment,
  source: PaymentSource,
  webhook?: { webhookId: string; rawPayload: unknown },
): Promise<SettleOutcome> {
  const actor = source === "PEY" ? "pey-webhook" : "simulator";

  return prisma.$transaction(async (tx) => {
    // a) Idempotencia de transporte
    if (webhook) {
      const seen = await tx.webhookEvent.findUnique({ where: { webhookId: webhook.webhookId }, select: { id: true } });
      if (seen) return { outcome: "DUPLICATE_DELIVERY" } as const;
    }
    const recordWebhook = async (outcome: string) => {
      if (!webhook) return;
      await tx.webhookEvent.create({
        data: {
          webhookId: webhook.webhookId,
          eventType: evt.eventType,
          outcome,
          payloadRedacted: JSON.stringify(redactPayload(webhook.rawPayload)).slice(0, 8000),
        },
      });
    };

    // b) Idempotencia de negocio
    const existing = await tx.payment.findUnique({ where: { transactionId: evt.transactionId }, select: { id: true } });
    if (existing) {
      await recordWebhook("DUPLICATE_TX");
      return { outcome: "DUPLICATE_TX", paymentId: existing.id } as const;
    }

    // c) Empatar con el cobro
    const req = await findRequest(tx, evt);

    // d) Clasificar
    let status: ReconciliationStatus;
    let valid = false;
    if (!req) status = "SIN_COBRO";
    else if (req.status === "PAID" || req.jornada.status !== "LISTO_PARA_PAGAR") status = "PAGO_EXCEDENTE";
    else if (evt.amountCents !== req.amountCents) status = "MONTO_DISCREPANTE";
    else {
      valid = true;
      status = source === "SIMULATOR" ? "SIMULADO" : "PENDIENTE_VERIFICACION";
    }

    // e) Registrar la liquidación (transactionId @unique protege ante carreras)
    const payment = await tx.payment.create({
      data: {
        transactionId: evt.transactionId,
        eventType: evt.eventType,
        source,
        jornadaId: req?.jornadaId ?? null,
        paymentRequestId: req?.id ?? null,
        amountCents: evt.amountCents,
        expectedAmountCents: req?.amountCents ?? null,
        concept: evt.concept.slice(0, 200),
        numRef: evt.numRef.slice(0, 7),
        codiQrId: evt.codiQrId ?? null,
        bankAccountId: evt.bankAccountId ?? null,
        destination: req?.destination ?? null,
        trackingKey: evt.trackingKey?.slice(0, 40) ?? null,
        payerClabeLast4: evt.payerClabeLast4 ?? null,
        datePaid: evt.datePaid,
        reconciliationStatus: status,
      },
    });

    if (!valid || !req) {
      await recordWebhook(status === "SIN_COBRO" ? "UNMATCHED" : "EXCEPTION");
      await audit(tx, "PAYMENT_EXCEPTION", "Payment", payment.id, actor, { status, jornadaId: req?.jornadaId });
      return { outcome: "EXCEPTION", paymentId: payment.id, status } as const;
    }

    // f) Liquidar: cobro PAID y jornada PAGADO (transición condicional)
    await tx.paymentRequest.update({ where: { id: req.id }, data: { status: "PAID", qrString: null } });
    const moved = await tx.jornada.updateMany({
      where: { id: req.jornadaId, status: "LISTO_PARA_PAGAR" },
      data: { status: "PAGADO", paidAt: evt.datePaid },
    });
    if (moved.count === 0) {
      // Carrera improbable (SQLite serializa): se reclasifica como excedente.
      await tx.payment.update({ where: { id: payment.id }, data: { reconciliationStatus: "PAGO_EXCEDENTE" } });
      await recordWebhook("EXCEPTION");
      return { outcome: "EXCEPTION", paymentId: payment.id, status: "PAGO_EXCEDENTE" } as const;
    }
    await tx.paymentRequest.updateMany({
      where: { jornadaId: req.jornadaId, status: { in: ["PENDING", "CREATING"] }, id: { not: req.id } },
      data: { status: "EXPIRED", qrString: null },
    });
    await recordWebhook("PROCESSED");
    await audit(tx, "PAYMENT_SETTLED", "Jornada", req.jornadaId, actor, {
      transactionId: evt.transactionId,
      amountCents: evt.amountCents,
      destination: req.destination,
    });
    return { outcome: "SETTLED", paymentId: payment.id, jornadaId: req.jornadaId, status } as const;
  });
}

/** Elimina datos de terceros del payload antes de guardarlo (CLABE del pagador, metadatos externos). */
export function redactPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const copy = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  const meta = copy.metadata as Record<string, unknown> | undefined;
  if (meta && typeof meta === "object") {
    if (typeof meta.clabe === "string") meta.clabe = `••${meta.clabe.slice(-4)}`;
    delete meta.externalMetadata;
  }
  if (typeof copy.clabe === "string") copy.clabe = `••${copy.clabe.slice(-4)}`;
  return redact(copy);
}
