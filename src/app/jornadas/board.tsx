"use client";

import { useState } from "react";
import { usePolling } from "@/components/hooks/use-polling";
import { Alert, BankStatusBadge, ComplianceBadge, StatusBadge } from "@/components/ui";
import { formatMXN, formatTimeMX } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import { PAY_TYPE_LABEL, SECTOR_LABEL, type PayType, type Sector } from "@/lib/domain";
import type { JornadaCardDTO } from "@/lib/dto";
import { NewJornadaDialog } from "./new-jornada-dialog";
import { CheckoutDialog } from "./checkout-dialog";
import { ApproveDialog } from "./approve-dialog";
import { LiquidarModal } from "@/components/liquidar-modal";
import { EvidenceLinkDialog } from "./evidence-link-dialog";

const COLUMNS = [
  { status: "EN_CURSO", title: "En curso", hint: "Registra la salida y la evidencia" },
  { status: "EVIDENCIA_SUBIDA", title: "Evidencia subida", hint: "Revisa el analizador y aprueba" },
  { status: "LISTO_PARA_PAGAR", title: "Listo para pagar", hint: "Liquida con CoDi" },
  { status: "PAGADO", title: "Pagado", hint: "Recibo digital disponible" },
] as const;

type Dialog = { kind: "new" } | { kind: "checkout" | "approve" | "pay" | "link"; jornada: JornadaCardDTO } | null;

