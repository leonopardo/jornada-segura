"use client";

export function PrintButton() {
  return (
    <button className="btn-secondary" onClick={() => window.print()}>
      Guardar como PDF / Imprimir
    </button>
  );
}
