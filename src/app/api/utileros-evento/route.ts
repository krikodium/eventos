import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardarPagoUtilero, validarPagoUtilero } from "@/lib/pagos-utileros";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { bloquearEventoParaTareas } from "@/lib/tareas-utileros";

/**
 * Pagos a un utilero en un evento: anticipo, transferencia y efectivo. SIEMPRE ARS.
 * Permiso: admin o `planillaUtilerosRegistrarPagos` (ver no alcanza para escribir).
 *
 * Si ya existe la fila (evento, utilero), solo se tocan los campos presentes
 * en el body: antes un POST con un solo campo borraba los otros dos.
 */
export async function POST(req: Request) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos, "No tenés permiso para registrar pagos a utileros");
    const body = await leerBodyObjeto(req);
    soloCampos(body, ["eventoId", "utileroId", "anticipo", "montoTransferencia", "montoEfectivo"]);
    const { eventoId, utileroId } = body;
    if (typeof eventoId !== "string" || typeof utileroId !== "string" || !eventoId.trim() || !utileroId.trim()) {
      throw new ErrorNegocio(400, "Faltan eventoId o utileroId");
    }
    // El efectivo entregado en mano lo registra solo un administrador.
    exigirPermiso(body.montoEfectivo === undefined || s.isAdmin, "Solo un administrador puede registrar efectivo entregado");
    const validacion = validarPagoUtilero(body);
    if (!validacion.ok) throw new ErrorNegocio(400, validacion.error);

    const pago = await prisma.$transaction(async (tx) => {
      // Bloquea el evento: serializa también la primera carga, cuando aún no
      // existe la fila de pago (mismo lock que las tareas de utileros).
      await bloquearEventoParaTareas(tx, eventoId);
      const utilero = await tx.utilero.findUnique({ where: { id: utileroId }, select: { id: true } });
      if (!utilero) throw new ErrorNegocio(404, "Utilero no encontrado");
      const antes = await tx.utileroEnEvento.findUnique({ where: { eventoId_utileroId: { eventoId, utileroId } } });
      return guardarPagoUtilero(tx, eventoId, utileroId, antes, validacion.datos, s.usuarioId);
    });
    return NextResponse.json(pago);
  } catch (err) {
    return respuestaError(err, "POST utileros-evento", "Error al guardar el pago del utilero");
  }
}
