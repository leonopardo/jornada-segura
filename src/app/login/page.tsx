import { ValueProp } from "@/components/value-prop";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Solo rutas internas para evitar redirecciones abiertas
  const safeNext = next && /^\/[A-Za-z0-9/_-]*$/.test(next) && !next.startsWith("//") ? next : "/";
  return (
    <div className="mx-auto grid max-w-5xl gap-8 py-6 lg:grid-cols-[1fr_380px] lg:items-center">
      <div>
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          CoDi® · API de Pey · 0% comisión
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Paga la jornada verificada, <span className="text-emerald-600">al instante</span> y sin efectivo.
        </h1>
        <p className="mt-3 max-w-xl text-slate-600">
          Jornada Segura liquida jornadas, turnos y destajos de trabajadores eventuales directo a su cuenta bancaria con CoDi, y
          concilia cada pago con su transactionId real.
        </p>
        <div className="mt-6">
          <ValueProp compact />
        </div>
      </div>
      <div className="card p-6">
        <h2 className="text-lg font-bold">Acceso del supervisor</h2>
        <p className="mb-4 text-sm text-slate-500">Ingresa la contraseña de tu cuadrilla.</p>
        <LoginForm next={safeNext} />
      </div>
    </div>
  );
}
