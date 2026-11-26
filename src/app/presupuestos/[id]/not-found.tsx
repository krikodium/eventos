import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";

export default function PresupuestoNoEncontrado() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[720px] px-4 py-16 sm:px-6">
        <div className="card px-6 py-10 text-center">
          <p className="section-eyebrow">Presupuestos</p>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-neutral-950">Este presupuesto no existe</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-neutral-500">
            Puede que lo hayan eliminado o que el enlace esté mal copiado.
          </p>
          <Link href="/presupuestos" className="btn btn-primary mt-6">
            Ver presupuestos
          </Link>
        </div>
      </main>
    </div>
  );
}
