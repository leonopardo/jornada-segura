import "server-only";
import { z } from "zod";

// Validación central de variables de entorno. Se evalúa de forma perezosa (al primer uso)
// para que `next build` no requiera secretos. Los mensajes nombran la variable, nunca su valor.

const isProd = process.env.NODE_ENV === "production";
const isBuild = process.env.NEXT_PHASE === "phase-production-build";

const bool = z
  .enum(["true", "false", ""])
  .optional()
  .transform((v) => v === "true");

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  EVIDENCE_DIR: z.string().min(1).default("./data/evidence"),
  PEY_API_KEY: z.string().optional().transform((v) => (v ? v.trim() : undefined)),
  PEY_WEBHOOK_SECRET: z.string().optional().transform((v) => (v ? v.trim() : undefined)),
  PEY_MODE: z.enum(["live", "demo"]).default("live"),
  DEFAULT_PAYER_PHONE: z
    .string()
    .optional()
    .transform((v) => (v ? v.trim() : undefined))
    .refine((v) => v === undefined || /^[0-9]{10}$/.test(v), "DEFAULT_PAYER_PHONE debe tener 10 dígitos"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET debe tener al menos 32 caracteres"),
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY debe ser 32 bytes en base64"),
  SUPERVISOR_PASSWORD_HASH: z.string().startsWith("scrypt:", "SUPERVISOR_PASSWORD_HASH inválido (usa npm run hash-password)"),
  MAX_JORNADA_AMOUNT_MXN: z.coerce.number().positive().max(1_000_000).default(20_000),
  ACCOUNT_EXPENSE: z.string().default("601.01.01"),
  ACCOUNT_BANK: z.string().default("102.01.01"),
  ACCOUNT_CLEARING: z.string().default("107.05.01"),
  ENABLE_DEMO_SIMULATOR: bool,
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

function assertNoPublicSecrets() {
  const bad = Object.keys(process.env).filter(
    (k) => k.startsWith("NEXT_PUBLIC_") && /(KEY|SECRET|TOKEN|PASSWORD|HASH)/i.test(k),
  );
  if (bad.length) {
    throw new Error(
      `Configuración insegura: variables públicas con nombre de secreto (${bad.join(", ")}). ` +
        "Las variables NEXT_PUBLIC_* se incrustan en el JavaScript del navegador.",
    );
  }
}

export function getEnv(): Env {
  if (cached) return cached;
  assertNoPublicSecrets();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Variables de entorno inválidas → ${issues}`);
  }
  const env = parsed.data;
  if (isProd && !isBuild) {
    if (!env.PEY_WEBHOOK_SECRET) {
      throw new Error("PEY_WEBHOOK_SECRET es obligatorio en producción (los webhooks sin firma se rechazan).");
    }
  }
  cached = env;
  return env;
}

/** Proxy cómodo: `env.PEY_API_KEY`. Valida al primer acceso. */
export const env = new Proxy({} as Env, {
  get(_t, prop: string) {
    return getEnv()[prop as keyof Env];
  },
});

export const runtimeFlags = { isProd };

/** Solo para pruebas. */
export function __resetEnvCache() {
  cached = null;
}