export function Board({ initial, defaultPayerLast4 }: { initial: JornadaCardDTO[]; defaultPayerLast4: string | null }) {
  const { data, refresh } = usePolling<JornadaCardDTO[]>("/api/jornadas", { initial });
  const jornadas = data ?? initial;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setDialog(null);
    refresh();
  };

  async function simpleAction(j: JornadaCardDTO, action: "reject" | "cancel") {
    const reason = window.prompt(action === "reject" ? "Motivo para regresar la jornada a 'En curso':" : "Motivo de la cancelación:");
    if (!reason) return;
    try {
      await api(`/api/jornadas/${j.id}/${action}`, { body: { reason } });
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  // Mantener el objeto del diálogo sincronizado con el polling (p. ej. el modal de pago ve el cambio a PAGADO)
  const live = dialog && dialog.kind !== "new" ? jornadas.find((j) => j.id === dialog.jornada.id) ?? dialog.jornada : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Validación y liquidación de jornadas</h1>
          <p className="text-sm text-slate-500">En curso → Evidencia subida → Listo para pagar → Pagado · se actualiza solo</p>
        </div>
        <button className="btn-primary" onClick={() => setDialog({ kind: "new" })}>
          + Nueva jornada
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = jornadas.filter((j) => j.status === col.status);
          return (
            <section key={col.status} className="rounded-2xl bg-slate-100/70 p-3">
              <header className="mb-3 flex items-baseline justify-between px-1">
                <h2 className="text-sm font-bold text-slate-700">
                  {col.title} <span className="text-slate-400">({items.length})</span>
                </h2>
                <span className="text-[11px] text-slate-500">{col.hint}</span>
              </header>
              <div className="space-y-3">
                {items.length === 0 && <p className="px-1 py-4 text-center text-xs text-slate-400">Sin jornadas</p>}
                {items.map((j) => (
                  <Card
                    key={j.id}
                    j={j}
                    onCheckout={() => setDialog({ kind: "checkout", jornada: j })}
                    onLink={() => setDialog({ kind: "link", jornada: j })}
                    onApprove={() => setDialog({ kind: "approve", jornada: j })}
                    onPay={() => setDialog({ kind: "pay", jornada: j })}
                    onReject={() => simpleAction(j, "reject")}
                    onCancel={() => simpleAction(j, "cancel")}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {dialog?.kind === "new" && <NewJornadaDialog onClose={close} />}
      {dialog?.kind === "checkout" && live && <CheckoutDialog jornada={live} onClose={close} />}
      {dialog?.kind === "approve" && live && <ApproveDialog jornada={live} onClose={close} />}
      {dialog?.kind === "pay" && live && <LiquidarModal jornada={live} defaultPayerLast4={defaultPayerLast4} onClose={close} />}
      {dialog?.kind === "link" && <EvidenceLinkDialog jornada={dialog.jornada} onClose={close} />}
    </div>
  );
}

function amountLine(j: JornadaCardDTO): string {
  if (j.approvedAmountCents) return formatMXN(j.approvedAmountCents);
  if (j.suggestedAmountCents !== null) return `${formatMXN(j.suggestedAmountCents)} sugerido`;
  if (j.payType === "JORNADA") return formatMXN(j.rateCents);
  if (j.payType === "TURNO") return `${formatMXN(j.rateCents)} / hora`;
  return `${formatMXN(j.rateCents)} / ${j.unitLabel ?? "unidad"}`;
}

function Card({
  j,
  onCheckout,
  onLink,
  onApprove,
  onPay,
  onReject,
  onCancel,
}: {
  j: JornadaCardDTO;
  onCheckout: () => void;
  onLink: () => void;
  onApprove: () => void;
  onPay: () => void;
  onReject: () => void;
  onCancel: () => void;
}) {
  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="mono text-slate-400">{j.folio}</div>
          <div className="font-bold leading-tight">{j.worker.fullName}</div>
          <div className="text-xs text-slate-500">
            {j.worker.role} · {SECTOR_LABEL[j.sector as Sector] ?? j.sector}
          </div>
        </div>
        <StatusBadge status={j.status} />
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-slate-600">
        {j.description} · {j.site}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>{PAY_TYPE_LABEL[j.payType as PayType]}</span>
        <span>
          {formatTimeMX(j.checkInAt)} – {j.checkOutAt ? formatTimeMX(j.checkOutAt) : "…"}
        </span>
        {j.payType === "DESTAJO" && (
          <span>
            {j.unitsDone ?? "?"}/{j.unitsTarget ?? "?"} {j.unitLabel}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-lg font-extrabold">{amountLine(j)}</span>
        <ComplianceBadge level={j.complianceLevel} score={j.complianceScore} />
      </div>

      {j.status === "LISTO_PARA_PAGAR" && (
        <div className="mt-2">
          <BankStatusBadge status={j.worker.bankAccountStatus} />
        </div>
      )}
      {j.paymentExceptions > 0 && (
        <div className="mt-2">
          <Alert kind="error">⚠ {j.paymentExceptions} pago(s) con excepción. Revisa Contabilidad.</Alert>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {j.status === "EN_CURSO" && (
          <>
            <button className="btn-dark btn-sm flex-1" onClick={onCheckout}>
              Registrar salida y evidencia
            </button>
            <button className="btn-danger btn-sm" onClick={onCancel}>
              Cancelar
            </button>
            <button className="w-full rounded-lg py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50" onClick={onLink}>
              📲 Enviar enlace al trabajador
            </button>
          </>
        )}
        {j.status === "EVIDENCIA_SUBIDA" && (
          <>
            <button className="btn-dark btn-sm flex-1" onClick={onApprove}>
              Revisar y aprobar
            </button>
            <button className="btn-secondary btn-sm" onClick={onReject}>
              Regresar
            </button>
          </>
        )}
        {j.status === "LISTO_PARA_PAGAR" && (
          <>
            <button className="btn-primary w-full" onClick={onPay}>
              {j.activeRequest ? "⏳ Ver cobro CoDi en curso" : "💸 Liquidar Jornada con CoDi"}
            </button>
            {!j.activeRequest && (
              <button className="btn-danger btn-sm" onClick={onCancel}>
                Cancelar
              </button>
            )}
          </>
        )}
        {j.status === "PAGADO" && (
          <div className="w-full space-y-2">
            {j.transactionId && (
              <div className="rounded-lg bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-900">
                {j.paymentSource === "SIMULATOR" ? "🧪 Simulado · " : "✓ CoDi · "}
                <span className="mono break-all">{j.transactionId}</span>
              </div>
            )}
            {j.receiptPath && (
              <a href={j.receiptPath} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm w-full">
                Ver recibo digital
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
