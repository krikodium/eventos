import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarProveedor } from "@/lib/proveedores-validacion";

export async function GET() {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const p = session.user.permisos;
  if (
    !p.navProveedores &&
    !p.cargaCompromisosProveedor &&
    !p.registrarPagosProveedorMovimiento &&
    !p.verMovimientosProveedorDetalle
  ) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const proveedores = await prisma.proveedorEvento.findMany({
    include: { rubro: true },
    orderBy: { nombre: "asc" },
  });
  return NextResponse.json(proveedores);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const v = validarProveedor(body, { parcial: false });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const rubro = await prisma.rubro.findUnique({ where: { id: v.datos.rubroId }, select: { id: true } });
    if (!rubro) return NextResponse.json({ error: "El rubro no existe" }, { status: 400 });
    const proveedor = await prisma.proveedorEvento.create({
      data: {
        nombre: v.datos.nombre!,
        rubroId: v.datos.rubroId!,
        contacto: v.datos.contacto ?? null,
        cuit: v.datos.cuit ?? null,
        razonSocial: v.datos.razonSocial ?? null,
      },
      include: { rubro: true },
    });
    return NextResponse.json(proveedor);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al crear proveedor" }, { status: 500 });
  }
}
