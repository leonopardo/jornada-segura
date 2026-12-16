"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui";
import { formatTimeMX } from "@/components/format";
import { prepareEvidenceImage } from "@/lib/client/image";

const MAX_BYTES = 3 * 1024 * 1024;
const MIN_NOTE = 15;

export function EvidenceForm({
  jornadaId,
  token,
  firstName,
  isDestajo,
  unitLabel,
  unitsTarget,
}: {
  jornadaId: string;
  token: string;
  firstName: string;
  isDestajo: boolean;
  unitLabel: string | null;
  unitsTarget: number | null;
}) {
  const [note, setNote] = useState("");
  const [units, setUnits] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ checkOutAt: string; hasPhoto: boolean } | null>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  const noteLen = note.trim().length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (noteLen < MIN_NOTE) {
      setError(`Escribe al menos ${MIN_NOTE} caracteres en la nota.`);
      return;
    }
    if (isDestajo && units.trim() === "") {
      setError(`Escribe cuántas ${unitLabel ?? "unidades"} realizaste.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("closingNote", note);
      if (isDestajo) form.set("unitsDone", units.trim());
      if (file) form.set("evidence", await prepareEvidenceImage(file, MAX_BYTES), "evidencia.jpg");
      const res = await fetch(`/api/public/jornadas/${encodeURIComponent(jornadaId)}/evidencia?t=${encodeURIComponent(token)}`, {
        method: "POST",
        body: form,
        credentials: "omit", // no se envía ninguna cookie: la autorización es solo el token
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as { checkOutAt?: string; hasPhoto?: boolean; error?: { message?: string } } | null;
      if (!res.ok) throw new Error(data?.error?.message ?? "No se pudo enviar. Revisa tu conexión e intenta de nuevo.");
      setDone({ checkOutAt: data?.checkOutAt ?? new Date().toISOString(), hasPhoto: !!data?.hasPhoto });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="card space-y-3 p-6 text-center">
        <div className="mx-auto grid h-20 w-20 animate-pop place-items-center rounded-full bg-emerald-100 text-4xl">✓</div>
        <h2 className="text-xl font-extrabold">¡Listo, {firstName}!</h2>
        <p className="text-sm text-slate-600">
          Registramos tu salida a las <strong>{formatTimeMX(done.checkOutAt)}</strong>
          {done.hasPhoto ? " con tu foto de evidencia" : ""}.
        </p>
        <p className="text-sm text-slate-600">
          Tu supervisor revisará la evidencia y te pagará vía <strong>CoDi</strong> directo a tu cuenta, sin comisiones.
        </p>
        <p className="text-xs text-slate-400">Ya puedes cerrar esta página.</p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-4">
      <h2 className="text-lg font-bold">Registrar mi salida</h2>

      {isDestajo && (
        <label className="block">
          <span className="label">¿Cuántas {unitLabel ?? "unidades"} realizaste?</span>
          <input
            className="input text-lg"
            value={units}
            onChange={(e) => setUnits(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            placeholder={unitsTarget ? `Meta: ${unitsTarget}` : "0"}
            required
          />
        </label>
      )}

      <label className="block">
        <span className="label">Nota de cierre</span>
        <textarea
          className="input min-h-[120px] text-base"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Qué hiciste hoy y si hubo algún incidente."
          maxLength={1000}
          required
        />
        <span className={`mt-1 block text-xs ${noteLen >= MIN_NOTE ? "text-emerald-700" : "text-slate-500"}`}>
          {noteLen >= MIN_NOTE ? "✓ " : ""}
          {noteLen}/{MIN_NOTE} caracteres mínimo
        </span>
      </label>

      <div>
        <span className="label">Foto de evidencia</span>
        {preview ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Vista previa de la evidencia" className="max-h-72 w-full rounded-xl border object-cover" />
            <button type="button" className="btn-secondary btn-sm w-full" onClick={() => { setFile(null); setPreview(null); }}>
              Quitar foto
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="btn-dark cursor-pointer py-3">
              📷 Tomar foto
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pick} />
            </label>
            <label className="btn-secondary cursor-pointer py-3">
              🖼️ Galería
              <input type="file" accept="image/*" className="sr-only" onChange={pick} />
            </label>
          </div>
        )}
        <p className="mt-1 text-xs text-slate-500">🔒 La ubicación y los datos ocultos de la foto se eliminan al guardarla.</p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      <button className="btn-primary w-full py-3.5 text-base" disabled={busy}>
        {busy ? "Enviando…" : "Enviar y registrar salida"}
      </button>
      <p className="text-center text-xs text-slate-400">La hora de salida se registra al enviar.</p>
    </form>
  );
}
