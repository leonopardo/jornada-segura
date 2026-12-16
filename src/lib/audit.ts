import "server-only";
import type { Tx } from "@/lib/db";
import { prisma } from "@/lib/db";
import { redact } from "@/lib/logger";

export type AuditActor = "supervisor" | "pey-webhook" | "simulator" | "system" | "worker-link";

export async function audit(
  tx: Tx | typeof prisma,
  action: string,
  entityType: string,
  entityId: string,
  actor: AuditActor,
  details?: Record<string, unknown>,
) {
  await tx.auditLog.create({
    data: {
      action,
      entityType,
      entityId,
      actor,
      details: details ? JSON.stringify(redact(details)) : null,
    },
  });
}
