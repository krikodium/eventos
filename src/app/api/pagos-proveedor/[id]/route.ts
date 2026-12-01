import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { verificarSaldoCotizaciones } from "@/lib/cotizaciones";
import { ErrorNegocio, leerBodyObjeto, respuestaError, soloCampos } from "@/lib/errores-api";
import { validarFechaLimite } from "@/lib/fechas";
import { mismaMoneda, validarEdicionMovimiento } from "@/lib/movimientos-edicion";
import { ROL_COMPROMISO, ROL_MOVIMIENTO } from "@/lib/pagos-proveedor-utils";
import { exigirPermiso, sesionApi } from "@/lib/sesion-api";

/**
 * Baja de un pago o cotización a proveedor.
 * - MOVIMIENTO (pago): admin o `eliminarPagosProveedor`.
 * - COMPROMISO (cotización): admin, `eliminarPagosProveedor` o `cargaCompromisosProveedor`;
 *   nunca si ya tiene pagos imputados.
 */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    const perm = s.permisos;
    // Sin ningún permiso posible: 403 antes de tocar la base (no revela si el id existe).
    exigirPermiso(s.isAdmin || perm.eliminarPagosProveedor || perm.cargaCompromisosProveedor);
    const { id } = await params;
    await prisma.$transaction(async (tx) => {
      // Bloquea la fila: un pago imputado en paralelo no puede colarse entre el
      // chequeo de hijos y el borrado.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "PagoProveedor" WHERE "id" = ${id} FOR UPDATE`);
      const row = await tx.pagoProveedor.findUnique({
        where: { id },
        include: { _count: { select: { pagosHijos: true } } },
      });
      if (!row) throw new ErrorNegocio(404, "No encontrado");
      if (row.rol === ROL_MOVIMIENTO) {
        exigirPermiso(s.isAdmin || perm.eliminarPagosProveedor);
      } else {
        if (row._count.pagosHijos > 0) {
          throw new ErrorNegocio(400, "No se puede eliminar: hay pagos registrados sobre este compromiso");
        }
        exigirPermiso(s.isAdmin || perm.eliminarPagosProveedor || perm.cargaCompromisosProveedor);
      }
      const { _count, ...detalle } = row;
      void _count;
      await tx.pagoProveedorAuditoria.create({
        data: { pagoId: id, usuarioId: s.usuarioId, accion: "ELIMINAR", detalle: JSON.stringify(detalle) },
      });
      await tx.pagoProveedor.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaError(err, "DELETE pago proveedor", "Error al eliminar");
  }
}

const CAMPOS_MOVIMIENTO = [
  "monto",
  "metodoPago",
  "tipoCambio",
  "fecha",
  "concepto",
  "numeroFactura",
  "compromisoId",
] as const;
const CAMPOS_COMPROMISO = [
  "monto",
  "metodoPago",
  "tipoCambio",
  "fecha",
  "concepto",
  "fechaVencimiento",
] as const;

