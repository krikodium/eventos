import { fechaArgentina } from "@/lib/fechas";
import { Alert } from "@/components/ui/alert";
import { SectionHeading } from "@/components/layout/section-heading";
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
  { id: "saldo", etiqueta: "Saldo cronológico" },
] as const;

function importe(monto: Fila["monto"], moneda: Moneda) {
  return <span className={monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
    {monto.isZero() ? "—" : importeEvento(monto, moneda)}
  </span>;
}

function importeFila(fila: Fila, columna: typeof columnas[number]["id"]) {
  if (columna === "saldo") {
    return <div>
      <div>{importe(fila.saldoArs, "ARS")}</div>
      <div>{importe(fila.saldoUsd, "USD")}</div>
    </div>;
  }
  return fila.sentido === columna ? importe(fila.monto, fila.moneda) : <span className="cell-muted">—</span>;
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
  const porFuente = new Map<string, { filas: Fila[]; subtotales: typeof totales }>();
  if (!soloTotales) {
    for (const fila of filas) {
      const grupo = porFuente.get(fila.fuente) ?? {
        filas: [],
        subtotales: { ARS: { ingreso: CERO, egreso: CERO }, USD: { ingreso: CERO, egreso: CERO } },
      };
      grupo.filas.push(fila);
      const moneda = grupo.subtotales[fila.moneda];
      moneda[fila.sentido] = moneda[fila.sentido].add(fila.monto);
      porFuente.set(fila.fuente, grupo);
    }
  }
  const enPesos = { ingreso: CERO, egreso: CERO, sinTc: 0 };
  for (const movimiento of movimientos) {
    if (monedaMovimientoRegistrado(movimiento.metodo) === null) continue;
    const equivalente = equivalenteCobro(movimiento.monto, movimiento.metodo, movimiento.tipoCambio, tcEvento);
    if (equivalente === null) enPesos.sinTc++;
    else enPesos[movimiento.sentido] = enPesos[movimiento.sentido].add(equivalente);
  }

  return (
    <section id="movimientos" aria-label="Resumen de movimientos" className="min-w-0 scroll-mt-24 space-y-4">
      <SectionHeading title="Resumen de movimientos" description={fuentesParciales
        ? "Movimientos visibles según tus permisos."
        : "Cobros a clientes, pagos a proveedores, gastos de caja chica y jornales de utileros."} />
      {sinJornales && <Alert tone="info">Los egresos y el saldo excluyen los jornales de utileros.</Alert>}
      {sinMoneda > 0 && <p className="text-sm text-amber-800">Se excluyeron {sinMoneda} {sinMoneda === 1 ? "movimiento con método de pago inválido" : "movimientos con métodos de pago inválidos"} de los totales y del saldo.</p>}
      {(soloTotales || filas.length === 0) && <div className="grid gap-x-8 gap-y-3 border-y border-neutral-200 py-3 sm:grid-cols-2">
        {MONEDAS_EVENTO.map(moneda => {
          const { ingreso, egreso } = totales[moneda];
          const saldo = ingreso.sub(egreso);
          return (
            <div key={moneda} className="min-w-0">
              <p className="mb-2 text-xs font-semibold text-neutral-600">{moneda}</p>
              <dl className="grid grid-cols-3 gap-x-2 text-xs [overflow-wrap:anywhere] sm:text-sm">
                <div><dt className="text-neutral-500">Ingresos</dt><dd className="mt-0.5 font-medium tabular-nums">{importe(ingreso, moneda)}</dd></div>
                <div><dt className="text-neutral-500">Egresos</dt><dd className="mt-0.5 font-medium tabular-nums">{importe(egreso, moneda)}</dd></div>
                <div><dt className="text-neutral-500">Saldo</dt><dd className={`mt-0.5 font-semibold tabular-nums ${saldo.isNegative() ? "text-rose-700" : "text-neutral-950"}`}>{importe(saldo, moneda)}</dd></div>
              </dl>
            </div>
          );
        })}
      </div>}
      {!soloTotales && (filas.length === 0 ? (
        <div className="table-wrap"><EmptyState compact title="Todavía no hay movimientos registrados" /></div>
      ) : (
        <>
          <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Movimientos por fuente">
            <table className="table table-compact table-stack">
              <thead><tr>
                <th scope="col">Detalle</th>
                <th scope="col">Fecha / forma de pago</th>
                {columnas.map(c => <th key={c.id} scope="col" className="num">{c.etiqueta}</th>)}
              </tr></thead>
              {[...porFuente].map(([fuente, grupo]) => (
                <tbody key={fuente}>
                  <tr className="table-group"><th scope="rowgroup" colSpan={5}>{fuente}</th></tr>
                  {grupo.filas.map(fila => {
                    const nota = notaFila(fila);
                    return (
                      <tr key={fila.id}>
                        <td data-primary>
                          <span className="cell-main cell-truncate" title={fila.detalle}>{fila.detalle}</span>
                          <span className="cell-sub cell-truncate" title={nota}>{nota}</span>
                        </td>
                        <td data-label="Fecha / forma de pago" className="tabular-nums">
                          <div>
                            <span className="cell-main whitespace-nowrap">{fechaFila(fila)}</span>
                            <span className="cell-sub">{fila.metodoLabel ?? metodoEvento(fila.metodo)}</span>
                          </div>
                        </td>
                        {columnas.map(c => (
                          <td key={c.id} data-label={c.etiqueta} className={c.id === "saldo" ? "num font-semibold" : "num"}>
                            {importeFila(fila, c.id)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {/* Con un solo movimiento, el subtotal repetiría la fila. */}
                  {MONEDAS_EVENTO.filter(moneda => grupo.filas.filter(fila => fila.moneda === moneda).length > 1).map(moneda => (
                    <tr key={moneda} className="table-group">
                      <th scope="row" colSpan={2}>Subtotal {moneda}</th>
                      <td className="num" data-label="Ingreso">{importe(grupo.subtotales[moneda].ingreso, moneda)}</td>
                      <td className="num" data-label="Egreso">{importe(grupo.subtotales[moneda].egreso, moneda)}</td>
                      <td />
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                {MONEDAS_EVENTO.map(moneda => (
                  <tr key={moneda}>
                    <th scope="row" colSpan={2}>Total {moneda}</th>
                    <td className="num" data-label="Ingresos">{importe(totales[moneda].ingreso, moneda)}</td>
                    <td className="num" data-label="Egresos">{importe(totales[moneda].egreso, moneda)}</td>
                    <td className="num" data-label="Saldo">{importe(totales[moneda].ingreso.sub(totales[moneda].egreso), moneda)}</td>
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="min-w-0 space-y-3">
              <SectionHeading title="Egresos por rubro y proveedor" />
              <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Egresos por rubro y proveedor">
                {egresos.length === 0 ? <EmptyState compact title="Sin egresos registrados" /> : (
                  <table className="table table-compact table-stack">
                    <thead><tr>
                      <th scope="col">Rubro / proveedor</th>
                      <th scope="col" className="num">ARS</th>
                      <th scope="col" className="num">USD</th>
                    </tr></thead>
                    <tbody>{egresos.map(fila => (
                      <tr key={JSON.stringify([fila.rubro, fila.tercero])}>
                        <td data-primary>
                          <span className="cell-main cell-truncate" title={fila.rubro}>{fila.rubro}</span>
                          <span className="cell-sub cell-truncate" title={fila.tercero}>{fila.tercero}</span>
                        </td>
                        {MONEDAS_EVENTO.map(moneda => <td key={moneda} data-label={moneda} className="num">{importe(fila[moneda], moneda)}</td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                )}
              </div>
            </section>
            <details className="min-w-0 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">Flujo equivalente en ARS</summary>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 [overflow-wrap:anywhere]">
                <div><dt>Ingresos</dt><dd className="font-semibold tabular-nums">{importeEvento(enPesos.ingreso, "ARS")}</dd></div>
                <div><dt>Egresos</dt><dd className="font-semibold tabular-nums">{importeEvento(enPesos.egreso, "ARS")}</dd></div>
                <div><dt>{enPesos.sinTc ? "Saldo parcial" : "Saldo"}</dt><dd className="font-semibold tabular-nums">{importe(enPesos.ingreso.sub(enPesos.egreso), "ARS")}</dd></div>
              </dl>
              {enPesos.sinTc > 0 && <p className="mt-2 text-xs text-amber-800">Hay {enPesos.sinTc} {enPesos.sinTc === 1 ? "movimiento" : "movimientos"} en USD pendientes de conversión.</p>}
            </details>
          </div>
        </>
      ))}
    </section>
  );
}
