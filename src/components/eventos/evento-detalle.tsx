"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/ui/empty-state";
import { fechaArgentina } from "@/lib/fechas";
import { useAccionesMovimiento } from "./acciones-movimiento";
import { useRouter } from "next/navigation";
import { PagosProveedores, TcDetalle } from "./pagos-proveedores";
import { PlanillaUtileros } from "./planilla-utileros";
import { CajaChicaForm } from "./caja-chica-form";
import { etiquetasIngresos } from "@/lib/ingresos";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";
import { CompromisosProveedorEmpleado, type CompromisoResumen } from "./compromisos-proveedor-empleado";
import type { EventosPermisos } from "@/lib/permisos";
import { sumarImportesArsSeguro } from "@/lib/cartera-eventos";

type Evento = {
  id: string;
  fecha: Date;
  tipoCambioUsd?: number | null;
  pagosProveedores: Array<{
    id: string;
    monto: number;
    fecha: Date;
    concepto: string | null;
    metodoPago: string;
    numeroFactura?: string | null;
    tipoCambio?: number | null;
    rol?: string;
    proveedorId: string;
    fechaVencimiento?: Date | null;
    compromisoId?: string | null;
    proveedor: { nombre: string };
    rubro: { nombre: string };
  }>;
  diasUtileros: Array<{
    id: string;
    puedeEliminar: boolean;
    dias: number;
    monto: number;
    tipo?: string;
    utileroId: string;
    utilero: { id: string; nombre: string };
  }>;
  utilerosEnEvento?: Array<{
    id: string;
    utileroId: string;
    anticipo: number;
    montoTransferencia: number | null;
    montoEfectivo: number | null;
    metodoTransferencia: string | null;
    metodoEfectivo: string | null;
    utilero: { id: string; nombre: string };
  }>;
  diasArmado?: number;
  cajaChica?: Array<{
    id: string;
    monto: number;
    metodoPago?: string;
    tipoCambio?: number | null;
    sentido?: string | null;
    empleadaEncargada: string;
    concepto: string | null;
    fecha: Date;
  }>;
  ingresos: Array<{
    id: string;
    monto: number;
    metodoPago?: string;
    tipoCambio?: number | null;
    concepto: string | null;
    fecha: Date;
    tipo: string;
    numeroFactura: string | null;
  }>;
};

type Props = {
  evento: Evento;
  permisos: EventosPermisos;
  compromisosResumen: CompromisoResumen[];
  /** Para el alta de cotizaciones de quien no registra pagos. */
  proveedores: Array<{ id: string; nombre: string; rubroNombre: string }>;
  /** Saldo de caja por moneda, calculado en el servidor. */
  saldosCaja: { saldoArs: string; saldoUsd: string };
  isAdmin: boolean;
  utilerosRemovibles: string[];
  verMovimientos: boolean;
  /** Sección activa, decidida por la URL en la página. */
  seccion: "cobros" | "pagos" | "utileros" | "caja";
};

