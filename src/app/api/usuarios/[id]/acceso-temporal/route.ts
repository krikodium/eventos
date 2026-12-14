import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { crearAccesoTemporal } from "@/lib/acceso-temporal";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, respuestaError } from "@/lib/errores-api";
import { permisosDe, resolvePermisos } from "@/lib/permisos";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { id } = await params;
  if (id === session.user.id) {
    return NextResponse.json(
      { error: "No podés restablecer tu propio acceso desde una sesión activa." },
      { status: 400 }
    );
  }

  const acceso = await crearAccesoTemporal();
  try {
    const usuario = await prisma.$transaction(async (tx) => {
      // Bloqueo y chequeo en la misma transacción: otro admin no puede darle
      // Finanzas al usuario entre el control y la entrega de la clave.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "EventosUsuario" WHERE "id" = ${id} FOR UPDATE`);
      const target = await tx.eventosUsuario.findUnique({
        where: { id },
        select: { id: true, email: true, name: true, activo: true, role: true, eventosPermisos: true },
      });
      if (!target) throw new ErrorNegocio(404, "Usuario no encontrado");
      if (!target.activo) throw new ErrorNegocio(409, "El usuario está desactivado: reactivalo antes de darle acceso");
      // La clave temporal vuelve en claro a quien la pide: restablecer el acceso de
      // alguien con Finanzas equivale a obtener Finanzas. Solo quien ya lo tiene.
      if (resolvePermisos(target.role, target.eventosPermisos).navReportes && !permisosDe(session.user)?.navReportes) {
        throw new ErrorNegocio(403, "Ese usuario ve Finanzas y Reportes: solo un administrador con ese permiso puede restablecer su acceso");
      }
      await tx.eventosUsuario.update({
        where: { id },
        data: {
          password: null,
          accesoTemporalHash: acceso.claveHash,
          accesoTemporalExpiraAt: acceso.expiraAt,
          accesoTemporalIntentos: 0,
          accesoTemporalBloqueadoHasta: null,
          authVersion: { increment: 1 },
        },
      });
      await registrarAuditoria(tx, {
        entidad: "USUARIO",
        entidadId: id,
        eventoId: null,
        usuarioId: session.user.id,
        accion: "EDITAR",
        detalle: { email: target.email, accion: "RESTABLECER_ACCESO", expiraAt: acceso.expiraAt },
      });
      return { id: target.id, email: target.email, name: target.name };
    });

    return NextResponse.json(
      {
        usuario,
        accesoTemporal: { clave: acceso.clave, expiraAt: acceso.expiraAt.toISOString() },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return respuestaError(err, "POST acceso temporal", "No se pudo restablecer el acceso");
  }
}
