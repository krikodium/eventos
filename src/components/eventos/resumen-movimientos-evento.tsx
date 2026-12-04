import { fechaArgentina } from "@/lib/fechas";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CERO,
  equivalenteCobro,
  importeEvento,
  metodoEvento,
  MONEDAS_EVENTO,
  resumenMovimientosEvento,
  type MovimientoEvento,
} from "@/lib/detalle-evento";
import type { Moneda } from "@/lib/montos-input";
import { monedaMovimientoRegistrado } from "@/lib/metodos-pago";

type Fila = ReturnType<typeof resumenMovimientosEvento>["filas"][number];
const columnas = [
  { id: "ingreso", etiqueta: "Ingreso" },
  { id: "egreso", etiqueta: "Egreso" },
  { id: "saldo", etiqueta: "Saldo" },
] as const;

function importeFila(fila: Fila, moneda: Moneda, columna: typeof columnas[number]["id"]) {
  if (columna === "saldo") return importeEvento(moneda === "ARS" ? fila.saldoArs : fila.saldoUsd, moneda);
  return fila.moneda === moneda && fila.sentido === columna ? importeEvento(fila.monto, moneda) : "—";
}

function notaFila(fila: Fila) {
  return [fila.tercero ?? fila.fuente, fila.factura && `Factura ${fila.factura}`].filter(Boolean).join(" · ");
}

const fechaFila = (fila: Fila) => fechaArgentina(fila.fecha).split("-").reverse().join("/");

