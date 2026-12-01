import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarEvento } from "@/lib/eventos-validacion";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, leerBodyObjeto, respuestaError } from "@/lib/errores-api";
import { sesionApi } from "@/lib/sesion-api";
import { bloquearFila } from "@/lib/bloqueos";

/** Detalle completo con movimientos: solo administradores. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const { id } = await params;
  const evento = await prisma.evento.findUnique({
    where: { id },
    include: {
      pagosProveedores: { include: { proveedor: true, rubro: true } },
      diasUtileros: { include: { utilero: true } },
      ingresos: true,
    },
  });
  if (!evento) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
  return NextResponse.json(evento);
}

/**
 * Edición de un evento.
 * - Admin: cualquier campo.
 * - Empleado: solo si el body trae ÚNICAMENTE campos que su permiso habilita:
 *   `tipoCambioUsd` con `eventoEditarTipoCambio` y/o `diasArmado` con
 *   `planillaUtilerosEditarDiasArmado`. Cualquier otro campo → 403.
 * Cada cambio deja una fila en RegistroAuditoria (entidad EVENTO) en la misma transacción.
 */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const s = await sesionApi();
    const { id } = await params;
    const body = await leerBodyObjeto(req);

    if (!s.isAdmin) {
      const habilitados = new Set<string>();
      if (s.permisos.eventoEditarTipoCambio) habilitados.add("tipoCambioUsd");
      if (s.permisos.planillaUtilerosEditarDiasArmado) habilitados.add("diasArmado");
      const claves = Object.keys(body);
      if (claves.length === 0 || claves.some((k) => !habilitados.has(k))) {
        throw new ErrorNegocio(403, "No autorizado");
      }
    }

    const v = validarEvento(body, { parcial: true });
    if (!v.ok) throw new ErrorNegocio(400, v.error);
    if (Object.keys(v.datos).length === 0) throw new ErrorNegocio(400, "No hay cambios");

    const evento = await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "Evento", id);
      const existe = await tx.evento.findUnique({ where: { id } });
      if (!existe) throw new ErrorNegocio(404, "Evento no encontrado");
      // Si solo cambia la fecha de fin, se compara contra la fecha guardada.
      const inicio = v.datos.fecha ?? existe.fecha;
      if (v.datos.fechaFin && v.datos.fechaFin < inicio) {
        throw new ErrorNegocio(400, "La fecha de fin no puede ser anterior a la del evento");
      }
      const actualizado = await tx.evento.update({ where: { id }, data: v.datos });
      const anterior = Object.fromEntries(
        Object.keys(v.datos).map((k) => [k, existe[k as keyof typeof existe]])
      );
      await registrarAuditoria(tx, {
        entidad: "EVENTO",
        entidadId: id,
        eventoId: id,
        usuarioId: s.usuarioId,
        accion: "EDITAR",
        detalle: { anterior, cambios: v.datos },
      });
      return actualizado;
    });
    // Un empleado solo recibe lo que editó: la fila completa trae montos
    // (presupuesto, honorarios, viáticos) que puede no tener permiso de ver.
    if (!s.isAdmin) {
      const visible = Object.fromEntries(
        Object.keys(v.datos).map((k) => [k, evento[k as keyof typeof evento]])
      );
      return NextResponse.json({ id: evento.id, ...visible });
    }
    return NextResponse.json(evento);
  } catch (err) {
    return respuestaError(err, "PUT evento", "No se pudo actualizar el evento");
  }
}

/**
 * Baja de un evento cargado por error. Solo sin movimientos de plata ni
 * utileros: un evento con historia no se borra, se pasa a otro estado.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const s = await sesionApi();
    if (!s.isAdmin) throw new ErrorNegocio(403, "No autorizado");
    const { id } = await params;
    await prisma.$transaction(async (tx) => {
      // Con el evento bloqueado, un movimiento cargado en paralelo no se
      // borra por cascada entre el conteo y el delete (la FK del alta espera).
      await bloquearFila(tx, "Evento", id);
      const evento = await tx.evento.findUnique({
        where: { id },
        include: {
          _count: {
            select: { ingresos: true, pagosProveedores: true, diasUtileros: true, cajaChica: true, utilerosEnEvento: true },
          },
        },
      });
      if (!evento) throw new ErrorNegocio(404, "Evento no encontrado");
      const { _count: c, ...fila } = evento;
      if (c.ingresos + c.pagosProveedores + c.diasUtileros + c.cajaChica + c.utilerosEnEvento > 0) {
        throw new ErrorNegocio(409, "El evento tiene cobros, pagos, utileros o caja chica: no se puede eliminar");
      }
      await registrarAuditoria(tx, {
        entidad: "EVENTO",
        entidadId: id,
        eventoId: id,
        usuarioId: s.usuarioId,
        accion: "ELIMINAR",
        detalle: fila,
      });
      // Los presupuestos vinculados quedan como libres (onDelete: SetNull).
      await tx.evento.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaError(err, "DELETE evento", "No se pudo eliminar el evento");
  }
}
