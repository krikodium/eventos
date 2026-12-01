import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardarPagoUtilero, validarPagoUtilero } from "@/lib/pagos-utileros";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id || !session.user.permisos?.planillaUtilerosVerPagosDetalle) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const usuario = session.user;

  try {
    const body = await req.json().catch(() => null);
    const { eventoId, utileroId } = body ?? {};
    if (typeof eventoId !== "string" || !eventoId.trim() || typeof utileroId !== "string" || !utileroId.trim()) {
      return NextResponse.json({ error: "Faltan eventoId o utileroId" }, { status: 400 });
    }
    if (body.montoEfectivo !== undefined && usuario.role !== "ADMIN") {
      return NextResponse.json({ error: "Solo un administrador puede registrar efectivo entregado" }, { status: 403 });
    }
    const validacion = validarPagoUtilero(body);
    if (!validacion.ok) return NextResponse.json({ error: validacion.error }, { status: 400 });

    const pago = await prisma.$transaction(async tx => {
      // Bloquea también la primera carga, cuando aún no existe una fila de pago.
      const evento = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Evento" WHERE "id" = ${eventoId} FOR UPDATE`;
      if (!evento.length) return null;
      const utilero = await tx.utilero.findUnique({ where: { id: utileroId }, select: { id: true } });
      if (!utilero) return null;
      const antes = await tx.utileroEnEvento.findUnique({ where: { eventoId_utileroId: { eventoId, utileroId } } });
      return guardarPagoUtilero(tx, eventoId, utileroId, antes, validacion.datos, usuario.id);
    });
    return pago ? NextResponse.json(pago) : NextResponse.json({ error: "Evento o utilero no encontrado" }, { status: 404 });
  } catch (err) {
    console.error("POST utileros-evento:", err);
    return NextResponse.json({ error: "Error al guardar" }, { status: 500 });
  }
}
