import "server-only";
import { randomInt } from "node:crypto";
import { prisma } from "@/lib/db";
import { buildClabe } from "@/lib/clabe";
import { createWorker } from "@/lib/workers";
import { createJornada, checkoutJornada, approveJornada } from "@/lib/jornadas";
import { audit } from "@/lib/audit";
import type { PayType, Sector } from "@/lib/domain";

// Escenarios demo (RF-9). Trabajadores con CLABE ficticia válida, marcados isDemo,
// nunca registrados en Pey (sus cobros van a la cuenta concentradora).

export const DEMO_TEMPLATES = ["EVENTOS", "OBRA", "LOGISTICA"] as const;
export type DemoTemplate = (typeof DEMO_TEMPLATES)[number];

type Stage = "EN_CURSO" | "EVIDENCIA_OK" | "EVIDENCIA_REVISAR" | "LISTO";

interface DemoShift {
  name: string;
  role: string;
  bank: string; // 3 dígitos del banco
  sector: Sector;
  site: string;
  description: string;
  payType: PayType;
  rateMXN: number;
  unitLabel?: string;
  unitsTarget?: number;
  unitsDone?: number;
  hours: number;
  stage: Stage;
  note?: string;
}

const TEST_SHIFT = (sector: Sector, site: string): DemoShift => ({
  name: "Prueba Real CoDi",
  role: "Prueba 1 centavo",
  bank: "012",
  sector,
  site,
  description: "Turno de prueba $0.01 MXN para validar Pey en producción",
  payType: "JORNADA",
  rateMXN: 0.01,
  hours: 1,
  stage: "LISTO",
  note: "Jornada de prueba para validar el flujo CoDi real de punta a punta.",
});

const TEMPLATES: Record<DemoTemplate, { label: string; shifts: DemoShift[] }> = {
  EVENTOS: {
    label: "Banquetes / Eventos",
    shifts: [
      TEST_SHIFT("EVENTOS", "Salón Jardín Las Flores"),
      { name: "María Guadalupe Hernández", role: "Mesera", bank: "012", sector: "EVENTOS", site: "Salón Jardín Las Flores", description: "Boda 300 pax · servicio de banquete", payType: "JORNADA", rateMXN: 650, hours: 8, stage: "EVIDENCIA_OK", note: "Servicio completo de 300 invitados, montaje y desmontaje de 12 mesas sin novedades." },
      { name: "José Luis Ramírez", role: "Capitán de meseros", bank: "072", sector: "EVENTOS", site: "Salón Jardín Las Flores", description: "Boda 300 pax · coordinación de piso", payType: "JORNADA", rateMXN: 900, hours: 9, stage: "LISTO", note: "Coordinó a 14 meseros, cierre de cuenta con el cliente a las 02:00." },
      { name: "Brenda Sánchez Ortiz", role: "Garrotera", bank: "014", sector: "EVENTOS", site: "Salón Jardín Las Flores", description: "Boda 300 pax · apoyo de piso", payType: "JORNADA", rateMXN: 550, hours: 8, stage: "EN_CURSO" },
      { name: "Ricardo Flores Medina", role: "Lavaloza", bank: "127", sector: "EVENTOS", site: "Salón Jardín Las Flores", description: "Boda 300 pax · cocina", payType: "JORNADA", rateMXN: 500, hours: 8, stage: "EVIDENCIA_REVISAR", note: "Salí una hora antes por indicación del chef." },
      { name: "Arturo Méndez Cruz", role: "Guardia de acceso", bank: "137", sector: "SEGURIDAD", site: "Salón Jardín Las Flores", description: "Control de acceso · turno nocturno", payType: "TURNO", rateMXN: 70, hours: 12, stage: "EVIDENCIA_OK", note: "Turno de 12 horas en puerta principal, control de 300 invitados sin incidentes." },
    ],
  },
  OBRA: {
    label: "Obra / Mantenimiento",
    shifts: [
      TEST_SHIFT("OBRA", "Torre Residencial Norte"),
      { name: "Juan Carlos Pérez López", role: "Albañil", bank: "012", sector: "OBRA", site: "Torre Residencial Norte", description: "Muro de block nivel 3", payType: "JORNADA", rateMXN: 750, hours: 9, stage: "EVIDENCIA_OK", note: "Levantamiento de muro de block de 14 m² en nivel 3, con foto del avance." },
      { name: "Miguel Ángel Torres", role: "Ayudante general", bank: "072", sector: "OBRA", site: "Torre Residencial Norte", description: "Acarreo de material nivel 3", payType: "JORNADA", rateMXN: 450, hours: 9, stage: "LISTO", note: "Acarreo de block y mezcla, limpieza del área al cierre." },
      { name: "Fernando Castillo Ruiz", role: "Electricista", bank: "002", sector: "OBRA", site: "Torre Residencial Norte", description: "Cableado departamento 302", payType: "DESTAJO", rateMXN: 35, unitLabel: "m²", unitsTarget: 60, unitsDone: 58, hours: 8, stage: "EVIDENCIA_OK", note: "Cableado de 58 m² en departamento 302, pendiente solo el baño." },
      { name: "Raúl Domínguez Vega", role: "Ayudante general", bank: "044", sector: "OBRA", site: "Torre Residencial Norte", description: "Colado de losa nivel 4", payType: "JORNADA", rateMXN: 450, hours: 9, stage: "EN_CURSO" },
      { name: "Héctor Morales Ríos", role: "Velador", bank: "137", sector: "SEGURIDAD", site: "Torre Residencial Norte", description: "Vigilancia nocturna de obra", payType: "TURNO", rateMXN: 60, hours: 12, stage: "EN_CURSO" },
    ],
  },
  LOGISTICA: {
    label: "Logística",
    shifts: [
      TEST_SHIFT("LOGISTICA", "CEDIS Tultitlán"),
      { name: "Luis Alberto García", role: "Cargador", bank: "012", sector: "LOGISTICA", site: "CEDIS Tultitlán", description: "Descarga de tráiler · andén 4", payType: "DESTAJO", rateMXN: 2.5, unitLabel: "cajas", unitsTarget: 400, unitsDone: 412, hours: 7, stage: "EVIDENCIA_OK", note: "Descarga completa de 412 cajas del tráiler 88-AB, sin merma." },
      { name: "Daniel Herrera Soto", role: "Cargador", bank: "127", sector: "LOGISTICA", site: "CEDIS Tultitlán", description: "Descarga de tráiler · andén 5", payType: "DESTAJO", rateMXN: 2.5, unitLabel: "cajas", unitsTarget: 400, unitsDone: 250, hours: 7, stage: "EVIDENCIA_REVISAR", note: "Faltante de cajas en el pedido." },
      { name: "Sergio Navarro Díaz", role: "Chofer de reparto", bank: "072", sector: "LOGISTICA", site: "CEDIS Tultitlán", description: "Ruta Ecatepec · 18 entregas", payType: "TURNO", rateMXN: 85, hours: 9, stage: "LISTO", note: "Ruta completa con 18 entregas firmadas, regreso a CEDIS 18:30." },
      { name: "Patricia Luna Reyes", role: "Montacarguista", bank: "014", sector: "LOGISTICA", site: "CEDIS Tultitlán", description: "Acomodo de tarimas", payType: "TURNO", rateMXN: 75, hours: 8, stage: "EN_CURSO" },
      { name: "Óscar Jiménez Paredes", role: "Guardia nocturno", bank: "137", sector: "SEGURIDAD", site: "CEDIS Tultitlán", description: "Rondines perímetro CEDIS", payType: "TURNO", rateMXN: 65, hours: 12, stage: "EVIDENCIA_OK", note: "Turno de 12 horas con rondines cada hora, bitácora completa sin incidentes." },
    ],
  },
};

