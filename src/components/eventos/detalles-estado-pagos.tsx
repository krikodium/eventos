import { fechaArgentina } from "@/lib/fechas";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import type { PresupuestoVigente } from "@/lib/presupuestos/vigente";
import { CERO, decimalEvento, equivalenteCobro, importeEvento, metodoEvento } from "@/lib/detalle-evento";
import { etiquetasIngresos } from "@/lib/ingresos";
import { monedaMovimientoRegistrado } from "@/lib/metodos-pago";

type Ingreso = {
  id: string;
  monto: number;
  metodoPago: string;
  tipoCambio?: number | null;
  tipo: string;
  concepto: string | null;
  numeroFactura: string | null;
  fecha: Date;
};

export function EstadoDePagos({ evento, vigente, ingresos, tipoCambioUsd }: {
  evento: {
    presupuestoTotal: number | null;
    presupuestoNro: string | null;
    formaPagoAcordada: string | null;
    honorariosHC: number | null;
    viaticosArmado: number | null;
  };
  vigente: PresupuestoVigente | null;
  ingresos: Ingreso[];
  tipoCambioUsd: number | null;
}) {
  const etiquetas = etiquetasIngresos(ingresos);
  const filas = [...ingresos]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || a.id.localeCompare(b.id))
    .map(ingreso => ({
      ingreso,
      moneda: monedaMovimientoRegistrado(ingreso.metodoPago),
      equivalente: equivalenteCobro(ingreso.monto, ingreso.metodoPago, ingreso.tipoCambio, tipoCambioUsd),
    }));
  const sinMoneda = filas.some(fila => fila.moneda === null);
  const cobradoArs = filas.reduce((total, { moneda, ingreso }) =>
    moneda === "ARS" ? total.add(decimalEvento(ingreso.monto)) : total, CERO);
  const cobradoUsd = filas.reduce((total, { moneda, ingreso }) =>
    moneda === "USD" ? total.add(decimalEvento(ingreso.monto)) : total, CERO);
  const presupuestoArs = decimalEvento(vigente ? vigente.totales.ARS : evento.presupuestoTotal ?? 0);
  const presupuestoUsd = decimalEvento(vigente?.totales.USD ?? 0);
  const pendiente = vigente?.pendienteConversion ?? false;
  const saldo = !pendiente && !sinMoneda && !presupuestoArs.isZero() ? presupuestoArs.sub(cobradoArs) : null;

  return (
    <section aria-labelledby="titulo-cobros-cliente" className="min-w-0">
      <h2 id="titulo-cobros-cliente" className="mb-3 text-lg font-semibold text-neutral-950">Estado de cobros al cliente</h2>
      <div className="surface divide-y divide-neutral-200">
        <dl className="grid gap-4 p-4 [overflow-wrap:anywhere] sm:grid-cols-3 sm:p-5">
          <div>
            <dt className="text-xs text-neutral-500">{vigente ? "Presupuesto vigente" : "Presupuesto del evento"}</dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {pendiente ? "Pendiente de conversión" : <>
                {(!presupuestoArs.isZero() || (vigente && presupuestoUsd.isZero())) && <span className="block">{importeEvento(presupuestoArs, "ARS")} ARS</span>}
                {!presupuestoUsd.isZero() && <span className="block">{importeEvento(presupuestoUsd, "USD")}</span>}
                {!vigente && presupuestoArs.isZero() && "Sin cargar"}
              </>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500">Cobrado por moneda</dt>
            <dd className="mt-1 font-semibold tabular-nums text-emerald-800">
              {importeEvento(cobradoArs, "ARS")} ARS
              {!cobradoUsd.isZero() && <span className="block">{importeEvento(cobradoUsd, "USD")}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-500">{saldo?.isNegative() ? "Cobrado de más en ARS" : "Saldo por cobrar en ARS"}</dt>
            <dd className="mt-1 font-semibold tabular-nums">{saldo ? importeEvento(saldo.abs(), "ARS") : "—"}</dd>
          </div>
        </dl>
        {filas.length === 0 ? <EmptyState compact title="Todavía no hay cobros registrados" /> : (
          <ul className="divide-y divide-neutral-100">
            {filas.map(({ ingreso, moneda, equivalente }) => (
              <li key={ingreso.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-5">
                <div className="min-w-0">
                  <span className="block font-medium">{etiquetas.get(ingreso.id)}</span>
                  <span className="block break-words text-xs text-neutral-500">
                    {[fechaArgentina(ingreso.fecha).split("-").reverse().join("/"), metodoEvento(ingreso.metodoPago), ingreso.concepto,
                      ingreso.numeroFactura && `Factura ${ingreso.numeroFactura}`].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <span className="text-right font-medium tabular-nums">
                  {moneda ? importeEvento(decimalEvento(ingreso.monto), moneda) : "Moneda sin identificar"}
                  {moneda === "USD" && <span className="block text-xs font-normal text-neutral-500">{equivalente ? `≈ ${importeEvento(equivalente, "ARS")}` : "Sin TC"}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {sinMoneda && <div className="p-4"><Alert tone="warning">Revisá la forma de pago de los cobros sin moneda para calcular el saldo.</Alert></div>}
        <dl className="grid grid-cols-2 gap-3 px-4 py-4 text-sm [overflow-wrap:anywhere] sm:px-5">
          <div><dt className="text-xs text-neutral-500">Presupuesto Nº</dt><dd>{(vigente ? vigente.presupuestoNro : evento.presupuestoNro) || "—"}</dd></div>
          <div><dt className="text-xs text-neutral-500">Forma de pago acordada</dt><dd className="break-words">{evento.formaPagoAcordada || "—"}</dd></div>
          <div><dt className="text-xs text-neutral-500">Honorarios HC</dt><dd className="tabular-nums">{evento.honorariosHC === null ? "—" : importeEvento(decimalEvento(evento.honorariosHC), "ARS")}</dd></div>
          <div><dt className="text-xs text-neutral-500">Viáticos de armado</dt><dd className="tabular-nums">{evento.viaticosArmado === null ? "—" : importeEvento(decimalEvento(evento.viaticosArmado), "ARS")}</dd></div>
        </dl>
      </div>
    </section>
  );
}
