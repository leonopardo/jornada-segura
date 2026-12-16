// Fechas en la zona horaria de la Ciudad de México.

export const TZ = "America/Mexico_City";

const dtf = new Intl.DateTimeFormat("es-MX", {
  timeZone: TZ,
  dateStyle: "medium",
  timeStyle: "short",
});

const timeFmt = new Intl.DateTimeFormat("es-MX", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export function formatDateTimeMX(d: Date | string | number): string {
  return dtf.format(new Date(d));
}

export function formatTimeMX(d: Date | string | number): string {
  return timeFmt.format(new Date(d));
}

/** "2026-12-15 18:42:10" en hora de CDMX (para CSV). */
export function isoLocalMX(d: Date | string | number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

/** Desfase (ms) de CDMX respecto a UTC en un instante dado. */
function tzOffsetMs(at: Date): number {
  const local = new Date(isoLocalMX(at).replace(" ", "T") + "Z");
  return local.getTime() - Math.floor(at.getTime() / 1000) * 1000;
}

/** Instante UTC del inicio del día (00:00 CDMX) que contiene `at`. */
export function startOfDayMX(at = new Date()): Date {
  const day = isoLocalMX(at).slice(0, 10);
  const guess = new Date(`${day}T00:00:00Z`);
  return new Date(guess.getTime() - tzOffsetMs(guess));
}

/** "YYYYMMDD" en CDMX. */
export function yyyymmddMX(at = new Date()): string {
  return isoLocalMX(at).slice(0, 10).replace(/-/g, "");
}

/** Convierte "YYYY-MM-DD" (fecha local CDMX) al instante UTC de su inicio. */
export function parseLocalDateMX(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const guess = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  return new Date(guess.getTime() - tzOffsetMs(guess));
}
