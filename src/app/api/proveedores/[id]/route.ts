import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validarProveedor } from "@/lib/proveedores-validacion";

/** Edición de un proveedor. Cambiar el rubro NO reclasifica pagos ya hechos. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const v = validarProveedor(body, { parcial: true });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    if (Object.keys(v.datos).length === 0) {
      return NextResponse.json({ error: "No hay cambios" }, { status: 400 });
    }
    if (v.datos.rubroId) {
      const rubro = await prisma.rubro.findUnique({ where: { id: v.datos.rubroId }, select: { id: true } });
      if (!rubro) return NextResponse.json({ error: "El rubro no existe" }, { status: 400 });
    }
    const existe = await prisma.proveedorEvento.findUnique({ where: { id }, select: { id: true } });
    if (!existe) return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });

    const proveedor = await prisma.proveedorEvento.update({
      where: { id },
      data: v.datos,
      include: { rubro: true },
    });
    return NextResponse.json(proveedor);
  } catch (err) {
    console.error("PATCH proveedor:", err);
    return NextResponse.json({ error: "No se pudo actualizar el proveedor" }, { status: 500 });
  }
}

/** Solo se elimina un proveedor sin pagos ni cotizaciones: sino se perdería historia. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const proveedor = await prisma.proveedorEvento.findUnique({
      where: { id },
      select: { _count: { select: { pagos: true } } },
    });
    if (!proveedor) return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });
    if (proveedor._count.pagos > 0) {
      return NextResponse.json(
        { error: "Tiene pagos o cotizaciones registrados: no se puede eliminar" },
        { status: 409 }
      );
    }
    // Las líneas de presupuesto que lo referencian quedan sin proveedor (onDelete: SetNull).
    await prisma.proveedorEvento.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE proveedor:", err);
    return NextResponse.json({ error: "No se pudo eliminar el proveedor" }, { status: 500 });
  }
}
