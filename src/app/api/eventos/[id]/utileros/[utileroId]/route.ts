import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { ErrorNegocio, respuestaError } from "@/lib/errores-api";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Saca a un utilero de un evento: borra todas sus tareas (DiaUtilero) y su
 * fila de pagos (UtileroEnEvento) de ese evento, en una sola transacción y con
 * una fila de auditoría por cada registro borrado.
 *
 * Permiso: admin o `planillaUtilerosEliminar`. Si el utilero tiene pagos
 * cargados (anticipo, transferencia o efectivo), además hace falta
 * `planillaUtilerosRegistrarPagos`: borrar un pago es tocar pagos.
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
      // Bloqueo primero: un pago cargado en paralelo no puede colarse entre el
      // chequeo de permisos y el borrado.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "UtileroEnEvento" WHERE "eventoId" = ${eventoId} AND "utileroId" = ${utileroId} FOR UPDATE`
      );
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "DiaUtilero" WHERE "eventoId" = ${eventoId} AND "utileroId" = ${utileroId} ORDER BY "id" FOR UPDATE`
      );
      const tareas = await tx.diaUtilero.findMany({ where: { eventoId, utileroId } });
      const pagos = await tx.utileroEnEvento.findUnique({
        where: { eventoId_utileroId: { eventoId, utileroId } },
      });
      if (tareas.length === 0 && !pagos) {
        throw new ErrorNegocio(404, "Ese utilero no está cargado en el evento");
      }
      const tienePagos =
        !!pagos && (pagos.anticipo > 0 || (pagos.montoTransferencia ?? 0) > 0 || (pagos.montoEfectivo ?? 0) > 0);
      if (tienePagos && !(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos)) {
        throw new ErrorNegocio(403, "El utilero tiene pagos cargados: borrarlos requiere permiso para registrar pagos");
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