export function EventoDetalle({ evento, permisos, compromisosResumen, proveedores, saldosCaja, isAdmin, utilerosRemovibles, verMovimientos, seccion }: Props) {
  const router = useRouter();

  const soloVistaCompromisos =
    !isAdmin && !permisos.verMovimientosProveedorDetalle && !permisos.registrarPagosProveedorMovimiento;

  const [errorArmado, setErrorArmado] = useState("");
  async function handleDiasArmadoChange(dias: number) {
    setErrorArmado("");
    try {
      const res = await fetch(`/api/eventos/${evento.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diasArmado: dias }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "No se pudo guardar");
      router.refresh();
    } catch (err) {
      setErrorArmado(err instanceof Error ? err.message : "No se pudieron guardar los días de armado");
    }
  }

  const METODOS_PAGO: Record<string, string> = {
    EFECTIVO_USD: "Efectivo USD",
    EFECTIVO_ARS: "Efectivo ARS",
    TRANSF_ARS: "Transf. ARS",
    TRANSF_USD: "Transf. USD",
  };
  // Seña/anticipo van sin número; los pagos se numeran por fecha.
  const etiquetaIngreso = etiquetasIngresos(evento.ingresos);

  const editarTc = isAdmin && permisos.eventoEditarTipoCambio;

  return (
    <div>
      {(editarTc || verMovimientos) && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          {editarTc && (
            <EditorTipoCambioUsd
              key={String(evento.tipoCambioUsd ?? "")}
              eventoId={evento.id}
              tipoCambioUsd={evento.tipoCambioUsd}
            />
          )}
          {verMovimientos && (
            <Button variant="secondary" href={`/eventos/${evento.id}#movimientos`}>
              Ver movimientos
            </Button>
          )}
        </div>
      )}

      <div>
        {seccion === "pagos" && (
          <>
            {soloVistaCompromisos ? (
              <CompromisosProveedorEmpleado
                eventoId={evento.id}
                items={compromisosResumen}
                proveedores={proveedores}
                puedeCargar={permisos.cargaCompromisosProveedor}
                puedeEliminar={permisos.eliminarPagosProveedor || permisos.cargaCompromisosProveedor}
              />
            ) : (
              <PagosProveedores
                pagos={evento.pagosProveedores}
                puedeEliminar={isAdmin || permisos.eliminarPagosProveedor}
                puedeEditar={isAdmin || permisos.editarPagosProveedor}
                puedeEditarCotizaciones={isAdmin || permisos.cargaCompromisosProveedor}
                tcEvento={evento.tipoCambioUsd}
              />
            )}
          </>
        )}

        {seccion === "utileros" && errorArmado && (
          <Alert tone="danger" className="mb-4">{errorArmado}</Alert>
        )}
        {seccion === "utileros" && (
          <PlanillaUtileros
            eventoId={evento.id}
            fecha={evento.fecha}
            diasArmado={evento.diasArmado ?? 2}
            diasUtileros={evento.diasUtileros}
            utilerosEnEvento={evento.utilerosEnEvento ?? []}
            puedeEditarDiasArmado={isAdmin && permisos.planillaUtilerosEditarDiasArmado}
            puedeAgregarTareas={permisos.planillaUtilerosAgregar}
            puedeEditarMontosTarea={permisos.planillaUtilerosEditarTareas}
            puedeVerColumnasPago={isAdmin || permisos.planillaUtilerosVerPagosDetalle}
            puedeRegistrarPagos={isAdmin || permisos.planillaUtilerosRegistrarPagos}
            puedeEliminar={isAdmin || permisos.planillaUtilerosEliminar}
            utilerosRemovibles={utilerosRemovibles}
            puedeRegistrarEfectivo={isAdmin}
            onDiasArmadoChange={
              isAdmin && permisos.planillaUtilerosEditarDiasArmado ? handleDiasArmadoChange : undefined
            }
          />
        )}

        {seccion === "caja" && (
          <CajaChicaForm movimientos={evento.cajaChica ?? []} saldos={saldosCaja}
            tcEvento={evento.tipoCambioUsd} puedeEditar={isAdmin || permisos.cajaChicaEditar} />
        )}

        {seccion === "cobros" && (
          <ListaCobros
            ingresos={evento.ingresos}
            etiquetas={etiquetaIngreso}
            metodos={METODOS_PAGO}
            puedeCargar={isAdmin}
            tcEvento={evento.tipoCambioUsd}
          />
        )}
      </div>
    </div>
  );
}

