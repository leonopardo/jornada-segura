import { route, noStore } from "@/lib/http";
import { clearDemo } from "@/lib/demo/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route({ mutation: true, limit: "demo" }, async () => noStore(await clearDemo()));
