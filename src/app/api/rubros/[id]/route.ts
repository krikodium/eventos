import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
    if (!nombre) return NextResponse.json({ error: "El nombre es obligatorio" }, { status: 400 });
    if (nombre.length > 80) return NextResponse.json({ error: "Hasta 80 caracteres" }, { status: 400 });
    const rubro = await prisma.rubro.update({ where: { id }, data: { nombre } });
    return NextResponse.json(rubro);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") return NextResponse.json({ error: "Ya existe un rubro con ese nombre" }, { status: 409 });
      if (err.code === "P2025") return NextResponse.json({ error: "Rubro no encontrado" }, { status: 404 });
    }
    console.error("PATCH rubro:", err);
    return NextResponse.json({ error: "No se pudo renombrar el rubro" }, { status: 500 });
  }
}

/** Un rubro solo se elimina vacío: sin proveedores ni pagos clasificados en él. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const rubro = await prisma.rubro.findUnique({
      where: { id },
      select: { _count: { select: { proveedores: true, pagos: true } } },
    });
    if (!rubro) return NextResponse.json({ error: "Rubro no encontrado" }, { status: 404 });
    if (rubro._count.proveedores > 0 || rubro._count.pagos > 0) {
      return NextResponse.json(
        { error: "Tiene proveedores o pagos asociados: no se puede eliminar" },
        { status: 409 }
      );
    }
    await prisma.rubro.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE rubro:", err);
    return NextResponse.json({ error: "No se pudo eliminar el rubro" }, { status: 500 });
  }
}
