import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarEvento } from "@/lib/eventos-validacion";

/** Detalle completo con movimientos: solo administradores. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  const evento = await prisma.evento.findUnique({
    where: { id },
    include: {
      pagosProveedores: { include: { proveedor: true, rubro: true } },
      diasUtileros: { include: { utilero: true } },
      ingresos: true,
    },
  });
  if (!evento) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
  return NextResponse.json(evento);
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  try {
    const body = await req.json().catch(() => ({}));
    const v = validarEvento(body, { parcial: true });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    if (Object.keys(v.datos).length === 0) {
      return NextResponse.json({ error: "No hay cambios" }, { status: 400 });
    }
    const existe = await prisma.evento.findUnique({ where: { id }, select: { fecha: true } });
    if (!existe) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    // Si solo cambia la fecha de fin, se compara contra la fecha guardada.
    const inicio = v.datos.fecha ?? existe.fecha;
    if (v.datos.fechaFin && v.datos.fechaFin < inicio) {
      return NextResponse.json(
        { error: "La fecha de fin no puede ser anterior a la del evento" },
        { status: 400 }
      );
    }
    const evento = await prisma.evento.update({ where: { id }, data: v.datos });
    return NextResponse.json(evento);
  } catch (err) {
    console.error("PUT evento:", err);
    return NextResponse.json({ error: "No se pudo actualizar el evento" }, { status: 500 });
  }
}

/**
 * Baja de un evento cargado por error. Solo sin movimientos de plata ni
 * utileros: un evento con historia no se borra, se pasa a otro estado.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const evento = await prisma.evento.findUnique({
      where: { id },
      select: {
        _count: {
          select: { ingresos: true, pagosProveedores: true, diasUtileros: true, cajaChica: true, utilerosEnEvento: true },
        },
      },
    });
    if (!evento) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    const c = evento._count;
    if (c.ingresos + c.pagosProveedores + c.diasUtileros + c.cajaChica + c.utilerosEnEvento > 0) {
      return NextResponse.json(
        { error: "El evento tiene cobros, pagos, utileros o caja chica: no se puede eliminar" },
        { status: 409 }
      );
    }
    // Los presupuestos vinculados quedan como libres (onDelete: SetNull).
    await prisma.evento.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE evento:", err);
    return NextResponse.json({ error: "No se pudo eliminar el evento" }, { status: 500 });
  }
}
