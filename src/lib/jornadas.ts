import "server-only";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { audit, type AuditActor } from "@/lib/audit";
import { analyzeCompliance } from "@/lib/compliance";
import { randomToken } from "@/lib/crypto";
import { formatFolio, nextSequence } from "@/lib/sequence";
import { transition, type JornadaAction } from "@/lib/jornada-state";
import { conflict, notFound, unprocessable } from "@/lib/http";
import { parseMXNToCents } from "@/lib/money";
import type { PayType } from "@/lib/domain";
import type { JornadaCreateInput } from "@/lib/validation/schemas";
import type { Prisma } from "@prisma/client";

export const jornadaInclude = {
  worker: true,
  payments: { orderBy: { createdAt: "desc" } },
  paymentRequests: { orderBy: { createdAt: "desc" }, take: 5 },
} satisfies Prisma.JornadaInclude;

export async function createJornada(input: JornadaCreateInput, opts: { isDemo?: boolean; actor?: AuditActor } = {}) {
  const worker = await prisma.worker.findUnique({ where: { id: input.workerId }, select: { id: true } });
  if (!worker) throw unprocessable("El trabajador no existe.");
  if (input.payType === "DESTAJO" && !input.unitLabel) throw unprocessable("Indica la unidad del destajo.");

  return prisma.$transaction(async (tx) => {
    const folio = formatFolio(await nextSequence(tx, "folio"));
    const j = await tx.jornada.create({
      data: {
        folio,
        workerId: input.workerId,
        sector: input.sector,
        site: input.site,
        description: input.description,
        payType: input.payType,
        rateCents: input.rate,
        unitLabel: input.payType === "DESTAJO" ? input.unitLabel ?? null : null,
        unitsTarget: input.payType === "DESTAJO" ? input.unitsTarget ?? null : null,
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
        checkInAt: input.checkInAt ?? new Date(),
        status: "EN_CURSO",
        receiptToken: randomToken(16),
        isDemo: !!opts.isDemo,
      },
    });
    await audit(tx, "JORNADA_CREATED", "Jornada", j.id, opts.actor ?? "supervisor", { folio, payType: j.payType });
    return j;
  });
}

/** Aplica una transición de forma condicional (evita carreras). */
async function applyTransition(id: string, action: JornadaAction, data: Prisma.JornadaUpdateManyMutationInput) {
  const t = transition(action);
  const r = await prisma.jornada.updateMany({ where: { id, status: { in: t.from } }, data: { ...data, status: t.to } });
  if (r.count === 0) {
    const exists = await prisma.jornada.findUnique({ where: { id }, select: { status: true } });
    if (!exists) throw notFound();
    throw conflict(`La jornada no se puede ${actionVerb(action)} en su estado actual.`);
  }
}

function actionVerb(a: JornadaAction) {
  return { checkout: "cerrar", approve: "aprobar", reject: "regresar", settle: "liquidar", cancel: "cancelar" }[a];
}

export async function checkoutJornada(
  id: string,
  input: { checkOutAt: Date; closingNote: string; unitsDone?: number; evidence?: { fileName: string; mime: string } },
  actor: AuditActor = "supervisor",
) {
  const j = await prisma.jornada.findUnique({ where: { id } });
  if (!j) throw notFound();
  if (j.payType === "DESTAJO" && input.unitsDone === undefined) throw unprocessable("Captura las unidades realizadas.");
  if (input.checkOutAt.getTime() <= j.checkInAt.getTime()) throw unprocessable("La salida debe ser posterior a la entrada.");
  if (input.checkOutAt.getTime() > Date.now() + 5 * 60_000) throw unprocessable("La hora de salida no puede estar en el futuro.");

  const result = analyzeCompliance({
    payType: j.payType as PayType,
    rateCents: j.rateCents,
    scheduledStart: j.scheduledStart,
    scheduledEnd: j.scheduledEnd,
    checkInAt: j.checkInAt,
    checkOutAt: input.checkOutAt,
    unitsTarget: j.unitsTarget,
    unitsDone: input.unitsDone ?? null,
    unitLabel: j.unitLabel,
    closingNote: input.closingNote,
    hasPhoto: !!input.evidence,
  });

  await applyTransition(id, "checkout", {
    checkOutAt: input.checkOutAt,
    closingNote: input.closingNote,
    unitsDone: input.unitsDone ?? null,
    evidenceFile: input.evidence?.fileName ?? null,
    evidenceMime: input.evidence?.mime ?? null,
    complianceScore: result.score,
    complianceLevel: result.level,
    complianceFindings: JSON.stringify(result.findings),
    suggestedAmountCents: result.suggestedAmountCents,
  });
  await audit(prisma, "JORNADA_CHECKOUT", "Jornada", id, actor, { level: result.level, score: result.score });
  return result;
}

