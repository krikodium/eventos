"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ROL_COMPROMISO, ROL_MOVIMIENTO, esMovimientoPago } from "@/lib/pagos-proveedor-utils";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";

type Pago = {
  id: string;
  monto: number;
  fecha: Date;
  concepto: string | null;
  metodoPago: string;
  numeroFactura?: string | null;
  tipoCambio?: number | null;
  rol?: string;
  compromisoId?: string | null;
  proveedor: { nombre: string };
  rubro: { nombre: string };
};

type Props = {
  pagos: Pago[];
  puedeEliminar: boolean;
  tcEvento?: number | null;
};

const METODOS: Record<string, string> = {
  EFECTIVO_USD: "Efectivo USD",
  EFECTIVO_ARS: "Efectivo ARS",
  TRANSF_ARS: "Transf. ARS",
  TRANSF_USD: "Transf. USD",
  EFECTIVO: "Efectivo ARS",
  TRANSFERENCIA: "Transf. ARS",
};

export function PagosProveedores({
  pagos,
  puedeEliminar,
  tcEvento = null,
}: Props) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [confirmar, dialogo] = useConfirm();

  async function handleDelete(p: Pago) {
    if (!puedeEliminar) return;
    const esComp = (p.rol ?? ROL_MOVIMIENTO) === ROL_COMPROMISO;
    const si = await confirmar({
      titulo: esComp ? "¿Eliminar esta cotización?" : "¿Eliminar este pago?",
      detalle: `${p.proveedor.nombre} · ${formatMonto(p.monto, monedaDeMetodo(p.metodoPago))} · ${new Date(
        p.fecha
      ).toLocaleDateString("es-AR")}. No se puede deshacer.`,
      confirmar: "Eliminar",
      peligro: true,
    });
    if (!si) return;
    setDeletingId(p.id);
    setError("");
    try {
      const res = await fetch(`/api/pagos-proveedor/${p.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "No se pudo eliminar");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setDeletingId(null);
    }
  }

  const pagosOrdenados = [...pagos].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );
  const soloMovimientos = pagos.filter(esMovimientoPago);
  const soloCompromisos = pagos.filter((p) => (p.rol ?? ROL_MOVIMIENTO) === ROL_COMPROMISO);

  // Cada moneda se totaliza por separado: sumar ARS + USD da un número sin sentido.
  const sumar = (filas: Pago[], moneda: "ARS" | "USD") =>
    filas.filter((p) => monedaDeMetodo(p.metodoPago) === moneda).reduce((s, p) => s + p.monto, 0);
  const pagadoArs = sumar(soloMovimientos, "ARS");
  const pagadoUsd = sumar(soloMovimientos, "USD");
  const cotizadoArs = sumar(soloCompromisos, "ARS");
  const cotizadoUsd = sumar(soloCompromisos, "USD");

  return (
    <div className="space-y-4">
      {dialogo}
      {error && <p role="alert" className="form-error">{error}</p>}
      {pagos.length > 0 ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50 text-left">
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Tipo</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Fecha</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Proveedor</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Rubro</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Concepto</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Forma de pago</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase">Factura</th>
                  <th className="py-2.5 px-3 text-xs font-semibold text-neutral-600 uppercase text-right">Monto</th>
                  <th className="py-2.5 px-3 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {pagosOrdenados.map((p) => {
                  const esComp = (p.rol ?? ROL_MOVIMIENTO) === ROL_COMPROMISO;
                  return (
                    <tr key={p.id} className="hover:bg-neutral-50/50 transition-colors">
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            esComp ? "bg-neutral-200 text-neutral-800" : "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {esComp ? "Cotización" : "Pago"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-neutral-600">
                        {new Date(p.fecha).toLocaleDateString("es-AR")}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-neutral-900">{p.proveedor.nombre}</td>
                      <td className="py-2.5 px-3 text-neutral-600">{p.rubro.nombre}</td>
                      <td className="py-2.5 px-3 text-neutral-500 max-w-[180px] truncate" title={p.concepto ?? undefined}>
                        {p.concepto || "—"}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-neutral-100 text-neutral-700">
                          {METODOS[p.metodoPago] ?? p.metodoPago}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-neutral-600 whitespace-nowrap">
                        {p.numeroFactura ?? "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
                        {formatMonto(p.monto, monedaDeMetodo(p.metodoPago))}
                        <TcDetalle monto={p.monto} metodoPago={p.metodoPago} tipoCambio={p.tipoCambio} tcEvento={tcEvento} />
                      </td>
                      <td className="py-2.5 px-3">
                        {puedeEliminar && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            disabled={deletingId === p.id}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors disabled:opacity-50"
                            aria-label={`Eliminar registro de ${p.proveedor.nombre}`}
                          >
                            {deletingId === p.id ? (
                              <LoadingSpinner className="h-4 w-4" />
                            ) : (
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <dl className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-[13px] text-neutral-500">
            <div className="flex gap-1.5">
              <dt>Pagado ARS</dt>
              <dd className="font-semibold tabular-nums text-neutral-900">{formatMonto(pagadoArs, "ARS")}</dd>
            </div>
            {pagadoUsd > 0 && (
              <div className="flex gap-1.5">
                <dt>Pagado USD</dt>
                <dd className="font-semibold tabular-nums text-neutral-900">{formatMonto(pagadoUsd, "USD")}</dd>
              </div>
            )}
            {(cotizadoArs > 0 || cotizadoUsd > 0) && (
              <div className="flex gap-1.5">
                <dt>Cotizado</dt>
                <dd className="font-semibold tabular-nums text-neutral-900">
                  {[cotizadoArs > 0 && formatMonto(cotizadoArs, "ARS"), cotizadoUsd > 0 && formatMonto(cotizadoUsd, "USD")]
                    .filter(Boolean)
                    .join(" + ")}
                </dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <p className="empty">Todavía no hay pagos ni cotizaciones registrados.</p>
      )}
    </div>
  );
}

/** Debajo del monto USD: con qué TC se pasa a pesos, o aviso si falta. */
export function TcDetalle({
  monto,
  metodoPago,
  tipoCambio,
  tcEvento,
}: {
  monto: number;
  metodoPago?: string | null;
  tipoCambio?: number | null;
  /** TC de respaldo del evento, para movimientos sin TC propio. */
  tcEvento?: number | null;
}) {
  if (monedaDeMetodo(metodoPago) !== "USD") return null;
  const tc = tipoCambio || tcEvento;
  if (!tc) {
    return <span className="block text-[11px] font-normal text-amber-700">sin tipo de cambio</span>;
  }
  return (
    <span className="block text-[11px] font-normal text-neutral-400">
      {tipoCambio ? "TC" : "TC evento"} {tc.toLocaleString("es-AR")} · ≈ {formatMonto(monto * tc, "ARS")}
    </span>
  );
}
