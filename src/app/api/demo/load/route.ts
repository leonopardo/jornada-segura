import { z } from "zod";
import { route, readJson, noStore } from "@/lib/http";
import { DEMO_TEMPLATES, loadDemoTemplate } from "@/lib/demo/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ template: z.enum(DEMO_TEMPLATES) });

export const POST = route({ mutation: true, limit: "demo" }, async (req) => {
  const { template } = schema.parse(await readJson(req, 500));
  return noStore(await loadDemoTemplate(template), { status: 201 });
});
