"use client";

import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";
import { Alert } from "@/components/ui/alert";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiBand } from "@/components/ui/kpi-band";
import { fechaArgentina } from "@/lib/fechas";
import { decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { useAccionesMovimiento } from "./acciones-movimiento";
import { TcDetalle } from "./pagos-proveedores";

/**
 * Caja chica del evento: saldo por moneda e historial.
 *
 * El saldo de una caja es plata física en cada moneda: se muestra por
 * separado y sin convertir (igual que en Caja chica móvil). La conversión a
 * pesos es para los informes, no para saber cuánto hay en la caja.
 */

const METODOS: Record<string, string> = {
  EFECTIVO_USD: "Efectivo USD",
  EFECTIVO_ARS: "Efectivo ARS",
  TRANSF_ARS: "Transf. ARS",
  TRANSF_USD: "Transf. USD",
};

type Movimiento = {
  id: string;
  monto: number;
  metodoPago?: string | null;
  tipoCambio?: number | null;
  sentido?: string | null;
  empleadaEncargada: string;
  concepto: string | null;
  fecha: Date;
};

export function CajaChicaForm({
  movimientos,
  saldos,
  tcEvento = null,
  puedeEditar,
}: {
  movimientos: Movimiento[];
  puedeEditar: boolean;
  tcEvento?: number | null;
  /** Calculados en el servidor con decimales exactos (saldosCajaPorMoneda). */
  saldos: { saldoArs: string; saldoUsd: string };
}) {
  const ordenados = [...movimientos].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  const { acciones, dialogos } = useAccionesMovimiento();
  const arsNegativo = decimalEvento(saldos.saldoArs).lt(0);
  const usdNegativo = decimalEvento(saldos.saldoUsd).lt(0);

  return (
    <section className="min-w-0 space-y-3">
      <SectionHeading title="Movimientos de caja chica" />
      {ordenados.length === 0 && <KpiBand label="Saldos de caja chica" items={[
        { label: "Saldo en pesos", value: importeEvento(saldos.saldoArs, "ARS"), tone: arsNegativo ? "negative" : "neutral" },
        { label: "Saldo en dólares", value: importeEvento(saldos.saldoUsd, "USD"), tone: usdNegativo ? "negative" : "neutral" },
      ]} />}
      {(arsNegativo || usdNegativo) && (
        <Alert tone="warning">Saldo negativo. Registrá la reposición con “Entra a caja”.</Alert>
      )}
      {dialogos}
      {ordenados.length === 0 ? (
        <div className="table-wrap"><EmptyState compact title="Todavía no hay movimientos de caja chica" /></div>
      ) : (
        <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Movimientos de caja chica">
          <table className="table table-compact table-stack">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Fecha / forma de pago</th>
                <th>Movimiento</th>
                <th>Encargado/a</th>
                <th className="num">Monto</th>
                {puedeEditar && <th><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {ordenados.map((c) => {
                const egreso = cajaSentidoEsEgreso(c.sentido);
                return (
                  <tr key={c.id}>
                    <td data-primary>
                      <span className="cell-main cell-truncate" title={c.concepto ?? undefined}>{c.concepto || "Movimiento de caja"}</span>
                    </td>
                    <td data-label="Fecha / forma de pago" className="tabular-nums">
                      <div>
                        <span className="cell-main whitespace-nowrap">{fechaArgentina(c.fecha).split("-").reverse().join("/")}</span>
                        <span className="cell-sub">{METODOS[c.metodoPago ?? ""] ?? "Efectivo ARS"}</span>
                      </div>
                    </td>
                    <td data-label="Movimiento"><span className="badge badge-neutral">{egreso ? "Sale" : "Entra"}</span></td>
                    <td data-label="Encargado/a"><span className={c.empleadaEncargada ? "cell-truncate" : "cell-muted"} title={c.empleadaEncargada}>{c.empleadaEncargada || "—"}</span></td>
                    <td data-label="Monto" className="num font-semibold">
                      <div>
                        <span className={c.monto === 0 ? "cell-muted" : egreso || c.monto < 0 ? "cell-neg" : undefined}>
                          {c.monto === 0 ? "—" : (
                            <>{c.monto < 0 ? "" : egreso ? "− " : "+ "}{formatMonto(c.monto, monedaDeMetodo(c.metodoPago))}</>
                          )}
                        </span>
                        <TcDetalle monto={c.monto} metodoPago={c.metodoPago} tipoCambio={c.tipoCambio} tcEvento={tcEvento} />
                      </div>
                    </td>
                    {puedeEditar && <td className="cell-actions">{acciones({
                      movimiento: c, etiqueta: c.concepto || (egreso ? "Salida de caja" : "Entrada de caja"),
                      datos: { clase: "caja", sentido: egreso ? "EGRESO" : "INGRESO", empleadaEncargada: c.empleadaEncargada },
                      editar: true, eliminar: true,
                    })}</td>}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {([["ARS", saldos.saldoArs], ["USD", saldos.saldoUsd]] as const).map(([moneda, saldo]) => {
                const monto = decimalEvento(saldo);
                return (
                  <tr key={moneda}>
                    <th scope="row" colSpan={4}>Saldo {moneda}</th>
                    <td className="num"><span className={monto.isZero() ? "cell-muted" : monto.isNegative() ? "cell-neg" : undefined}>
                      {monto.isZero() ? "—" : importeEvento(saldo, moneda)}
                    </span></td>
                    {puedeEditar && <td />}
                  </tr>
                );
              })}
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
