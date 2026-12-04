"use client";

import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";
import { Alert } from "@/components/ui/alert";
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
    <div className="space-y-4">
      <KpiBand label="Saldos de caja chica" items={[
        { label: "Saldo en pesos", value: importeEvento(saldos.saldoArs, "ARS"), tone: arsNegativo ? "negative" : "neutral" },
        { label: "Saldo en dólares", value: importeEvento(saldos.saldoUsd, "USD"), tone: usdNegativo ? "negative" : "neutral" },
      ]} />
      {(arsNegativo || usdNegativo) && (
        <Alert tone="warning">Saldo negativo. Registrá la reposición con “Entra a caja”.</Alert>
      )}
      {dialogos}
      {ordenados.length === 0 ? (
        <div className="surface"><EmptyState compact title="Todavía no hay movimientos de caja chica" /></div>
      ) : (
        <div className="table-wrap">
          <table className="table table-stack">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Movimiento</th>
                <th>Concepto</th>
                <th>Encargado/a</th>
                <th>Forma de pago</th>
                <th className="num">Monto</th>
                {puedeEditar && <th><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {ordenados.map((c) => {
                const egreso = cajaSentidoEsEgreso(c.sentido);
                return (
                  <tr key={c.id}>
                    <td data-label="Fecha" className="tabular-nums">{fechaArgentina(c.fecha).split("-").reverse().join("/")}</td>
                    <td data-label="Movimiento">
                      <span className={`badge ${egreso ? "badge-neutral" : "badge-success"}`}>
                        {egreso ? "Sale" : "Entra"}
                      </span>
                    </td>
                    <td data-primary className="break-words">{c.concepto || "Movimiento de caja"}</td>
                    <td data-label="Encargado/a" className="break-all">{c.empleadaEncargada}</td>
                    <td data-label="Forma de pago">{METODOS[c.metodoPago ?? ""] ?? "Efectivo ARS"}</td>
                    <td data-label="Monto" className={`num font-semibold ${egreso ? "text-neutral-900" : "text-emerald-700"}`}>
                      <span>
                      {egreso ? "− " : "+ "}
                      {formatMonto(c.monto, monedaDeMetodo(c.metodoPago))}
                      <TcDetalle monto={c.monto} metodoPago={c.metodoPago} tipoCambio={c.tipoCambio} tcEvento={tcEvento} />
                      </span>
                    </td>
                    {puedeEditar && <td>{acciones({
                      movimiento: c, etiqueta: c.concepto || (egreso ? "Salida de caja" : "Entrada de caja"),
                      datos: { clase: "caja", sentido: egreso ? "EGRESO" : "INGRESO", empleadaEncargada: c.empleadaEncargada },
                      editar: true, eliminar: true,
                    })}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
