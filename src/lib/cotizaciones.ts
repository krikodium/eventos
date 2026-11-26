import { Prisma } from "@prisma/client";
import { ErrorNegocio } from "./errores-api";
import { ROL_COMPROMISO } from "./pagos-proveedor-utils";

/** Misma tolerancia que estadoCompromiso(): diferencias de redondeo de centavos. */
export const TOLERANCIA_COTIZACION = new Prisma.Decimal("0.01");

/** Float de la base → Decimal exacto a 2 decimales (HALF_UP), sin aritmética binaria. */
export function decimalMonto(valor: number): Prisma.Decimal {
  return new Prisma.Decimal(valor.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

function fmt(d: Prisma.Decimal) {
  return d.toFixed(2);
}

/**
 * Verifica, DENTRO de la transacción, que ninguna cotización quede sobrepagada.
 *
 * Bloquea las filas de las cotizaciones con SELECT ... FOR UPDATE (en orden
 * de id, para no generar deadlocks): dos cargas concurrentes contra la misma
 * cotización se serializan y la segunda ve los pagos de la primera.
 *
 * Todos los montos se suman sin convertir: un pago imputado siempre está en
 * la misma moneda que su cotización (se valida antes de llegar acá).
 *
 * @param nuevos        compromisoId → montos de pagos que se van a imputar.
 * @param excluirPagoIds pagos guardados que no cuentan (el que se está editando).
 * @param montoCotizacion compromisoId → monto nuevo de la cotización si se edita.
 * @param esperado       compromisoId → evento, proveedor y moneda que tiene que
 *   tener la cotización. Se revalida DESPUÉS del lock: un PATCH concurrente
 *   pudo cambiarle la moneda entre la validación previa y este punto.
 */
export async function verificarSaldoCotizaciones(
  tx: Prisma.TransactionClient,
  opciones: {
    nuevos?: Map<string, number[]>;
    excluirPagoIds?: string[];
    montoCotizacion?: Map<string, number>;
    esperado?: Map<string, { eventoId: string; proveedorId: string; esUsd: boolean }>;
  }
) {
  const nuevos = opciones.nuevos ?? new Map<string, number[]>();
  const montoCotizacion = opciones.montoCotizacion ?? new Map<string, number>();
  const ids = [...new Set([...nuevos.keys(), ...montoCotizacion.keys()])].sort();
  if (ids.length === 0) return;
  const excluir = new Set(opciones.excluirPagoIds ?? []);

  await tx.$queryRaw(
    Prisma.sql`SELECT "id" FROM "PagoProveedor" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`
  );

  const cotizaciones = await tx.pagoProveedor.findMany({
    where: { id: { in: ids }, rol: ROL_COMPROMISO },
    select: {
      id: true,
      monto: true,
      eventoId: true,
      proveedorId: true,
      metodoPago: true,
      pagosHijos: { select: { id: true, monto: true } },
    },
  });
  if (cotizaciones.length !== ids.length) {
    throw new ErrorNegocio(400, "Alguna cotización no existe");
  }

  for (const c of cotizaciones) {
    const esp = opciones.esperado?.get(c.id);
    if (esp) {
      if (c.eventoId !== esp.eventoId) throw new ErrorNegocio(400, "La cotización no pertenece a este evento");
      if (c.proveedorId !== esp.proveedorId) {
        throw new ErrorNegocio(400, "El pago se imputa a una cotización de otro proveedor");
      }
      if (c.metodoPago.endsWith("_USD") !== esp.esUsd) {
        throw new ErrorNegocio(409, "El pago tiene que ser en la misma moneda que la cotización a la que se imputa");
      }
    }
    let imputado = new Prisma.Decimal(0);
    for (const h of c.pagosHijos) {
      if (!excluir.has(h.id)) imputado = imputado.add(decimalMonto(h.monto));
    }
    for (const m of nuevos.get(c.id) ?? []) imputado = imputado.add(decimalMonto(m));
    const limite = decimalMonto(montoCotizacion.get(c.id) ?? c.monto);
    if (imputado.gt(limite.add(TOLERANCIA_COTIZACION))) {
      throw new ErrorNegocio(
        409,
        `La cotización quedaría sobrepagada: imputado ${fmt(imputado)} sobre un total de ${fmt(limite)}`
      );
    }
  }
}