export function templateLabel(t: DemoTemplate) {
  return TEMPLATES[t].label;
}

function fakeClabe(bank: string): string {
  // banco (3) + plaza ficticia "999" + 11 dígitos aleatorios + dígito verificador
  let rest = "";
  for (let i = 0; i < 11; i++) rest += randomInt(0, 10);
  return buildClabe(`${bank}999${rest}`);
}

function fakePhone(): string {
  let s = "55";
  for (let i = 0; i < 8; i++) s += randomInt(0, 10);
  return s;
}

export async function loadDemoTemplate(t: DemoTemplate) {
  const tpl = TEMPLATES[t];
  const now = Date.now();
  let created = 0;
  for (const s of tpl.shifts) {
    const worker = await createWorker({ fullName: s.name, role: s.role, phone: fakePhone(), clabe: fakeClabe(s.bank) }, { isDemo: true });
    const durationMs = s.hours * 3_600_000;
    const ended = s.stage !== "EN_CURSO";
    // Jornadas cerradas: terminaron hace 10 min. En curso: iniciaron hace 2 h.
    const scheduledStart = new Date(ended ? now - durationMs - 10 * 60_000 : now - 2 * 3_600_000);
    const scheduledEnd = new Date(scheduledStart.getTime() + durationMs);
    const lateMs = s.stage === "EVIDENCIA_REVISAR" ? 25 * 60_000 : 0;
    const j = await createJornada(
      {
        workerId: worker.id,
        sector: s.sector,
        site: s.site,
        description: s.description,
        payType: s.payType,
        rate: Math.round(s.rateMXN * 100),
        unitLabel: s.unitLabel ?? null,
        unitsTarget: s.unitsTarget ?? null,
        scheduledStart,
        scheduledEnd,
        checkInAt: new Date(scheduledStart.getTime() + lateMs),
      },
      { isDemo: true, actor: "system" },
    );
    if (ended) {
      const earlyMs = s.stage === "EVIDENCIA_REVISAR" ? 3_600_000 : 0;
      await checkoutJornada(
        j.id,
        {
          checkOutAt: new Date(scheduledEnd.getTime() - earlyMs),
          closingNote: s.note ?? "Jornada concluida conforme a lo programado.",
          unitsDone: s.unitsDone,
        },
        "system",
      );
      if (s.stage === "LISTO") await approveJornada(j.id, { approvalNote: "Validado en sitio por el supervisor (demo)." });
    }
    created++;
  }
  await audit(prisma, "DEMO_LOADED", "Demo", t, "supervisor", { created });
  return { created, label: tpl.label };
}

/** Borra SOLO registros demo sin pagos reales asociados. */
export async function clearDemo() {
  const jornadas = await prisma.jornada.findMany({
    where: { isDemo: true, payments: { none: { source: "PEY" } } },
    select: { id: true },
  });
  const ids = jornadas.map((j) => j.id);
  const result = await prisma.$transaction(async (tx) => {
    await tx.payment.deleteMany({ where: { jornadaId: { in: ids }, source: "SIMULATOR" } });
    await tx.paymentRequest.deleteMany({ where: { jornadaId: { in: ids } } });
    const dj = await tx.jornada.deleteMany({ where: { id: { in: ids } } });
    const dw = await tx.worker.deleteMany({ where: { isDemo: true, jornadas: { none: {} } } });
    return { jornadas: dj.count, workers: dw.count };
  });
  await audit(prisma, "DEMO_CLEARED", "Demo", "all", "supervisor", result);
  return result;
}
