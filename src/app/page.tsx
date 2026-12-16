import { computeKpis } from "@/lib/kpis";
import { ensurePragmas } from "@/lib/db";
import { ValueProp } from "@/components/value-prop";
import { Dashboard } from "./dashboard";

export default async function HomePage() {
  await ensurePragmas();
  const kpis = await computeKpis();
  return (
    <div className="space-y-6">
      <Dashboard initial={kpis} />
      <ValueProp />
    </div>
  );
}
