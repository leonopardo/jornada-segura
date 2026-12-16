"use client";

import { useState } from "react";
import { Alert, ComplianceBadge, Field, Modal } from "@/components/ui";
import { formatDateTimeMX, formatMXN } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import { parseMXNToCents } from "@/lib/money";
import type { JornadaCardDTO } from "@/lib/dto";
import { FindingsList } from "./findings-list";

export function ApproveDialog({ jornada: j, onClose }: { jornada: JornadaCardDTO; onClose: () => void }) {
  const suggested = j.suggestedAmountCents ?? 0;
  const [amount, setAmount] = useState((suggested / 100).toFixed(2));
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = parseMXNToCents(amount);
  const adjusted = cents !== null && cents !== suggested;
  const needsNote = j.complianceLevel === "NO_CUMPLE";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/jornadas/${j.id}/approve`, {
        body: { amount, adjustmentReason: adjusted ? reason : null, approvalNote: note || null },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Validar jornada · ${j.folio}`} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold">{j.worker.fullName}</div>
            <div className="text-sm text-slate-500">
              {j.worker.role} · {j.description}
            </div>
          </div>
          <ComplianceBadge level={j.complianceLevel} score={j.complianceScore} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 text-sm">
            <div>
              <span className="label">Entrada / salida</span>
              {formatDateTimeMX(j.checkInAt)} → {j.checkOutAt ? formatDateTimeMX(j.checkOutAt) : "—"}
            </div>
            <div>
              <span className="label">Nota de cierre</span>
              <p className="rounded-lg bg-slate-50 p-2">{j.closingNote}</p>
            </div>
          </div>
          <div>
            <span className="label">Evidencia</span>
            {j.hasEvidence ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/evidence/${j.id}`} alt="Evidencia de la jornada" className="max-h-56 w-full rounded-xl border object-cover" />
            ) : (
              <div className="grid h-32 place-items-center rounded-xl border border-dashed text-sm text-slate-400">Sin foto</div>
            )}
          </div>
        </div>

        <div>
          <span className="label">Analizador automático de cumplimiento</span>
          <FindingsList findings={j.complianceFindings} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Monto a pagar (MXN)" hint={`Sugerido por el analizador: ${formatMXN(suggested)}`}>
            <input className="input text-lg font-bold" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required />
          </Field>
          {adjusted && (
            <Field label="Motivo del ajuste (obligatorio)">
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} maxLength={300} />
            </Field>
          )}
        </div>
        <Field label={needsNote ? "Justificación (obligatoria: el analizador marcó NO CUMPLE)" : "Nota de aprobación (opcional)"}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} required={needsNote} minLength={needsNote ? 10 : 0} maxLength={300} />
        </Field>

        {error && <Alert kind="error">{error}</Alert>}
        <button className="btn-primary w-full" disabled={busy || cents === null}>
          {busy ? "Aprobando…" : `Aprobar y dejar listo para pagar ${cents !== null ? formatMXN(cents) : ""}`}
        </button>
      </form>
    </Modal>
  );
}
