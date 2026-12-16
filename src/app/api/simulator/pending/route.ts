import { route, noStore } from "@/lib/http";
import { assertSimulatorEnabled, listPendingForSimulator } from "@/lib/simulator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route({}, async () => {
  assertSimulatorEnabled();
  return noStore(await listPendingForSimulator());
});
