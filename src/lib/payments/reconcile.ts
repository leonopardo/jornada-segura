import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { fromPeyAmount, getTransaction, PeyError } from "@/lib/pey";
import { logger } from "@/lib/logger";
import type { ReconciliationStatus } from "@/lib/domain";

// Verificación contra la fuente: GET /transaction/{id}. design.md §8.3
// Solo se verifican pagos reales válidos (no excepciones ni simulados).

const VERIFIABLE: ReconciliationStatus[] = ["PENDIENTE_VERIFICACION", "ERROR_VERIFICACION"];

export async function reconcilePayment(paymentId: string): Promise<ReconciliationStatus | null> {
  const p = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!p || p.source !== "PEY" || !VERIFIABLE.includes(p.reconciliationStatus as ReconciliationStatus)) {
    return (p?.reconciliationStatus as ReconciliationStatus) ?? null;
  }

  let status: ReconciliationStatus;
  let feeCents: number | null = null;
  try {
    const tx = await getTransaction(p.transactionId);
    const base = tx.amountBreakdown?.base ?? tx.amount;
    feeCents = fromPeyAmount((tx.amountBreakdown?.fee ?? 0) + (tx.applicationFee ?? 0));
    if (tx.status !== "PAID" || (tx.paymentMethod && tx.paymentMethod !== "CODI")) status = "ERROR_VERIFICACION";
    else if (fromPeyAmount(base) !== p.amountCents) status = "MONTO_DISCREPANTE";
    else status = "CONCILIADO";
  } catch (e) {
    if (e instanceof PeyError) {
      logger.warn("reconcile.failed", { kind: e.kind });
      // NOT_FOUND = Pey no reconoce la transacción → señal de alerta
      status = e.kind === "NOT_FOUND" ? "ERROR_VERIFICACION" : (p.reconciliationStatus as ReconciliationStatus);
    } else throw e;
  }

  const r = await prisma.payment.updateMany({
    where: { id: p.id, reconciliationStatus: { in: VERIFIABLE } },
    data: { reconciliationStatus: status, feeCents, verifiedAt: status === "CONCILIADO" ? new Date() : null },
  });
  if (r.count > 0 && status !== p.reconciliationStatus) {
    await audit(prisma, "PAYMENT_RECONCILED", "Payment", p.id, "system", { status, feeCents });
  }
  return status;
}
