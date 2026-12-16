import "server-only";

// Logger JSON con redacción de datos sensibles. Nunca registrar cuerpos completos
// de peticiones ni respuestas de Pey: usar solo metadatos (ruta, status, duración).

type Level = "debug" | "info" | "warn" | "error";

const SENSITIVE_KEYS = /^(authorization|cookie|set-cookie|clabe|phone|phonenumber|payerphone|password|secret|token|apikey|api_key|receipttoken|qrstring|clabeenc|phoneenc|webhook-signature)$/i;

export function redactString(s: string): string {
  return s
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/whsec_[A-Za-z0-9+/=]+/g, "whsec_[REDACTED]")
    .replace(/(?<![0-9])[0-9]{18}(?![0-9])/g, "[CLABE]")
    .replace(/(?<![0-9])[0-9]{10}(?![0-9])/g, "[TEL]");
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[…]";
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error) return { name: value.name, message: redactString(value.message) };
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.test(k) ? "[REDACTED]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function write(level: Level, msg: string, ctx?: Record<string, unknown>) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const line = JSON.stringify({
    t: new Date().toISOString(),
    level,
    msg: redactString(msg),
    ...(ctx ? (redact(ctx) as Record<string, unknown>) : {}),
  });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>) => write("debug", msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => write("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => write("warn", msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => write("error", msg, ctx),
};
