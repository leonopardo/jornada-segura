import type { ComplianceLevel, PayType } from "@/lib/domain";

// Analizador automático de cumplimiento de jornada (requirements RF-6, design §7).
// Función pura y determinista: sugiere, no decide.

export type Severity = "ALTA" | "MEDIA" | "BAJA" | "OK";

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
}

export interface ComplianceInput {
  payType: PayType;
  rateCents: number;
  scheduledStart: Date;
  scheduledEnd: Date;
  checkInAt: Date;
  checkOutAt: Date;
  unitsTarget?: number | null;
  unitsDone?: number | null;
  unitLabel?: string | null;
  closingNote: string;
  hasPhoto: boolean;
}

export interface ComplianceResult {
  score: number;
  level: ComplianceLevel;
  findings: Finding[];
  suggestedAmountCents: number;
  workedHours: number;
}

const MAX_SHIFT_HOURS = 12;
const LATE_TOLERANCE_MIN = 15;
export const INCIDENT_WORDS = ["accidente", "lesion", "herido", "dano", "faltante", "robo", "pelea", "ebrio", "borracho", "incidente"];

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const hours = (ms: number) => ms / 3_600_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function analyzeCompliance(input: ComplianceInput): ComplianceResult {
  const findings: Finding[] = [];
  let score = 100;

  const scheduledH = Math.max(hours(input.scheduledEnd.getTime() - input.scheduledStart.getTime()), 0.25);
  const workedH = Math.max(hours(input.checkOutAt.getTime() - input.checkInAt.getTime()), 0);

  if (input.checkOutAt.getTime() <= input.checkInAt.getTime()) {
    findings.push({ code: "SALIDA_INVALIDA", severity: "ALTA", message: "La hora de salida es anterior o igual a la de entrada." });
    score -= 40;
  }

  // 1) Horas trabajadas vs programadas (no aplica como criterio principal en destajo)
  const ratio = workedH / scheduledH;
  if (input.payType !== "DESTAJO") {
    if (ratio < 0.75) {
      findings.push({ code: "HORAS_INSUFICIENTES", severity: "ALTA", message: `Trabajó ${round1(workedH)} h de ${round1(scheduledH)} h programadas (${Math.round(ratio * 100)}%).` });
      score -= 40;
    } else if (ratio < 0.9) {
      findings.push({ code: "HORAS_PARCIALES", severity: "MEDIA", message: `Trabajó ${round1(workedH)} h de ${round1(scheduledH)} h (${Math.round(ratio * 100)}%).` });
      score -= 15;
    } else {
      findings.push({ code: "HORAS_OK", severity: "OK", message: `Cumplió ${round1(workedH)} h de ${round1(scheduledH)} h programadas.` });
    }
  }

  // 2) Retardo
  const lateMin = (input.checkInAt.getTime() - input.scheduledStart.getTime()) / 60_000;
  if (lateMin > LATE_TOLERANCE_MIN) {
    findings.push({ code: "RETARDO", severity: "MEDIA", message: `Entrada con ${Math.round(lateMin)} min de retardo.` });
    score -= 10;
  }

  // 3) Jornada excesiva
  if (workedH > MAX_SHIFT_HOURS) {
    findings.push({ code: "JORNADA_EXCESIVA", severity: "MEDIA", message: `Jornada de ${round1(workedH)} h: verifica la captura (máx. ${MAX_SHIFT_HOURS} h).` });
    score -= 10;
  }

  // 4) Destajo: unidades vs meta
  if (input.payType === "DESTAJO") {
    const done = input.unitsDone ?? 0;
    const target = input.unitsTarget ?? 0;
    const unit = input.unitLabel ?? "unidades";
    if (target > 0) {
      const r = done / target;
      if (r < 0.75) {
        findings.push({ code: "DESTAJO_BAJO", severity: "ALTA", message: `${done} de ${target} ${unit} (${Math.round(r * 100)}% de la meta).` });
        score -= 40;
      } else if (r < 0.9) {
        findings.push({ code: "DESTAJO_PARCIAL", severity: "MEDIA", message: `${done} de ${target} ${unit} (${Math.round(r * 100)}% de la meta).` });
        score -= 15;
      } else {
        findings.push({ code: "DESTAJO_OK", severity: "OK", message: `${done} de ${target} ${unit}: meta cumplida.` });
      }
    } else if (done <= 0) {
      findings.push({ code: "DESTAJO_SIN_UNIDADES", severity: "ALTA", message: `No se registraron ${unit} realizadas.` });
      score -= 40;
    }
  }

  // 5) Calidad de evidencia
  if (!input.hasPhoto) {
    findings.push({ code: "SIN_FOTO", severity: "BAJA", message: "Sin foto de evidencia." });
    score -= 10;
  } else {
    findings.push({ code: "FOTO_OK", severity: "OK", message: "Foto de evidencia adjunta." });
  }
  const note = input.closingNote.trim();
  if (note.length < 30) {
    findings.push({ code: "NOTA_BREVE", severity: "BAJA", message: "Nota de cierre muy breve." });
    score -= 5;
  }

  // 6) Palabras de incidente
  const n = normalize(note);
  const hits = INCIDENT_WORDS.filter((w) => n.includes(w));
  if (hits.length) {
    findings.push({ code: "INCIDENTE", severity: "ALTA", message: `La nota menciona posibles incidentes: ${hits.join(", ")}.` });
    score -= 30;
  }

  score = Math.max(0, Math.min(100, score));
  let level: ComplianceLevel = score >= 80 ? "CUMPLE" : score >= 50 ? "REVISAR" : "NO_CUMPLE";
  if (level === "CUMPLE" && findings.some((f) => f.severity === "ALTA")) level = "REVISAR";

  return {
    score,
    level,
    findings,
    suggestedAmountCents: suggestedAmount(input, workedH),
    workedHours: round1(workedH),
  };
}

export function suggestedAmount(input: Pick<ComplianceInput, "payType" | "rateCents" | "unitsDone">, workedH: number): number {
  switch (input.payType) {
    case "JORNADA":
      return input.rateCents;
    case "TURNO":
      return Math.max(0, Math.round(Math.min(workedH, MAX_SHIFT_HOURS) * input.rateCents));
    case "DESTAJO":
      return Math.max(0, (input.unitsDone ?? 0) * input.rateCents);
  }
}
