import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { ProveedoresManager } from "@/components/proveedores/proveedores-manager";
import { PageHeader } from "@/components/layout/page-header";
import { prisma } from "@/lib/prisma";
import { puedeVerSeccion } from "@/lib/permisos";

export default async function ProveedoresPage() {
  const session = await auth();
  if (!session?.user || !puedeVerSeccion(session.user, "proveedores")) redirect("/");
  const puedeEditar = session.user.role === "ADMIN";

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
        _count: puedeEditar ? { select: { pagos: true } } : false,
      },
    }),
    prisma.rubro.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, _count: { select: { proveedores: true, pagos: puedeEditar } } },
    }),
  ]);

  return (
    <AppShell>
        <PageHeader
          eyebrow="Operaciones"
          title="Proveedores y rubros"
          description="El rubro de cada proveedor es el que clasifica sus pagos en la rendición."
        />
        <ProveedoresManager
          puedeEditar={puedeEditar}
          proveedores={proveedores.map((p) => ({
            id: p.id,
            nombre: p.nombre,
            rubroId: p.rubroId,
            rubroNombre: p.rubro.nombre,
            contacto: p.contacto,
            cuit: p.cuit,
            razonSocial: p.razonSocial,
            movimientos: p._count?.pagos ?? 0,
          }))}
          rubros={rubros.map((r) => ({
            id: r.id,
            nombre: r.nombre,
            proveedores: r._count.proveedores,
            pagos: r._count.pagos ?? 0,
          }))}
        />
    </AppShell>
  );
}
