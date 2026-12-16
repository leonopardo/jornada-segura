import "server-only";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { nextSequence, toNumRef } from "@/lib/sequence";
import { buildConcept, CODI_EXPIRATION_SEC, createCodiPush, createCodiQr, PeyError, resolveDestination } from "@/lib/pey";
import { ApiError, conflict, notFound, unprocessable } from "@/lib/http";
import { logger } from "@/lib/logger";
import type { PaymentMethod } from "@/lib/domain";

// Crea (o reutiliza) un mensaje de cobro CoDi para una jornada aprobada. design.md §8.1
// Intent-first: primero se registra el cobro localmente, después se llama a Pey.

const REUSE_MARGIN_MS = 30_000;

export async function createPaymentRequest(jornadaId: string, method: PaymentMethod, payerPhone?: string) {
  const jornada = await prisma.jornada.findUnique({ where: { id: jornadaId }, include: { worker: true } });
  if (!jornada) throw notFound();
  if (jornada.status !== "LISTO_PARA_PAGAR") throw conflict("La jornada debe estar aprobada (Listo para pagar).");
  const amountCents = jornada.approvedAmountCents ?? 0;
  if (amountCents <= 0) throw conflict("La jornada no tiene un monto aprobado.");

  const now = new Date();
  // 1) Reutilizar un cobro vigente del mismo método (evita cobros dobles por doble clic)
  const reusable = await prisma.paymentRequest.findFirst({
    where: { jornadaId, method, status: "PENDING", expiresAt: { gt: new Date(now.getTime() + REUSE_MARGIN_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (reusable) return { request: reusable, reused: true };

  // 2) Teléfono del PAGADOR para push
  let phone: string | undefined;
  if (method === "PUSH") {
    phone = payerPhone ?? env.DEFAULT_PAYER_PHONE;
    if (!phone) throw unprocessable("Captura el celular del pagador (10 dígitos) o configura DEFAULT_PAYER_PHONE.");
  }

  const { bankAccountId, destination } = resolveDestination(jornada.worker);
  const concept = buildConcept(jornada.folio, jornada.worker.role);

  // 3) Intent: expira vencidos y registra el cobro en CREATING
  const request = await prisma.$transaction(async (tx) => {
    await tx.paymentRequest.updateMany({
      where: { jornadaId, status: { in: ["PENDING", "CREATING"] }, expiresAt: { lte: now } },
      data: { status: "EXPIRED", qrString: null },
    });
    const numRef = toNumRef(await nextSequence(tx, "numRef"));
    return tx.paymentRequest.create({
      data: {
        jornadaId,
        method,
        numRef,
        amountCents,
        concept,
        destination,
        bankAccountIdSent: bankAccountId ?? null,
        payerPhoneLast4: phone ? phone.slice(-4) : null,
        status: "CREATING",
        expiresAt: new Date(now.getTime() + CODI_EXPIRATION_SEC * 1000),
      },
    });
  });

  // 4) Llamada a Pey (fuera de la transacción)
  try {
    if (method === "QR") {
      const qr = await createCodiQr({ amountCents, concept, numRef: request.numRef, bankAccountId });
      const updated = await prisma.paymentRequest.update({
        where: { id: request.id },
        data: { status: "PENDING", codiQrId: qr.codiQrId, qrString: qr.qrString },
      });
      await audit(prisma, "PAYMENT_REQUESTED", "Jornada", jornadaId, "supervisor", { method, destination, numRef: request.numRef, amountCents });
      return { request: updated, reused: false };
    }
    const pn = await createCodiPush({ amountCents, phoneNumber: phone!, concept, numRef: request.numRef, bankAccountId });
    const updated = await prisma.paymentRequest.update({
      where: { id: request.id },
      data: { status: "PENDING", peyTransactionId: pn.transactionId, codiId: pn.codiId ?? null },
    });
    await audit(prisma, "PAYMENT_REQUESTED", "Jornada", jornadaId, "supervisor", { method, destination, numRef: request.numRef, amountCents });
    return { request: updated, reused: false };
  } catch (e) {
    const kind = e instanceof PeyError ? e.kind : "INTERNAL";
    // Push con timeout/red: el push pudo salir. Queda PENDING sin transactionId;
    // el webhook se empatará por numRef + monto (design.md §8.1 paso 7).
    const ambiguous = method === "PUSH" && (kind === "TIMEOUT" || kind === "NETWORK");
    await prisma.paymentRequest.update({
      where: { id: request.id },
      data: { status: ambiguous ? "PENDING" : "FAILED", errorCode: kind, qrString: null },
    });
    logger.warn("payment_request.failed", { method, kind, ambiguous });
    if (e instanceof PeyError) throw e;
    if (e instanceof ApiError) throw e;
    throw unprocessable("No se pudo crear el cobro CoDi con esos datos.");
  }
}
