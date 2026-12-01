import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { parseDias, parseMontoNoNegativo, parseMontoOpcional } from "@/lib/metodos-pago";
import { actualizarTareaUtilero, bloquearEventoParaTareas, respuestaTarea } from "@/lib/tareas-utileros";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Corrección y baja de una tarea de utilero (montos en ARS).
 * - monto / dias: admin o `planillaUtilerosEditarTareas`.
 * - montoTransferencia (legacy): admin o `planillaUtilerosRegistrarPagos`; montoEfectivo: solo admin.
 * - DELETE: admin o `planillaUtilerosEliminar`.
 */

const CAMPOS = ["monto", "dias", "montoTransferencia", "montoEfectivo"] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    const p = s.permisos;
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, CAMPOS);
    const { monto, dias, montoTransferencia, montoEfectivo } = body;

    const data: { monto?: number; dias?: number; montoTransferencia?: number | null; montoEfectivo?: number | null } = {};
    if (monto != null && monto !== "") {
      exigirPermiso(s.isAdmin || p.planillaUtilerosEditarTareas);
      const m = parseMontoNoNegativo(monto);
      if (m === null) throw new ErrorNegocio(400, "Monto inválido");
      data.monto = m;
    }
    if (dias != null && dias !== "") {
      exigirPermiso(s.isAdmin || p.planillaUtilerosEditarTareas);
      const d = parseDias(dias);
      if (d === null) throw new ErrorNegocio(400, "Los días deben ser mayores a cero (de a medio día)");
      data.dias = d;
    }
    if (montoTransferencia !== undefined) {
      exigirPermiso(s.isAdmin || p.planillaUtilerosRegistrarPagos);
      const t = parseMontoOpcional(montoTransferencia);
      if (!t.ok) throw new ErrorNegocio(400, "Monto de transferencia inválido");
      data.montoTransferencia = t.valor ?? null;
    }
    if (montoEfectivo !== undefined) {
      exigirPermiso(s.isAdmin, "Solo un administrador puede registrar efectivo entregado");
      const e = parseMontoOpcional(montoEfectivo);
      if (!e.ok) throw new ErrorNegocio(400, "Monto en efectivo inválido");
      data.montoEfectivo = e.valor ?? null;
    }
    if (Object.keys(data).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    const referencia = await prisma.diaUtilero.findUnique({ where: { id }, select: { eventoId: true } });
    if (!referencia) throw new ErrorNegocio(404, "Tarea no encontrada");
    const tarea = await prisma.$transaction(async (tx) => {
      // Mismo bloqueo (fila del Evento) que el alta de tareas y los pagos.
      await bloquearEventoParaTareas(tx, referencia.eventoId);
      const anterior = await tx.diaUtilero.findUnique({ where: { id } });
      if (!anterior) throw new ErrorNegocio(404, "Tarea no encontrada");
      if ((anterior.tipo === "VIATICOS" || anterior.tipo === "EXTRA") && data.dias !== undefined && data.dias !== 1) {
        throw new ErrorNegocio(400, "Viáticos y extras se registran por tarea");
      }
      return actualizarTareaUtilero(tx, anterior, data, s.usuarioId);
    });
    return NextResponse.json(respuestaTarea(tarea, s.isAdmin || p.planillaUtilerosVerPagosDetalle));
  } catch (err) {
    return respuestaError(err, "PATCH dias-utilero", "Error al actualizar la tarea");
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosEliminar, "No tenés permiso para eliminar tareas de utileros");
    const { id } = await params;
    const referencia = await prisma.diaUtilero.findUnique({ where: { id }, select: { eventoId: true } });
    if (!referencia) throw new ErrorNegocio(404, "Tarea no encontrada");
    await prisma.$transaction(async (tx) => {
      // Mismo bloqueo (fila del Evento) que el alta y la edición de tareas.
      await bloquearEventoParaTareas(tx, referencia.eventoId);
      const actual = await tx.diaUtilero.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Tarea no encontrada");
      // Borrar la tarea borra sus pagos legacy: hace falta el permiso de cargarlos.
      if ((actual.montoTransferencia ?? 0) > 0) {
        exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos, "La tarea tiene una transferencia cargada: no tenés permiso para borrarla");
      }
      if ((actual.montoEfectivo ?? 0) > 0) {
        exigirPermiso(s.isAdmin, "La tarea tiene efectivo entregado: solo un administrador puede borrarla");
      }
      await registrarAuditoria(tx, {
        entidad: "DIA_UTILERO",
        entidadId: id,
        eventoId: actual.eventoId,
        usuarioId: s.usuarioId,
        accion: "ELIMINAR",
        detalle: actual,
      });
      await tx.diaUtilero.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaError(err, "DELETE dias-utilero", "No se pudo eliminar la tarea");
  }
}
