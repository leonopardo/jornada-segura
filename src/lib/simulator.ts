import "server-only";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { randomToken } from "@/lib/crypto";
import { ApiError, notFound } from "@/lib/http";
import { processPaymentEvent } from "@/lib/payments/settle";

// Simulador de webhook para pruebas locales (RF-12). Usa EXACTAMENTE la misma lógica
// que el webhook real, pero los pagos quedan con source = SIMULATOR y no cuentan en KPIs ni póliza.

export function assertSimulatorEnabled() {
  // La variable NEXT_PUBLIC_* solo controla la UI; el servidor exige su propia bandera.
  if (!env.ENABLE_DEMO_SIMULATOR) throw new ApiError(404, "NOT_FOUND", "No encontrado.");
}

export async function listPendingForSimulator() {
  const rows = await prisma.paymentRequest.findMany({
    where: { status: "PENDING", expiresAt: { gt: new Date() } },
    include: { jornada: { include: { worker: true } } },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return rows.map((r) => ({
    id: r.id,
    method: r.method,
    folio: r.jornada.folio,
    worker: r.jornada.worker.fullName,
    amountCents: r.amountCents,
    expiresAt: r.expiresAt.toISOString(),
  }));
}

export async function simulatePayment(paymentRequestId: string, amountOverrideCents?: number) {
  const r = await prisma.paymentRequest.findUnique({ where: { id: paymentRequestId } });
  if (!r) throw notFound();
  const transactionId = `SIM-${randomToken(12)}`;
  return processPaymentEvent(
    {
      eventType: r.method === "QR" ? "codi.qr.payment_received" : "codi.pn.payment_received",
      transactionId,
      amountCents: amountOverrideCents ?? r.amountCents,
      concept: r.concept,
      numRef: r.numRef,
      codiQrId: r.codiQrId ?? undefined,
      bankAccountId: r.bankAccountIdSent ?? undefined,
      trackingKey: `SIM${Date.now().toString().slice(-7)}`,
      payerClabeLast4: "0000",
      datePaid: new Date(),
    },
    "SIMULATOR",
  );
}
