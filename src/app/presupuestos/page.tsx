import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";
import { PresupuestosLanding, type PresupuestoLibre } from "@/components/presupuestos/presupuestos-landing";
import { presupuestosVigentesPorEvento } from "@/lib/presupuestos/vigente";
import { totalesDePresupuesto } from "@/lib/presupuestos/totales";
import { tieneItemsPendientes } from "@/lib/presupuestos/legado";

export default async function PresupuestosPage() {
  const session = await auth();
  if (!session?.user?.permisos) redirect("/login");
  // Presupuestos es solo de administradores.
  if (session.user.role !== "ADMIN") redirect("/eventos");

  const [eventos, libresDb] = await Promise.all([
    prisma.evento.findMany({
      orderBy: { fecha: "desc" },
      select: { id: true, nombre: true, cliente: true, fecha: true, estado: true },
    }),
    prisma.presupuesto.findMany({
      where: { eventoId: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        evento: true,
        cliente: true,
        presupuestoNro: true,
        createdAt: true,
        totalArs: true,
        totalUsd: true,
        items: true,
        itemsConvertidosAt: true,
      },
    }),
  ]);

  const vigentes = await presupuestosVigentesPorEvento(eventos.map((e) => e.id));

  const libres: PresupuestoLibre[] = libresDb.map((p) => ({
    id: p.id,
    evento: p.evento,
    cliente: p.cliente,
    presupuestoNro: p.presupuestoNro,
    createdAt: p.createdAt,
    totales: totalesDePresupuesto(p),
    pendienteConversion: tieneItemsPendientes(p),
  }));
  const pendientes = libres.filter((p) => p.pendienteConversion).length + [...vigentes.values()].filter((v) => v.pendienteConversion).length;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1480px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Comercial"
          title="Presupuestos"
          description="Cada presupuesto se arma por sectores e ítems, en pesos y dólares por separado. Un presupuesto libre se convierte en evento cuando el cliente confirma."
          status={
            pendientes > 0
              ? `${pendientes} para convertir del generador viejo`
              : `${libres.length} sin evento · ${vigentes.size} eventos presupuestados`
          }
          actions={
            <Link href="/presupuestos/nuevo" className="btn btn-primary">
              Nuevo presupuesto
            </Link>
          }
        />
        <PresupuestosLanding
          eventos={eventos.map((e) => ({ ...e, vigente: vigentes.get(e.id) ?? null }))}
          libres={libres}
        />
      </main>
    </div>
  );
}
