import type { Finding } from "@/lib/compliance";

const ICON: Record<string, string> = { OK: "✅", BAJA: "🟡", MEDIA: "🟠", ALTA: "🔴" };

export function FindingsList({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  return (
    <ul className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
      {findings.map((f) => (
        <li key={f.code} className="flex gap-2">
          <span aria-hidden>{ICON[f.severity] ?? "•"}</span>
          <span>{f.message}</span>
        </li>
      ))}
    </ul>
  );
}
