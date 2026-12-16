import "server-only";
import type { Jornada, Payment, PaymentRequest, Worker } from "@prisma/client";
import { maskClabe, maskPhone } from "@/lib/clabe";
import type { Finding } from "@/lib/compliance";

// DTOs: lo ÚNICO que sale hacia el navegador. Nunca incluyen PII completa ni campos cifrados.

export type WorkerDTO = ReturnType<typeof toWorkerDTO>;
export function toWorkerDTO(w: Worker) {
  return {
    id: w.id,
    fullName: w.fullName,
    role: w.role,
    phoneMasked: maskPhone(w.phoneLast4),
    clabeMasked: maskClabe(w.clabeLast4),
    clabeLast4: w.clabeLast4,
    bankName: w.bankName,
    bankAccountStatus: w.bankAccountStatus,
    bankAccountError: w.bankAccountError,
    isDemo: w.isDemo,
    createdAt: w.createdAt.toISOString(),
  };
}

export type PaymentRequestDTO = ReturnType<typeof toPaymentRequestDTO>;
export function toPaymentRequestDTO(r: PaymentRequest, includeQr = true) {
  return {
    id: r.id,
    method: r.method,
    status: r.status,
    amountCents: r.amountCents,
    concept: r.concept,
    numRef: r.numRef,
    destination: r.destination,
    payerPhoneMasked: r.payerPhoneLast4 ? maskPhone(r.payerPhoneLast4) : null,
    codiId: r.codiId,
    qrString: includeQr && r.status === "PENDING" ? r.qrString : null,
    expiresAt: r.expiresAt.toISOString(),
    errorCode: r.errorCode,
  };
}

function parseFindings(s: string | null): Finding[] {
  if (!s) return [];
  try {
    return JSON.parse(s) as Finding[];
  } catch {
    return [];
  }
}

export type JornadaCardDTO = ReturnType<typeof toJornadaCardDTO>;
export function toJornadaCardDTO(
  j: Jornada & { worker: Worker; payments?: Payment[]; paymentRequests?: PaymentRequest[] },
) {
  const validPayment = j.payments?.find((p) => p.jornadaId === j.id && ["CONCILIADO", "PENDIENTE_VERIFICACION", "SIMULADO", "ERROR_VERIFICACION"].includes(p.reconciliationStatus));
  const exceptions = j.payments?.filter((p) => ["PAGO_EXCEDENTE", "MONTO_DISCREPANTE"].includes(p.reconciliationStatus)).length ?? 0;
  const activeRequest = j.paymentRequests?.find((r) => r.status === "PENDING" && r.expiresAt > new Date());
  return {
    id: j.id,
    folio: j.folio,
    status: j.status,
    sector: j.sector,
    site: j.site,
    description: j.description,
    payType: j.payType,
    rateCents: j.rateCents,
    unitLabel: j.unitLabel,
    unitsTarget: j.unitsTarget,
    unitsDone: j.unitsDone,
    scheduledStart: j.scheduledStart.toISOString(),
    scheduledEnd: j.scheduledEnd.toISOString(),
    checkInAt: j.checkInAt.toISOString(),
    checkOutAt: j.checkOutAt?.toISOString() ?? null,
    closingNote: j.closingNote,
    hasEvidence: !!j.evidenceFile,
    complianceScore: j.complianceScore,
    complianceLevel: j.complianceLevel,
    complianceFindings: parseFindings(j.complianceFindings),
    suggestedAmountCents: j.suggestedAmountCents,
    approvedAmountCents: j.approvedAmountCents,
    adjustmentReason: j.adjustmentReason,
    approvalNote: j.approvalNote,
    paidAt: j.paidAt?.toISOString() ?? null,
    transactionId: validPayment?.transactionId ?? null,
    paymentSource: validPayment?.source ?? null,
    paymentExceptions: exceptions,
    activeRequest: activeRequest ? { id: activeRequest.id, method: activeRequest.method, expiresAt: activeRequest.expiresAt.toISOString() } : null,
    // El supervisor autenticado puede abrir y compartir el recibo de jornadas pagadas.
    receiptPath: j.status === "PAGADO" ? `/recibo/${j.id}?t=${j.receiptToken}` : null,
    isDemo: j.isDemo,
    updatedAt: j.updatedAt.toISOString(),
    worker: {
      id: j.worker.id,
      fullName: j.worker.fullName,
      role: j.worker.role,
      clabeMasked: maskClabe(j.worker.clabeLast4),
      bankName: j.worker.bankName,
      bankAccountStatus: j.worker.bankAccountStatus,
    },
  };
}
