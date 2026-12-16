import { route, noStore, notFound } from "@/lib/http";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// Endpoint mínimo para el polling del modal de liquidación (cada 1.5 s).
export const GET = route<Ctx>({}, async (req, { params }) => {
  const { id } = await params;
  const requestId = req.nextUrl.searchParams.get("request");
  const j = await prisma.jornada.findUnique({
    where: { id },
    select: { status: true, paidAt: true, receiptToken: true },
  });
  if (!j) throw notFound();
  const [payment, request] = await Promise.all([
    prisma.payment.findFirst({
      where: { jornadaId: id, reconciliationStatus: { in: ["PENDIENTE_VERIFICACION", "CONCILIADO", "SIMULADO", "ERROR_VERIFICACION"] } },
      select: { transactionId: true, source: true, reconciliationStatus: true, trackingKey: true },
      orderBy: { createdAt: "desc" },
    }),
    requestId
      ? prisma.paymentRequest.findFirst({ where: { id: requestId, jornadaId: id }, select: { status: true, expiresAt: true } })
      : null,
  ]);
  const exception = await prisma.payment.findFirst({
    where: { jornadaId: id, reconciliationStatus: "MONTO_DISCREPANTE" },
    select: { amountCents: true, expectedAmountCents: true },
    orderBy: { createdAt: "desc" },
  });
  return noStore({
    status: j.status,
    paidAt: j.paidAt?.toISOString() ?? null,
    transactionId: payment?.transactionId ?? null,
    trackingKey: payment?.trackingKey ?? null,
    paymentSource: payment?.source ?? null,
    reconciliationStatus: payment?.reconciliationStatus ?? null,
    receiptPath: j.status === "PAGADO" ? `/recibo/${id}?t=${j.receiptToken}` : null,
    request: request ? { status: request.status, expiresAt: request.expiresAt.toISOString() } : null,
    amountMismatch: exception,
  });
});
