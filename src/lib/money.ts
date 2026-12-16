// Utilidades de dinero. Internamente todo es centavos enteros.

const mxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });

export function formatMXN(cents: number): string {
  return `${mxn.format(cents / 100)} MXN`;
}

/** "650", "650.5", "1,234.56", 0.01 → centavos. Devuelve null si no es un monto válido. */
export function parseMXNToCents(input: string | number): number | null {
  const s = typeof input === "number" ? input.toFixed(2) : input.replace(/[$,\s]/g, "").replace(/MXN$/i, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ""] = s.split(".");
  return Number(int) * 100 + Number(dec.padEnd(2, "0"));
}

/** Para CSV/contabilidad: 1234 → "12.34" */
export function centsToDecimalString(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