function EditorTipoCambioUsd({
  eventoId,
  tipoCambioUsd,
}: {
  eventoId: string;
  tipoCambioUsd: number | null | undefined;
}) {
  const router = useRouter();
  const inicial = tipoCambioUsd != null ? String(tipoCambioUsd) : "";
  const [valor, setValor] = useState(inicial);
  const [estado, setEstado] = useState<"idle" | "guardando" | "error">("idle");

  // Se guarda al salir del campo o con Enter, y solo si cambió.
  async function guardar() {
    const texto = valor.trim().replace(",", ".");
    if (texto === inicial) return;
    if (texto && !/^\d+(\.\d{1,6})?$/.test(texto)) {
      setEstado("error");
      return;
    }
    setEstado("guardando");
    try {
      const res = await fetch(`/api/eventos/${eventoId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipoCambioUsd: texto || null }),
      });
      if (!res.ok) throw new Error();
      setEstado("idle");
      router.refresh();
    } catch {
      setEstado("error");
    }
  }

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="tc-evento"
        className="text-[13px] font-medium text-neutral-600"
        title="Se usa solo para movimientos en USD que no tienen su propio tipo de cambio"
      >
        TC de respaldo
      </label>
      <div className="money-input w-32">
        <span aria-hidden>$</span>
        <input
          id="tc-evento"
          inputMode="decimal"
          placeholder="1.200"
          value={valor}
          aria-invalid={estado === "error" || undefined}
          title={estado === "error" ? "Tipo de cambio inválido" : "Cotización USD → ARS del evento"}
          onChange={(e) => {
            setValor(e.target.value);
            setEstado("idle");
          }}
          onBlur={guardar}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className="text-sm"
        />
      </div>
      {estado === "guardando" && <span className="text-xs text-neutral-500">Guardando…</span>}
    </div>
  );
}

function ListaCobros({
  ingresos,
  etiquetas,
  metodos,
  puedeCargar,
  tcEvento,
}: {
  ingresos: Evento["ingresos"];
  etiquetas: Map<string, string>;
  metodos: Record<string, string>;
  puedeCargar: boolean;
  tcEvento?: number | null;
}) {
  const ordenados = [...ingresos].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );
  const totalArs = sumarImportesArsSeguro(ingresos.filter(i => monedaDeMetodo(i.metodoPago) === "ARS").map(i => i.monto));
  const totalUsd = sumarImportesArsSeguro(ingresos.filter(i => monedaDeMetodo(i.metodoPago) === "USD").map(i => i.monto));

  const { acciones, dialogos } = useAccionesMovimiento();
  const totales = [
    { moneda: "ARS", monto: totalArs },
    { moneda: "USD", monto: totalUsd },
  ] as const;

  return (
    <section className="min-w-0 space-y-3">
      <SectionHeading title="Cobros registrados" />
      {dialogos}
      {ingresos.length === 0 ? (
        <div className="table-wrap"><EmptyState compact title="Todavía no hay cobros registrados" /></div>
      ) : (
        <div className="table-wrap is-scroll" tabIndex={0} role="region" aria-label="Cobros registrados">
          <table className="table table-compact table-stack">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Fecha / forma de pago</th>
                <th>Factura</th>
                <th className="num">Monto</th>
                {puedeCargar && <th><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {ordenados.map((i) => (
                <tr key={i.id}>
                  <td data-primary>
                    <span className="cell-main">{etiquetas.get(i.id) ?? i.tipo}</span>
                    <span className={"cell-sub cell-truncate" + (i.concepto ? "" : " cell-muted")} title={i.concepto ?? undefined}>{i.concepto || "—"}</span>
                  </td>
                  <td data-label="Fecha / forma de pago" className="tabular-nums">
                    <div>
                      <span className="cell-main whitespace-nowrap">{fechaArgentina(i.fecha).split("-").reverse().join("/")}</span>
                      <span className={"cell-sub" + (i.metodoPago ? "" : " cell-muted")}>{metodos[i.metodoPago ?? ""] ?? i.metodoPago ?? "—"}</span>
                    </div>
                  </td>
                  <td data-label="Factura"><span className={i.numeroFactura ? "cell-truncate" : "cell-muted"} title={i.numeroFactura ?? undefined}>{i.numeroFactura || "—"}</span></td>
                  <td data-label="Monto" className="num font-semibold">
                    <div>
                      <span className={i.monto === 0 ? "cell-muted" : i.monto < 0 ? "cell-neg" : undefined}>
                        {i.monto === 0 ? "—" : formatMonto(i.monto, monedaDeMetodo(i.metodoPago))}
                      </span>
                      <TcDetalle monto={i.monto} metodoPago={i.metodoPago} tipoCambio={i.tipoCambio} tcEvento={tcEvento} />
                    </div>
                  </td>
                  {puedeCargar && <td className="cell-actions">{acciones({
                    movimiento: i, datos: { clase: "cobro", tipo: i.tipo },
                    etiqueta: etiquetas.get(i.id) ?? i.tipo, editar: true, eliminar: true,
                  })}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              {totales.map(({ moneda, monto }) => (
                <tr key={moneda}>
                  <th scope="row" colSpan={3}>Cobrado {moneda}</th>
                  <td className="num"><span className={monto === 0 ? "cell-muted" : monto < 0 ? "cell-neg" : undefined}>
                    {monto === 0 ? "—" : formatMonto(monto, moneda)}
                  </span></td>
                  {puedeCargar && <td />}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
