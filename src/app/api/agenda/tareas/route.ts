import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { puedeProgramarPago, validarTareaAgenda } from "@/lib/agenda-tareas";
import { registrarAuditoria } from "@/lib/auditoria";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id || !session.user.permisos) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (session.user.sinVerificar) return NextResponse.json({ error: "No se pudo verificar la sesión" }, { status: 503 });
  const usuario = session.user;
  const validacion = validarTareaAgenda(await req.json().catch(() => null));
  if (!validacion.ok) return NextResponse.json({ error: validacion.error }, { status: 400 });
  const { datos } = validacion;
  if (datos.tipo !== "TAREA" && !puedeProgramarPago(usuario)) {
    return NextResponse.json({ error: "No tenés permiso para programar pagos" }, { status: 403 });
  }

  try {
    const tarea = await prisma.$transaction(async tx => {
      if (datos.eventoId && !(await tx.evento.findUnique({ where: { id: datos.eventoId }, select: { id: true } }))) return null;
      const tarea = await tx.agendaTarea.create({ data: { ...datos, creadoPorId: usuario.id } });
      await registrarAuditoria(tx, {
        entidad: "AGENDA_TAREA", entidadId: tarea.id, eventoId: tarea.eventoId, usuarioId: usuario.id,
        accion: "CREAR", detalle: { tipo: tarea.tipo, titulo: tarea.titulo, fecha: tarea.fecha },
      });
      return tarea;
    });
    return tarea ? NextResponse.json({ id: tarea.id }, { status: 201 }) : NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existente = await prisma.agendaTarea.findUnique({ where: { claveCreacion: datos.claveCreacion } });
      if (existente?.creadoPorId === usuario.id && existente.tipo === datos.tipo && existente.titulo === datos.titulo &&
        existente.eventoId === datos.eventoId && existente.fecha.getTime() === datos.fecha.getTime()) {
        return NextResponse.json({ id: existente.id });
      }
      return NextResponse.json({ error: "La solicitud ya se usó. Volvé a abrir el formulario" }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }
    console.error("POST agenda/tareas:", error);
    return NextResponse.json({ error: "No se pudo agendar la tarea" }, { status: 500 });
  }
}
