import { route, readJson, noStore } from "@/lib/http";
import { prisma } from "@/lib/db";
import { toWorkerDTO } from "@/lib/dto";
import { workerCreateSchema } from "@/lib/validation/schemas";
import { createWorker } from "@/lib/workers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route({}, async () => {
  const workers = await prisma.worker.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  return noStore(workers.map(toWorkerDTO));
});

export const POST = route({ mutation: true, limit: "workerCreate" }, async (req) => {
  const input = workerCreateSchema.parse(await readJson(req, 4_000));
  const worker = await createWorker(input);
  return noStore(toWorkerDTO(worker), { status: 201 });
});
