"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { fechaArgentina } from "@/lib/fechas";
import { CERO, decimalEvento, equivalenteCobro, importeEvento } from "@/lib/detalle-evento";
import { monedaMovimientoRegistrado } from "@/lib/metodos-pago";
import { esMovimientoPago } from "@/lib/pagos-proveedor-utils";
import { monedaDeMetodo, type Moneda } from "@/lib/montos-input";
import { useAccionesMovimiento, type MovimientoEditable } from "./acciones-movimiento";

type Pago = MovimientoEditable & {
  metodoPago: string;
  rol?: string;
  compromisoId?: string | null;
  fechaVencimiento?: Date | null;
  proveedorId: string;
  proveedor: { nombre: string };
  rubro: { nombre: string };
};

const METODOS: Record<string, string> = {
  EFECTIVO_USD: "Efectivo USD",
  EFECTIVO_ARS: "Efectivo ARS",
  TRANSF_ARS: "Transf. ARS",
  TRANSF_USD: "Transf. USD",
  EFECTIVO: "Efectivo ARS",
  TRANSFERENCIA: "Transf. ARS",
};

function totalPorMoneda(filas: Pago[], moneda: Moneda) {
  return filas.reduce((suma, pago) => monedaMovimientoRegistrado(pago.metodoPago) === moneda
    ? suma.add(decimalEvento(pago.monto)) : suma, CERO);
}

export function PagosProveedores({
  pagos, puedeEliminar, puedeEditar, puedeEditarCotizaciones, tcEvento,
}: {
  pagos: Pago[];
  puedeEliminar: boolean;
  puedeEditar: boolean;
  puedeEditarCotizaciones: boolean;
  tcEvento?: number | null;
}) {
  const { acciones, dialogos } = useAccionesMovimiento();
  if (!pagos.length) {
    return <div className="surface"><EmptyState compact title="Todavía no hay pagos ni cotizaciones registrados" /></div>;
  }

  const ordenados = [...pagos].sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  const movimientos = pagos.filter(esMovimientoPago);
  const cotizaciones = pagos.filter(p => !esMovimientoPago(p));
  const imputadas = new Set(movimientos.map(p => p.compromisoId));
  const totales = [
    { label: "Pagado", filas: movimientos },
    { label: "Cotizado", filas: cotizaciones },
  ].flatMap(({ label, filas }) => (["ARS", "USD"] as const).map(moneda => ({
    label: label + " " + moneda, moneda, monto: totalPorMoneda(filas, moneda),
  })));
  const mostrarAcciones = puedeEditar || puedeEliminar || puedeEditarCotizaciones;

  return (
    <div className="min-w-0 space-y-4">
      {dialogos}
      <div className="table-wrap">
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Tipo</th><th>Fecha</th><th>Proveedor</th><th>Rubro</th><th>Concepto</th>
              <th>Forma de pago</th><th>Factura</th><th className="num">Monto</th>
              {mostrarAcciones && <th><span className="sr-only">Acciones</span></th>}
            </tr>
          </thead>
          <tbody>
            {ordenados.map(p => {
              const esPago = esMovimientoPago(p);
              const moneda = monedaMovimientoRegistrado(p.metodoPago);
              const tipo = esPago ? "Pago" : "Cotización";
              const editar = esPago ? puedeEditar : puedeEditarCotizaciones;
              return (
                <tr key={p.id}>
                  <td data-label="Tipo"><span className="badge badge-neutral">{tipo}</span></td>
                  <td data-label="Fecha" className="tabular-nums">{fechaArgentina(p.fecha).split("-").reverse().join("/")}</td>
                  <td data-primary className="break-words font-medium">{p.proveedor.nombre}</td>
                  <td data-label="Rubro" className="break-all">{p.rubro.nombre}</td>
                  <td data-label="Concepto" className="break-words"><span className="min-w-0">{p.concepto || "—"}</span></td>
                  <td data-label="Forma de pago">{METODOS[p.metodoPago] ?? p.metodoPago}</td>
                  <td data-label="Factura" className="break-all tabular-nums">{p.numeroFactura ?? "—"}</td>
                  <td data-label="Monto" className="num font-semibold">
                    <span>
                      {moneda ? importeEvento(decimalEvento(p.monto), moneda) : "Moneda sin identificar"}
                      <TcDetalle monto={p.monto} metodoPago={p.metodoPago} tipoCambio={p.tipoCambio} tcEvento={tcEvento} />
                    </span>
                  </td>
                  {mostrarAcciones && <td>{acciones({
                    movimiento: p, etiqueta: tipo + " de " + p.proveedor.nombre, editar,
                    eliminar: esPago ? puedeEliminar : (puedeEliminar || puedeEditarCotizaciones) && !imputadas.has(p.id),
                    datos: esPago ? {
                      clase: "pago", compromisoId: p.compromisoId,
                      cotizaciones: editar ? cotizaciones.filter(c => c.proveedorId === p.proveedorId).map(c => ({
                        id: c.id, label: [c.concepto || fechaArgentina(c.fecha).split("-").reverse().join("/"),
                          importeEvento(decimalEvento(c.monto), monedaDeMetodo(c.metodoPago))].join(" · "),
                      })) : [],
                    } : { clase: "cotizacion", fechaVencimiento: p.fechaVencimiento },
                  })}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <dl className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm text-neutral-500">
        {totales.filter(t => t.label === "Pagado ARS" || !t.monto.isZero()).map(({ label, moneda, monto }) => (
          <div key={label} className="flex flex-wrap gap-x-1.5">
            <dt>{label}</dt>
            <dd className="font-semibold tabular-nums text-neutral-900">{importeEvento(monto, moneda)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Debajo del monto USD, indica el tipo de cambio efectivo o su ausencia. */
export function TcDetalle({
  monto, metodoPago, tipoCambio, tcEvento,
}: {
  monto: number;
  metodoPago?: string | null;
  tipoCambio?: number | null;
  tcEvento?: number | null;
}) {
  if (!metodoPago || monedaDeMetodo(metodoPago) !== "USD") return null;
  const propio = typeof tipoCambio === "number" && Number.isFinite(tipoCambio) && tipoCambio > 0;
  const tc = propio ? tipoCambio : tcEvento;
  const equivalente = equivalenteCobro(monto, metodoPago, tipoCambio, tcEvento);
  if (!equivalente || tc == null) {
    return <span className="block text-xs font-normal text-amber-700">Sin tipo de cambio</span>;
  }
  return (
    <span className="block text-xs font-normal text-neutral-500">
      {propio ? "TC" : "TC evento"} {tc.toLocaleString("es-AR")} · ≈ {importeEvento(equivalente, "ARS")}
    </span>
  );
}
