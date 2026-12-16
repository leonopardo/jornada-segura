"use client";

import { useState } from "react";
import { Alert, ComplianceBadge, Field, Modal } from "@/components/ui";
import { formatMXN, fromLocalInput, toLocalInput } from "@/components/format";
import { api, errorMessage } from "@/lib/client/api";
import type { ComplianceResult } from "@/lib/compliance";
import type { JornadaCardDTO } from "@/lib/dto";
import { FindingsList } from "./findings-list";

const MAX_BYTES = 3 * 1024 * 1024;

export function CheckoutDialog({ jornada, onClose }: { jornada: JornadaCardDTO; onClose: () => void }) {
  const [checkOutAt, setCheckOutAt] = useState(toLocalInput(new Date()));
  const [note, setNote] = useState("");
  const [units, setUnits] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ComplianceResult | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (file && file.size > MAX_BYTES) {
      setError("La foto supera 3 MB.");
      return;
    }
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("checkOutAt", fromLocalInput(checkOutAt));
    form.set("closingNote", note);
    if (jornada.payType === "DESTAJO") form.set("unitsDone", units);
    if (file) form.set("evidence", file);
    try {
      setResult(await api<ComplianceResult>(`/api/jornadas/${jornada.id}/checkout`, { form }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Cierre de jornada · ${jornada.folio}`}>
      {result ? (
        <div className="space-y-4">
          <Alert kind="success">Evidencia registrada. Resultado del analizador automático:</Alert>
          <div className="flex items-center justify-between">
            <ComplianceBadge level={result.level} score={result.score} />
            <span className="text-sm">
              Monto sugerido: <strong>{formatMXN(result.suggestedAmountCents)}</strong>
            </span>
          </div>
          <FindingsList findings={result.findings} />
          <button className="btn-primary w-full" onClick={onClose}>
            Listo
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-slate-600">
            <strong>{jornada.worker.fullName}</strong> · {jornada.description}
          </p>
          <Field label="Hora de salida">
            <input type="datetime-local" className="input" value={checkOutAt} onChange={(e) => setCheckOutAt(e.target.value)} required />
          </Field>
          {jornada.payType === "DESTAJO" && (
            <Field label={`Unidades realizadas (${jornada.unitLabel ?? "unidades"})`} hint={jornada.unitsTarget ? `Meta: ${jornada.unitsTarget}` : undefined}>
              <input className="input" value={units} onChange={(e) => setUnits(e.target.value)} inputMode="numeric" required />
            </Field>
          )}
          <Field label="Nota de cierre" hint="Mínimo 15 caracteres. Describe lo realizado y cualquier incidente.">
            <textarea className="input min-h-[90px]" value={note} onChange={(e) => setNote(e.target.value)} required minLength={15} maxLength={1000} />
          </Field>
          <Field label="Foto de evidencia (opcional, máx. 3 MB)" hint="Se eliminan los metadatos EXIF/GPS al guardarla.">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          {error && <Alert kind="error">{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "Analizando…" : "Registrar salida y analizar cumplimiento"}
          </button>
        </form>
      )}
    </Modal>
  );
}
