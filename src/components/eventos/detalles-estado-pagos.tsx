import { fechaArgentina } from "@/lib/agenda-proveedores";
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

export function EstadoDePagos({ evento, ingresos, tipoCambioUsd }: {
  evento: {
    presupuestoTotal: number | null;
    presupuestoNro: string | null;
    formaPagoAcordada: string | null;
    honorariosHC: number | null;
    viaticosArmado: number | null;
  };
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
  const sinTc = filas.filter(fila => fila.moneda === "USD" && fila.equivalente === null).length;
  const sinMoneda = filas.filter(fila => fila.moneda === null).length;
  const cobrado = filas.reduce((total, fila) => total.add(fila.equivalente ?? CERO), CERO);
  // 0 (o null) es "sin cargar": un Decimal en cero sigue siendo un objeto truthy.
  const presupuesto = evento.presupuestoTotal ? decimalEvento(evento.presupuestoTotal) : null;
  const saldo = presupuesto && sinTc === 0 && sinMoneda === 0 ? presupuesto.sub(cobrado) : null;

  return (
    <section aria-labelledby="titulo-cobros-cliente" className="min-w-0 rounded-lg border border-neutral-200 bg-white">
      <header className="border-b border-neutral-200 px-4 py-3 sm:px-5">
        <h2 id="titulo-cobros-cliente" className="text-lg font-semibold text-neutral-950">Estado de cobros al cliente</h2>
      </header>
      <dl className="grid gap-3 border-b border-neutral-200 px-4 py-4 sm:grid-cols-3 sm:px-5">
        <div><dt className="text-xs text-neutral-500">Presupuesto total ARS</dt><dd className="mt-1 font-semibold tabular-nums">{presupuesto ? importeEvento(presupuesto, "ARS") : "Sin cargar"}</dd></div>
        <div><dt className="text-xs text-neutral-500">{sinTc || sinMoneda ? "Cobrado parcial ARS" : "Cobrado equivalente ARS"}</dt><dd className="mt-1 font-semibold tabular-nums text-emerald-800">{importeEvento(cobrado, "ARS")}</dd></div>
        <div><dt className="text-xs text-neutral-500">{saldo?.isNegative() ? "Cobrado de más" : "Saldo por cobrar"}</dt><dd className="mt-1 font-semibold tabular-nums">{saldo ? importeEvento(saldo.abs(), "ARS") : "—"}</dd></div>
      </dl>
      {filas.length === 0 ? <p className="px-4 py-4 text-sm text-neutral-500 sm:px-5">Todavía no hay cobros registrados.</p> : (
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
      {sinTc > 0 && <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-5">Falta el tipo de cambio de {sinTc} {sinTc === 1 ? "cobro" : "cobros"} en USD para calcular el saldo.</p>}
      {sinMoneda > 0 && <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-5">Revisá la forma de pago de los cobros sin moneda para calcular el saldo.</p>}
      <dl className="grid grid-cols-2 gap-3 border-t border-neutral-200 px-4 py-4 text-sm sm:px-5">
        <div><dt className="text-xs text-neutral-500">Presupuesto Nº</dt><dd>{evento.presupuestoNro || "—"}</dd></div>
        <div><dt className="text-xs text-neutral-500">Forma de pago acordada</dt><dd className="break-words">{evento.formaPagoAcordada || "—"}</dd></div>
        <div><dt className="text-xs text-neutral-500">Honorarios HC</dt><dd className="tabular-nums">{evento.honorariosHC === null ? "—" : importeEvento(decimalEvento(evento.honorariosHC), "ARS")}</dd></div>
        <div><dt className="text-xs text-neutral-500">Viáticos de armado</dt><dd className="tabular-nums">{evento.viaticosArmado === null ? "—" : importeEvento(decimalEvento(evento.viaticosArmado), "ARS")}</dd></div>
      </dl>
    </section>
  );
}
