import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fechaDesdeInput } from "@/lib/fechas";
import { revalidatePath } from "next/cache";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  // Impide que otra web dispare una eliminación usando la sesión del navegador.
  if (req.headers.get("origin") !== new URL(req.url).origin) {
    return NextResponse.json({ error: "Origen no autorizado" }, { status: 403 });
  }

  const { id } = await params;
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Identificador inválido" }, { status: 400 });
  }

  try {
    const presupuesto = await prisma.presupuesto.findUnique({
      where: { id },
      select: { eventoId: true },
    });
    if (!presupuesto) {
      return NextResponse.json({ error: "Presupuesto no encontrado" }, { status: 404 });
    }
    if (presupuesto.eventoId !== null) {
      return NextResponse.json({ error: "No se puede eliminar un presupuesto vinculado a un evento" }, { status: 409 });
    }

    // La condición se repite en la escritura para cubrir una vinculación concurrente.
    // Las relaciones Cascade eliminan sectores y líneas en la misma operación.
    const resultado = await prisma.presupuesto.deleteMany({ where: { id, eventoId: null } });
    if (resultado.count === 0) {
      return NextResponse.json({ error: "El presupuesto cambió o ya fue eliminado. Actualizá la lista." }, { status: 409 });
    }

    console.info(JSON.stringify({
      accion: "presupuesto.eliminado",
      presupuestoId: id,
      usuarioId: session.user.id,
      fecha: new Date().toISOString(),
    }));
    revalidatePath("/presupuestos");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error al eliminar presupuesto", err);
    return NextResponse.json({ error: "No se pudo eliminar el presupuesto" }, { status: 500 });
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const isAdmin = session.user.role === "ADMIN";
  if (!isAdmin && !session.user.permisos.navPresupuestos) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const presupuesto = await prisma.presupuesto.findUnique({ where: { id } });
    if (!presupuesto) return NextResponse.json({ error: "Presupuesto no encontrado" }, { status: 404 });
    return NextResponse.json(presupuesto);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al obtener presupuesto" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const {
      empresa, cliente, evento, fecha, validez, presupuestoNro, formaPago,
      total, items, estadoEvento,
      honorariosTipo, honorariosMonto, honorariosConcepto,
      cargasSocialesPct, impuestosPct,
    } = body;

    const fechaPresupuesto = fecha !== undefined ? fechaDesdeInput(fecha) : undefined;
    if (fechaPresupuesto === null) {
      return NextResponse.json({ error: "La fecha del presupuesto no es válida" }, { status: 400 });
    }

    const presupuesto = await prisma.presupuesto.update({
      where: { id },
      data: {
        ...(empresa !== undefined && { empresa: empresa || null }),
        ...(cliente !== undefined && { cliente }),
        ...(evento !== undefined && { evento }),
        ...(fechaPresupuesto && { fecha: fechaPresupuesto }),
        ...(validez !== undefined && { validez: Number(validez) > 0 ? Number(validez) : 15 }),
        ...(presupuestoNro !== undefined && { presupuestoNro: presupuestoNro || null }),
        ...(formaPago !== undefined && { formaPago: formaPago || null }),
        ...(total !== undefined && { total: Number(total) || 0 }),
        ...(items !== undefined && Array.isArray(items) && { items }),
        ...(estadoEvento !== undefined && {
          estadoEvento: ["BORRADOR", "CONFIRMADO", "EN_CURSO"].includes(estadoEvento)
            ? estadoEvento
            : "BORRADOR",
        }),
        ...(honorariosTipo !== undefined && { honorariosTipo: honorariosTipo === "FIJO" ? "FIJO" : "PORCENTAJE" }),
        ...(honorariosMonto !== undefined && { honorariosMonto: Number(honorariosMonto) || 0 }),
        ...(honorariosConcepto !== undefined && { honorariosConcepto: honorariosConcepto || "Honorarios HC" }),
        ...(cargasSocialesPct !== undefined && { cargasSocialesPct: Number(cargasSocialesPct) || 0 }),
        ...(impuestosPct !== undefined && { impuestosPct: Number(impuestosPct) || 0 }),
      },
    });

    return NextResponse.json(presupuesto);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al actualizar presupuesto" }, { status: 500 });
  }
}
