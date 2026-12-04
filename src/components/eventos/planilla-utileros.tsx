"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionMenu } from "@/components/ui/action-menu";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cambiarRegistro } from "./acciones-movimiento";
import { columnasTareas, fechaJornadaUtilero } from "@/lib/agenda-utileros";
import { CERO, decimalEvento, importeEvento } from "@/lib/detalle-evento";
import { monedaMovimientoRegistrado } from "@/lib/metodos-pago";
import { formatMontoInput, normalizarMontoAr, type Moneda } from "@/lib/montos-input";

/**
 * Planilla de utileros del evento: una fila por utilero, una columna por
 * tarea, total y (con permiso) cómo se le paga.
 *
 * El alta de tareas se hace desde el formulario de carga de la sección; acá
 * se consulta y se corrigen montos en línea. El total suma TODAS las tareas
 * del utilero, igual que la rendición: antes "Día de evento" no entraba.
 */

type DiaUtilero = {
  id: string;
  puedeEliminar: boolean;
  tipo?: string;
  dias: number;
  monto: number;
  utileroId: string;
  utilero: { id: string; nombre: string };
};

type UtileroEnEvento = {
  id: string;
  utileroId: string;
  anticipo: number;
  montoTransferencia: number | null;
  montoEfectivo: number | null;
  metodoTransferencia?: string | null;
  metodoEfectivo?: string | null;
  utilero?: { id: string; nombre: string };
};

type Props = {
  eventoId: string;
  fecha: Date;
  diasArmado?: number;
  diasUtileros: DiaUtilero[];
  utilerosEnEvento: UtileroEnEvento[];
  puedeEditarDiasArmado: boolean;
  puedeAgregarTareas: boolean;
  puedeEditarMontosTarea: boolean;
  puedeVerColumnasPago: boolean;
  puedeRegistrarPagos: boolean;
  puedeRegistrarEfectivo: boolean;
  puedeEliminar: boolean;
  utilerosRemovibles: string[];
  onDiasArmadoChange?: (dias: number) => void;
};

type CampoPago = "anticipo" | "montoTransferencia" | "montoEfectivo";

const columnasPago: { campo: CampoPago; label: string }[] = [
  { campo: "anticipo", label: "Anticipo" },
  { campo: "montoTransferencia", label: "Transferencia realizada" },
  { campo: "montoEfectivo", label: "Efectivo entregado" },
];

type Importe = ReturnType<typeof decimalEvento>;

const fmt = (monto: number | Importe, moneda: Moneda = "ARS") =>
  importeEvento(typeof monto === "number" ? decimalEvento(monto) : monto, moneda);

/** Cada monto histórico se redondea a centavos antes de totalizar en su moneda. */
function sumarMontos(montos: (number | Importe)[]): Importe {
  return montos.reduce(
    (suma: Importe, monto) => suma.plus(typeof monto === "number" ? decimalEvento(monto) : monto),
    CERO,
  );
}

function monedaPago(pago: UtileroEnEvento | undefined, campo: CampoPago): Moneda | null {
  if (campo === "anticipo") return "ARS";
  const metodo = campo === "montoTransferencia" ? pago?.metodoTransferencia : pago?.metodoEfectivo;
  return metodo == null ? "ARS" : monedaMovimientoRegistrado(metodo);
}

