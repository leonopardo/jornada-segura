import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// Autenticación + CSP con nonce + bloqueo de Origin cruzado en mutaciones.
// Los Route Handlers vuelven a validar sesión (defensa en profundidad).

// Rutas sin cookie de supervisor. Las de recibo y evidencia se autorizan con token en la propia página/handler.
const PUBLIC_PATHS = [
  /^\/login$/,
  /^\/api\/auth\/login$/,
  /^\/api\/webhooks\/pey$/,
  /^\/recibo\/[^/]+$/,
  /^\/evidencia\/[^/]+$/,
  /^\/api\/public\/jornadas\/[^/]+\/evidencia$/,
  /^\/api\/health$/,
];

function buildCsp(nonce: string): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isPublic = PUBLIC_PATHS.some((re) => re.test(pathname));

  // Mutaciones de API desde otro origen → 403 (CSRF). El webhook de Pey es server-to-server.
  if (isApi && req.method !== "GET" && req.method !== "HEAD" && pathname !== "/api/webhooks/pey") {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let sameOrigin = false;
    try {
      sameOrigin = !!origin && !!host && new URL(origin).host === host;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      return NextResponse.json({ error: { code: "BAD_ORIGIN", message: "Solicitud rechazada." } }, { status: 403 });
    }
  }

  if (!isPublic) {
    const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
    if (!ok) {
      if (isApi) {
        return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Inicia sesión para continuar." } }, { status: 401 });
      }
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
      return NextResponse.redirect(url);
    }
  }

  if (isApi) return NextResponse.next();

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  if (pathname.startsWith("/recibo/") || pathname.startsWith("/evidencia/")) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "private, no-store");
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
