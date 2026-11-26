import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  ROL_COMPROMISO,
  estadoCompromiso,
  type EstadoCompromiso,
} from "./pagos-proveedor-utils";

export type CompromisoResumenRow = {
  id: string;
  proveedorId: string;
  proveedorNombre: string;
  rubroNombre: string;
  montoTotal: number;
  /** Suma de pagos ya imputados. Misma moneda que la cotización: no se convierte. */
  pagado: number;
  metodoPago: string;
  estado: EstadoCompromiso;
  concepto: string | null;
  fecha: Date;
  fechaVencimiento: Date | null;
};

/** Cotizaciones del evento con lo ya imputado a cada una (misma moneda que la cotización). */
export async function fetchCompromisosResumenForEventoRaw(
  eventoId: string
): Promise<CompromisoResumenRow[]> {
  const rows = await prisma.pagoProveedor.findMany({
    where: { eventoId, rol: ROL_COMPROMISO },
    include: { proveedor: { select: { nombre: true } }, rubro: { select: { nombre: true } }, pagosHijos: { select: { monto: true } } },
  });
  return rows.map(row => {
    const pagado = row.pagosHijos.reduce((s, p) => s.add(p.monto.toString()), new Prisma.Decimal(0));
    return {
      id: row.id, proveedorId: row.proveedorId, proveedorNombre: row.proveedor.nombre,
      rubroNombre: row.rubro.nombre, montoTotal: row.monto,
      pagado: pagado.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber(),
      metodoPago: row.metodoPago, estado: estadoCompromiso(row.monto, pagado.toNumber()),
      concepto: row.concepto, fecha: row.fecha, fechaVencimiento: row.fechaVencimiento,
    };
  });
}
