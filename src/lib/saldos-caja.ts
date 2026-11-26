import { Prisma } from "@prisma/client";
import { resolverMetodoPago } from "./metodos-pago";

/** Saldos nativos: nunca sumar ARS con USD ni convertir sin un tipo de cambio.
 * Acumulación decimal; presentación a centavos con redondeo half-up al final.
 * El esquema legado persiste Float; esta lectura no modifica esa persistencia.
 */
export function saldosCajaPorMoneda(movimientos: {
  monto: number; sentido: string | null; metodoPago: string | null;
}[]) {
  let ars = new Prisma.Decimal(0);
  let usd = new Prisma.Decimal(0);
  for (const movimiento of movimientos) {
    const metodo = resolverMetodoPago(movimiento.metodoPago, "EFECTIVO_ARS");
    if (!metodo || !Number.isFinite(movimiento.monto)) {
      throw new Error("Movimiento de caja con moneda o monto inválido");
    }
    const monto = new Prisma.Decimal(movimiento.monto.toString())
      .mul(movimiento.sentido === "INGRESO" ? 1 : -1);
    if (metodo.endsWith("_USD")) usd = usd.add(monto);
    else ars = ars.add(monto);
  }
  if ([ars, usd].some((saldo) => saldo.abs().mul(100).gt(Number.MAX_SAFE_INTEGER))) {
    throw new Error("Saldo de caja fuera del rango seguro de centavos");
  }
  return {
    saldoArs: ars.toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
    saldoUsd: usd.toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
  };
}
