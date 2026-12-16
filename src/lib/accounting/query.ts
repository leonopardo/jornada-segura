import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseLocalDateMX } from "@/lib/time";
import { RECONCILIATION_STATUS, EXCEPTION_STATUSES } from "@/lib/domain";
import type { PolizaRow } from "@/lib/accounting/csv";

export function paymentFilter(params: URLSearchParams): Prisma.PaymentWhereInput {
  const where: Prisma.PaymentWhereInput = {};
  const from = params.get("from");
  const to = params.get("to");
  const status = params.get("status");
  const datePaid: Prisma.DateTimeFilter = {};
  const f = from ? parseLocalDateMX(from) : null;
  const t = to ? parseLocalDateMX(to) : null;
  if (f) datePaid.gte = f;
  if (t) datePaid.lt = new Date(t.getTime() + 24 * 3_600_000);
  if (f || t) where.datePaid = datePaid;
  if (status === "EXCEPCIONES") where.reconciliationStatus = { in: EXCEPTION_STATUSES };
  else if (status && (RECONCILIATION_STATUS as readonly string[]).includes(status)) where.reconciliationStatus = status;
  return where;
}

export async function listPayments(where: Prisma.PaymentWhereInput) {
  return prisma.payment.findMany({
    where,
    include: { jornada: { include: { worker: true } } },
    orderBy: { datePaid: "desc" },
    take: 1000,
  });
}

type PaymentWithJornada = Awaited<ReturnType<typeof listPayments>>[number];

export function toPolizaRow(p: PaymentWithJornada): PolizaRow {
  return {
    folio: p.jornada?.folio ?? "SIN-FOLIO",
    datePaid: p.datePaid,
    concept: p.concept,
    amountCents: p.amountCents,
    transactionId: p.transactionId,
    trackingKey: p.trackingKey,
    workerName: p.jornada?.worker.fullName ?? "",
    clabeLast4: p.jornada?.worker.clabeLast4 ?? "",
    destination: p.destination,
    reconciliationStatus: p.reconciliationStatus,
  };
}

export function toPaymentRowDTO(p: PaymentWithJornada) {
  return {
    id: p.id,
    folio: p.jornada?.folio ?? "—",
    jornadaId: p.jornadaId,
    worker: p.jornada?.worker.fullName ?? "Sin jornada",
    clabeLast4: p.jornada?.worker.clabeLast4 ?? null,
    bankName: p.jornada?.worker.bankName ?? null,
    concept: p.concept,
    amountCents: p.amountCents,
    expectedAmountCents: p.expectedAmountCents,
    transactionId: p.transactionId,
    trackingKey: p.trackingKey,
    datePaid: p.datePaid.toISOString(),
    destination: p.destination,
    source: p.source,
    eventType: p.eventType,
    reconciliationStatus: p.reconciliationStatus,
    feeCents: p.feeCents,
    verifiedAt: p.verifiedAt?.toISOString() ?? null,
  };
}
