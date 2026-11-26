import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { bloquearFila } from "@/lib/bloqueos";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { parseMontoOpcional } from "@/lib/metodos-pago";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";
import { metodosPagoUtilero } from "@/lib/utileros-evento";

/**
 * Corrección de anticipo / transferencia / efectivo de un utilero en un evento (ARS).
 * Permiso: admin o `planillaUtilerosRegistrarPagos`.
 * Para sacar al utilero del evento: DELETE /api/eventos/[id]/utileros/[utileroId].
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.planillaUtilerosRegistrarPagos, "No tenés permiso para registrar pagos a utileros");
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, ["anticipo", "montoTransferencia", "montoEfectivo"]);
    const { anticipo, montoTransferencia, montoEfectivo } = body;

    const cambios: { anticipo?: number; montoTransferencia?: number | null; montoEfectivo?: number | null } = {};
    for (const [campo, valor] of Object.entries({ anticipo, montoTransferencia, montoEfectivo })) {
      const r = parseMontoOpcional(valor);
      if (!r.ok) throw new ErrorNegocio(400, "Algún monto no es válido");
      if (r.valor === undefined) continue;
      if (campo === "anticipo") cambios.anticipo = r.valor ?? 0;
      else if (campo === "montoTransferencia") cambios.montoTransferencia = r.valor;
      else cambios.montoEfectivo = r.valor;
    }
    if (Object.keys(cambios).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    const resultado = await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "UtileroEnEvento", id);
      const actual = await tx.utileroEnEvento.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Registro no encontrado");
      const montos = {
        montoTransferencia:
          cambios.montoTransferencia !== undefined ? cambios.montoTransferencia : actual.montoTransferencia,
        montoEfectivo: cambios.montoEfectivo !== undefined ? cambios.montoEfectivo : actual.montoEfectivo,
      };
      const data = { ...cambios, ...metodosPagoUtilero(montos) };
      const nuevo = await tx.utileroEnEvento.update({ where: { id }, data });
      await registrarAuditoria(tx, {
        entidad: "UTILERO_EVENTO",
        entidadId: id,
        eventoId: actual.eventoId,
        usuarioId: s.usuarioId,
        accion: "EDITAR",
        detalle: { anterior: actual, cambios: data },
      });
      return nuevo;
    });
    return NextResponse.json(resultado);
  } catch (err) {
    return respuestaError(err, "PATCH utileros-evento", "Error al actualizar el pago del utilero");
  }
}
