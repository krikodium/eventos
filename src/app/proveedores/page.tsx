import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { ProveedoresManager } from "@/components/proveedores/proveedores-manager";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";

export default async function ProveedoresPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") redirect("/");

  const [proveedores, rubros] = await Promise.all([
    prisma.proveedorEvento.findMany({
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        rubroId: true,
        contacto: true,
        cuit: true,
        razonSocial: true,
        rubro: { select: { nombre: true } },
        _count: { select: { pagos: true } },
      },
    }),
    prisma.rubro.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, _count: { select: { proveedores: true, pagos: true } } },
    }),
  ]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operaciones"
          title="Proveedores y rubros"
          description="El rubro de cada proveedor es el que clasifica sus pagos en la rendición."
        />
        <ProveedoresManager
          proveedores={proveedores.map((p) => ({
            id: p.id,
            nombre: p.nombre,
            rubroId: p.rubroId,
            rubroNombre: p.rubro.nombre,
            contacto: p.contacto,
            cuit: p.cuit,
            razonSocial: p.razonSocial,
            movimientos: p._count.pagos,
          }))}
          rubros={rubros.map((r) => ({
            id: r.id,
            nombre: r.nombre,
            proveedores: r._count.proveedores,
            pagos: r._count.pagos,
          }))}
        />
      </main>
    </div>
  );
}
