// Propuesta de valor (requirements §1). Server Component reutilizable.

const ITEMS = [
  {
    icon: "👷",
    who: "Trabajador",
    title: "Su jornal íntegro, al instante",
    text: "Recibe el 100% en su CLABE vía CoDi (0% comisión) y construye historial bancario formal.",
  },
  {
    icon: "🦺",
    who: "Patrón / supervisor",
    title: "Paga solo lo verificado",
    text: "Valida la jornada con evidencia antes de pagar y deja de cargar efectivo en obra o evento.",
  },
  {
    icon: "📒",
    who: "Contador",
    title: "Póliza conciliada en un clic",
    text: "CSV con el transactionId real de CoDi en cada renglón, listo para tu sistema contable.",
  },
];

export function ValueProp({ compact = false }: { compact?: boolean }) {
  return (
    <section className={compact ? "" : "card p-5"}>
      {!compact && (
        <p className="mb-4 text-sm text-slate-600">
          <strong className="text-slate-900">No reemplaza tu nómina quincenal.</strong> Sustituye el pago diario en efectivo de
          trabajos eventuales y por evento: banquetes, obra, logística y guardias.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {ITEMS.map((i) => (
          <div key={i.who} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-2xl">{i.icon}</div>
            <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">{i.who}</div>
            <div className="mt-0.5 font-bold text-slate-900">{i.title}</div>
            <p className="mt-1 text-sm text-slate-600">{i.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
