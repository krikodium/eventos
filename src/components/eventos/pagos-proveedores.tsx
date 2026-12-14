"use client";

import { SectionHeading } from "@/components/layout/section-heading";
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
    return (
      <section className="space-y-3">
        <SectionHeading title="Pagos y cotizaciones" />
        <div className="table-wrap"><EmptyState compact title="Todavía no hay pagos ni cotizaciones registrados" /></div>
      </section>
    );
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
    <section className="min-w-0 space-y-3">
      <SectionHeading title="Pagos y cotizaciones" />
      {dialogos}
      <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Pagos y cotizaciones">
        <table className="table table-compact table-stack">
          <thead>
            <tr>
              <th>Proveedor / rubro</th><th>Tipo</th><th>Fecha / forma de pago</th><th>Concepto / factura</th><th className="num">Monto</th>
              {mostrarAcciones && <th><span className="sr-only">Acciones</span></th>}
            </tr>
          </thead>
          <tbody>
            {ordenados.map(p => {
              const esPago = esMovimientoPago(p);
              const moneda = monedaMovimientoRegistrado(p.metodoPago);
              const monto = decimalEvento(p.monto);
              const tipo = esPago ? "Pago" : "Cotización";
              const editar = esPago ? puedeEditar : puedeEditarCotizaciones;
              return (
                <tr key={p.id}>
                  <td data-primary>
                    <span className="cell-main cell-truncate" title={p.proveedor.nombre}>{p.proveedor.nombre}</span>
                    <span className="cell-sub cell-truncate" title={p.rubro.nombre}>{p.rubro.nombre}</span>
                  </td>
                  <td data-label="Tipo"><span className="badge badge-neutral">{tipo}</span></td>
                  <td data-label="Fecha / forma de pago" className="tabular-nums">
                    <div>
                      <span className="cell-main whitespace-nowrap">{fechaArgentina(p.fecha).split("-").reverse().join("/")}</span>
                      <span className="cell-sub">{METODOS[p.metodoPago] ?? p.metodoPago}</span>
                    </div>
                  </td>
                  <td data-label="Concepto / factura">
                    <div>
                      <span className={p.concepto ? "cell-main cell-truncate" : "cell-muted"} title={p.concepto ?? undefined}>{p.concepto || "—"}</span>
                      {p.numeroFactura && <span className="cell-sub cell-truncate" title={p.numeroFactura}>Factura {p.numeroFactura}</span>}
                    </div>
                  </td>
                  <td data-label="Monto" className="num font-semibold">
                    <div>
                      <span className={!moneda || monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
                        {moneda ? (monto.isZero() ? "—" : importeEvento(monto, moneda)) : "Moneda sin identificar"}
                      </span>
                      <TcDetalle monto={p.monto} metodoPago={p.metodoPago} tipoCambio={p.tipoCambio} tcEvento={tcEvento} />
                    </div>
                  </td>
                  {mostrarAcciones && <td className="cell-actions">{acciones({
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
          <tfoot>
            {totales.filter(t => t.label === "Pagado ARS" || !t.monto.isZero()).map(({ label, moneda, monto }) => (
              <tr key={label}>
                <th scope="row" colSpan={4}>{label}</th>
                <td className="num"><span className={monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
                  {monto.isZero() ? "—" : importeEvento(monto, moneda)}
                </span></td>
                {mostrarAcciones && <td />}
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
    </section>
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
    return <span className="cell-sub text-amber-700">Sin tipo de cambio</span>;
  }
  return (
    <span className="cell-sub">
      {propio ? "TC" : "TC evento"} {tc.toLocaleString("es-AR")} · ≈ {importeEvento(equivalente, "ARS")}
    </span>
  );
}
