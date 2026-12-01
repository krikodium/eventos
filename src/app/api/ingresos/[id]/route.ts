import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { bloquearFila } from "@/lib/bloqueos";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { esTipoIngresoValido } from "@/lib/ingresos";
import { validarEdicionMovimiento } from "@/lib/movimientos-edicion";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Corrección y baja de un cobro al cliente. Solo administradores: el alta de
 * cobros también es solo admin (lote de /api/eventos/[id]/movimientos).
 * Cada cambio deja una fila en RegistroAuditoria dentro de la misma transacción.
 */

const CAMPOS = ["monto", "metodoPago", "tipoCambio", "fecha", "concepto", "numeroFactura", "tipo"] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin, "Solo un administrador puede corregir cobros");
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, CAMPOS);
    if (Object.keys(body).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    const actualizado = await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "Ingreso", id);
      const actual = await tx.ingreso.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Cobro no encontrado");
      const { cambios } = validarEdicionMovimiento(body, actual, { admiteFactura: true });
      const data: typeof cambios & { tipo?: string } = { ...cambios };
      if (Object.hasOwn(body, "tipo")) {
        if (!esTipoIngresoValido(body.tipo)) throw new ErrorNegocio(400, "Tipo de cobro inválido");
        data.tipo = body.tipo;
      }
      const nuevo = await tx.ingreso.update({ where: { id }, data });
      await registrarAuditoria(tx, {
        entidad: "INGRESO",
        entidadId: id,
        eventoId: actual.eventoId,
        usuarioId: s.usuarioId,
        accion: "EDITAR",
        detalle: { anterior: actual, cambios: data },
      });
      return nuevo;
    });
    return NextResponse.json(actualizado);
  } catch (err) {
    return respuestaError(err, "PATCH ingreso", "No se pudo corregir el cobro");
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin, "Solo un administrador puede eliminar cobros");
    const { id } = await params;
    await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "Ingreso", id);
      const actual = await tx.ingreso.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Cobro no encontrado");
      await registrarAuditoria(tx, {
        entidad: "INGRESO",
        entidadId: id,
        eventoId: actual.eventoId,
        usuarioId: s.usuarioId,
        accion: "ELIMINAR",
        detalle: actual,
      });
      await tx.ingreso.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaError(err, "DELETE ingreso", "No se pudo eliminar el cobro");
  }
}
