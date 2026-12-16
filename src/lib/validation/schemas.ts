import { z } from "zod";
import { isValidClabe } from "@/lib/clabe";
import { PAY_TYPES, PAYMENT_METHODS, SECTORS } from "@/lib/domain";
import { parseMXNToCents } from "@/lib/money";

// Esquemas compartidos por formularios (cliente) y Route Handlers (servidor).

const digitsOnly = (s: string) => s.replace(/[\s\-().]/g, "");
const text = (min: number, max: number, label: string) =>
  z
    .string({ required_error: `${label} es obligatorio` })
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min, `${label}: mínimo ${min} caracteres`).max(max, `${label}: máximo ${max} caracteres`));

export const phoneSchema = z
  .string({ required_error: "Teléfono obligatorio" })
  .transform(digitsOnly)
  .pipe(z.string().regex(/^[0-9]{10}$/, "El teléfono debe tener 10 dígitos"));

export const clabeSchema = z
  .string({ required_error: "CLABE obligatoria" })
  .transform(digitsOnly)
  .pipe(
    z
      .string()
      .regex(/^[0-9]{18}$/, "La CLABE debe tener 18 dígitos")
      .refine(isValidClabe, "La CLABE no es válida (dígito verificador incorrecto)"),
  );

export const workerCreateSchema = z.object({
  fullName: text(3, 120, "Nombre"),
  role: text(2, 60, "Puesto"),
  phone: phoneSchema,
  clabe: clabeSchema,
});
export type WorkerCreateInput = z.infer<typeof workerCreateSchema>;

const money = (label: string) =>
  z
    .union([z.string(), z.number()])
    .transform((v, ctx) => {
      const c = parseMXNToCents(v);
      if (c === null || c <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} inválido` });
        return z.NEVER;
      }
      return c;
    });

const isoDate = (label: string) =>
  z
    .string({ required_error: `${label} obligatoria` })
    .refine((s) => !Number.isNaN(Date.parse(s)), `${label} inválida`)
    .transform((s) => new Date(s));

export const jornadaCreateSchema = z
  .object({
    workerId: z.string().min(1).max(40),
    sector: z.enum(SECTORS),
    site: text(2, 120, "Lugar"),
    description: text(2, 200, "Descripción"),
    payType: z.enum(PAY_TYPES),
    rate: money("Tarifa"),
    unitLabel: z.string().trim().max(20).optional().nullable(),
    unitsTarget: z.coerce.number().int().positive().max(1_000_000).optional().nullable(),
    scheduledStart: isoDate("Hora de inicio"),
    scheduledEnd: isoDate("Hora de fin"),
    checkInAt: isoDate("Hora de entrada").optional(),
  })
  .refine((v) => v.scheduledEnd > v.scheduledStart, { message: "El fin debe ser posterior al inicio", path: ["scheduledEnd"] })
  .refine((v) => v.payType !== "DESTAJO" || (v.unitLabel && v.unitLabel.length > 0), {
    message: "En destajo indica la unidad (p. ej. cajas, m²)",
    path: ["unitLabel"],
  });
export type JornadaCreateInput = z.infer<typeof jornadaCreateSchema>;

export const checkoutSchema = z.object({
  checkOutAt: isoDate("Hora de salida"),
  closingNote: text(15, 1000, "Nota de cierre"),
  unitsDone: z.coerce.number().int().min(0).max(1_000_000).optional(),
});

/** Cierre desde el enlace público del trabajador: la hora de salida la fija el servidor. */
export const publicEvidenceSchema = z.object({
  closingNote: text(15, 1000, "Nota de cierre"),
  unitsDone: z.coerce
    .number({ invalid_type_error: "Las unidades deben ser un número" })
    .int("Las unidades deben ser un número entero")
    .min(0)
    .max(1_000_000)
    .optional(),
});

export const approveSchema = z.object({
  amount: z.union([z.string(), z.number()]).optional().nullable(),
  adjustmentReason: z.string().trim().max(300).optional().nullable(),
  approvalNote: z.string().trim().max(300).optional().nullable(),
});

export const reasonSchema = z.object({ reason: text(5, 300, "Motivo") });

export const paymentRequestSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal(PAYMENT_METHODS[0]) }),
  z.object({ method: z.literal(PAYMENT_METHODS[1]), payerPhone: phoneSchema.optional() }),
]);

export const loginSchema = z.object({ password: z.string().min(1).max(256) });
