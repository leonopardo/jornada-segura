import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma, ensurePragmas } from "@/lib/db";
import { safeEqual } from "@/lib/crypto";
import { formatMXN } from "@/lib/money";
import { formatDateTimeMX } from "@/lib/time";
import { maskClabe } from "@/lib/clabe";
import { PAY_TYPE_LABEL, type PayType } from "@/lib/domain";
import { PrintButton } from "./print-button";

export const metadata: Metadata = {
  title: "Recibo digital · Jornada Segura",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

// Recibo del trabajador (RF-10). Acceso sin sesión SOLO con token de 128 bits.
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ jornadaId: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { jornadaId } = await params;
  const { t } = await searchParams;
  if (!t || t.length > 64 || jornadaId.length > 40) notFound();
  await ensurePragmas();

  const j = await prisma.jornada.findUnique({
    where: { id: jornadaId },
    include: {
      worker: true,
      payments: {
        where: { reconciliationStatus: { in: ["CONCILIADO", "PENDIENTE_VERIFICACION", "ERROR_VERIFICACION", "SIMULADO"] } },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });
  // Misma respuesta para "no existe" y "token incorrecto": no revela qué jornadas existen.
  if (!j || !safeEqual(j.receiptToken, t) || j.status !== "PAGADO") notFound();
  const p = j.payments[0];
  if (!p) notFound();

  const simulated = p.source === "SIMULATOR";
  const toWorker = p.destination === "WORKER_ACCOUNT";
  const hours = j.checkOutAt ? Math.round(((j.checkOutAt.getTime() - j.checkInAt.getTime()) / 3_600_000) * 10) / 10 : null;
  const detail =
    j.payType === "DESTAJO"
      ? `${j.unitsDone ?? 0} ${j.unitLabel ?? "unidades"} × ${formatMXN(j.rateCents)}`
      : j.payType === "TURNO"
        ? `${hours ?? "—"} h × ${formatMXN(j.rateCents)}`
        : `Jornada completa${hours ? ` (${hours} h)` : ""}`;

  return (
    <div className="mx-auto max-w-md py-4">
      <div className="card relative overflow-hidden">
        {simulated && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
            <span className="-rotate-12 rounded-xl border-4 border-rose-500/70 px-4 py-2 text-2xl font-black text-rose-600/70">SIMULADO — SIN VALIDEZ</span>
          </div>
        )}
        <div className="bg-emerald-600 px-6 py-5 text-white">
          <div className="text-xs font-semibold uppercase tracking-widest opacity-90">Recibo digital de pago</div>
          <div className="mt-1 text-3xl font-extrabold">{formatMXN(p.amountCents)}</div>
          <div className="text-sm opacity-90">Comisión: $0.00 · pagado vía CoDi®</div>
        </div>
        <dl className="divide-y divide-slate-100 px-6 text-sm">
          <Row k="Folio" v={<span className="mono">{j.folio}</span>} />
          <Row k="Fecha y hora" v={formatDateTimeMX(p.datePaid)} />
          <Row k="Trabajador" v={`${j.worker.fullName}`} />
          <Row k="Puesto" v={j.worker.role} />
          <Row k="Concepto" v={`${j.description} · ${j.site}`} />
          <Row k="Tipo de pago" v={`${PAY_TYPE_LABEL[j.payType as PayType]} · ${detail}`} />
          <Row
            k="Destino"
            v={
              toWorker
                ? `CLABE ${maskClabe(j.worker.clabeLast4).slice(-6)} (${j.worker.bankName})`
                : "Cuenta concentradora de la empresa (CLABE del trabajador en validación Banxico)"
            }
          />
          <Row k="TransactionId CoDi" v={<span className="mono break-all">{p.transactionId}</span>} />
          {p.trackingKey && <Row k="Clave de rastreo" v={<span className="mono">{p.trackingKey}</span>} />}
          {p.codiQrId && <Row k="Id QR CoDi" v={<span className="mono break-all">{p.codiQrId}</span>} />}
        </dl>
        <div className="border-t border-slate-100 bg-slate-50 px-6 py-4 text-xs text-slate-500">
          Comprobante de liquidación de jornada emitido por Jornada Segura. No sustituye un CFDI de nómina.
        </div>
      </div>
      <div className="no-print mt-4 flex justify-center">
        <PrintButton />
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 py-2.5">
      <dt className="text-slate-500">{k}</dt>
      <dd className="font-medium text-slate-900">{v}</dd>
    </div>
  );
}
