import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorJson, exigirAdmin, idValido, leerObjeto } from "@/lib/presupuestos/api";
import { registrarAuditoria } from "@/lib/presupuestos/auditoria";
import { bloquearPresupuesto, estadoEdicion, recalcularTotales, TotalFueraDeRango } from "@/lib/presupuestos/totales";
import { validarLinea } from "@/lib/presupuestos/validar-linea";

type Ctx = { params: Promise<{ lineaId: string }> };

/** Valores guardados como Float: se llevan a 2 decimales antes de revalidar. */
const a2 = (n: number) => Math.round(n * 100) / 100;

export async function PATCH(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { lineaId } = await params;
  if (!idValido(lineaId)) return errorJson("Identificador inválido", 400);

  const body = await leerObjeto(req);
  if (!body) return errorJson("Pedido inválido", 400);

  try {
    const base = await prisma.presupuestoLinea.findUnique({
      where: { id: lineaId },
      select: { presupuestoId: true },
    });
    if (!base) return errorJson("Línea no encontrada", 404);

    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, base.presupuestoId))) return { error: "linea" as const };
      if ((await estadoEdicion(tx, base.presupuestoId)) === "pendiente") {
        return { error: "validacion" as const, mensaje: "Convertí el presupuesto viejo antes de editarlo" };
      }
      const actual = await tx.presupuestoLinea.findUnique({ where: { id: lineaId } });
      if (!actual) return { error: "linea" as const };

      // Se revalida la línea completa (lo guardado + lo que llega): así un
      // PATCH parcial no puede dejar un estado inválido en la base.
      const validacion = validarLinea({
        item: "item" in body ? body.item : actual.item,
        descripcion: "descripcion" in body ? body.descripcion : actual.descripcion,
        cantidad: "cantidad" in body ? body.cantidad : a2(actual.cantidad),
        costoUnitario: "costoUnitario" in body ? body.costoUnitario : a2(actual.costoUnitario),
        precioUnitario: "precioUnitario" in body ? body.precioUnitario : a2(actual.precioUnitario),
        moneda: "moneda" in body ? body.moneda : actual.moneda,
        canalPago: "canalPago" in body ? body.canalPago : actual.canalPago,
        proveedorId: "proveedorId" in body ? body.proveedorId : actual.proveedorId,
        aprobadoCliente: "aprobadoCliente" in body ? body.aprobadoCliente : actual.aprobadoCliente,
        deshabilitado: "deshabilitado" in body ? body.deshabilitado : actual.deshabilitado,
      });
      if (!validacion.ok) return { error: "validacion" as const, mensaje: validacion.error };

      if (validacion.linea.proveedorId && validacion.linea.proveedorId !== actual.proveedorId) {
        const proveedor = await tx.proveedorEvento.findUnique({
          where: { id: validacion.linea.proveedorId },
          select: { id: true },
        });
        if (!proveedor) return { error: "validacion" as const, mensaje: "Proveedor inexistente" };
      }

      const linea = await tx.presupuestoLinea.update({
        where: { id: lineaId },
        data: validacion.linea,
        include: { proveedor: { select: { id: true, nombre: true } } },
      });
      await registrarAuditoria(tx, {
        presupuestoId: actual.presupuestoId,
        usuarioId: guarda.session.user.id,
        accion: "linea.editada",
        detalle: {
          lineaId,
          antes: {
            item: actual.item,
            cantidad: actual.cantidad,
            costoUnitario: actual.costoUnitario,
            precioUnitario: actual.precioUnitario,
            moneda: actual.moneda,
            canalPago: actual.canalPago,
            proveedorId: actual.proveedorId,
            deshabilitado: actual.deshabilitado,
          },
          despues: validacion.linea,
        },
      });
      const totales = await recalcularTotales(tx, actual.presupuestoId);
      return { linea, totales };
    });

    if ("error" in resultado) {
      return resultado.error === "linea"
        ? errorJson("Línea no encontrada", 404)
        : errorJson(resultado.mensaje ?? "Línea inválida", 400);
    }
    return NextResponse.json(resultado);
  } catch (err) {
    if (err instanceof TotalFueraDeRango) return errorJson(err.message, 400);
    console.error("PATCH linea:", err);
    return errorJson("No se pudo actualizar la línea", 500);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const guarda = await exigirAdmin(req, { escritura: true });
  if (!guarda.ok) return guarda.respuesta;

  const { lineaId } = await params;
  if (!idValido(lineaId)) return errorJson("Identificador inválido", 400);

  try {
    const base = await prisma.presupuestoLinea.findUnique({
      where: { id: lineaId },
      select: { presupuestoId: true },
    });
    if (!base) return errorJson("Línea no encontrada", 404);

    const totales = await prisma.$transaction(async (tx) => {
      if (!(await bloquearPresupuesto(tx, base.presupuestoId))) return null;
      if ((await estadoEdicion(tx, base.presupuestoId)) === "pendiente") return "pendiente" as const;
      const actual = await tx.presupuestoLinea.findUnique({
        where: { id: lineaId },
        select: {
          sectorId: true,
          item: true,
          cantidad: true,
          costoUnitario: true,
          precioUnitario: true,
          moneda: true,
          proveedorId: true,
        },
      });
      if (!actual) return null;

      await tx.presupuestoLinea.delete({ where: { id: lineaId } });
      await registrarAuditoria(tx, {
        presupuestoId: base.presupuestoId,
        usuarioId: guarda.session.user.id,
        accion: "linea.eliminada",
        detalle: { lineaId, ...actual },
      });
      return recalcularTotales(tx, base.presupuestoId);
    });

    if (!totales) return errorJson("Línea no encontrada", 404);
    if (totales === "pendiente") return errorJson("Convertí el presupuesto viejo antes de editarlo", 409);
    return NextResponse.json({ ok: true, totales });
  } catch (err) {
    console.error("DELETE linea:", err);
    return errorJson("No se pudo eliminar la línea", 500);
  }
}
