import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { processPaymentEvent, type NormalizedPayment } from "@/lib/payments/settle";
import { dispatchWebhook } from "@/lib/webhooks/handlers";
import { createWorker } from "@/lib/workers";
import { createJornada, checkoutJornada, approveJornada } from "@/lib/jornadas";
import { buildClabe } from "@/lib/clabe";
import { decrypt } from "@/lib/crypto";

let n = 0;
async function readyJornada(amountMXN = 650) {
  n++;
  const w = await createWorker(
    { fullName: `Trabajador ${n}`, role: "Mesero", phone: "5500000000", clabe: buildClabe(`012999${String(n).padStart(11, "0")}`) },
    { isDemo: true },
  );
  const start = new Date(Date.now() - 9 * 3_600_000);
  const j = await createJornada({
    workerId: w.id,
    sector: "EVENTOS",
    site: "Salón",
    description: "Boda",
    payType: "JORNADA",
    rate: Math.round(amountMXN * 100),
    unitLabel: null,
    unitsTarget: null,
    scheduledStart: start,
    scheduledEnd: new Date(start.getTime() + 8 * 3_600_000),
    checkInAt: start,
  });
  await checkoutJornada(j.id, { checkOutAt: new Date(start.getTime() + 8 * 3_600_000), closingNote: "Servicio completo sin novedades en el evento." });
  await approveJornada(j.id, {});
  const req = await prisma.paymentRequest.create({
    data: {
      jornadaId: j.id,
      method: "QR",
      numRef: String(1000 + n),
      amountCents: Math.round(amountMXN * 100),
      concept: `JS-${n} Mesero`,
      destination: "CONCENTRADORA",
      codiQrId: `qr${n}${Date.now()}`,
      status: "PENDING",
      expiresAt: new Date(Date.now() + 600_000),
    },
  });
  return { worker: w, jornada: j, req };
}

function evt(req: { codiQrId: string | null; amountCents: number; numRef: string }, tx: string, over: Partial<NormalizedPayment> = {}): NormalizedPayment {
  return {
    eventType: "codi.qr.payment_received",
    transactionId: tx,
    amountCents: req.amountCents,
    concept: "x",
    numRef: req.numRef,
    codiQrId: req.codiQrId ?? undefined,
    datePaid: new Date(),
    ...over,
  };
}

beforeEach(() => {
  n += 100;
});

describe("cifrado de PII", () => {
  it("guarda CLABE y teléfono cifrados y solo los últimos 4 en claro", async () => {
    const { worker } = await readyJornada();
    expect(worker.clabeEnc.startsWith("v1:")).toBe(true);
    expect(worker.clabeEnc).not.toContain(worker.clabeLast4 + worker.clabeLast4);
    expect(decrypt(worker.phoneEnc)).toBe("5500000000");
    expect(worker.phoneLast4).toBe("0000");
  });

  it("rechaza CLABE duplicada", async () => {
    const clabe = buildClabe("01299977777777777");
    await createWorker({ fullName: "Uno Uno", role: "Mesero", phone: "5511111111", clabe }, { isDemo: true });
    await expect(createWorker({ fullName: "Dos Dos", role: "Mesero", phone: "5522222222", clabe }, { isDemo: true })).rejects.toThrow();
  });
});