export function ResumenMovimientosEvento({ movimientos, soloTotales, tcEvento, fuentesParciales, sinJornales }: {
  movimientos: MovimientoEvento[];
  soloTotales: boolean;
  tcEvento: number | null;
  fuentesParciales: boolean;
  sinJornales: boolean;
}) {
  const { filas, totales, egresos, sinMoneda } = resumenMovimientosEvento(movimientos);
  const enPesos = { ingreso: CERO, egreso: CERO, sinTc: 0 };
  for (const movimiento of movimientos) {
    if (monedaMovimientoRegistrado(movimiento.metodo) === null) continue;
    const equivalente = equivalenteCobro(movimiento.monto, movimiento.metodo, movimiento.tipoCambio, tcEvento);
    if (equivalente === null) enPesos.sinTc++;
    else enPesos[movimiento.sentido] = enPesos[movimiento.sentido].add(equivalente);
  }

  return (
    <section id="movimientos" aria-labelledby="titulo-movimientos" className="movimientos-contenedor min-w-0 scroll-mt-24 space-y-4">
      <div>
        <h2 id="titulo-movimientos" className="text-xl font-semibold tracking-tight text-neutral-950">Resumen de movimientos</h2>
        <p className="mt-1 text-sm text-neutral-500">{fuentesParciales ? "Movimientos visibles según tus permisos." : "Cobros a clientes, pagos a proveedores, gastos de caja chica y jornales de utileros."}</p>
      </div>
      {sinJornales && <Alert tone="info">Los egresos y el saldo excluyen los jornales de utileros.</Alert>}
      {sinMoneda > 0 && <p className="text-sm text-amber-800">Se excluyeron {sinMoneda} {sinMoneda === 1 ? "movimiento con método de pago inválido" : "movimientos con métodos de pago inválidos"} de los totales y del saldo.</p>}
      <div className="grid gap-x-8 gap-y-3 border-y border-neutral-200 py-3 sm:grid-cols-2">
        {MONEDAS_EVENTO.map(moneda => {
          const { ingreso, egreso } = totales[moneda];
          const saldo = ingreso.sub(egreso);
          return (
            <div key={moneda} className="min-w-0">
              <p className="mb-2 text-xs font-semibold text-neutral-600">{moneda}</p>
              <dl className="grid grid-cols-3 gap-x-2 text-xs [overflow-wrap:anywhere] sm:text-sm">
                <div><dt className="text-neutral-500">Ingresos</dt><dd className="mt-0.5 font-medium tabular-nums">{importeEvento(ingreso, moneda)}</dd></div>
                <div><dt className="text-neutral-500">Egresos</dt><dd className="mt-0.5 font-medium tabular-nums">{importeEvento(egreso, moneda)}</dd></div>
                <div><dt className="text-neutral-500">Saldo</dt><dd className={`mt-0.5 font-semibold tabular-nums ${saldo.isNegative() ? "text-rose-700" : "text-neutral-950"}`}>{importeEvento(saldo, moneda)}</dd></div>
              </dl>
            </div>
          );
        })}
      </div>
      {!soloTotales && (filas.length === 0 ? <div className="surface"><EmptyState compact title="Todavía no hay movimientos registrados" /></div> : (
        <>
          <div className="movimientos-tabla rounded-lg border border-neutral-200 bg-white">
            <table className="w-full table-fixed border-collapse text-sm [overflow-wrap:anywhere]" aria-label="Movimientos por fecha y moneda">
              <colgroup><col className="w-[13%]" /><col className="w-[23%]" />{MONEDAS_EVENTO.flatMap(moneda => columnas.map(c => <col key={`${moneda}-${c.id}`} />))}</colgroup>
              <thead className="bg-neutral-50 text-xs text-neutral-600">
                <tr>
                  <th scope="col" rowSpan={2} className="border-b border-neutral-200 px-3 py-2 text-left">Fecha / forma de pago</th>
                  <th scope="col" rowSpan={2} className="border-b border-neutral-200 px-3 py-2 text-left">Detalle</th>
                  {MONEDAS_EVENTO.map(moneda => <th key={moneda} scope="colgroup" colSpan={3} className="border-l border-neutral-200 px-3 pt-2 text-left">{moneda}</th>)}
                </tr>
                <tr>
                  {MONEDAS_EVENTO.flatMap(moneda => columnas.map((c, i) => (
                    <th key={`${moneda}-${c.id}`} scope="col" className={`border-b border-neutral-200 px-2 py-2 text-right ${i === 0 ? "border-l" : ""}`}>{c.etiqueta}</th>
                  )))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filas.map(fila => (
                  <tr key={fila.id} className="align-top">
                    <td className="px-3 py-2.5"><span className="block tabular-nums">{fechaFila(fila)}</span><span className="block text-xs text-neutral-500">{fila.metodoLabel ?? metodoEvento(fila.metodo)}</span></td>
                    <td className="px-3 py-2.5"><span className="block font-medium text-neutral-900">{fila.detalle}</span><span className="block text-xs text-neutral-500">{notaFila(fila)}</span></td>
                    {MONEDAS_EVENTO.flatMap(moneda => columnas.map((c, i) => (
                      <td key={`${moneda}-${c.id}`} className={`px-2 py-2.5 text-right text-[13px] tabular-nums ${i === 0 ? "border-l border-neutral-100" : ""} ${c.id === "saldo" ? "font-semibold" : "text-neutral-600"}`}>
                        {importeFila(fila, moneda, c.id)}
                      </td>
                    )))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="movimientos-fichas divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
            {filas.map(fila => (
              <li key={fila.id} className="space-y-3 p-3 sm:p-4">
                <div className="text-sm [overflow-wrap:anywhere]">
                  <p className="text-xs text-neutral-500">{fechaFila(fila)} · {fila.metodoLabel ?? metodoEvento(fila.metodo)}</p>
                  <p className="mt-1 font-medium text-neutral-900">{fila.detalle}</p>
                  <p className="text-xs text-neutral-500">{notaFila(fila)}</p>
                </div>
                {MONEDAS_EVENTO.map(moneda => (
                  <dl key={moneda} className="grid grid-cols-4 items-baseline gap-x-2 border-t border-neutral-100 pt-2 text-xs [overflow-wrap:anywhere]" aria-label={moneda}>
                    <div className="font-semibold text-neutral-600">{moneda}</div>
                    {columnas.map(c => (
                      <div key={c.id}>
                        <dt className="text-neutral-500">{c.etiqueta}</dt>
                        <dd className={`mt-0.5 tabular-nums ${c.id === "saldo" ? "font-semibold" : ""}`}>{importeFila(fila, moneda, c.id)}</dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </li>
            ))}
          </ul>
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            {egresos.length > 0 && (
              <div className="min-w-0 rounded-lg border border-neutral-200 bg-white">
                <h3 className="border-b border-neutral-200 px-3 py-2.5 text-sm font-semibold">Egresos por rubro y proveedor</h3>
                <table className="w-full table-fixed text-sm [overflow-wrap:anywhere]">
                  <colgroup><col className="w-1/2" /><col /><col /></colgroup>
                  <thead><tr className="text-xs text-neutral-600"><th scope="col" className="px-3 py-2 text-left">Rubro / proveedor</th><th scope="col" className="px-3 py-2 text-right">ARS</th><th scope="col" className="px-3 py-2 text-right">USD</th></tr></thead>
                  <tbody className="divide-y divide-neutral-100">{egresos.map(fila => (
                    <tr key={JSON.stringify([fila.rubro, fila.tercero])}>
                      <td className="px-3 py-2"><span className="block font-medium">{fila.rubro}</span><span className="text-xs text-neutral-500">{fila.tercero}</span></td>
                      {MONEDAS_EVENTO.map(moneda => <td key={moneda} className="px-3 py-2 text-right text-[13px] tabular-nums">{fila[moneda].isZero() ? "—" : importeEvento(fila[moneda], moneda)}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <details className="min-w-0 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">Flujo equivalente en ARS</summary>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 [overflow-wrap:anywhere]">
                <div><dt>Ingresos</dt><dd className="font-semibold tabular-nums">{importeEvento(enPesos.ingreso, "ARS")}</dd></div>
                <div><dt>Egresos</dt><dd className="font-semibold tabular-nums">{importeEvento(enPesos.egreso, "ARS")}</dd></div>
                <div><dt>{enPesos.sinTc ? "Saldo parcial" : "Saldo"}</dt><dd className="font-semibold tabular-nums">{importeEvento(enPesos.ingreso.sub(enPesos.egreso), "ARS")}</dd></div>
              </dl>
              {enPesos.sinTc > 0 && <p className="mt-2 text-xs text-amber-800">Hay {enPesos.sinTc} {enPesos.sinTc === 1 ? "movimiento" : "movimientos"} en USD pendientes de conversión.</p>}
            </details>
          </div>
        </>
      ))}
    </section>
  );
}
