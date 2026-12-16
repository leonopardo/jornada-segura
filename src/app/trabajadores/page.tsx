import { prisma, ensurePragmas } from "@/lib/db";
import { toWorkerDTO } from "@/lib/dto";
import { WorkersView } from "./workers-view";

export default async function WorkersPage() {
  await ensurePragmas();
  const workers = await prisma.worker.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  return <WorkersView initial={workers.map(toWorkerDTO)} />;
}
