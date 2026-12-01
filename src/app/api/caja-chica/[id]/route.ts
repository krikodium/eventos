import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarAuditoria } from "@/lib/auditoria";
import { bloquearFila } from "@/lib/bloqueos";
import { CAJA_SENTIDO_EGRESO, CAJA_SENTIDO_INGRESO } from "@/lib/caja-chica-pesos";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { textoOpcional, validarEdicionMovimiento } from "@/lib/movimientos-edicion";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Corrección y baja de un movimiento de caja chica.
 * Permiso: admin o `cajaChicaEditar` (cargar sigue siendo `cajaChicaVer`).
 * Cada cambio deja una fila en RegistroAuditoria dentro de la misma transacción.
 */

const CAMPOS = [
  "monto",
  "metodoPago",
  "tipoCambio",
  "fecha",
  "concepto",
  "sentido",
  "empleadaEncargada",
] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.cajaChicaEditar, "No tenés permiso para corregir caja chica");
    const { id } = await params;
    const body = await leerBodyObjeto(req);
    soloCampos(body, CAMPOS);
    if (Object.keys(body).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    const actualizado = await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "CajaChicaEvento", id);
      const actual = await tx.cajaChicaEvento.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Movimiento de caja no encontrado");
      const { cambios } = validarEdicionMovimiento(body, actual, { admiteFactura: false });
      const data: typeof cambios & { sentido?: string; empleadaEncargada?: string } = { ...cambios };
      if (Object.hasOwn(body, "sentido")) {
        if (body.sentido !== CAJA_SENTIDO_INGRESO && body.sentido !== CAJA_SENTIDO_EGRESO) {
          throw new ErrorNegocio(400, "Sentido de caja inválido");
        }
        data.sentido = body.sentido;
      }
      if (Object.hasOwn(body, "empleadaEncargada")) {
        const quien = textoOpcional(body.empleadaEncargada, "empleadaEncargada", 120);
        if (!quien) throw new ErrorNegocio(400, "Falta quién carga el movimiento de caja");
        data.empleadaEncargada = quien;
      }
      const nuevo = await tx.cajaChicaEvento.update({ where: { id }, data });
      await registrarAuditoria(tx, {
        entidad: "CAJA_CHICA",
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
    return respuestaError(err, "PATCH caja chica", "No se pudo corregir el movimiento de caja");
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    exigirPermiso(s.isAdmin || s.permisos.cajaChicaEditar, "No tenés permiso para eliminar caja chica");
    const { id } = await params;
    await prisma.$transaction(async (tx) => {
      await bloquearFila(tx, "CajaChicaEvento", id);
      const actual = await tx.cajaChicaEvento.findUnique({ where: { id } });
      if (!actual) throw new ErrorNegocio(404, "Movimiento de caja no encontrado");
      await registrarAuditoria(tx, {
        entidad: "CAJA_CHICA",
        entidadId: id,
        eventoId: actual.eventoId,
        usuarioId: s.usuarioId,
        accion: "ELIMINAR",
        detalle: actual,
      });
      await tx.cajaChicaEvento.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaError(err, "DELETE caja chica", "No se pudo eliminar el movimiento de caja");
  }
}
