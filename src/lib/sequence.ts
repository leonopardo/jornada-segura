import "server-only";
import type { Tx } from "@/lib/db";

/** Incremento atómico dentro de una transacción (SQLite serializa escrituras). */
export async function nextSequence(tx: Tx, name: "folio" | "numRef"): Promise<number> {
  const row = await tx.sequence.upsert({
    where: { name },
    create: { name, value: 1 },
    update: { value: { increment: 1 } },
  });
  return row.value;
}

export function formatFolio(n: number): string {
  return `JS-${String(n).padStart(6, "0")}`;
}

/** numRef de Pey: 1 a 7 dígitos. */
export function toNumRef(n: number): string {
  return String((n % 9_999_999) + 1);
}