describe("processPaymentEvent", () => {
  it("liquida la jornada y marca el cobro como pagado", async () => {
    const { jornada, req } = await readyJornada();
    const r = await processPaymentEvent(evt(req, `TX-A-${n}`), "PEY", { webhookId: `wh-a-${n}`, rawPayload: {} });
    expect(r.outcome).toBe("SETTLED");
    const j = await prisma.jornada.findUniqueOrThrow({ where: { id: jornada.id } });
    expect(j.status).toBe("PAGADO");
    expect((await prisma.paymentRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe("PAID");
  });

  it("idempotencia: mismo webhook-id no tiene efectos", async () => {
    const { req } = await readyJornada();
    await processPaymentEvent(evt(req, `TX-B-${n}`), "PEY", { webhookId: `wh-b-${n}`, rawPayload: {} });
    const r2 = await processPaymentEvent(evt(req, `TX-B-${n}`), "PEY", { webhookId: `wh-b-${n}`, rawPayload: {} });
    expect(r2.outcome).toBe("DUPLICATE_DELIVERY");
    expect(await prisma.payment.count({ where: { transactionId: `TX-B-${n}` } })).toBe(1);
  });

  it("idempotencia: mismo transactionId con distinto webhook-id → DUPLICATE_TX", async () => {
    const { req } = await readyJornada();
    await processPaymentEvent(evt(req, `TX-C-${n}`), "PEY", { webhookId: `wh-c1-${n}`, rawPayload: {} });
    const r2 = await processPaymentEvent(evt(req, `TX-C-${n}`), "PEY", { webhookId: `wh-c2-${n}`, rawPayload: {} });
    expect(r2.outcome).toBe("DUPLICATE_TX");
    expect(await prisma.payment.count({ where: { transactionId: `TX-C-${n}` } })).toBe(1);
  });

  it("segundo pago al mismo QR (distinto transactionId) → PAGO_EXCEDENTE", async () => {
    const { req } = await readyJornada();
    await processPaymentEvent(evt(req, `TX-D1-${n}`), "PEY", { webhookId: `wh-d1-${n}`, rawPayload: {} });
    const r2 = await processPaymentEvent(evt(req, `TX-D2-${n}`), "PEY", { webhookId: `wh-d2-${n}`, rawPayload: {} });
    expect(r2).toMatchObject({ outcome: "EXCEPTION", status: "PAGO_EXCEDENTE" });
  });

  it("monto distinto → MONTO_DISCREPANTE y la jornada sigue sin pagar", async () => {
    const { jornada, req } = await readyJornada();
    const r = await processPaymentEvent(evt(req, `TX-E-${n}`, { amountCents: req.amountCents + 100 }), "PEY", { webhookId: `wh-e-${n}`, rawPayload: {} });
    expect(r).toMatchObject({ outcome: "EXCEPTION", status: "MONTO_DISCREPANTE" });
    expect((await prisma.jornada.findUniqueOrThrow({ where: { id: jornada.id } })).status).toBe("LISTO_PARA_PAGAR");
  });

  it("pago sin cobro conocido → SIN_COBRO", async () => {
    const r = await processPaymentEvent(evt({ codiQrId: "desconocido", amountCents: 1, numRef: "1" }, `TX-F-${n}`), "PEY", { webhookId: `wh-f-${n}`, rawPayload: {} });
    expect(r).toMatchObject({ outcome: "EXCEPTION", status: "SIN_COBRO" });
  });

  it("push con respuesta perdida se empata por numRef + monto", async () => {
    const { jornada, req } = await readyJornada();
    await prisma.paymentRequest.update({ where: { id: req.id }, data: { method: "PUSH", codiQrId: null } });
    const r = await processPaymentEvent(
      { eventType: "codi.pn.payment_received", transactionId: `TX-G-${n}`, amountCents: req.amountCents, concept: "x", numRef: req.numRef, datePaid: new Date() },
      "PEY",
      { webhookId: `wh-g-${n}`, rawPayload: {} },
    );
    expect(r.outcome).toBe("SETTLED");
    expect((await prisma.jornada.findUniqueOrThrow({ where: { id: jornada.id } })).status).toBe("PAGADO");
  });

  it("simulador marca SIMULADO", async () => {
    const { req } = await readyJornada();
    const r = await processPaymentEvent(evt(req, `SIM-${n}`), "SIMULATOR");
    expect(r).toMatchObject({ outcome: "SETTLED", status: "SIMULADO" });
  });
});

describe("dispatchWebhook (payload real de Pey)", () => {
  it("procesa codi.qr.payment_received y redacta la CLABE del pagador", async () => {
    const { req } = await readyJornada(0.01);
    const payload = {
      amount: 0.01,
      apiKeyId: "01M3QMMR6X9CBVDY1SF3G8QWNW",
      bankAccountId: "01JBAVWE4NS5TGXHWGMX3KH23Q",
      codiQrId: req.codiQrId,
      concept: "JS Prueba",
      datePaid: 1790724818,
      metadata: { clabe: "000000000000001234", trackingKey: "0192191042", externalMetadata: { email: "a@b.c" } },
      numRef: req.numRef,
      transactionId: `01REAL${n}`,
      type: "codi.qr.payment_received",
    };
    const r = await dispatchWebhook(payload, `wh-real-${n}`);
    expect(r.outcome).toBe("SETTLED");
    const p = await prisma.payment.findUniqueOrThrow({ where: { transactionId: `01REAL${n}` } });
    expect(p.amountCents).toBe(1);
    expect(p.payerClabeLast4).toBe("1234");
    expect(p.trackingKey).toBe("0192191042");
    const ev = await prisma.webhookEvent.findUniqueOrThrow({ where: { webhookId: `wh-real-${n}` } });
    expect(ev.payloadRedacted).not.toContain("000000000000001234");
    expect(ev.payloadRedacted).not.toContain("a@b.c");
  });

  it("tipo desconocido → IGNORED", async () => {
    expect((await dispatchWebhook({ type: "payment_link.status_updated" }, `wh-ign-${n}`)).outcome).toBe("IGNORED");
  });

  it("payload inválido → INVALID", async () => {
    expect((await dispatchWebhook({ type: "codi.qr.payment_received", amount: "x" }, `wh-inv-${n}`)).outcome).toBe("INVALID");
  });

  it("bank.account.updated activa la cuenta del trabajador", async () => {
    const { worker } = await readyJornada();
    await prisma.worker.update({ where: { id: worker.id }, data: { peyBankAccountId: `BA${n}`, bankAccountStatus: "PENDING_BANXICO" } });
    await dispatchWebhook({ type: "bank.account.updated", bankAccountId: `BA${n}`, codiStatus: "ACTIVE" }, `wh-bank-${n}`);
    expect((await prisma.worker.findUniqueOrThrow({ where: { id: worker.id } })).bankAccountStatus).toBe("ACTIVE");
  });
});