export function PlanillaUtileros({
  eventoId,
  fecha,
  diasArmado = 2,
  diasUtileros,
  utilerosEnEvento,
  puedeEditarDiasArmado,
  puedeAgregarTareas,
  puedeEditarMontosTarea,
  puedeVerColumnasPago,
  puedeRegistrarEfectivo,
  puedeRegistrarPagos,
  puedeEliminar,
  utilerosRemovibles,
  onDiasArmadoChange,
}: Props) {
  const router = useRouter();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [confirmar, dialogo] = useConfirm();
  const removibles = new Set(utilerosRemovibles);

  const fechaEvento = new Date(fecha);
  const diaRelativo = (offset: number) => fechaJornadaUtilero(fechaEvento, offset)
    .toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

  const columnas = columnasTareas(diasArmado, new Set(diasUtileros.map((d) => d.tipo ?? "EVENTO")));
  const utilerosPorId = new Map(diasUtileros.map((d) => [d.utileroId, d.utilero]));
  for (const asignacion of utilerosEnEvento) {
    if (asignacion.utilero) utilerosPorId.set(asignacion.utileroId, asignacion.utilero);
  }
  const utileros = Array.from(utilerosPorId.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));

  /** Ambas variantes históricas se muestran en Armado 1, incluso si coexisten. */
  const tareas = (utileroId: string, tipo: string) => diasUtileros.filter((d) => (
    d.utileroId === utileroId && ((d.tipo ?? "EVENTO") === tipo || (tipo === "ARMADO_1" && d.tipo === "ARMADO"))
  ));

  const pago = (utileroId: string) => utilerosEnEvento.find((u) => u.utileroId === utileroId);
  const filas = utileros.map((utilero) => {
    const total = sumarMontos(diasUtileros.filter((d) => d.utileroId === utilero.id).map((d) => d.monto));
    const pagoUtilero = puedeVerColumnasPago ? pago(utilero.id) : undefined;
    const pagos = columnasPago.map(({ campo }) => ({
      campo,
      monto: pagoUtilero?.[campo] ?? 0,
      moneda: monedaPago(pagoUtilero, campo),
    }));
    const pagadoArs = sumarMontos(pagos.filter((item) => item.moneda === "ARS").map((item) => item.monto));
    const pagadoUsd = sumarMontos(pagos.filter((item) => item.moneda === "USD").map((item) => item.monto));
    const pagoSinMoneda = pagos.some(item => item.moneda === null && item.monto !== 0);
    const pagoEnUsd = pagos.some(item => item.moneda === "USD" && item.monto !== 0);
    const saldoArs = !pagoEnUsd && !pagoSinMoneda ? total.minus(pagadoArs) : null;
    return { utilero, total, pagos, pagadoArs, pagadoUsd, saldoArs, pagoSinMoneda, pagoEnUsd };
  });

  async function guardar(accion: () => Promise<void>) {
    setGuardando(true);
    setError("");
    try {
      await accion();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  const guardarTarea = (utileroId: string, tipo: string, monto: string) =>
    guardar(async () => {
      const [existente] = tareas(utileroId, tipo);
      if (existente) await cambiarRegistro(`/api/dias-utilero/${existente.id}`, "PATCH", { monto });
      else await cambiarRegistro("/api/dias-utilero", "POST", { eventoId, utileroId, tipo, dias: 1, monto });
    });

  const guardarPago = (utileroId: string, campo: CampoPago, monto: string) =>
    guardar(async () => {
      const ue = pago(utileroId);
      if (ue) await cambiarRegistro(`/api/utileros-evento/${ue.id}`, "PATCH", { [campo]: monto });
      else await cambiarRegistro("/api/utileros-evento", "POST", { eventoId, utileroId, [campo]: monto });
    });

  async function eliminar(titulo: string, detalle: string, url: string) {
    if (guardando) return;
    if (await confirmar({ titulo, detalle, confirmar: "Eliminar", peligro: true })) {
      await guardar(() => cambiarRegistro(url, "DELETE"));
    }
  }

  const mostrarMontos = puedeVerColumnasPago;
  const totalGeneral = sumarMontos(filas.map((fila) => fila.total));
  const hayPagosUsd = filas.some(fila => fila.pagoEnUsd);
  const hayPagosSinMoneda = filas.some(fila => fila.pagoSinMoneda);

  return (
    <section className="relative isolate min-w-0" aria-labelledby="planilla-titulo">
      {dialogo}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <h2 id="planilla-titulo" className="text-[15px] font-semibold text-neutral-900">Planilla de utileros</h2>
          <p className="mt-0.5 text-[12.5px] text-neutral-500">
            {puedeEditarMontosTarea ? "Seleccioná una celda para editar. Enter guarda, Escape cancela." : "Tareas asignadas por utilero."}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] text-neutral-600">Días de armado</span>
          {puedeEditarDiasArmado && onDiasArmadoChange ? (
            <div className="segmented segmented-sm" role="radiogroup" aria-label="Días de armado">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={diasArmado === n}
                  className={diasArmado === n ? "is-active" : undefined}
                  onClick={() => onDiasArmadoChange(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <strong className="text-[13px] text-neutral-900">{diasArmado}</strong>
          )}
        </div>
      </header>

      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}

      <div className="surface min-w-0">
        {utileros.length === 0 ? (
          <EmptyState compact title="Todavía no hay utileros asignados" />
        ) : (
          <div className="max-w-full overflow-x-auto rounded-[var(--surface-radius)]" role="region" aria-label="Planilla de utileros desplazable" tabIndex={0}>
            <table className="table planilla">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 bg-neutral-50">Utilero</th>
                  {puedeEliminar && <th scope="col"><span className="sr-only">Acciones</span></th>}
                  {columnas.map((c) => (
                    <th key={c.tipo} scope="col" className="text-right">
                      {c.label}
                      {c.offsetDias !== undefined && (
                        <span className="block text-[10px] font-medium normal-case tracking-normal text-neutral-500">
                          {diaRelativo(c.offsetDias)}
                        </span>
                      )}
                    </th>
                  ))}
                  {mostrarMontos && <th scope="col" className="text-right">Total a pagar</th>}
                  {puedeVerColumnasPago && (
                    <>
                      {columnasPago.map(({ campo, label }) => (
                        <th key={campo} scope="col" className="text-right planilla-pago">{label}</th>
                      ))}
                      <th scope="col" className="text-right planilla-pago">Total pagado</th>
                      <th scope="col" className="text-right planilla-pago">Saldo ARS</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filas.map(({ utilero: u, total, pagos, pagadoArs, pagadoUsd, saldoArs, pagoSinMoneda, pagoEnUsd }) => (
                    <tr key={u.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left font-medium text-neutral-900">
                        <span className="block max-w-32 whitespace-normal break-words sm:max-w-52">{u.nombre}</span>
                      </th>
                      {puedeEliminar && <td>
                        {(removibles.has(u.id) || diasUtileros.some(d => d.utileroId === u.id && d.puedeEliminar)) && (
                          <ActionMenu label={"Acciones de " + u.nombre} triggerClassName="icon-btn icon-btn-md" items={[
                            ...columnas.flatMap(c => tareas(u.id, c.tipo).filter(t => t.puedeEliminar).map(tarea => ({
                              label: "Eliminar " + c.label + (tarea.tipo === "ARMADO" ? " (registro anterior)" : ""),
                              danger: true, disabled: guardando,
                              onSelect: () => eliminar("¿Eliminar esta tarea?", u.nombre + " · " + c.label + ". La eliminación es definitiva.",
                                "/api/dias-utilero/" + tarea.id),
                            }))),
                            ...(removibles.has(u.id) ? [{
                              label: "Sacar del evento", danger: true, disabled: guardando,
                              onSelect: () => eliminar("¿Sacar a " + u.nombre + " del evento?",
                                "Se eliminarán sus tareas y los pagos de este evento.",
                                "/api/eventos/" + eventoId + "/utileros/" + u.id),
                            }] : []),
                          ]} />
                        )}
                      </td>}
                      {columnas.map((c) => {
                        const registros = tareas(u.id, c.tipo);
                        return (
                          <td key={c.tipo} className="text-right">
                            {registros.length > 1 ? (mostrarMontos ? fmt(sumarMontos(registros.map(tarea => tarea.monto))) : "Asignada") : (
                              <CeldaMonto
                                valor={mostrarMontos ? registros[0]?.monto ?? 0 : null}
                                asignada={registros.length > 0}
                                editable={puedeEditarMontosTarea && (registros.length > 0 || puedeAgregarTareas) && !guardando}
                                etiqueta={`${c.label} de ${u.nombre}`}
                                onGuardar={(m) => guardarTarea(u.id, c.tipo, m)}
                                onError={setError}
                              />
                            )}
                          </td>
                        );
                      })}
                      {mostrarMontos && <td className="text-right font-semibold tabular-nums text-neutral-900">{fmt(total)}</td>}
                      {puedeVerColumnasPago && (
                        <>
                          {pagos.map(({ campo, monto, moneda }, indice) => (
                            <td key={campo} className="text-right planilla-pago">
                              {moneda === null ? <span className="text-xs text-amber-800">Moneda sin identificar</span> : <CeldaMonto
                                valor={monto}
                                moneda={moneda}
                                editable={!guardando && moneda === "ARS" && !pagoEnUsd && !pagoSinMoneda &&
                                  puedeRegistrarPagos && (campo !== "montoEfectivo" || puedeRegistrarEfectivo)}
                                etiqueta={`${columnasPago[indice].label} de ${u.nombre} (${moneda})`}
                                onGuardar={(m) => guardarPago(u.id, campo, m)}
                                onError={setError}
                              />}
                            </td>
                          ))}
                          <td className="text-right font-medium planilla-pago">
                            <TotalesPorMoneda ars={pagadoArs} usd={pagadoUsd} />
                          </td>
                          <td className="text-right font-semibold planilla-pago">
                            <Saldo monto={saldoArs} pagoSinMoneda={pagoSinMoneda} />
                          </td>
                        </>
                      )}
                    </tr>
                ))}
              </tbody>
              {mostrarMontos && <tfoot>
                <tr>
                  <td className="sticky left-0 z-10 bg-white font-semibold text-neutral-900">Total</td>
                  {puedeEliminar && <td />}
                  {columnas.map((c) => {
                    const suma = sumarMontos(utileros.flatMap((u) => tareas(u.id, c.tipo).map((tarea) => tarea.monto)));
                    return (
                      <td key={c.tipo} className="text-right tabular-nums">
                        {!suma.isZero() ? fmt(suma) : <span className="text-neutral-500">—</span>}
                      </td>
                    );
                  })}
                  <td className="text-right font-semibold tabular-nums text-neutral-900">{fmt(totalGeneral)}</td>
                  {puedeVerColumnasPago && (
                    <>
                      {columnasPago.map(({ campo }, indice) => (
                        <td key={campo} className="text-right planilla-pago">
                          <TotalesPorMoneda
                            ars={sumarMontos(filas.map(({ pagos }) => pagos[indice].moneda === "ARS" ? pagos[indice].monto : 0))}
                            usd={sumarMontos(filas.map(({ pagos }) => pagos[indice].moneda === "USD" ? pagos[indice].monto : 0))}
                          />
                        </td>
                      ))}
                      <td className="text-right font-semibold planilla-pago">
                        <TotalesPorMoneda ars={sumarMontos(filas.map((fila) => fila.pagadoArs))} usd={sumarMontos(filas.map((fila) => fila.pagadoUsd))} />
                      </td>
                      <td className="text-right font-semibold planilla-pago">
                        <Saldo monto={hayPagosUsd || hayPagosSinMoneda ? null : sumarMontos(filas.map(fila => fila.saldoArs ?? 0))} pagoSinMoneda={hayPagosSinMoneda} />
                      </td>
                    </>
                  )}
                </tr>
              </tfoot>}
            </table>
          </div>
        )}
        {hayPagosUsd && (
          <p className="border-t border-neutral-100 px-5 py-3 text-sm text-neutral-600">
            Los pagos en USD necesitan un tipo de cambio para calcular el saldo en pesos.
          </p>
        )}
        {hayPagosSinMoneda && <p className="border-t border-neutral-100 px-5 py-3 text-sm text-amber-800">
          Revisá la forma de pago de los registros sin moneda para calcular el saldo.
        </p>}
        {puedeRegistrarPagos && (hayPagosUsd || hayPagosSinMoneda) && (
          <p className="border-t border-neutral-100 px-5 py-3 text-sm text-neutral-600">
            La edición de pagos requiere que todos los importes del utilero estén identificados en ARS.
          </p>
        )}

      </div>
      {guardando && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/50" aria-hidden>
          <LoadingSpinner className="h-6 w-6" />
        </div>
      )}
    </section>
  );
}

function TotalesPorMoneda({ ars, usd }: { ars: Importe; usd: Importe }) {
  return (
    <>
      {(!ars.isZero() || usd.isZero()) && <span className="block">{fmt(ars)}</span>}
      {!usd.isZero() && <span className="block">{fmt(usd, "USD")}</span>}
    </>
  );
}

function Saldo({ monto, pagoSinMoneda }: { monto: Importe | null; pagoSinMoneda: boolean }) {
  if (monto === null) return <span className="text-neutral-600">{pagoSinMoneda ? "Revisar moneda" : "Falta TC"}</span>;
  if (monto.isNegative()) return <span>A favor {fmt(monto.abs())}</span>;
  return <span>{fmt(monto)}</span>;
}

/** Monto que se edita en el lugar. Guarda con Enter o al salir; Escape cancela. */
function CeldaMonto({
  valor,
  asignada,
  moneda = "ARS",
  editable,
  etiqueta,
  onGuardar,
  onError,
}: {
  valor: number | null;
  asignada?: boolean;
  moneda?: Moneda;
  editable: boolean;
  etiqueta: string;
  onGuardar: (montoNormalizado: string) => void;
  onError: (mensaje: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");

  if (!editando) {
    const contenido = valor ? fmt(valor, moneda) : <span className="text-neutral-500">{valor === null && asignada ? "Asignada" : "—"}</span>;
    return editable ? (
      <button
        type="button"
        aria-label={`Editar ${etiqueta}`}
        onClick={() => {
          setTexto(valor ? formatMontoInput(String(valor)) : "");
          setEditando(true);
        }}
        className="planilla-celda min-h-10"
      >
        {contenido}
      </button>
    ) : (
      <span className="tabular-nums">{contenido}</span>
    );
  }

  function confirmar() {
    setEditando(false);
    const limpio = texto.trim();
    if (valor === null && !limpio) return;
    const normalizado = limpio === "" ? "0" : /^0+([.,]0+)?$/.test(limpio) ? "0" : normalizarMontoAr(limpio);
    if (normalizado === null) {
      onError(`${etiqueta}: el monto no es válido.`);
      return;
    }
    if (valor !== null && decimalEvento(normalizado).eq(decimalEvento(valor))) return;
    onGuardar(normalizado);
  }

  return (
    <input
      autoFocus
      aria-label={etiqueta}
      inputMode="decimal"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") setEditando(false);
      }}
      className="w-28 min-h-10 text-right tabular-nums"
    />
  );
}
