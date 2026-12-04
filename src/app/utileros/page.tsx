import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { UtilerosWorkspace, type UtileroHistorial } from "@/components/utileros/utileros-workspace";
import { auth } from "@/lib/auth";
import { puedeVerSeccion } from "@/lib/permisos";
import { prisma } from "@/lib/prisma";

const catalogo = {
  id: true,
  nombre: true,
  tarifaPorDia: true,
  tarifaArmado: true,
  tarifaGuardia: true,
  tarifaDesarmeEvento: true,
  tarifaDesarmeDepo: true,
} as const;

const datosEvento = { id: true, nombre: true, cliente: true, fecha: true, estado: true } as const;

async function listarUtileros(puedeEditar: boolean): Promise<UtileroHistorial[]> {
  if (!puedeEditar) {
    const utileros = await prisma.utilero.findMany({ orderBy: { nombre: "asc" }, select: catalogo });
    return utileros.map((utilero) => ({ ...utilero, tareas: [], asignaciones: [] }));
  }
  const utileros = await prisma.utilero.findMany({
    orderBy: { nombre: "asc" },
    select: {
      ...catalogo,
      diasTrabajados: {
        orderBy: { createdAt: "desc" },
        select: { id: true, tipo: true, dias: true, monto: true, evento: { select: datosEvento } },
      },
      enEventos: {
        select: {
          eventoId: true,
          anticipo: true,
          montoTransferencia: true,
          montoEfectivo: true,
          evento: { select: datosEvento },
        },
      },
    },
  });
  return utileros.map(({ diasTrabajados, enEventos, ...utilero }) => ({
    ...utilero,
    tareas: diasTrabajados.map((tarea) => ({
      ...tarea,
      evento: { ...tarea.evento, fecha: tarea.evento.fecha.toISOString() },
    })),
    asignaciones: enEventos.map((asignacion) => ({
      ...asignacion,
      evento: { ...asignacion.evento, fecha: asignacion.evento.fecha.toISOString() },
    })),
  }));
}

export default async function UtilerosPage({
  searchParams,
}: {
  searchParams: Promise<{ utilero?: string }>;
}) {
  const session = await auth();
  if (!session?.user || !puedeVerSeccion(session.user, "utileros")) redirect("/");
  const puedeEditar = session.user.role === "ADMIN";
  const [{ utilero: utileroSeleccionado }, utileros] = await Promise.all([searchParams, listarUtileros(puedeEditar)]);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Equipo operativo"
        title="Utileros"
        description={puedeEditar ? "Consultá las tarifas, cotizaciones y el historial de eventos y tareas." : "Consultá el catálogo y las tarifas vigentes."}
        status={`${utileros.length} ${utileros.length === 1 ? "utilero" : "utileros"}`}
      />
      <UtilerosWorkspace puedeEditar={puedeEditar} initialUtileros={utileros} initialSelectedId={utileroSeleccionado} />
    </AppShell>
  );
}
