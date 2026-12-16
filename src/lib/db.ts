import "server-only";
import { PrismaClient, Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";

// SQLite con una sola conexión: serializa escrituras (webhook + polling + UI) y evita SQLITE_BUSY.
// IMPORTANTE: dentro de prisma.$transaction(async (tx) => …) usar SIEMPRE `tx`, nunca `prisma`,
// o la única conexión quedaría bloqueada.

function datasourceUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url) return undefined;
  if (/[?&]connection_limit=/.test(url)) return url;
  return url + (url.includes("?") ? "&" : "?") + "connection_limit=1&socket_timeout=10";
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; pragmasApplied?: boolean };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: datasourceUrl(),
    log: [{ level: "error", emit: "event" }],
  });

if (!globalForPrisma.prisma) {
  // Prisma podría incluir parámetros en mensajes de error: se redactan en el logger.
  (prisma as unknown as { $on: (e: "error", cb: (ev: { message: string }) => void) => void }).$on("error", (e) =>
    logger.error("prisma", { message: e.message }),
  );
}
globalForPrisma.prisma = prisma;

export async function ensurePragmas() {
  if (globalForPrisma.pragmasApplied) return;
  globalForPrisma.pragmasApplied = true;
  try {
    await prisma.$queryRaw`PRAGMA journal_mode = WAL`;
    await prisma.$queryRaw`PRAGMA busy_timeout = 5000`;
  } catch (e) {
    logger.warn("No se pudieron aplicar PRAGMAs de SQLite", { error: e as Error });
  }
}

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export type Tx = Prisma.TransactionClient;
