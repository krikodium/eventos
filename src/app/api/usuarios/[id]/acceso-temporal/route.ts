import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { crearAccesoTemporal } from "@/lib/acceso-temporal";
import { registrarAuditoria } from "@/lib/auditoria";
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

  const target = await prisma.eventosUsuario.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, activo: true, role: true, eventosPermisos: true },
  });
  if (!target) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
  if (!target.activo) {
    return NextResponse.json({ error: "El usuario está desactivado: reactivalo antes de darle acceso" }, { status: 409 });
  }
  // La clave temporal vuelve en claro a quien la pide: restablecer el acceso de
  // alguien con Finanzas equivale a obtener Finanzas. Solo quien ya lo tiene.
  if (resolvePermisos(target.role, target.eventosPermisos).navReportes && !permisosDe(session.user)?.navReportes) {
    return NextResponse.json(
      { error: "Ese usuario ve Finanzas y Reportes: solo un administrador con ese permiso puede restablecer su acceso" },
      { status: 403 }
    );
  }

  const acceso = await crearAccesoTemporal();
  await prisma.$transaction(async (tx) => {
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
  });

  return NextResponse.json(
    {
      usuario: target,
      accesoTemporal: { clave: acceso.clave, expiraAt: acceso.expiraAt.toISOString() },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