export async function approveJornada(
  id: string,
  input: { amount?: string | number | null; adjustmentReason?: string | null; approvalNote?: string | null },
) {
  const j = await prisma.jornada.findUnique({ where: { id } });
  if (!j) throw notFound();
  if (j.status !== "EVIDENCIA_SUBIDA") throw conflict("Solo se aprueban jornadas con evidencia subida.");
  const suggested = j.suggestedAmountCents ?? 0;

  let amount = suggested;
  if (input.amount !== undefined && input.amount !== null && String(input.amount).trim() !== "") {
    const parsed = parseMXNToCents(input.amount);
    if (parsed === null) throw unprocessable("Monto inválido.");
    amount = parsed;
  }
  if (amount <= 0) throw unprocessable("El monto debe ser mayor a $0.00.");
  if (amount > Math.round(env.MAX_JORNADA_AMOUNT_MXN * 100)) {
    throw unprocessable(`El monto excede el máximo permitido por jornada ($${env.MAX_JORNADA_AMOUNT_MXN.toLocaleString("es-MX")}).`);
  }
  const adjusted = amount !== suggested;
  const reason = input.adjustmentReason?.trim() || null;
  if (adjusted && (!reason || reason.length < 5)) throw unprocessable("Explica el motivo del ajuste de monto.");
  const note = input.approvalNote?.trim() || null;
  if (j.complianceLevel === "NO_CUMPLE" && (!note || note.length < 10)) {
    throw unprocessable("El analizador marcó NO CUMPLE: escribe una justificación para aprobar.");
  }

  await applyTransition(id, "approve", {
    approvedAmountCents: amount,
    adjustmentReason: adjusted ? reason : null,
    approvalNote: note,
    approvedAt: new Date(),
  });
  await audit(prisma, adjusted ? "JORNADA_APPROVED_ADJUSTED" : "JORNADA_APPROVED", "Jornada", id, "supervisor", {
    suggestedAmountCents: suggested,
    approvedAmountCents: amount,
    complianceLevel: j.complianceLevel,
  });
}

export async function rejectJornada(id: string, reason: string) {
  await applyTransition(id, "reject", {
    checkOutAt: null,
    complianceScore: null,
    complianceLevel: null,
    complianceFindings: null,
    suggestedAmountCents: null,
  });
  await audit(prisma, "JORNADA_REJECTED", "Jornada", id, "supervisor", { reason });
}

export async function cancelJornada(id: string, reason: string) {
  const active = await prisma.paymentRequest.count({
    where: { jornadaId: id, status: "PENDING", expiresAt: { gt: new Date() } },
  });
  if (active > 0) throw conflict("Hay un cobro CoDi vigente. Espera a que expire antes de cancelar.");
  await applyTransition(id, "cancel", {});
  await audit(prisma, "JORNADA_CANCELLED", "Jornada", id, "supervisor", { reason });
}

export async function getJornada(id: string) {
  const j = await prisma.jornada.findUnique({ where: { id }, include: jornadaInclude });
  if (!j) throw notFound();
  return j;
}

export async function listJornadas(status?: string) {
  return prisma.jornada.findMany({
    where: status ? { status } : { status: { not: "CANCELADA" } },
    include: jornadaInclude,
    orderBy: [{ updatedAt: "desc" }],
    take: 200,
  });
}

/** Versión barata para ETag del tablero (cualquier cambio en jornadas, cobros o pagos). */
export async function boardVersion(): Promise<string> {
  const [j, r, p] = await Promise.all([
    prisma.jornada.aggregate({ _max: { updatedAt: true }, _count: true }),
    prisma.paymentRequest.aggregate({ _max: { updatedAt: true }, _count: true }),
    prisma.payment.aggregate({ _max: { updatedAt: true }, _count: true }),
  ]);
  return [
    j._max.updatedAt?.getTime() ?? 0,
    j._count,
    r._max.updatedAt?.getTime() ?? 0,
    r._count,
    p._max.updatedAt?.getTime() ?? 0,
    p._count,
  ].join("-");
}
