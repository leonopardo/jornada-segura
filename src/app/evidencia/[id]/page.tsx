import type { Metadata } from "next";
import { prisma, ensurePragmas } from "@/lib/db";
import { verifyLinkToken } from "@/lib/signed-token";
import { formatMXN } from "@/lib/money";
import { formatDateTimeMX, formatTimeMX } from "@/lib/time";
import { PAY_TYPE_LABEL, type PayType } from "@/lib/domain";
import { EvidenceForm } from "./evidence-form";

export const metadata: Metadata = {
  title: "Registrar salida · Jornada Segura",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

// Página pública (sin sesión) para que el trabajador cierre su jornada desde el celular.
// El token se valida en el servidor ANTES de consultar la base de datos.
export default async function EvidencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;
  const token = typeof t === "string" ? t : null;

  if (!verifyLinkToken("evidence", id, token)) {
    return (
      <Notice icon="🔒" title="Enlace no válido o vencido">
        Pide a tu supervisor que te envíe un enlace nuevo para registrar tu salida.
      </Notice>
    );
  }

  await ensurePragmas();
  const j = await prisma.jornada.findUnique({ where: { id }, include: { worker: { select: { fullName: true, role: true } } } });
  if (!j) {
    return (
      <Notice icon="🔒" title="Enlace no válido o vencido">
        Pide a tu supervisor que te envíe un enlace nuevo para registrar tu salida.
      </Notice>
    );
  }

  const firstName = j.worker.fullName.split(" ")[0] ?? "";
  if (j.status === "CANCELADA") {
    return (
      <Notice icon="⛔" title="Jornada cancelada">
        Esta jornada fue cancelada por tu supervisor. Si crees que es un error, comunícate con él.
      </Notice>
    );
  }
  if (j.status !== "EN_CURSO") {
    return (
      <Notice icon="✅" title={`${firstName}, tu salida ya está registrada`}>
        {j.checkOutAt ? `Salida registrada el ${formatDateTimeMX(j.checkOutAt)}. ` : ""}
        Tu supervisor revisa la evidencia y te paga vía CoDi directo a tu cuenta, sin comisiones.
      </Notice>
    );
  }

  const rate =
    j.payType === "JORNADA"
      ? `${formatMXN(j.rateCents)} por jornada`
      : j.payType === "TURNO"
        ? `${formatMXN(j.rateCents)} por hora`
        : `${formatMXN(j.rateCents)} por ${j.unitLabel ?? "unidad"}`;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <header className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-600 text-sm font-extrabold text-white">JS</span>
        <div>
          <div className="text-sm font-extrabold leading-tight">Jornada Segura</div>
          <div className="text-xs text-slate-500">Registro de salida del trabajador</div>
        </div>
      </header>

      <section className="card p-4">
        <div className="mono text-slate-400">{j.folio}</div>
        <h1 className="text-xl font-extrabold leading-tight">Hola, {firstName}</h1>
        <p className="text-sm text-slate-600">
          {j.worker.role} · {j.description}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="label">Lugar</dt>
            <dd className="font-medium">{j.site}</dd>
          </div>
          <div>
            <dt className="label">Pago</dt>
            <dd className="font-medium">{rate}</dd>
          </div>
          <div>
            <dt className="label">Entrada</dt>
            <dd className="font-medium">{formatTimeMX(j.checkInAt)}</dd>
          </div>
          <div>
            <dt className="label">Salida programada</dt>
            <dd className="font-medium">{formatTimeMX(j.scheduledEnd)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">{PAY_TYPE_LABEL[j.payType as PayType]} · Tu pago llega íntegro a tu CLABE vía CoDi, 0% comisión.</p>
      </section>

      <EvidenceForm
        jornadaId={j.id}
        token={token!}
        firstName={firstName}
        isDestajo={j.payType === "DESTAJO"}
        unitLabel={j.unitLabel}
        unitsTarget={j.unitsTarget}
      />
    </div>
  );
}

function Notice({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <div className="text-5xl">{icon}</div>
      <h1 className="mt-4 text-xl font-extrabold">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{children}</p>
    </div>
  );
}
