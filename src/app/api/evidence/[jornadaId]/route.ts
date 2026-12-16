import { route, notFound } from "@/lib/http";
import { prisma } from "@/lib/db";
import { readEvidence } from "@/lib/evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ jornadaId: string }> };

export const GET = route<Ctx>({}, async (_req, { params }) => {
  const { jornadaId } = await params;
  const j = await prisma.jornada.findUnique({ where: { id: jornadaId }, select: { evidenceFile: true } });
  if (!j?.evidenceFile) throw notFound();
  let buf: Buffer;
  try {
    buf = await readEvidence(j.evidenceFile);
  } catch {
    throw notFound();
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
    },
  });
});
