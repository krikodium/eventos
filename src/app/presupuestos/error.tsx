"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";

/** Error del módulo de presupuestos: deja reintentar sin perder la navegación. */
export default function PresupuestosError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Presupuestos:", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[720px] px-4 py-16 sm:px-6">
        <div className="card px-6 py-10 text-center">
          <p className="section-eyebrow">Presupuestos</p>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-neutral-950">No pudimos cargar esta pantalla</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-neutral-500">
            Puede ser un corte de conexión con la base. Probá de nuevo; si sigue fallando después de una actualización,
            revisá que se haya corrido{" "}
            <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-700">
              prisma/eventos-migration-presupuestos-totales.sql
            </code>
            .
          </p>
          {error.digest && <p className="mt-3 text-xs text-neutral-500">Código: {error.digest}</p>}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => reset()} className="btn btn-primary">
              Reintentar
            </button>
            <Link href="/presupuestos" className="btn btn-secondary">
              Volver a presupuestos
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
