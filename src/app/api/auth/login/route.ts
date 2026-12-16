import { NextResponse } from "next/server";
import { route, readJson, clientIp, ApiError } from "@/lib/http";
import { loginSchema } from "@/lib/validation/schemas";
import { env } from "@/lib/env";
import { verifyPassword } from "@/lib/password";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { resetRateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route({ auth: false, mutation: true, limit: "login" }, async (req) => {
  const { password } = loginSchema.parse(await readJson(req, 2_000));
  const ok = await verifyPassword(password, env.SUPERVISOR_PASSWORD_HASH);
  if (!ok) {
    logger.warn("auth.login.failed", { ip: clientIp(req) });
    throw new ApiError(401, "INVALID_CREDENTIALS", "Contraseña incorrecta.");
  }
  resetRateLimit("login", clientIp(req));
  await audit(prisma, "LOGIN", "Session", "supervisor", "supervisor");
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions());
  return res;
});