/**
 * Corrección de un pago (MOVIMIENTO) o de una cotización (COMPROMISO).
 *
 * - Pago: admin o `editarPagosProveedor`. Campos: monto, metodoPago,
 *   tipoCambio, fecha, concepto, numeroFactura, compromisoId (null = desimputar).
 * - Cotización: admin o `cargaCompromisosProveedor`. Campos: monto, metodoPago,
 *   tipoCambio, fecha, concepto, fechaVencimiento.
 *
 * Proveedor, rubro, evento y rol no se cambian: para eso se borra y se vuelve
 * a cargar. Dentro de la transacción se bloquea la cotización afectada y se
 * rechaza (409) si lo imputado supera su monto (tolerancia 0,01).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await sesionApi();
    const perm = s.permisos;
    const { id } = await params;
    exigirPermiso(s.isAdmin || perm.editarPagosProveedor || perm.cargaCompromisosProveedor);
    const body = await leerBodyObjeto(req);
    if (Object.keys(body).length === 0) throw new ErrorNegocio(400, "No hay campos para actualizar");

    const resultado = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "PagoProveedor" WHERE "id" = ${id} FOR UPDATE`);
      const actual = await tx.pagoProveedor.findUnique({
        where: { id },
        include: { _count: { select: { pagosHijos: true } } },
      });
      if (!actual) throw new ErrorNegocio(404, "Pago o cotización no encontrado");
      const { _count, ...anterior } = actual;
      const esCotizacion = actual.rol === ROL_COMPROMISO;

      if (esCotizacion) {
        exigirPermiso(s.isAdmin || perm.cargaCompromisosProveedor, "No tenés permiso para editar cotizaciones");
        soloCampos(body, CAMPOS_COMPROMISO);
      } else {
        exigirPermiso(s.isAdmin || perm.editarPagosProveedor, "No tenés permiso para corregir pagos a proveedores");
        soloCampos(body, CAMPOS_MOVIMIENTO);
      }

      const { cambios, final } = validarEdicionMovimiento(body, actual, { admiteFactura: !esCotizacion });
      const data: Prisma.PagoProveedorUncheckedUpdateInput = { ...cambios };

      if (esCotizacion) {
        if (Object.hasOwn(body, "fechaVencimiento")) {
          const limite = validarFechaLimite(body.fechaVencimiento);
          if (!limite.ok) throw new ErrorNegocio(400, "Fecha límite inválida");
          data.fechaVencimiento = limite.fecha;
        }
        if (_count.pagosHijos > 0 && !mismaMoneda(actual.metodoPago, final.metodoPago)) {
          throw new ErrorNegocio(409, "La cotización tiene pagos imputados: no se puede cambiar su moneda");
        }
        if (cambios.monto !== undefined) {
          await verificarSaldoCotizaciones(tx, { montoCotizacion: new Map([[id, final.monto]]) });
        }
      } else {
        let compromisoFinal = actual.compromisoId;
        if (Object.hasOwn(body, "compromisoId")) {
          const c = body.compromisoId;
          if (c !== null && c !== "" && typeof c !== "string") throw new ErrorNegocio(400, "compromisoId inválido");
          compromisoFinal = c ? c : null;
          data.compromisoId = compromisoFinal;
        }
        const tocaImputacion =
          compromisoFinal !== null &&
          (compromisoFinal !== actual.compromisoId ||
            cambios.monto !== undefined ||
            cambios.metodoPago !== undefined);
        if (tocaImputacion && compromisoFinal) {
          const padre = await tx.pagoProveedor.findFirst({
            where: { id: compromisoFinal, eventoId: actual.eventoId, rol: ROL_COMPROMISO },
            select: { proveedorId: true, metodoPago: true },
          });
          if (!padre) throw new ErrorNegocio(400, "La cotización no pertenece a este evento");
          if (padre.proveedorId !== actual.proveedorId) {
            throw new ErrorNegocio(400, "El pago se imputa a una cotización de otro proveedor");
          }
          if (!mismaMoneda(padre.metodoPago, final.metodoPago)) {
            throw new ErrorNegocio(400, "El pago tiene que ser en la misma moneda que la cotización a la que se imputa");
          }
          // Revalida evento, proveedor y moneda con la cotización ya bloqueada.
          await verificarSaldoCotizaciones(tx, {
            nuevos: new Map([[compromisoFinal, [final.monto]]]),
            excluirPagoIds: [id],
            esperado: new Map([[
              compromisoFinal,
              { eventoId: actual.eventoId, proveedorId: actual.proveedorId, esUsd: final.metodoPago.endsWith("_USD") },
            ]]),
          });
        }
      }

      const nuevo = await tx.pagoProveedor.update({ where: { id }, data });
      await tx.pagoProveedorAuditoria.create({
        data: {
          pagoId: id,
          usuarioId: s.usuarioId,
          accion: "EDITAR",
          detalle: JSON.stringify({ eventoId: actual.eventoId, anterior, cambios: data }),
        },
      });
      return nuevo;
    });
    return NextResponse.json(resultado);
  } catch (err) {
    return respuestaError(err, "PATCH pago proveedor", "No se pudo guardar el cambio");
  }
}
