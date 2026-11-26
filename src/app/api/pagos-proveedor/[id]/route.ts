import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarFechaLimite } from "@/lib/fechas";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const perm = session.user.permisos;

  try {
    const { id } = await params;
    const row = await prisma.pagoProveedor.findUnique({
      where: { id },
      include: { _count: { select: { pagosHijos: true } } },
    });
    if (!row) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

    async function eliminarConHistorial() {
      await prisma.$transaction(async (tx) => {
        await tx.pagoProveedorAuditoria.create({ data: {
          pagoId: id, usuarioId: session!.user.id, accion: "ELIMINAR", detalle: JSON.stringify(row),
        } });
        await tx.pagoProveedor.delete({ where: { id } });
      });
    }
    if (row.rol === ROL_MOVIMIENTO) {
      if (!perm.eliminarPagosProveedor) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
      }
      await eliminarConHistorial();
      return NextResponse.json({ ok: true });
    }

    // COMPROMISO
    if (row._count.pagosHijos > 0) {
      return NextResponse.json(
        { error: "No se puede eliminar: hay pagos registrados sobre este compromiso" },
        { status: 400 }
      );
    }
    if (perm.eliminarPagosProveedor) {
      await eliminarConHistorial();
      return NextResponse.json({ ok: true });
    }
    if (perm.cargaCompromisosProveedor) {
      await eliminarConHistorial();
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al eliminar" }, { status: 500 });
  }
}

/** Solo cambia la fecha límite; no modifica montos ni fechas de pagos realizados. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!session.user.permisos.cargaCompromisosProveedor) {
    return NextResponse.json({ error: "No tenés permiso para editar cotizaciones" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || !("fechaVencimiento" in body)) return NextResponse.json({ error: "Falta la fecha límite" }, { status: 400 });
    const limite = validarFechaLimite(body.fechaVencimiento);
    if (!limite.ok) return NextResponse.json({ error: "Fecha límite inválida" }, { status: 400 });
    const fecha = limite.fecha;
    const resultado = await prisma.$transaction(async (tx) => {
      const row = await tx.pagoProveedor.findUnique({ where: { id } });
      if (!row || row.rol !== ROL_COMPROMISO) return null;
      await tx.pagoProveedor.update({ where: { id }, data: { fechaVencimiento: fecha } });
      await tx.pagoProveedorAuditoria.create({ data: {
        pagoId: id, usuarioId: session.user.id, accion: "VENCIMIENTO",
        detalle: JSON.stringify({ eventoId: row.eventoId, anterior: row.fechaVencimiento, nueva: fecha }),
      } });
      return true;
    });
    if (!resultado) return NextResponse.json({ error: "Cotización no encontrada" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH vencimiento:", err);
    return NextResponse.json({ error: "No se pudo guardar la fecha límite" }, { status: 500 });
  }
}
