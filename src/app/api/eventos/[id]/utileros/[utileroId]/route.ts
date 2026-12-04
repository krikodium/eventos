import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, respuestaError } from "@/lib/errores-api";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { bloquearEventoParaTareas } from "@/lib/tareas-utileros";

/**
 * Saca a un utilero de un evento: borra todas sus tareas (DiaUtilero) y su
 * fila de pagos (UtileroEnEvento) de ese evento, en una sola transacción y con
 * una fila de auditoría por cada registro borrado.
 *
 * Permiso: admin o `planillaUtilerosEliminar`. Si hay pagos cargados, se
 * exige lo mismo que al borrar una sola tarea o pago:
 * - transferencia o anticipo (en UtileroEnEvento o legacy en DiaUtilero):
 *   `planillaUtilerosRegistrarPagos`;
 * - efectivo (en cualquiera de las dos tablas): solo admin.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; utileroId: string }> }
) {
  try {
    const s = await sesionApi();
    exigirPermiso(
      s.isAdmin || s.permisos.planillaUtilerosEliminar,
      "No tenés permiso para sacar utileros del evento"
    );
    const { id: eventoId, utileroId } = await params;

    const borrados = await prisma.$transaction(async (tx) => {
      // Mismo bloqueo (fila del Evento) que el alta, la edición y la baja de
      // tareas: un pago cargado en paralelo no se cuela entre chequeo y borrado.
      await bloquearEventoParaTareas(tx, eventoId);
      const tareas = await tx.diaUtilero.findMany({ where: { eventoId, utileroId } });
      const pagos = await tx.utileroEnEvento.findUnique({
        where: { eventoId_utileroId: { eventoId, utileroId } },
      });
      if (tareas.length === 0 && !pagos) {
        throw new ErrorNegocio(404, "Ese utilero no está cargado en el evento");
      }
      const hayEfectivo =
        (pagos?.montoEfectivo ?? 0) > 0 || tareas.some((t) => (t.montoEfectivo ?? 0) > 0);
      const hayTransferencia =
        (pagos?.anticipo ?? 0) > 0 ||
        (pagos?.montoTransferencia ?? 0) > 0 ||
        tareas.some((t) => (t.montoTransferencia ?? 0) > 0);
      if (hayTransferencia) {
        exigirPermiso(
          s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos,
          "El utilero tiene pagos cargados: borrarlos requiere permiso para registrar pagos"
        );
      }
      if (hayEfectivo) {
        exigirPermiso(s.isAdmin, "El utilero tiene efectivo entregado: solo un administrador puede sacarlo del evento");
      }

      for (const t of tareas) {
        await registrarAuditoria(tx, {
          entidad: "DIA_UTILERO",
          entidadId: t.id,
          eventoId,
          usuarioId: s.usuarioId,
          accion: "ELIMINAR",
          detalle: t,
        });
      }
      if (pagos) {
        await registrarAuditoria(tx, {
          entidad: "UTILERO_EVENTO",
          entidadId: pagos.id,
          eventoId,
          usuarioId: s.usuarioId,
          accion: "ELIMINAR",
          detalle: pagos,
        });
        await tx.utileroEnEvento.delete({ where: { id: pagos.id } });
      }
      await tx.diaUtilero.deleteMany({ where: { id: { in: tareas.map((t) => t.id) } } });
      return { tareas: tareas.length, pagos: pagos ? 1 : 0 };
    });
    return NextResponse.json({ ok: true, borrados });
  } catch (err) {
    return respuestaError(err, "DELETE utilero del evento", "No se pudo sacar al utilero del evento");
  }
}
