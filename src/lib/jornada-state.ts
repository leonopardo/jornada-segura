import type { JornadaStatus } from "@/lib/domain";

// Máquina de estados de la jornada (design.md §4). Fuente única de verdad de transiciones.

export type JornadaAction = "checkout" | "approve" | "reject" | "settle" | "cancel";

const TRANSITIONS: Record<JornadaAction, { from: JornadaStatus[]; to: JornadaStatus }> = {
  checkout: { from: ["EN_CURSO"], to: "EVIDENCIA_SUBIDA" },
  approve: { from: ["EVIDENCIA_SUBIDA"], to: "LISTO_PARA_PAGAR" },
  reject: { from: ["EVIDENCIA_SUBIDA"], to: "EN_CURSO" },
  settle: { from: ["LISTO_PARA_PAGAR"], to: "PAGADO" },
  cancel: { from: ["EN_CURSO", "EVIDENCIA_SUBIDA", "LISTO_PARA_PAGAR"], to: "CANCELADA" },
};

export function transition(action: JornadaAction): { from: JornadaStatus[]; to: JornadaStatus } {
  return TRANSITIONS[action];
}

export function canTransition(current: string, action: JornadaAction): boolean {
  return (TRANSITIONS[action].from as string[]).includes(current);
}

export function isTerminal(status: string): boolean {
  return status === "PAGADO" || status === "CANCELADA";
}
