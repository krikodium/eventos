import { Prisma } from "@prisma/client";
import { ROL_COMPROMISO, esMovimientoPago } from "./pagos-proveedor-utils";
import { monedaDeMetodo } from "./montos-input";

export type PagoAgenda = {
  numeroFactura?: string | null;
  id: string; monto: number; metodoPago: string; rol?: string; compromisoId?: string | null;
  concepto: string | null; fecha: Date; fechaVencimiento?: Date | null;
  proveedor: { nombre: string }; rubro: { nombre: string };
};
export type SaldoProveedor = {
  id: string; proveedor: string; rubro: string; concepto: string | null;
  moneda: "ARS" | "USD"; acordado: string; pagado: string; pendiente: string; excedente: string;
  efectivo: string; transferencia: string; conFactura: string; avance: number;
  vencimiento: string | null; dias: number | null;
};
export type AgendaEvento = {
  id: string; nombre: string; fecha: string; saldos: SaldoProveedor[];
  totales: { moneda: "ARS" | "USD"; pendiente: string; efectivo: string; transferencia: string; conFactura: string; sinImputar: string }[];
};
export function fechaArgentina(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}
const decimal = (n: number) => new Prisma.Decimal(n.toString());
const fijo = (n: Prisma.Decimal) => n.toFixed(2, Prisma.Decimal.ROUND_HALF_UP);
/** Aritmética decimal, sin convertir monedas. El Float heredado se lee como texto.
 * Se redondea half-up a centavos al presentar; nunca se restan importes binarios.
 */
export function agendaEvento(evento: { id: string; nombre: string; fecha: Date; pagosProveedores: PagoAgenda[] }, ahora = new Date()): AgendaEvento {
  const movimientos = evento.pagosProveedores.filter(esMovimientoPago);
  const saldos = evento.pagosProveedores.filter(p => p.rol === ROL_COMPROMISO).map(c => {
    const moneda = monedaDeMetodo(c.metodoPago);
    const hijos = movimientos.filter(p => p.compromisoId === c.id && monedaDeMetodo(p.metodoPago) === moneda);
    const suma = (filas: PagoAgenda[]) => filas.reduce((s, p) => s.add(decimal(p.monto)), new Prisma.Decimal(0));
    const pagado = suma(hijos);
    const total = decimal(c.monto);
    const vencimiento = c.fechaVencimiento ? fechaArgentina(c.fechaVencimiento) : null;
    const dias = vencimiento ? Math.round((Date.parse(vencimiento + "T12:00:00Z") - Date.parse(fechaArgentina(ahora) + "T12:00:00Z")) / 86400000) : null;
    return {
      id: c.id, proveedor: c.proveedor.nombre, rubro: c.rubro.nombre, concepto: c.concepto, moneda,
      acordado: fijo(total), pagado: fijo(pagado), pendiente: fijo(Prisma.Decimal.max(total.sub(pagado), 0)),
      excedente: fijo(Prisma.Decimal.max(pagado.sub(total), 0)),
      efectivo: fijo(suma(hijos.filter(p => p.metodoPago.startsWith("EFECTIVO")))),
      transferencia: fijo(suma(hijos.filter(p => p.metodoPago.startsWith("TRANSF")))),
      conFactura: fijo(suma(hijos.filter(p => p.metodoPago.startsWith("TRANSF") && Boolean(p.numeroFactura)))),
      avance: total.gt(0) ? Math.min(100, pagado.div(total).mul(100).round().toNumber()) : 0,
      vencimiento, dias,
    };
  }).sort((a, b) => (a.vencimiento ?? "9999").localeCompare(b.vencimiento ?? "9999") || a.proveedor.localeCompare(b.proveedor));
  const totales = (["ARS", "USD"] as const).map(moneda => {
    const filas = movimientos.filter(p => monedaDeMetodo(p.metodoPago) === moneda);
    const suma = (filas: PagoAgenda[]) => fijo(filas.reduce((s, p) => s.add(decimal(p.monto)), new Prisma.Decimal(0)));
    return {
      moneda, pendiente: fijo(saldos.filter(c => c.moneda === moneda).reduce((s, c) => s.add(c.pendiente), new Prisma.Decimal(0))),
      efectivo: suma(filas.filter(p => p.metodoPago.startsWith("EFECTIVO"))),
      transferencia: suma(filas.filter(p => p.metodoPago.startsWith("TRANSF"))),
      conFactura: suma(filas.filter(p => p.metodoPago.startsWith("TRANSF") && Boolean(p.numeroFactura))),
      sinImputar: suma(filas.filter(p => !p.compromisoId)),
    };
  });
  return { id: evento.id, nombre: evento.nombre, fecha: fechaArgentina(evento.fecha), saldos, totales };
}
