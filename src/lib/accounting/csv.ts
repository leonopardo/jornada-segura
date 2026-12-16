import { centsToDecimalString } from "@/lib/money";
import { isoLocalMX } from "@/lib/time";

// Póliza contable de egresos en CSV (design.md §11). Función pura.
// Seguridad: BOM UTF-8, comillas RFC 4180 y neutralización de fórmulas (CSV injection).

export interface PolizaRow {
  folio: string;
  datePaid: Date;
  concept: string;
  amountCents: number;
  transactionId: string;
  trackingKey: string | null;
  workerName: string;
  clabeLast4: string;
  destination: string | null; // WORKER_ACCOUNT | CONCENTRADORA
  reconciliationStatus: string;
}

export interface PolizaAccounts {
  expense: string;
  bank: string;
  clearing: string;
}

export const POLIZA_HEADER = [
  "Poliza",
  "Fecha",
  "Folio",
  "Renglon",
  "Cuenta",
  "NombreCuenta",
  "Concepto",
  "Cargo",
  "Abono",
  "TransactionIdCoDi",
  "ClaveRastreo",
  "Trabajador",
  "CLABE",
  "Destino",
  "EstatusConciliacion",
];

/** Neutraliza celdas que Excel/Sheets interpretarían como fórmula y aplica comillas RFC 4180. */
export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  s = s.replace(/\r?\n/g, " ");
  if (/[",;]/.test(s) || s.startsWith("'")) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

const line = (cells: (string | number | null | undefined)[]) => cells.map(csvCell).join(",");

export function buildPolizaCsv(
  rows: PolizaRow[],
  exceptions: PolizaRow[],
  accounts: PolizaAccounts,
  dayKey: string,
): string {
  const out: string[] = [line(POLIZA_HEADER)];
  rows.forEach((r, i) => {
    const poliza = `E-${dayKey}-${String(i + 1).padStart(3, "0")}`;
    const fecha = isoLocalMX(r.datePaid);
    const monto = centsToDecimalString(r.amountCents);
    const toWorker = r.destination === "WORKER_ACCOUNT";
    const debitAccount = toWorker ? accounts.expense : accounts.clearing;
    const debitName = toWorker ? "Mano de obra eventual" : "Jornales por dispersar (cuenta puente)";
    const destino = toWorker ? "CLABE_TRABAJADOR" : "CUENTA_CONCENTRADORA";
    const common = [r.transactionId, r.trackingKey ?? "", r.workerName, `••••${r.clabeLast4}`, destino, r.reconciliationStatus];
    out.push(line([poliza, fecha, r.folio, 1, debitAccount, debitName, r.concept, monto, "0.00", ...common]));
    out.push(line([poliza, fecha, r.folio, 2, accounts.bank, "Bancos", r.concept, "0.00", monto, ...common]));
  });

  const total = rows.reduce((s, r) => s + r.amountCents, 0);
  out.push(line(["TOTAL", "", "", "", "", "", "", centsToDecimalString(total), centsToDecimalString(total), "", "", "", "", "", ""]));

  if (exceptions.length) {
    out.push("");
    out.push(line(["EXCEPCIONES (no contabilizadas: requieren revisión)"]));
    for (const r of exceptions) {
      out.push(
        line(["EXCEPCION", isoLocalMX(r.datePaid), r.folio, "", "", "", r.concept, centsToDecimalString(r.amountCents), "", r.transactionId, r.trackingKey ?? "", r.workerName, r.clabeLast4 ? `••••${r.clabeLast4}` : "", r.destination ?? "", r.reconciliationStatus]),
      );
    }
  }
  return "\uFEFF" + out.join("\r\n") + "\r\n";
}
