"use client";

import { fechaArgentina, hoyInput } from "@/lib/fechas";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/estado-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeading } from "@/components/layout/section-heading";
import { useAccionesMovimiento } from "./acciones-movimiento";
import { Combobox, type ComboboxHandle } from "@/components/ui/combobox";
import { Segmented } from "@/components/ui/segmented";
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
  tipoCambio?: number | null;
  tienePagos: boolean;
  estado: EstadoCompromiso;
  concepto: string | null;
  fecha: Date;
  fechaVencimiento?: Date | null;
};

const ESTADO: Record<EstadoCompromiso, { label: string; tono: "warning" | "success" }> = {
  PENDIENTE: { label: "Pendiente", tono: "warning" },
  PARTE_PAGA: { label: "Parte paga", tono: "warning" },
  PAGADO: { label: "Pagado", tono: "success" },
};

type Proveedor = { id: string; nombre: string; rubroNombre: string };


export function CompromisosProveedorEmpleado({
  eventoId,
  items,
  proveedores,
  puedeCargar,
  puedeEliminar,
}: {
  eventoId: string;
  items: CompromisoResumen[];
  proveedores: Proveedor[];
  puedeCargar: boolean;
  puedeEliminar: boolean;
}) {
  const router = useRouter();
  const { acciones, dialogos } = useAccionesMovimiento();
  const proveedorRef = useRef<ComboboxHandle>(null);
  const montoRef = useRef<HTMLInputElement>(null);
  const [proveedorId, setProveedorId] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<Moneda>("ARS");
  const [fecha, setFecha] = useState(hoyInput);
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [concepto, setConcepto] = useState("");
  const [guardando, setGuardando] = useState(false);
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

  return (
    <div className="space-y-5">
      {dialogos}
      {puedeCargar && (
        <section>
          <SectionHeading title="Cargar cotización de proveedor" className="mb-3" />
          <form onSubmit={guardar} className="surface" noValidate>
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
                    <Alert tone="danger">{error}</Alert>
                  ) : ok ? (
                    <Alert tone="success">{ok}</Alert>
                  ) : null}
                </div>
                <Button type="submit" loading={guardando}>Registrar cotización</Button>
              </footer>
          </form>
        </section>
      )}

      <SectionHeading title="Cotizaciones de proveedores" />
      {items.length > 0 ? (
        <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Cotizaciones de proveedores">
          <table className="table table-compact table-stack">
            <thead>
              <tr>
                <th>Proveedor / rubro</th>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Estado</th>
                <th>Fecha límite</th>
                <th className="num">Monto acordado</th>
                {(puedeCargar || puedeEliminar) && <th><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td data-primary>
                    <span className="cell-main cell-truncate" title={row.proveedorNombre}>{row.proveedorNombre}</span>
                    <span className="cell-sub cell-truncate" title={row.rubroNombre}>{row.rubroNombre}</span>
                  </td>
                  <td data-label="Fecha" className="tabular-nums whitespace-nowrap">{fechaArgentina(row.fecha).split("-").reverse().join("/")}</td>
                  <td data-label="Concepto"><span className={row.concepto ? "cell-truncate" : "cell-muted"} title={row.concepto ?? undefined}>{row.concepto || "—"}</span></td>
                  <td data-label="Estado"><Badge tono={ESTADO[row.estado].tono}>{ESTADO[row.estado].label}</Badge></td>
                  <td data-label="Fecha límite" className="tabular-nums whitespace-nowrap">
                    {row.fechaVencimiento ? fechaArgentina(row.fechaVencimiento).split("-").reverse().join("/") : <span className="cell-muted">—</span>}
                  </td>
                  <td data-label="Monto acordado" className="num font-semibold">
                    <span className={row.montoTotal === 0 ? "cell-muted" : row.montoTotal < 0 ? "cell-neg" : undefined}>
                      {row.montoTotal === 0 ? "—" : formatMonto(row.montoTotal, monedaDeMetodo(row.metodoPago))}
                    </span>
                  </td>
                  {(puedeCargar || puedeEliminar) && <td className="cell-actions">{acciones({
                    movimiento: { ...row, monto: row.montoTotal },
                    datos: { clase: "cotizacion", fechaVencimiento: row.fechaVencimiento },
                    etiqueta: "Cotización de " + row.proveedorNombre,
                    editar: puedeCargar, eliminar: puedeEliminar && !row.tienePagos,
                  })}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap"><EmptyState compact title="Todavía no hay cotizaciones para este evento" /></div>
      )}
    </div>
  );
}
