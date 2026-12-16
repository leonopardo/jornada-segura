import "server-only";
import { prisma } from "@/lib/db";
import { startOfDayMX } from "@/lib/time";

// KPIs del dashboard (RF-2). Solo pagos reales (source = PEY) cuentan como dispersión.

const VALID_REAL = ["CONCILIADO", "PENDIENTE_VERIFICACION", "ERROR_VERIFICACION"];

export async function computeKpis() {
  const since = startOfDayMX();
  const [paidToday, paidCount, pendientes, enCurso, listos, realTotal, conciliados, simuladosHoy, feeAgg, recent] = await Promise.all([
    prisma.payment.aggregate({
      where: { source: "PEY", reconciliationStatus: { in: VALID_REAL }, datePaid: { gte: since } },
      _sum: { amountCents: true },
    }),
    prisma.jornada.count({ where: { status: "PAGADO", paidAt: { gte: since } } }),
    prisma.jornada.count({ where: { status: "EVIDENCIA_SUBIDA" } }),
    prisma.jornada.count({ where: { status: "EN_CURSO" } }),
    prisma.jornada.count({ where: { status: "LISTO_PARA_PAGAR" } }),
    prisma.payment.count({ where: { source: "PEY" } }),
    prisma.payment.count({ where: { source: "PEY", reconciliationStatus: "CONCILIADO" } }),
    prisma.payment.aggregate({
      where: { source: "SIMULATOR", reconciliationStatus: "SIMULADO", datePaid: { gte: since } },
      _sum: { amountCents: true },
    }),
    prisma.payment.aggregate({ where: { source: "PEY" }, _sum: { feeCents: true } }),
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { jornada: { include: { worker: true } } },
    }),
  ]);

  return {
    totalPaidTodayCents: paidToday._sum.amountCents ?? 0,
    simulatedTodayCents: simuladosHoy._sum.amountCents ?? 0,
    feesPaidCents: feeAgg._sum.feeCents ?? 0,
    jornadasPagadasHoy: paidCount,
    pendientesValidacion: pendientes,
    enCurso,
    listosParaPagar: listos,
    eficienciaContable: realTotal === 0 ? null : Math.round((conciliados / realTotal) * 1000) / 10,
    pagosReales: realTotal,
    pagosConciliados: conciliados,
    recent: recent.map((p) => ({
      id: p.id,
      folio: p.jornada?.folio ?? "—",
      jornadaId: p.jornadaId,
      worker: p.jornada?.worker.fullName ?? "Sin jornada",
      amountCents: p.amountCents,
      transactionId: p.transactionId,
      source: p.source,
      reconciliationStatus: p.reconciliationStatus,
      datePaid: p.datePaid.toISOString(),
    })),
  };
}

export type Kpis = Awaited<ReturnType<typeof computeKpis>>;
