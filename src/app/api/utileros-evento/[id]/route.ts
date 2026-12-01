import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardarPagoUtilero, validarPagoUtilero } from "@/lib/pagos-utileros";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { bloquearEventoParaTareas } from "@/lib/tareas-utileros";

/**
 * Corrección de anticipo / transferencia / efectivo de un utilero en un evento (ARS).
 * Permiso: admin o `planillaUtilerosRegistrarPagos`; el efectivo, solo admin.
 * Para sacar al utilero del evento: DELETE /api/eventos/[id]/utileros/[utileroId].
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos, "No tenés permiso para registrar pagos a utileros");
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, ["anticipo", "montoTransferencia", "montoEfectivo"]);
    exigirPermiso(body.montoEfectivo === undefined || s.isAdmin, "Solo un administrador puede registrar efectivo entregado");
    const validacion = validarPagoUtilero(body);
    if (!validacion.ok) throw new ErrorNegocio(400, validacion.error);

    const pago = await prisma.$transaction(async (tx) => {
      const registro = await tx.utileroEnEvento.findUnique({ where: { id }, select: { eventoId: true } });
      if (!registro) throw new ErrorNegocio(404, "Pago de utilero no encontrado");
      // Mismo bloqueo (fila del Evento) que el POST y las tareas de utileros.
      await bloquearEventoParaTareas(tx, registro.eventoId);
      const antes = await tx.utileroEnEvento.findUnique({ where: { id } });
      if (!antes) throw new ErrorNegocio(404, "Pago de utilero no encontrado");
      return guardarPagoUtilero(tx, antes.eventoId, antes.utileroId, antes, validacion.datos, s.usuarioId);
    });
    return NextResponse.json(pago);
  } catch (err) {
    return respuestaError(err, "PATCH utileros-evento", "Error al actualizar el pago del utilero");
  }
}
