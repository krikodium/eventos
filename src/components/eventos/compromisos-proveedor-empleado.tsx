"use client";

import { hoyInput } from "@/lib/fechas";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Combobox, type ComboboxHandle } from "@/components/ui/combobox";
import { Segmented } from "@/components/ui/segmented";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { EstadoCompromiso } from "@/lib/pagos-proveedor-utils";
import { formatMonto, formatMontoInput, monedaDeMetodo, normalizarMontoAr, type Moneda } from "@/lib/montos-input";

/**
 * Cotizaciones del evento para quien las carga pero no registra pagos.
 * El estado (pendiente, parte paga, pagado) lo mueven los pagos que registra
 * un administrador imputándolos a cada cotización.
 */

export type CompromisoResumen = {
  id: string;
  proveedorNombre: string;
  rubroNombre: string;
  montoTotal: number;
  metodoPago?: string;
  estado: EstadoCompromiso;
  concepto: string | null;
  fecha: Date;
  fechaVencimiento?: Date | null;
};

const ESTADO: Record<EstadoCompromiso, { label: string; clase: string }> = {
  PENDIENTE: { label: "Pendiente", clase: "badge badge-warning" },
  PARTE_PAGA: { label: "Parte paga", clase: "badge badge-accent" },
  PAGADO: { label: "Pagado", clase: "badge badge-success" },
};

type Proveedor = { id: string; nombre: string; rubroNombre: string };


