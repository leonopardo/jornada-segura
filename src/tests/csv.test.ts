import { describe, expect, it } from "vitest";
import { buildPolizaCsv, csvCell, type PolizaRow } from "@/lib/accounting/csv";
import { redact, redactString } from "@/lib/logger";
import { parseMXNToCents, centsToDecimalString } from "@/lib/money";

const row = (over: Partial<PolizaRow> = {}): PolizaRow => ({
  folio: "JS-000001",
  datePaid: new Date("2026-12-15T18:00:00Z"),
  concept: "JS-000001 Mesero",
  amountCents: 65000,
  transactionId: "01M3QR8H0RH0XBCKYYD242YXNV",
  trackingKey: "0192191042",
  workerName: "Juan Pérez",
  clabeLast4: "5713",
  destination: "WORKER_ACCOUNT",
  reconciliationStatus: "CONCILIADO",
  ...over,
});
const accounts = { expense: "601.01.01", bank: "102.01.01", clearing: "107.05.01" };

describe("póliza CSV", () => {
  it("neutraliza inyección de fórmulas", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1")).toBe("\"'+1\"");
    expect(csvCell("@SUM(A1)")).toBe("\"'@SUM(A1)\"");
    expect(csvCell("-2")).toBe("\"'-2\"");
    expect(csvCell("Normal")).toBe("Normal");
  });

  it("partida doble cuadrada, BOM y fecha CDMX", () => {
    const csv = buildPolizaCsv([row(), row({ folio: "JS-000002", amountCents: 1, destination: "CONCENTRADORA" })], [], accounts, "20261215");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(1 + 4 + 1);
    expect(lines[1]).toContain("2026-12-15 12:00:00");
    expect(lines[1]).toContain("601.01.01");
    expect(lines[2]).toContain("102.01.01");
    // Concentradora → cuenta puente, no gasto
    expect(lines[3]).toContain("107.05.01");
    expect(lines[3]).toContain("CUENTA_CONCENTRADORA");
    expect(lines[5]).toContain("650.01,650.01");
    expect(csv).not.toMatch(/(?<![0-9])[0-9]{18}(?![0-9])/);
  });

  it("lista excepciones aparte", () => {
    const csv = buildPolizaCsv([], [row({ reconciliationStatus: "PAGO_EXCEDENTE" })], accounts, "20261215");
    expect(csv).toContain("EXCEPCIONES");
    expect(csv).toContain("PAGO_EXCEDENTE");
  });
});

describe("redacción de logs", () => {
  it("oculta CLABE, teléfono, Bearer y llaves sensibles", () => {
    expect(redactString("clabe 012180015826225713 tel 5512345678")).toBe("clabe [CLABE] tel [TEL]");
    expect(redactString("Authorization: Bearer abc.def-ghi")).toContain("Bearer [REDACTED]");
    expect(redact({ phoneNumber: "5512345678", nested: { password: "x", ok: "hola" } })).toEqual({ phoneNumber: "[REDACTED]", nested: { password: "[REDACTED]", ok: "hola" } });
  });
});

describe("dinero", () => {
  it("parsea montos en centavos", () => {
    expect(parseMXNToCents("0.01")).toBe(1);
    expect(parseMXNToCents("1,234.5")).toBe(123450);
    expect(parseMXNToCents("$650")).toBe(65000);
    expect(parseMXNToCents("1.234")).toBeNull();
    expect(parseMXNToCents("-5")).toBeNull();
    expect(centsToDecimalString(1)).toBe("0.01");
  });
});
