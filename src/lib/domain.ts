// Valores de dominio compartidos por servidor y cliente (sin secretos).

export const JORNADA_STATUS = ["EN_CURSO", "EVIDENCIA_SUBIDA", "LISTO_PARA_PAGAR", "PAGADO", "CANCELADA"] as const;
export type JornadaStatus = (typeof JORNADA_STATUS)[number];

export const PAY_TYPES = ["JORNADA", "TURNO", "DESTAJO"] as const;
export type PayType = (typeof PAY_TYPES)[number];

export const SECTORS = ["EVENTOS", "OBRA", "LOGISTICA", "SEGURIDAD"] as const;
export type Sector = (typeof SECTORS)[number];

export const BANK_ACCOUNT_STATUS = ["ACTIVE", "PENDING_BANXICO", "ERROR", "NOT_REGISTERED"] as const;
export type BankAccountStatus = (typeof BANK_ACCOUNT_STATUS)[number];

export const PAYMENT_METHODS = ["QR", "PUSH"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type PaymentRequestStatus = "CREATING" | "PENDING" | "PAID" | "EXPIRED" | "FAILED";
export type Destination = "WORKER_ACCOUNT" | "CONCENTRADORA";
export type PaymentSource = "PEY" | "SIMULATOR";

export const RECONCILIATION_STATUS = [
  "PENDIENTE_VERIFICACION",
  "CONCILIADO",
  "PAGO_EXCEDENTE",
  "MONTO_DISCREPANTE",
  "SIN_COBRO",
  "ERROR_VERIFICACION",
  "SIMULADO",
] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUS)[number];
export const EXCEPTION_STATUSES: ReconciliationStatus[] = ["PAGO_EXCEDENTE", "MONTO_DISCREPANTE", "SIN_COBRO"];

export type ComplianceLevel = "CUMPLE" | "REVISAR" | "NO_CUMPLE";

export const STATUS_LABEL: Record<JornadaStatus, string> = {
  EN_CURSO: "En curso",
  EVIDENCIA_SUBIDA: "Evidencia subida",
  LISTO_PARA_PAGAR: "Listo para pagar",
  PAGADO: "Pagado",
  CANCELADA: "Cancelada",
};

export const SECTOR_LABEL: Record<Sector, string> = {
  EVENTOS: "Banquetes / Eventos",
  OBRA: "Obra / Mantenimiento",
  LOGISTICA: "Logística",
  SEGURIDAD: "Guardias / Seguridad",
};

export const PAY_TYPE_LABEL: Record<PayType, string> = {
  JORNADA: "Por jornada",
  TURNO: "Por turno (horas)",
  DESTAJO: "A destajo",
};

export const BANK_STATUS_LABEL: Record<BankAccountStatus, string> = {
  ACTIVE: "Activa",
  PENDING_BANXICO: "En validación Banxico",
  ERROR: "Error",
  NOT_REGISTERED: "No registrada",
};

export const RECON_LABEL: Record<ReconciliationStatus, string> = {
  PENDIENTE_VERIFICACION: "Pendiente de verificar",
  CONCILIADO: "Conciliado",
  PAGO_EXCEDENTE: "Pago excedente",
  MONTO_DISCREPANTE: "Monto discrepante",
  SIN_COBRO: "Sin cobro asociado",
  ERROR_VERIFICACION: "Error de verificación",
  SIMULADO: "Simulado",
};
