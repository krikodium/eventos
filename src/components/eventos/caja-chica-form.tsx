"use client";

import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";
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
}: {
  movimientos: Movimiento[];
  tcEvento?: number | null;
  /** Calculados en el servidor con decimales exactos (saldosCajaPorMoneda). */
  saldos: { saldoArs: string; saldoUsd: string };
}) {
  const ordenados = [...movimientos].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  const ars = Number(saldos.saldoArs);
  const usd = Number(saldos.saldoUsd);

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-neutral-200 bg-white sm:divide-x sm:divide-neutral-200">
        <div className="px-5 py-4">
          <dt className="text-[12px] font-medium text-neutral-500">Saldo en pesos</dt>
          <dd className={`mt-1 text-2xl font-semibold tabular-nums ${ars < 0 ? "text-rose-700" : "text-neutral-950"}`}>
            {formatMonto(ars, "ARS")}
          </dd>
        </div>
        <div className="px-5 py-4">
          <dt className="text-[12px] font-medium text-neutral-500">Saldo en dólares</dt>
          <dd className={`mt-1 text-2xl font-semibold tabular-nums ${usd < 0 ? "text-rose-700" : "text-neutral-950"}`}>
            {formatMonto(usd, "USD")}
          </dd>
        </div>
      </dl>
      {(ars < 0 || usd < 0) && (
        <p className="text-[13px] text-amber-800">
          Saldo negativo: salió más plata de la que entró. Registrá la reposición con “Entra a caja”.
        </p>
      )}

      {ordenados.length === 0 ? (
        <p className="empty">Todavía no hay movimientos de caja chica.</p>
      ) : (
        <div className="table-wrap bg-white">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Movimiento</th>
                <th>Concepto</th>
                <th>Encargado/a</th>
                <th>Forma de pago</th>
                <th className="text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map((c) => {
                const egreso = cajaSentidoEsEgreso(c.sentido);
                return (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap tabular-nums">{new Date(c.fecha).toLocaleDateString("es-AR")}</td>
                    <td>
                      <span className={`badge ${egreso ? "badge-neutral" : "badge-success"}`}>
                        {egreso ? "Sale" : "Entra"}
                      </span>
                    </td>
                    <td>{c.concepto || "—"}</td>
                    <td>{c.empleadaEncargada}</td>
                    <td className="whitespace-nowrap">{METODOS[c.metodoPago ?? ""] ?? "Efectivo ARS"}</td>
                    <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${egreso ? "text-neutral-900" : "text-emerald-700"}`}>
                      {egreso ? "− " : "+ "}
                      {formatMonto(c.monto, monedaDeMetodo(c.metodoPago))}
                      <TcDetalle monto={c.monto} metodoPago={c.metodoPago} tipoCambio={c.tipoCambio} tcEvento={tcEvento} />
                    </td>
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
