import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Convierte un presupuesto libre en evento y los deja vinculados.
 *
 * Antes creaba el evento pero no vinculaba el presupuesto: quedaba "libre" y
 * cada click creaba otro evento. Ahora, si ya tiene evento, devuelve ese.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const evento = await prisma.$transaction(async (tx) => {
      const presupuesto = await tx.presupuesto.findUnique({ where: { id } });
      if (!presupuesto) return null;
      if (presupuesto.eventoId) {
        const existente = await tx.evento.findUnique({ where: { id: presupuesto.eventoId } });
        if (existente) return existente;
      }
      const creado = await tx.evento.create({
        data: {
          nombre: presupuesto.evento,
          fecha: presupuesto.fecha,
          tipo: "PARTICULAR",
          cliente: presupuesto.cliente,
          estado: presupuesto.estadoEvento,
          organizadora: presupuesto.empresa || null,
          presupuestoTotal: presupuesto.total,
          presupuestoNro: presupuesto.presupuestoNro || null,
          formaPagoAcordada: presupuesto.formaPago || null,
        },
      });
      await tx.presupuesto.update({ where: { id }, data: { eventoId: creado.id } });
      return creado;
    });

    if (!evento) return NextResponse.json({ error: "Presupuesto no encontrado" }, { status: 404 });
    return NextResponse.json(evento);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al crear evento desde presupuesto" }, { status: 500 });
  }
}
