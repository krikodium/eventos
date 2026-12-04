import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { EventoForm } from "@/components/eventos/evento-form";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { fechaArgentina } from "@/lib/fechas";
import { PageHeader } from "@/components/layout/page-header";

export default async function EditarEventoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") redirect("/");

  const { id } = await params;
  const evento = await prisma.evento.findUnique({
    where: { id },
    include: {
      _count: {
      select: { ingresos: true, pagosProveedores: true, diasUtileros: true, cajaChica: true, utilerosEnEvento: true },
      },
    },
  });
  if (!evento) notFound();

  return (
    <AppShell>
      <Button href={"/eventos/" + id} variant="ghost" className="mb-3">← Volver al evento</Button>
      <PageHeader eyebrow="Eventos" title={`Editar ${evento.nombre}`} description="Actualizá los datos generales y comerciales sin modificar los movimientos ya registrados." />
      <EventoForm
        tieneMovimientos={Object.values(evento._count).some((n) => n > 0)}
        evento={{
          id: evento.id,
          nombre: evento.nombre,
          fecha: fechaArgentina(evento.fecha),
          fechaFin: evento.fechaFin ? fechaArgentina(evento.fechaFin) : undefined,
          tipo: evento.tipo,
          cliente: evento.cliente,
          estado: evento.estado,
          descripcion: evento.descripcion ?? undefined,
          organizadora: evento.organizadora ?? undefined,
          provincia: evento.provincia ?? undefined,
          localidad: evento.localidad ?? undefined,
          lugar: evento.lugar,
          direccion: evento.direccion,
          seguroBeneficiarios: evento.seguroBeneficiarios,
          seguroContacto: evento.seguroContacto,
          seguroRequisitos: evento.seguroRequisitos,
          presupuestoTotal: evento.presupuestoTotal ?? undefined,
          presupuestoNro: evento.presupuestoNro ?? undefined,
          formaPagoAcordada: evento.formaPagoAcordada ?? undefined,
          honorariosHC: evento.honorariosHC ?? undefined,
          viaticosArmado: evento.viaticosArmado ?? undefined,
        }}
      />
    </AppShell>
  );
}
