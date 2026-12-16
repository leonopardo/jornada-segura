// Formateadores para componentes cliente (re-exporta utilidades puras).
export { formatMXN } from "@/lib/money";
export { formatDateTimeMX, formatTimeMX } from "@/lib/time";

/** Convierte un ISO a valor de <input type="datetime-local"> en la zona del navegador. */
export function toLocalInput(d: Date | string): string {
  const x = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

/** Valor de datetime-local (hora local del navegador) → ISO UTC. */
export function fromLocalInput(v: string): string {
  return new Date(v).toISOString();
}
