"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PagosProveedores, TcDetalle } from "./pagos-proveedores";
import { PlanillaUtileros } from "./planilla-utileros";
import { CajaChicaForm } from "./caja-chica-form";
import { etiquetasIngresos } from "@/lib/ingresos";
import { formatMonto, monedaDeMetodo } from "@/lib/montos-input";
import { CompromisosProveedorEmpleado, type CompromisoResumen } from "./compromisos-proveedor-empleado";
import type { EventosPermisos } from "@/lib/permisos";
import { esMovimientoPago } from "@/lib/pagos-proveedor-utils";
import { cajaSentidoEsEgreso } from "@/lib/caja-chica-pesos";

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
    compromisoId?: string | null;
    proveedor: { nombre: string };
    rubro: { nombre: string };
  }>;
  diasUtileros: Array<{
    id: string;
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

/** USD a pesos con el TC del movimiento, o el de respaldo del evento. */
function montoEnPesos(
  m: { monto: number; metodoPago?: string; tipoCambio?: number | null },
  tcEvento: number
): number {
  if (!m.metodoPago?.endsWith("_USD")) return m.monto;
  const tc = m.tipoCambio && m.tipoCambio > 0 ? m.tipoCambio : tcEvento;
  return tc ? m.monto * tc : 0;
}

type TabId = "pagos" | "utileros" | "caja" | "ingresos";

type Props = {
  evento: Evento;
  permisos: EventosPermisos;
  compromisosResumen: CompromisoResumen[];
  /** Para el alta de cotizaciones de quien no registra pagos. */
  proveedores: Array<{ id: string; nombre: string; rubroNombre: string }>;
  /** Saldo de caja por moneda, calculado en el servidor. */
  saldosCaja: { saldoArs: string; saldoUsd: string };
  isAdmin: boolean;
  /** Sección activa, decidida por la URL en la página. */
  seccion: "cobros" | "pagos" | "utileros" | "caja";
};

export function EventoDetalle({ evento, permisos, compromisosResumen, proveedores, saldosCaja, isAdmin, seccion }: Props) {
  const router = useRouter();

  const verPagos =
    permisos.cargaCompromisosProveedor ||
    permisos.verMovimientosProveedorDetalle ||
    permisos.registrarPagosProveedorMovimiento;

  const soloVistaCompromisos =
    permisos.cargaCompromisosProveedor &&
    !permisos.verMovimientosProveedorDetalle &&
    !permisos.registrarPagosProveedorMovimiento;

  const verUtileros =
    permisos.planillaUtilerosAgregar ||
    permisos.planillaUtilerosEditarTareas ||
    permisos.planillaUtilerosVerPagosDetalle;

  const verCaja = permisos.cajaChicaVer;
  const verIngresos = permisos.eventoVerTabIngresos;

  const MAPA: Record<string, TabId> = {
    cobros: "ingresos",
    pagos: "pagos",
    utileros: "utileros",
    caja: "caja",
  };
  const tabActivo: TabId = MAPA[seccion] ?? "pagos";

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

  const [verEnPesos, setVerEnPesos] = useState(false);
  const tc = evento.tipoCambioUsd ?? 0;

  const pagosMovimiento = evento.pagosProveedores.filter(esMovimientoPago);
  const mostrarBloqueTc = permisos.eventoEditarTipoCambio || permisos.eventoVerFlujoPesos;

  // Flujo en pesos: cada movimiento USD con su TC (o el de respaldo). Lo que no
  // tiene ninguno no se puede convertir y se cuenta aparte.
  const enPesos = (m: { monto: number; metodoPago?: string | null; tipoCambio?: number | null }) =>
    montoEnPesos({ ...m, metodoPago: m.metodoPago ?? undefined }, tc);
  const sinTc = (m: { metodoPago?: string | null; tipoCambio?: number | null }) =>
    Boolean(m.metodoPago?.endsWith("_USD")) && !(m.tipoCambio && m.tipoCambio > 0) && !(tc > 0);
  const cajaEgresos = (evento.cajaChica ?? []).filter((c) => cajaSentidoEsEgreso(c.sentido));
  const flujoIngresos = evento.ingresos.reduce((s, i) => s + enPesos(i), 0);
  const flujoEgresos =
    pagosMovimiento.reduce((s, p) => s + enPesos(p), 0) +
    cajaEgresos.reduce((s, c) => s + enPesos(c), 0) +
    evento.diasUtileros.reduce((s, d) => s + d.monto, 0);
  const flujoSinTc = [...evento.ingresos, ...pagosMovimiento, ...cajaEgresos].filter(sinTc).length;

  return (
    <div>
      {mostrarBloqueTc && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          {permisos.eventoEditarTipoCambio && (
            <EditorTipoCambioUsd
              key={String(evento.tipoCambioUsd ?? "")}
              eventoId={evento.id}
              tipoCambioUsd={evento.tipoCambioUsd}
            />
          )}
          {permisos.eventoVerFlujoPesos && (
            <button
              type="button"
              aria-pressed={verEnPesos}
              onClick={() => setVerEnPesos(!verEnPesos)}
              className={`chip h-9 ${verEnPesos ? "is-active" : ""}`}
            >
              Flujo en pesos
            </button>
          )}
        </div>
      )}

      {permisos.eventoVerFlujoPesos && verEnPesos && (
        <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2 rounded-xl border border-neutral-200 bg-white px-5 py-3 text-[13px]">
          <div className="flex gap-2">
            <dt className="text-neutral-500">Ingresos</dt>
            <dd className="font-semibold tabular-nums text-emerald-700">{formatMonto(flujoIngresos, "ARS")}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-neutral-500">Egresos</dt>
            <dd className="font-semibold tabular-nums text-neutral-900">{formatMonto(flujoEgresos, "ARS")}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-neutral-500">Neto</dt>
            <dd className={`font-semibold tabular-nums ${flujoIngresos - flujoEgresos < 0 ? "text-rose-700" : "text-neutral-900"}`}>
              {formatMonto(flujoIngresos - flujoEgresos, "ARS")}
            </dd>
          </div>
          {flujoSinTc > 0 && (
            <p className="text-amber-700">
              {flujoSinTc} movimiento{flujoSinTc === 1 ? "" : "s"} en USD sin TC no {flujoSinTc === 1 ? "entra" : "entran"}.
            </p>
          )}
        </dl>
      )}

      <div>
        {tabActivo === "pagos" && verPagos && (
          <>
            {soloVistaCompromisos ? (
              <CompromisosProveedorEmpleado
                eventoId={evento.id}
                items={compromisosResumen}
                proveedores={proveedores}
                puedeCargar={permisos.cargaCompromisosProveedor}
              />
            ) : (
              <PagosProveedores
                pagos={evento.pagosProveedores}
                puedeEliminar={permisos.eliminarPagosProveedor}
                tcEvento={evento.tipoCambioUsd}
              />
            )}
          </>
        )}

        {tabActivo === "utileros" && errorArmado && (
          <p role="alert" className="form-error mb-4">{errorArmado}</p>
        )}
        {tabActivo === "utileros" && verUtileros && (
          <PlanillaUtileros
            eventoId={evento.id}
            fecha={evento.fecha}
            diasArmado={evento.diasArmado ?? 2}
            diasUtileros={evento.diasUtileros}
            utilerosEnEvento={evento.utilerosEnEvento ?? []}
            puedeEditarDiasArmado={permisos.planillaUtilerosEditarDiasArmado}
            puedeEditarMontosTarea={permisos.planillaUtilerosEditarTareas}
            puedeVerColumnasPago={permisos.planillaUtilerosVerPagosDetalle}
            onDiasArmadoChange={
              permisos.planillaUtilerosEditarDiasArmado ? handleDiasArmadoChange : undefined
            }
          />
        )}

        {tabActivo === "caja" && verCaja && (
          <div>
            {permisos.cajaChicaVer && (
              <CajaChicaForm movimientos={evento.cajaChica ?? []} saldos={saldosCaja} tcEvento={evento.tipoCambioUsd} />
            )}
          </div>
        )}

        {tabActivo === "ingresos" && verIngresos && (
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
          className="min-h-9! text-[13px]!"
        />
      </div>
      {estado === "guardando" && <span className="text-xs text-neutral-400">Guardando…</span>}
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
  const totalArs = ingresos
    .filter((i) => monedaDeMetodo(i.metodoPago) === "ARS")
    .reduce((s, i) => s + i.monto, 0);
  const totalUsd = ingresos
    .filter((i) => monedaDeMetodo(i.metodoPago) === "USD")
    .reduce((s, i) => s + i.monto, 0);

  if (ingresos.length === 0) {
    return (
      <p className="empty">
        Todavía no hay cobros registrados{puedeCargar ? "." : " (solo un administrador puede cargarlos)."}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Concepto</th>
              <th>Forma de pago</th>
              <th>Factura</th>
              <th className="text-right">Monto</th>
            </tr>
          </thead>
          <tbody>
            {ordenados.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap tabular-nums">
                  {new Date(i.fecha).toLocaleDateString("es-AR")}
                </td>
                <td>
                  <p className="font-medium text-neutral-900">{etiquetas.get(i.id) ?? i.tipo}</p>
                  {i.concepto && <p className="text-xs text-neutral-500">{i.concepto}</p>}
                </td>
                <td className="whitespace-nowrap">{metodos[i.metodoPago ?? ""] ?? i.metodoPago ?? "—"}</td>
                <td className="whitespace-nowrap tabular-nums">{i.numeroFactura ?? "—"}</td>
                <td className="whitespace-nowrap text-right font-semibold tabular-nums text-emerald-700">
                  {formatMonto(i.monto, monedaDeMetodo(i.metodoPago))}
                  <TcDetalle monto={i.monto} metodoPago={i.metodoPago} tipoCambio={i.tipoCambio} tcEvento={tcEvento} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-[13px] text-neutral-500">
        <span>
          Cobrado ARS{" "}
          <strong className="tabular-nums text-neutral-900">{formatMonto(totalArs, "ARS")}</strong>
        </span>
        {totalUsd > 0 && (
          <span>
            Cobrado USD{" "}
            <strong className="tabular-nums text-neutral-900">{formatMonto(totalUsd, "USD")}</strong>
          </span>
        )}
      </p>
    </div>
  );
}
