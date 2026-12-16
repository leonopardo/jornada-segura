import { ensurePragmas } from "@/lib/db";
import { env } from "@/lib/env";
import { listJornadas } from "@/lib/jornadas";
import { toJornadaCardDTO } from "@/lib/dto";
import { Board } from "./board";

export default async function JornadasPage() {
  await ensurePragmas();
  const rows = await listJornadas();
  const payer = env.DEFAULT_PAYER_PHONE;
  return <Board initial={rows.map(toJornadaCardDTO)} defaultPayerLast4={payer ? payer.slice(-4) : null} />;
}
