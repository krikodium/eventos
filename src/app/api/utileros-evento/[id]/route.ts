import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardarPagoUtilero, validarPagoUtilero } from "@/lib/pagos-utileros";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id || !session.user.permisos?.planillaUtilerosVerPagosDetalle) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const usuario = session.user;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Datos de pago inválidos" }, { status: 400 });
    }
    if (body.montoEfectivo !== undefined && usuario.role !== "ADMIN") {
      return NextResponse.json({ error: "Solo un administrador puede registrar efectivo entregado" }, { status: 403 });
    }
    const validacion = validarPagoUtilero(body);
    if (!validacion.ok) return NextResponse.json({ error: validacion.error }, { status: 400 });

    const pago = await prisma.$transaction(async tx => {
      const registro = await tx.utileroEnEvento.findUnique({ where: { id }, select: { eventoId: true } });
      if (!registro) return null;
      // Usa el mismo bloqueo que el alta/edición por evento y utilero del POST.
      await tx.$queryRaw`SELECT "id" FROM "Evento" WHERE "id" = ${registro.eventoId} FOR UPDATE`;
      const antes = await tx.utileroEnEvento.findUnique({ where: { id } });
      if (!antes) return null;
      return guardarPagoUtilero(tx, antes.eventoId, antes.utileroId, antes, validacion.datos, usuario.id);
    });
    return pago ? NextResponse.json(pago) : NextResponse.json({ error: "Pago de utilero no encontrado" }, { status: 404 });
  } catch (err) {
    console.error("PATCH utileros-evento:", err);
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}
