import { NextResponse } from "next/server";
import { puedeEditarTareaAgenda } from "@/lib/agenda-tareas";
import { registrarAuditoria } from "@/lib/auditoria";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id || !session.user.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (session.user.sinVerificar) return NextResponse.json({ error: "No se pudo verificar la sesión" }, { status: 503 });
  const usuario = session.user;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (typeof body?.completada !== "boolean") return NextResponse.json({ error: "Estado de tarea inválido" }, { status: 400 });
  const completada: boolean = body.completada;

  try {
    const tarea = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "AgendaTarea" WHERE "id" = ${id} FOR NO KEY UPDATE`;
      const anterior = await tx.agendaTarea.findUnique({ where: { id } });
      if (!anterior || !puedeEditarTareaAgenda(usuario, anterior)) return null;
      if (completada === Boolean(anterior.completadaAt)) return anterior;
      const posterior = await tx.agendaTarea.update({ where: { id }, data: { completadaAt: completada ? new Date() : null } });
      await registrarAuditoria(tx, {
        entidad: "AGENDA_TAREA", entidadId: id, eventoId: anterior.eventoId, usuarioId: usuario.id,
        accion: "EDITAR", detalle: { tipo: anterior.tipo, antes: anterior.completadaAt, despues: posterior.completadaAt },
      });
      return posterior;
    });
    return tarea ? NextResponse.json({ id: tarea.id, completada }) : NextResponse.json({ error: "Tarea no encontrada" }, { status: 404 });
  } catch (error) {
    console.error("PATCH agenda/tareas:", error);
    return NextResponse.json({ error: "No se pudo actualizar la tarea" }, { status: 500 });
  }
}
