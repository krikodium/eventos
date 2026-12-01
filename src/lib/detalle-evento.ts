import { Prisma } from "@prisma/client";
import { monedaMovimientoRegistrado } from "./metodos-pago";
import type { Moneda } from "./montos-input";

export const MONEDAS_EVENTO = ["ARS", "USD"] as const;
export const CERO = new Prisma.Decimal(0);

export function decimalEvento(monto: number | string) {
  return new Prisma.Decimal(String(monto)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function importeEvento(monto: Prisma.Decimal | string, moneda: Moneda) {
  const valor = typeof monto === "string" ? new Prisma.Decimal(monto) : monto;
  const [parteEntera, centavos] = valor.abs().toFixed(2, Prisma.Decimal.ROUND_HALF_UP).split(".");
  const entero = parteEntera.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${valor.isNegative() ? "−" : ""}${moneda === "USD" ? "US$" : "$"} ${entero},${centavos}`;
}

export function metodoEvento(metodo: string) {
  if (metodo.startsWith("EFECTIVO")) return "Efectivo";
  if (metodo.startsWith("TRANSF")) return "Transferencia";
  return metodo || "Sin registrar";
}

export function equivalenteCobro(monto: number, metodo: string, tipoCambio?: number | null, tcEvento?: number | null) {
  const moneda = monedaMovimientoRegistrado(metodo);
  if (moneda === null) return null;
  if (moneda === "ARS") return decimalEvento(monto);
  const tcValido = (tc?: number | null): tc is number =>
    typeof tc === "number" && Number.isFinite(tc) && tc > 0;
  const tc = tcValido(tipoCambio) ? tipoCambio : tcEvento;
  return tcValido(tc) ? decimalEvento(new Prisma.Decimal(String(monto)).mul(String(tc)).toString()) : null;
}

export type MovimientoEvento = {
  id: string;
  fecha: Date;
  fuente: "Cliente" | "Proveedor" | "Caja chica" | "Utileros";
  detalle: string;
  tercero?: string;
  rubro?: string;
  metodo: string;
  /** Texto a mostrar en lugar del método (ej. "Jornales" para utileros). */
  metodoLabel?: string;
  monto: number;
  tipoCambio?: number | null;
  factura?: string | null;
  sentido: "ingreso" | "egreso";
};

export function resumenMovimientosEvento(movimientos: MovimientoEvento[]) {
  const totales = { ARS: { ingreso: CERO, egreso: CERO }, USD: { ingreso: CERO, egreso: CERO } };
  const egresos = new Map<string, { tercero: string; rubro: string; ARS: Prisma.Decimal; USD: Prisma.Decimal }>();
  const clasificados = movimientos.flatMap(movimiento => {
    const moneda = monedaMovimientoRegistrado(movimiento.metodo);
    return moneda === null ? [] : [{ ...movimiento, moneda }];
  });
  const filas = clasificados
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || a.id.localeCompare(b.id))
    .map(m => {
      const { moneda } = m;
      const monto = decimalEvento(m.monto);
      totales[moneda][m.sentido] = totales[moneda][m.sentido].add(monto);
      if (m.sentido === "egreso") {
        const tercero = m.tercero ?? m.fuente;
        const rubro = m.rubro ?? m.fuente;
        const clave = JSON.stringify([rubro, tercero]);
        const grupo = egresos.get(clave) ?? { rubro, tercero, ARS: CERO, USD: CERO };
        grupo[moneda] = grupo[moneda].add(monto);
        egresos.set(clave, grupo);
      }
      return {
        ...m, moneda, monto,
        saldoArs: totales.ARS.ingreso.sub(totales.ARS.egreso),
        saldoUsd: totales.USD.ingreso.sub(totales.USD.egreso),
      };
    });

  return {
    filas,
    totales,
    sinMoneda: movimientos.length - clasificados.length,
    egresos: [...egresos.values()].sort((a, b) => a.rubro.localeCompare(b.rubro, "es-AR") || a.tercero.localeCompare(b.tercero, "es-AR")),
  };
}