export function CompromisosProveedorEmpleado({
  eventoId,
  items,
  proveedores,
  puedeCargar,
}: {
  eventoId: string;
  items: CompromisoResumen[];
  proveedores: Proveedor[];
  puedeCargar: boolean;
}) {
  const router = useRouter();
  const [confirmar, dialogo] = useConfirm();
  const proveedorRef = useRef<ComboboxHandle>(null);
  const montoRef = useRef<HTMLInputElement>(null);
  const [proveedorId, setProveedorId] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<Moneda>("ARS");
  const [fecha, setFecha] = useState(hoyInput);
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [concepto, setConcepto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  const opciones = useMemo(
    () => proveedores.map((p) => ({ value: p.id, label: p.nombre, detail: p.rubroNombre })),
    [proveedores]
  );
  const montoNormalizado = normalizarMontoAr(monto);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!proveedorId) return setError("Elegí un proveedor.");
    if (!montoNormalizado) return setError("Ingresá un monto mayor a cero (ej. 150.000 o 1500,50).");
    setGuardando(true);
    setError("");
    setOk("");
    try {
      const res = await fetch("/api/pagos-proveedor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventoId,
          proveedorId,
          monto: montoNormalizado,
          // La cotización guarda la moneda en la que se acordó.
          metodoPago: moneda === "USD" ? "TRANSF_USD" : "TRANSF_ARS",
          fecha,
          fechaVencimiento: fechaVencimiento || null,
          concepto: concepto.trim() || null,
          rol: "COMPROMISO",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar la cotización");
      const nombre = proveedores.find((p) => p.id === proveedorId)?.nombre ?? "";
      setOk(`Cotización de ${nombre} · ${formatMonto(Number(montoNormalizado), moneda)}`);
      setProveedorId("");
      setMonto("");
      setConcepto("");
      setFechaVencimiento("");
      router.refresh();
      requestAnimationFrame(() => proveedorRef.current?.focus());
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la cotización");
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(row: CompromisoResumen) {
    const si = await confirmar({
      titulo: "¿Eliminar esta cotización?",
      detalle: `${row.proveedorNombre} · ${formatMonto(row.montoTotal, monedaDeMetodo(row.metodoPago))}. Solo se puede eliminar mientras no tenga pagos.`,
      confirmar: "Eliminar",
      peligro: true,
    });
    if (!si) return;
    setEliminandoId(row.id);
    setError("");
    try {
      const res = await fetch(`/api/pagos-proveedor/${row.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo eliminar");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setEliminandoId(null);
    }
  }

  return (
    <div className="space-y-5">
      {dialogo}
      {puedeCargar && (
        <form onSubmit={guardar} className="registro" noValidate aria-labelledby="cotiz-titulo">
          <header className="registro-header">
            <h2 id="cotiz-titulo">Cargar cotización de proveedor</h2>
            <p className="hidden text-[12px] text-neutral-400 sm:block">
              <kbd>Enter</kbd> guarda
            </p>
          </header>
          <div className="registro-body">
            <div className="registro-row">
              <div className="field field-grow">
                <label htmlFor="cotiz-proveedor" className="field-label">Proveedor</label>
                <Combobox
                  ref={proveedorRef}
                  id="cotiz-proveedor"
                  options={opciones}
                  value={proveedorId}
                  onChange={setProveedorId}
                  placeholder="Escribí para buscar…"
                  onCommit={() => montoRef.current?.focus()}
                />
              </div>
              <div className="field">
                <span className="field-label">Moneda</span>
                <Segmented
                  ariaLabel="Moneda de la cotización"
                  value={moneda}
                  onChange={setMoneda}
                  options={[
                    { value: "ARS", label: "ARS" },
                    { value: "USD", label: "USD" },
                  ]}
                />
              </div>
              <div className="field">
                <label htmlFor="cotiz-monto" className="field-label">Monto acordado</label>
                <div className="money-input">
                  <span aria-hidden>{moneda === "USD" ? "US$" : "$"}</span>
                  <input
                    ref={montoRef}
                    id="cotiz-monto"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    value={monto}
                    aria-invalid={(monto.trim() !== "" && !montoNormalizado) || undefined}
                    onChange={(e) => setMonto(e.target.value)}
                    onBlur={() => setMonto((m) => formatMontoInput(m))}
                  />
                </div>
              </div>
              <div className="field field-narrow">
                <label htmlFor="cotiz-fecha" className="field-label">Fecha</label>
                <input id="cotiz-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </div>
            </div>
            <div className="registro-row">
              <div className="field field-narrow">
                <label htmlFor="cotiz-vencimiento" className="field-label">Fecha límite de pago</label>
                <input id="cotiz-vencimiento" type="date" min="2000-01-01" max="2100-12-31" value={fechaVencimiento} onChange={e => setFechaVencimiento(e.target.value)} />
              </div>
              <div className="field field-grow">
                <label htmlFor="cotiz-concepto" className="field-label">Concepto</label>
                <input
                  id="cotiz-concepto"
                  value={concepto}
                  placeholder="Ej. catering 150 cubiertos"
                  onChange={(e) => setConcepto(e.target.value)}
                />
              </div>
            </div>
          </div>
          <footer className="registro-footer">
            <div className="min-h-5 text-[13px]" aria-live="polite">
              {error ? (
                <span className="font-medium text-rose-700">{error}</span>
              ) : ok ? (
                <span className="font-medium text-emerald-700">✓ {ok}</span>
              ) : null}
            </div>
            <button type="submit" disabled={guardando} className="btn btn-primary h-10">
              {guardando && <LoadingSpinner className="h-4 w-4 text-white" />}
              {guardando ? "Guardando…" : "Registrar cotización"}
            </button>
          </footer>
        </form>
      )}

      {!puedeCargar && error && <p role="alert" className="form-error">{error}</p>}

      {items.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proveedor</th>
                <th>Concepto</th>
                <th>Estado</th>
                <th>Fecha límite</th>
                <th className="text-right">Monto acordado</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap tabular-nums">{new Date(row.fecha).toLocaleDateString("es-AR")}</td>
                  <td>
                    <p className="font-medium text-neutral-900">{row.proveedorNombre}</p>
                    <p className="text-xs text-neutral-500">{row.rubroNombre}</p>
                  </td>
                  <td className="max-w-[220px] truncate" title={row.concepto ?? undefined}>
                    {row.concepto || "—"}
                  </td>
                  <td>
                    <span className={ESTADO[row.estado].clase}>{ESTADO[row.estado].label}</span>
                  </td>
                  <td className="whitespace-nowrap">{row.fechaVencimiento ? new Date(row.fechaVencimiento).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" }) : "Sin fecha límite"}</td>
                  <td className="whitespace-nowrap text-right font-semibold tabular-nums text-neutral-900">
                    {formatMonto(row.montoTotal, monedaDeMetodo(row.metodoPago))}
                  </td>
                  <td>
                    {puedeCargar && row.estado === "PENDIENTE" && (
                      <button
                        type="button"
                        onClick={() => eliminar(row)}
                        disabled={eliminandoId === row.id}
                        aria-label={`Eliminar cotización de ${row.proveedorNombre}`}
                        className="rounded p-1.5 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {eliminandoId === row.id ? (
                          <LoadingSpinner className="h-4 w-4" />
                        ) : (
                          <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6" />
                          </svg>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Todavía no hay cotizaciones cargadas para este evento.</p>
      )}
    </div>
  );
}
