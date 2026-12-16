"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Alert, Modal } from "@/components/ui";
import { formatMXN } from "@/components/format";
import { usePolling } from "@/components/hooks/use-polling";
import { api, errorMessage } from "@/lib/client/api";
import type { JornadaCardDTO, PaymentRequestDTO } from "@/lib/dto";

interface StatusDTO {
  status: string;
  paidAt: string | null;
  transactionId: string | null;
  trackingKey: string | null;
  paymentSource: string | null;
  reconciliationStatus: string | null;
  receiptPath: string | null;
  request: { status: string; expiresAt: string } | null;
  amountMismatch: { amountCents: number; expectedAmountCents: number | null } | null;
}

type Mode = "QR" | "PUSH";

export function LiquidarModal({ jornada: j, defaultPayerLast4, onClose }: { jornada: JornadaCardDTO; defaultPayerLast4: string | null; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("QR");
  const [req, setReq] = useState<PaymentRequestDTO | null>(null);
  const [qrImg, setQrImg] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: st } = usePolling<StatusDTO>(`/api/jornadas/${j.id}/status${req ? `?request=${req.id}` : ""}`);

  const paid = st?.status === "PAGADO" || j.status === "PAGADO";
  const amount = j.approvedAmountCents ?? 0;
  const toWorker = j.worker.bankAccountStatus === "ACTIVE";
  const expired = req && (st?.request?.status === "EXPIRED" || new Date(req.expiresAt).getTime() < Date.now());

  useEffect(() => {
    if (!req?.qrString) {
      setQrImg(null);
      return;
    }
    QRCode.toDataURL(req.qrString, { errorCorrectionLevel: "M", margin: 2, width: 360 })
      .then(setQrImg)
      .catch(() => setError("No se pudo dibujar el QR."));
  }, [req?.qrString]);

  async function create(m: Mode) {
    setBusy(true);
    setError(null);
    try {
      const body = m === "QR" ? { method: "QR" } : { method: "PUSH", ...(phone ? { payerPhone: phone } : {}) };
      const r = await api<PaymentRequestDTO & { reused: boolean }>(`/api/jornadas/${j.id}/payment-requests`, { body });
      setReq(r);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function switchMode(m: Mode) {
    setMode(m);
    setReq(null);
    setError(null);
  }

  return (
    <Modal open onClose={onClose} title={paid ? "Jornada liquidada" : "Liquidar Jornada con CoDi"}>
      {paid ? (
        <Paid j={j} st={st} />
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {j.folio} · {j.worker.fullName}
            </div>
            <div className="mt-1 text-3xl font-extrabold">{formatMXN(amount)}</div>
            <div className="text-xs font-semibold text-emerald-700">Comisión: $0.00 · llega íntegro</div>
          </div>

          {toWorker ? (
            <Alert kind="success">
              ✅ Destino: <strong>CLABE del trabajador</strong> {j.worker.clabeMasked.slice(-6)} ({j.worker.bankName}).
            </Alert>
          ) : (
            <Alert kind="warn">
              ⚠️ Destino: <strong>cuenta concentradora de la empresa</strong>. La CLABE del trabajador está en validación con Banxico (hasta 5 días
              hábiles). Este pago se registrará en la cuenta puente “Jornales por dispersar”.
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            {(["QR", "PUSH"] as const).map((m) => (
              <button key={m} onClick={() => switchMode(m)} className={`rounded-lg py-2 ${mode === m ? "bg-white shadow" : "text-slate-500"}`}>
                {m === "QR" ? "▣ QR CoDi" : "📲 Notificación push"}
              </button>
            ))}
          </div>

          {mode === "QR" && (
            <div className="space-y-3 text-center">
              {!req || expired ? (
                <>
                  <p className="text-sm text-slate-600">Genera un QR CoDi y escanéalo con la app de tu banco para pagar la jornada.</p>
                  <button className="btn-primary w-full py-3" disabled={busy} onClick={() => create("QR")}>
                    {busy ? "Creando cobro en Pey…" : expired ? "Generar nuevo QR" : "Generar QR CoDi"}
                  </button>
                </>
              ) : (
                <>
                  {qrImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={qrImg} alt="Código QR CoDi" className="mx-auto w-full max-w-[300px] rounded-xl border bg-white p-2" />
                  ) : (
                    <div className="mx-auto grid h-[300px] w-[300px] place-items-center rounded-xl border text-sm text-slate-400">Dibujando QR…</div>
                  )}
                  <p className="text-sm text-slate-600">
                    Abre tu app bancaria → <strong>CoDi / Pagar con QR</strong> → escanea. Concepto: <span className="mono">{req.concept}</span>
                  </p>
                  <Waiting expiresAt={req.expiresAt} />
                </>
              )}
            </div>
          )}

          {mode === "PUSH" && (
            <div className="space-y-3">
              {!req || expired ? (
                <>
                  <label className="block">
                    <span className="label">Celular del pagador (supervisor / tesorería)</span>
                    <input
                      className="input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      inputMode="numeric"
                      maxLength={14}
                      placeholder={defaultPayerLast4 ? `Predeterminado: •• •••• ${defaultPayerLast4}` : "10 dígitos con CoDi activo"}
                    />
                    <span className="mt-1 block text-xs text-slate-500">
                      La solicitud de cobro llega a la app bancaria de quien paga, no al trabajador.
                    </span>
                  </label>
                  <button className="btn-primary w-full py-3" disabled={busy || (!phone && !defaultPayerLast4)} onClick={() => create("PUSH")}>
                    {busy ? "Enviando notificación…" : expired ? "Enviar nueva notificación" : "Enviar notificación push CoDi"}
                  </button>
                </>
              ) : (
                <div className="space-y-3 text-center">
                  <div className="text-4xl">📲</div>
                  <p className="text-sm text-slate-700">
                    Notificación enviada a <strong>{req.payerPhoneMasked}</strong>. Acepta el cobro en tu app bancaria.
                  </p>
                  {req.codiId && <p className="mono text-xs text-slate-400">Folio CoDi {req.codiId}</p>}
                  <Waiting expiresAt={req.expiresAt} />
                </div>
              )}
            </div>
          )}

          {st?.amountMismatch && (
            <Alert kind="error">
              Se recibió un pago de {formatMXN(st.amountMismatch.amountCents)} que no coincide con el monto esperado. Quedó como excepción en Contabilidad
              para revisión manual.
            </Alert>
          )}
          {error && <Alert kind="error">{error}</Alert>}
        </div>
      )}
    </Modal>
  );
}

function Waiting({ expiresAt }: { expiresAt: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
      Esperando confirmación del banco… expira en <span className="mono font-semibold text-slate-700">{mm}:{ss}</span>
    </div>
  );
}

function Paid({ j, st }: { j: JornadaCardDTO; st: StatusDTO | undefined }) {
  const [shareErr, setShareErr] = useState<string | null>(null);
  const simulated = (st?.paymentSource ?? j.paymentSource) === "SIMULATOR";
  const receipt = st?.receiptPath ?? j.receiptPath;

  async function share() {
    setShareErr(null);
    try {
      const { url } = await api<{ url: string }>(`/api/jornadas/${j.id}/share`, { method: "POST" });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setShareErr(errorMessage(e));
    }
  }

  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto grid h-20 w-20 animate-pop place-items-center rounded-full bg-emerald-100 text-4xl">✓</div>
      <div>
        <div className="text-3xl font-extrabold">{formatMXN(j.approvedAmountCents ?? 0)}</div>
        <div className="text-sm text-slate-600">
          {j.worker.fullName} · {j.folio}
        </div>
      </div>
      {simulated && <Alert kind="warn">🧪 Pago SIMULADO: no tiene validez ni cuenta en la póliza.</Alert>}
      <div className="rounded-xl bg-slate-50 p-3 text-left text-sm">
        <div className="label">TransactionId CoDi</div>
        <div className="mono break-all">{st?.transactionId ?? j.transactionId ?? "—"}</div>
        {st?.trackingKey && (
          <>
            <div className="label mt-2">Clave de rastreo</div>
            <div className="mono">{st.trackingKey}</div>
          </>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {receipt && (
          <a href={receipt} target="_blank" rel="noopener noreferrer" className="btn-primary flex-1">
            Ver recibo digital
          </a>
        )}
        <button className="btn-secondary flex-1" onClick={share}>
          Enviar por WhatsApp
        </button>
      </div>
      {shareErr && <Alert kind="warn">{shareErr}</Alert>}
    </div>
  );
}
