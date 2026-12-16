import { describe, expect, it } from "vitest";
import { analyzeCompliance, type ComplianceInput } from "@/lib/compliance";
import { canTransition, isTerminal } from "@/lib/jornada-state";

const H = 3_600_000;
const start = new Date("2026-12-15T14:00:00Z");
const base: ComplianceInput = {
  payType: "JORNADA",
  rateCents: 65000,
  scheduledStart: start,
  scheduledEnd: new Date(start.getTime() + 8 * H),
  checkInAt: start,
  checkOutAt: new Date(start.getTime() + 8 * H),
  closingNote: "Servicio completo de 300 invitados sin novedades.",
  hasPhoto: true,
};

describe("analizador de cumplimiento", () => {
  it("jornada completa con foto → CUMPLE 100 y tarifa íntegra", () => {
    const r = analyzeCompliance(base);
    expect(r.level).toBe("CUMPLE");
    expect(r.score).toBe(100);
    expect(r.suggestedAmountCents).toBe(65000);
  });

  it("80% de horas + retardo → REVISAR", () => {
    const r = analyzeCompliance({ ...base, checkInAt: new Date(start.getTime() + 30 * 60_000), checkOutAt: new Date(start.getTime() + 6.9 * H) });
    expect(r.level).toBe("REVISAR");
    expect(r.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["HORAS_PARCIALES", "RETARDO"]));
  });

  it("< 75% de horas → hallazgo ALTA", () => {
    const r = analyzeCompliance({ ...base, checkOutAt: new Date(start.getTime() + 4 * H) });
    expect(r.findings.some((f) => f.code === "HORAS_INSUFICIENTES" && f.severity === "ALTA")).toBe(true);
    expect(r.level).not.toBe("CUMPLE");
  });

  it("palabras de incidente (sin acentos) → revisar", () => {
    const r = analyzeCompliance({ ...base, closingNote: "Hubo una lesión menor de un compañero en cocina." });
    expect(r.findings.some((f) => f.code === "INCIDENTE")).toBe(true);
    expect(r.level).not.toBe("CUMPLE");
  });

  it("turno: horas reales × tarifa, tope 12 h", () => {
    const r = analyzeCompliance({ ...base, payType: "TURNO", rateCents: 7000, scheduledEnd: new Date(start.getTime() + 12 * H), checkOutAt: new Date(start.getTime() + 13 * H) });
    expect(r.suggestedAmountCents).toBe(12 * 7000);
    expect(r.findings.some((f) => f.code === "JORNADA_EXCESIVA")).toBe(true);
  });

  it("destajo: unidades × tarifa y evaluación contra la meta", () => {
    const r = analyzeCompliance({ ...base, payType: "DESTAJO", rateCents: 250, unitsTarget: 400, unitsDone: 250, unitLabel: "cajas" });
    expect(r.suggestedAmountCents).toBe(62500);
    expect(r.findings.some((f) => f.code === "DESTAJO_BAJO")).toBe(true);
  });

  it("prueba de $0.01", () => {
    expect(analyzeCompliance({ ...base, rateCents: 1 }).suggestedAmountCents).toBe(1);
  });
});

describe("máquina de estados", () => {
  it("transiciones válidas e inválidas", () => {
    expect(canTransition("EN_CURSO", "checkout")).toBe(true);
    expect(canTransition("EN_CURSO", "approve")).toBe(false);
    expect(canTransition("EVIDENCIA_SUBIDA", "approve")).toBe(true);
    expect(canTransition("LISTO_PARA_PAGAR", "settle")).toBe(true);
    expect(canTransition("PAGADO", "cancel")).toBe(false);
    expect(canTransition("PAGADO", "settle")).toBe(false);
    expect(isTerminal("PAGADO")).toBe(true);
  });
});
