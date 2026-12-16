import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { fromPeyAmount, mapCodiStatus } from "@/lib/pey";
import { processPaymentEvent, redactPayload, type NormalizedPayment, type SettleOutcome } from "@/lib/payments/settle";

// Despacho de eventos de Pey por `type`. Los esquemas validan solo lo que usamos;
// campos adicionales se toleran (Pey puede agregar campos sin romper compatibilidad).

const metadataSchema = z
  .object({
    clabe: z.string().optional(),
    trackingKey: z.string().optional(),
  })
  .passthrough()
  .optional()
  .nullable();

const paymentBase = {
  amount: z.number().nonnegative().max(10_000_000),
  apiKeyId: z.string().optional(),
  bankAccountId: z.string().optional().nullable(),
  concept: z.string().optional().default(""),
  datePaid: z.number().positive(),
  metadata: metadataSchema,
  numRef: z.union([z.string(), z.number()]).transform(String),
  transactionId: z.string().min(1).max(64),
};

const qrSchema = z.object({ type: z.literal("codi.qr.payment_received"), codiQrId: z.string().min(1).max(64), ...paymentBase });
const pnSchema = z.object({ type: z.literal("codi.pn.payment_received"), ...paymentBase });
const bankSchema = z.object({
  type: z.literal("bank.account.updated"),
  bankAccountId: z.string().min(1),
  codiStatus: z.enum(["PENDING", "PROCESSING", "ACTIVE", "ERROR"]),
});

export const webhookSchema = z.discriminatedUnion("type", [qrSchema, pnSchema, bankSchema]);

function toDate(epoch: number): Date {
  // Pey envía segundos; si llegan milisegundos se aceptan igual.
  return new Date(epoch > 1e12 ? epoch : epoch * 1000);
}

export function normalizePayment(evt: z.infer<typeof qrSchema> | z.infer<typeof pnSchema>): NormalizedPayment {
  const clabe = evt.metadata?.clabe;
  return {
    eventType: evt.type,
    transactionId: evt.transactionId,
    amountCents: fromPeyAmount(evt.amount),
    concept: evt.concept ?? "",
    numRef: evt.numRef,
    codiQrId: evt.type === "codi.qr.payment_received" ? evt.codiQrId : undefined,
    bankAccountId: evt.bankAccountId ?? undefined,
    trackingKey: evt.metadata?.trackingKey,
    payerClabeLast4: clabe && /^[0-9]{4,}$/.test(clabe) ? clabe.slice(-4) : undefined,
    datePaid: toDate(evt.datePaid),
  };
}

export type DispatchResult = SettleOutcome | { outcome: "IGNORED" } | { outcome: "BANK_UPDATED" } | { outcome: "INVALID" };

export async function dispatchWebhook(payload: unknown, webhookId: string): Promise<DispatchResult> {
  const type = (payload as { type?: unknown })?.type;
  const knownTypes = ["codi.qr.payment_received", "codi.pn.payment_received", "bank.account.updated"];
  if (typeof type !== "string" || !knownTypes.includes(type)) {
    await recordIgnored(webhookId, typeof type === "string" ? type.slice(0, 60) : "unknown", payload);
    return { outcome: "IGNORED" };
  }

  const parsed = webhookSchema.safeParse(payload);
  if (!parsed.success) return { outcome: "INVALID" };
  const evt = parsed.data;

  if (evt.type === "bank.account.updated") {
    return prisma.$transaction(async (tx) => {
      const seen = await tx.webhookEvent.findUnique({ where: { webhookId }, select: { id: true } });
      if (seen) return { outcome: "DUPLICATE_DELIVERY" } as const;
      const w = await tx.worker.findUnique({ where: { peyBankAccountId: evt.bankAccountId }, select: { id: true } });
      if (w) {
        await tx.worker.update({
          where: { id: w.id },
          data: { bankAccountStatus: mapCodiStatus(evt.codiStatus), bankAccountError: null, bankAccountCheckedAt: new Date() },
        });
        await audit(tx, "BANK_ACCOUNT_UPDATED", "Worker", w.id, "pey-webhook", { codiStatus: evt.codiStatus });
      }
      await tx.webhookEvent.create({
        data: { webhookId, eventType: evt.type, outcome: w ? "PROCESSED" : "UNMATCHED", payloadRedacted: JSON.stringify(redactPayload(payload)) },
      });
      return { outcome: "BANK_UPDATED" } as const;
    });
  }

  return processPaymentEvent(normalizePayment(evt), "PEY", { webhookId, rawPayload: payload });
}

async function recordIgnored(webhookId: string, eventType: string, payload: unknown) {
  const seen = await prisma.webhookEvent.findUnique({ where: { webhookId }, select: { id: true } });
  if (seen) return;
  await prisma.webhookEvent.create({
    data: { webhookId, eventType, outcome: "IGNORED", payloadRedacted: JSON.stringify(redactPayload(payload)).slice(0, 4000) },
  });
}
