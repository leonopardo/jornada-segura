import { route } from "@/lib/http";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { buildPolizaCsv } from "@/lib/accounting/csv";
import { listPayments, paymentFilter, toPolizaRow } from "@/lib/accounting/query";
import { EXCEPTION_STATUSES } from "@/lib/domain";
import { yyyymmddMX } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Póliza contable CSV: solo pagos reales de Pey. Simulados excluidos; excepciones al final.
export const GET = route({}, async (req) => {
  const base = paymentFilter(req.nextUrl.searchParams);
  delete base.reconciliationStatus;
  const [valid, exceptions] = await Promise.all([
    listPayments({ ...base, source: "PEY", reconciliationStatus: { in: ["CONCILIADO", "PENDIENTE_VERIFICACION", "ERROR_VERIFICACION"] } }),
    listPayments({ ...base, source: "PEY", reconciliationStatus: { in: EXCEPTION_STATUSES } }),
  ]);
  // Orden cronológico ascendente para la póliza
  valid.reverse();
  const day = yyyymmddMX();
  const csv = buildPolizaCsv(valid.map(toPolizaRow), exceptions.map(toPolizaRow), {
    expense: env.ACCOUNT_EXPENSE,
    bank: env.ACCOUNT_BANK,
    clearing: env.ACCOUNT_CLEARING,
  }, day);
  await audit(prisma, "POLIZA_EXPORTED", "Accounting", day, "supervisor", { rows: valid.length, exceptions: exceptions.length });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="poliza-jornada-segura-${day}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
