import "server-only";
import { prisma, isUniqueViolation } from "@/lib/db";
import { decrypt, encrypt, lookupHash } from "@/lib/crypto";
import { bankFromClabe } from "@/lib/clabe";
import { getBankAccountStatus, registerBankAccount, PeyError } from "@/lib/pey";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/http";
import { logger } from "@/lib/logger";
import type { WorkerCreateInput } from "@/lib/validation/schemas";

export async function createWorker(input: WorkerCreateInput, opts: { isDemo?: boolean } = {}) {
  const isDemo = !!opts.isDemo;
  const clabeHash = lookupHash(input.clabe);
  const existing = await prisma.worker.findUnique({ where: { clabeHash }, select: { id: true } });
  if (existing) throw conflict("Esa CLABE ya está registrada en la cuadrilla.");

  const bank = bankFromClabe(input.clabe);
  let worker;
  try {
    worker = await prisma.worker.create({
      data: {
        fullName: input.fullName,
        role: input.role,
        phoneEnc: encrypt(input.phone),
        phoneLast4: input.phone.slice(-4),
        clabeEnc: encrypt(input.clabe),
        clabeLast4: input.clabe.slice(-4),
        clabeHash,
        bankCode: bank.code,
        bankName: bank.name,
        bankAccountStatus: "NOT_REGISTERED",
        isDemo,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Esa CLABE ya está registrada en la cuadrilla.");
    throw e;
  }

  // Registro en Pey fuera de cualquier transacción (llamada de red).
  const reg = await registerBankAccount({
    workerRef: worker.id.slice(-10),
    name: input.fullName,
    clabe: input.clabe,
    isDemo,
  });
  worker = await prisma.worker.update({
    where: { id: worker.id },
    data: {
      bankAccountStatus: reg.bankAccountStatus,
      peyBankAccountId: reg.peyBankAccountId ?? null,
      bankAccountError: reg.outcome === "FAILED" ? reg.errorMessage ?? null : null,
      bankAccountCheckedAt: new Date(),
    },
  });
  await audit(prisma, "WORKER_CREATED", "Worker", worker.id, isDemo ? "system" : "supervisor", {
    bankOutcome: reg.outcome,
    bankAccountStatus: reg.bankAccountStatus,
    errorKind: reg.errorKind,
  });
  return worker;
}

/** Consulta o reintenta el registro de la CLABE en Pey. */
export async function refreshBankAccount(workerId: string) {
  const w = await prisma.worker.findUnique({ where: { id: workerId } });
  if (!w) throw notFound();
  if (w.isDemo) return w; // los trabajadores demo nunca se registran en Pey

  if (!w.peyBankAccountId) {
    const reg = await registerBankAccount({
      workerRef: w.id.slice(-10),
      name: w.fullName,
      clabe: decrypt(w.clabeEnc),
      isDemo: false,
    });
    const updated = await prisma.worker.update({
      where: { id: w.id },
      data: {
        bankAccountStatus: reg.bankAccountStatus,
        peyBankAccountId: reg.peyBankAccountId ?? null,
        bankAccountError: reg.outcome === "FAILED" ? reg.errorMessage ?? null : null,
        bankAccountCheckedAt: new Date(),
      },
    });
    await audit(prisma, "BANK_ACCOUNT_REGISTER_RETRY", "Worker", w.id, "supervisor", { outcome: reg.outcome });
    return updated;
  }

  try {
    const st = await getBankAccountStatus(w.peyBankAccountId);
    return prisma.worker.update({
      where: { id: w.id },
      data: {
        bankAccountStatus: st.bankAccountStatus,
        bankAccountError: st.bankAccountStatus === "ERROR" ? st.errorMessage ?? "Registro rechazado" : null,
        bankAccountCheckedAt: new Date(),
      },
    });
  } catch (e) {
    if (e instanceof PeyError) logger.warn("bank.refresh.failed", { kind: e.kind });
    throw e;
  }
}
